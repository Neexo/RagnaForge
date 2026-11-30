// Party: regras de buffs entre heróis (motor do jogo) e gerador de composição.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash, encodePartyHash, exportPartyJson, importPartyText, type PartySet } from '../src/utils/share';
import { emptyBuild, toHero, type BuildState } from '../src/engine/build';
import { buffPotency, partyBuffs, supportBuffs } from '../src/engine/calculator';
import { skillDef } from '../src/engine/rules';
import { evalParty, generateParty, rolesFor, soloDpsBoss } from '../src/engine/party';
import { generate } from '../src/engine/optimizer';
import { classList } from '../src/engine/rules';

loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const scope = (id: string) => skillDef(id)?.scope ?? 'party';

describe('buffs entre heróis (regras do motor do jogo)', () => {
  it('scope "party" chega no aliado; scope "self" fica só no próprio herói', async () => {
    const builds = await Promise.all(fixture.builds.filter((f) => f.chave.endsWith('third')).map((f) => decodeHash(f.hash)));
    let checkedSelf = 0, checkedParty = 0;
    for (const r of builds) {
      const caster = toHero(r!.build, 'c');
      const ally = toHero(builds[0]!.build.chave === r!.build.chave ? builds[1]!.build : builds[0]!.build, 'a');
      const sup = supportBuffs(caster);
      const reaching = partyBuffs([caster, ally], ally).filter((x) => !x.proprio);
      const fromCaster = reaching.filter((x) => sup.some((s) => s.effects === x.effects));
      const partyOnes = sup.filter((s) => scope(s.id) === 'party' && !skillDef(s.id)?.requer_na_party);
      const selfOnes = sup.filter((s) => scope(s.id) === 'self');
      for (const s of selfOnes) expect(fromCaster.some((x) => x.effects === s.effects), `${s.id} não deve chegar no aliado`).toBe(false);
      for (const s of partyOnes) expect(fromCaster.some((x) => x.effects === s.effects), `${s.id} deve chegar no aliado`).toBe(true);
      checkedSelf += selfOnes.length;
      checkedParty += partyOnes.length;
    }
    expect(checkedSelf).toBeGreaterThan(0);
    expect(checkedParty).toBeGreaterThan(0);
  });

  it('cada herói aplica a própria potência aos buffs que lança, uma vez', async () => {
    const ab = toHero(await load('Acolyte|A|third'), 'ab');
    const mage = toHero(await load('Mage|A|third'), 'mg');
    const pot = buffPotency(ab);
    expect(pot).toBeGreaterThan(1);
    const got = partyBuffs([ab, mage], mage).filter((x) => supportBuffs(ab).some((s) => s.effects === x.effects));
    expect(got.length).toBeGreaterThan(0);
    for (const x of got) expect(x.pot).toBeCloseTo(pot, 10);
  });

  it('buffs iguais de heróis diferentes somam (o motor não descarta repetidos)', async () => {
    const b = await load('Acolyte|A|third');
    const h1 = toHero(b, 'x1'), h2 = toHero(b, 'x2');
    const target = toHero(await load('Mage|A|third'), 't');
    const one = partyBuffs([h1, target], target).filter((x) => !x.proprio).length;
    const two = partyBuffs([h1, h2, target], target).filter((x) => !x.proprio).length;
    expect(two).toBe(one * 2);
  });

  it('"requer_na_party": Fusão (Star Gladiator) só vale com a Estrela (Soul Linker) em outro herói', async () => {
    const sg: BuildState = { ...emptyBuild('Taekwon|A|third'), skillLv: { SG_FUSION: 1 }, lo: { supports: ['SG_FUSION'] } };
    const sl: BuildState = { ...emptyBuild('Taekwon|B|third'), skillLv: { SL_STAR: 1 }, lo: { supports: ['SL_STAR'] } };
    const other = await load('Mage|A|third');
    const alone = evalParty([sg, other], 'dps').members[0];
    expect(alone.missing.map((m) => m.id)).toContain('SG_FUSION');
    const linked = evalParty([sg, sl], 'dps').members[0];
    expect(linked.missing.map((m) => m.id)).not.toContain('SG_FUSION');
  });

  it('com a party o DPS de quem recebe buff não cai e o de suporte aparece como ganho', async () => {
    const mage = await load('Mage|A|third');
    const ab = await load('Acolyte|A|third');
    const ev = evalParty([mage, ab], 'dps');
    expect(ev.members[0].dpsBoss).toBeGreaterThanOrEqual(soloDpsBoss(mage) * 0.999);
    expect(ev.members[1].gives.length).toBeGreaterThan(0);
    expect(ev.teamDpsBoss).toBeCloseTo(ev.members[0].dpsBoss + ev.members[1].dpsBoss, 6);
  });
});


