// Simulação de party e suportes contextuais, com builds reais do simulador oficial.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { toHero, type BuildState } from '../src/engine/build';
import { equipped } from '../src/engine/rules';
import { simulate, stackingRule, teamDps } from '../src/engine/partySim';
import { generateParty } from '../src/engine/party';
import { generate, measure, type GenOptions } from '../src/engine/optimizer';

const data = loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
/** mesma build, com outros Supports (aprendidos no nível máximo) */
const withSups = (b: BuildState, ids: string[]): BuildState => ({
  ...b, skillLv: { ...b.skillLv, ...Object.fromEntries(ids.map((id) => [id, data.skillById[id].max_lv])) }, lo: { ...b.lo, supports: ids },
});
const OFF = () => ({ providersOff: new Set<number>(), buffsOff: new Set<string>() });

describe('simulação: DPS sem/com cada suporte', () => {
  it('DPS físico (Rune Knight) com dois suportes', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const sura = withSups(await load('Acolyte|B|third'), ['AC_BLESSING', 'AL_INCAGI']);
    const r = simulate([rk, ab, sura], 0, OFF());
    const [withAb, withSura] = r.perProvider.map((p) => p.dps);
    expect(withAb).toBeGreaterThan(r.solo.dps);
    expect(withSura).toBeGreaterThan(r.solo.dps);
    expect(r.allProviders).toBeGreaterThan(Math.max(withAb, withSura));
    expect(r.current.dps).toBeCloseTo(r.allProviders, 6);
    expect(r.current.pierceDef).toBeGreaterThan(r.solo.pierceDef); // Expiatio
  });

  it('DPS mágico (Warlock) com dois suportes', async () => {
    const wl = await load('Mage|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_SECRAMENT']);
    const so = withSups(await load('Mage|B|third'), ['SC_STRIKING', 'MG_SPRECOVERY']);
    const r = simulate([wl, ab, so], 0, OFF());
    expect(r.perProvider.every((p) => p.dps > r.solo.dps)).toBe(true);
    // Sacramento: o Warlock já está no teto de recarga do jogo, então o buff não acrescenta nada
    expect(r.solo.cdr).toBeCloseTo(data.game.combatCaps.HARD_CAPS.CDR_MAX, 9);
    expect(r.current.cdr).toBeCloseTo(r.solo.cdr, 9);
    expect(r.buffs.find((b) => b.id === 'AB_SECRAMENT')!.marginal).toBeCloseTo(0, 6);
    // SP Recovery do Sorcerer é scope "self": aparece como buff que não chega no Warlock
    const sp = r.buffs.find((b) => b.id === 'MG_SPRECOVERY')!;
    expect(sp.reaches).toBe(false);
    expect(sp.marginal).toBeNull();
  });

  it('DPS baseado em HP (Sopro do Dragão): HP de buff de aliado sobe o HP mas não o dano (regra do motor)', async () => {
    const rk = await load('Swordman|A|third');
    expect(equipped(toHero(rk), 'core')).toContain('RK_DRAGONBREATH');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_LAUDA']);
    const r = simulate([rk, ab], 0, OFF());
    expect(r.current.maxHp).toBeGreaterThan(r.solo.maxHp);
    expect(r.current.dps / r.solo.dps).toBeCloseTo(1, 9);
    expect(stackingRule(r.buffs[0])).toMatch(/dano baseado em HP/);
  });

  it('buffs repetidos de dois suportes somam (o motor não descarta)', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AC_BLESSING']);
    const sura = withSups(await load('Acolyte|B|third'), ['AC_BLESSING']);
    const r = simulate([rk, ab, sura], 0, OFF());
    expect(r.allProviders).toBeGreaterThan(Math.max(...r.perProvider.map((p) => p.dps)));
    expect(stackingRule(r.buffs[0])).toMatch(/soma/);
  });

  it('desligar um suporte = DPS com o outro sozinho; desligar um buff tira exatamente a contribuição dele', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const sura = withSups(await load('Acolyte|B|third'), ['AC_BLESSING', 'AL_INCAGI']);
    const all = simulate([rk, ab, sura], 0, OFF());
    const noAb = simulate([rk, ab, sura], 0, { providersOff: new Set([1]), buffsOff: new Set() });
    expect(noAb.current.dps).toBeCloseTo(all.perProvider.find((p) => p.index === 2)!.dps, 6);
    const clem = all.buffs.find((b) => b.id === 'AB_CLEMENTIA')!;
    const off = simulate([rk, ab, sura], 0, { providersOff: new Set(), buffsOff: new Set([clem.key]) });
    expect(all.current.dps - off.current.dps).toBeCloseTo(clem.marginal!, 3);
    expect(off.buffs.find((b) => b.key === clem.key)!.on).toBe(false);
  });

  it('desempenho médio (estimativa) não passa do máximo e fica abaixo quando há buff com tempo ativo < 100%', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const r = simulate([rk, ab], 0, OFF());
    expect(r.average).toBeLessThanOrEqual(r.current.dps * (1 + 1e-9));
    if (r.buffs.some((b) => b.reaches && b.uptime < 0.999)) expect(r.average).toBeLessThan(r.current.dps);
  });

  it('mudar o equipamento do suporte e as habilidades do DPS muda o resultado na hora', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const base = simulate([rk, ab], 0, OFF());
    const naked = simulate([rk, { ...ab, eq: {} }], 0, OFF());
    expect(naked.buffs[0].potency).toBeLessThan(base.buffs[0].potency);
    expect(naked.current.dps).toBeLessThan(base.current.dps);
    const rk2: BuildState = { ...rk, lo: { ...rk.lo, cores: ['RK_HUNDREDSPEAR'] }, skillLv: { ...rk.skillLv, RK_HUNDREDSPEAR: 5 } };
    const other = simulate([rk2, ab], 0, OFF());
    expect(other.solo.dps).not.toBeCloseTo(base.solo.dps, 0);
    const t = teamDps([rk, ab], OFF());
    expect(t.total).toBeCloseTo(t.per[0] + t.per[1], 3);
  });
});

describe('suportes contextuais', () => {
  it('a nota do suporte com beneficiário é o dano que o DPS recebe (motor), não a potência genérica', async () => {
    const rk = await load('Swordman|A|third');
    const abA = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const abB = withSups(await load('Acolyte|A|third'), ['AB_LAUDA', 'HP_ASSUMPTIO']);
    const o = { objective: 'suporte' as const, speedPriority: 1 as const, beneficiary: rk };
    const mA = measure(abA, o), mB = measure(abB, o);
    // para o Rune Knight, Clementia + Expiatio rendem mais dano que Lauda (só HP) + Assumptio
    expect(mA.benefDps!).toBeGreaterThan(mB.benefDps!);
    expect(simulate([rk, abA], 0, OFF()).current.dps).toBeCloseTo(mA.benefDps!, -3);
  });

  it('Rune Knight com Sopro do Dragão: os dois suportes são especializados para ele e otimizados juntos', async () => {
    const rk = await load('Swordman|A|third');
    const calls: GenOptions[] = [];
    const res = await generateParty(
      {
        objective: 'dps', gender: 'm',
        members: [{ chave: rk.chave, role: 'dps', keep: rk }, { chave: 'Acolyte|A|third', role: 'suporte' }, { chave: 'Mage|B|third', role: 'suporte' }],
        limits: { eqMax: 'mythic', cardMax: 'mythic', maxRefine: 20, maxAwaken: 10 },
      },
      { generate: (opts) => { calls.push(opts); return generate(opts); } },
    );
    expect(res).not.toBeNull();
    const supCalls = calls.filter((c) => c.objective === 'suporte');
    expect(supCalls.length).toBeGreaterThanOrEqual(4); // 2 candidatos + 2 voltas × 2 suportes
    expect(supCalls.every((c) => c.beneficiary === rk)).toBe(true);
    // na segunda volta cada suporte já é otimizado com o outro presente
    expect(supCalls.some((c) => (c.allies ?? []).some((a) => a.chave === 'Mage|B|third') && c.chave === 'Acolyte|A|third')).toBe(true);
    const sim = simulate(res!.members.map((m) => m.build), 0, OFF());
    expect(sim.allProviders).toBeGreaterThan(sim.solo.dps);
    // o Rune Knight continua exatamente como estava (herói mantido)
    expect(JSON.stringify(res!.members[0].build)).toBe(JSON.stringify(rk));
  }, 600000);
});