describe('funções candidatas (lidas da árvore real)', () => {
  it('automático: DPS para todas; suporte só para classes com 2+ buffs de grupo (cura/tanque só à mão)', () => {
    const third = classList('m').filter((c) => c.fase === 'third');
    expect(third.every((c) => rolesFor(c).includes('dps'))).toBe(true);
    expect(third.some((c) => rolesFor(c).some((r) => r === 'cura' || r === 'tanque'))).toBe(false);
    expect(rolesFor(third.find((c) => c.chave === 'Mage|A|third')!)).toEqual(['dps']);
    expect(rolesFor(third.find((c) => c.chave === 'Acolyte|A|third')!)).toContain('suporte');
  });
});

describe('gerador de party', () => {
  it('parcial: mantém o herói travado, respeita a classe escolhida e completa o resto com classes diferentes', async () => {
    const keep = await load('Mage|A|third');
    const keepJson = JSON.stringify(keep);
    const res = await generateParty(
      {
        objective: 'dps', gender: 'm',
        members: [{ chave: keep.chave, role: 'dps', keep }, { chave: 'Acolyte|A|third', role: 'suporte' }, { chave: 'auto', role: 'auto' }],
        limits: { eqMax: 'mythic', cardMax: 'mythic', maxRefine: 20, maxAwaken: 10 },
        candidateLimit: 3,
      },
      { generate },
    );
    expect(res).not.toBeNull();
    const r = res!;
    expect(JSON.stringify(r.members[0].build)).toBe(keepJson);
    expect(r.members[0].kept).toBe(true);
    expect(r.members[1].build.chave).toBe('Acolyte|A|third');
    expect(r.members[1].role).toBe('suporte');
    expect(new Set(r.members.map((m) => m.build.chave)).size).toBe(3);
    expect(Number.isFinite(r.eval.score)).toBe(true);
    for (const x of r.runnersUp) expect(x.rel).toBeLessThanOrEqual(1 + 1e-9);
    // o herói gerado tem loadout completo
    const h = toHero(r.members[2].build);
    expect(supportBuffs(h).length).toBeGreaterThan(0);
  }, 600000);

  it('cancelar interrompe a geração', async () => {
    let calls = 0;
    const res = await generateParty(
      { objective: 'dps', gender: 'm', members: [{ chave: 'Mage|A|third', role: 'dps' }, { chave: 'auto', role: 'auto' }, { chave: 'auto', role: 'auto' }], limits: { eqMax: 'mythic', cardMax: 'mythic', maxRefine: 20, maxAwaken: 10 } },
      { generate: async (o) => { calls++; return generate({ ...o, depth: 1 }); }, cancelled: () => calls >= 1 },
    );
    expect(res).toBeNull();
  }, 600000);
});

describe('importar / exportar party', () => {
  it('JSON e link (mesa do oficial com várias builds) ida e volta', async () => {
    const p: PartySet = {
      objective: 'dps',
      members: [
        { role: 'dps', build: await load('Mage|A|third') },
        { role: 'suporte', build: await load('Acolyte|A|third') },
        { role: 'tanque', build: await load('Swordman|B|third') },
      ],
    };
    const back = await importPartyText(exportPartyJson(p));
    expect(back!.objective).toBe('dps');
    expect(back!.members.map((m) => m.role)).toEqual(['dps', 'suporte', 'tanque']);
    expect(back!.members.map((m) => m.build.chave)).toEqual(p.members.map((m) => m.build.chave));
    expect(back!.members[0].build.eq).toEqual(p.members[0].build.eq);
    const link = await importPartyText('https://www.ragnaidle.com.br/wiki/builder' + (await encodePartyHash(p)));
    expect(link!.members.map((m) => m.build.chave)).toEqual(p.members.map((m) => m.build.chave));
    expect(await importPartyText('{"nada": 1}')).toBeNull();
  });
});
