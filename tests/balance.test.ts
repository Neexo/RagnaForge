// Balanceamentos (buffs e nerfs) chegam ao CÁLCULO e às DECISÕES: os dados do jogo são trocados em memória
// (como uma sincronização faria), os caches são limpos pela troca (setGameData) e o motor, o gerador
// individual e o gerador de party passam a escolher de acordo com os valores novos.
// Prova independente da implementação: os cenários são exageros deliberados (nerf de 99%, buff de +500%),
// em que a escolha certa é óbvia; o teste confere que a escolha MUDA na direção esperada.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { buildGameData, DATA_FILES, dataGeneration, gd, setGameData } from '../src/engine/data';
import { emptyBuild, evaluate, toHero, type BuildState } from '../src/engine/build';
import { generate, type GenOptions, type Objective } from '../src/engine/optimizer';
import { alternatives } from '../src/engine/compare';
import { canEquip, skillTree } from '../src/engine/rules';
import { generateParty, type MemberCfg } from '../src/engine/party';
import type { RawData } from '../src/types/game';

const original = loadData();
afterEach(() => setGameData(original));
const raw = (): Record<string, any> => Object.fromEntries(DATA_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.resolve(__dirname, '../public/data', `${f}.json`), 'utf8'))]));
const use = (r: Record<string, any>) => setGameData(buildGameData(r as unknown as RawData));
const opts = (chave: string, objective: Objective = 'dps', extra: Partial<GenOptions> = {}): GenOptions => ({
  chave, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true, ...extra,
});
const RK = 'Swordman|A|third';

describe('caches e uso dos valores novos', () => {
  it('trocar os dados limpa os caches de avaliação (a mesma build recalcula com os valores novos)', () => {
    const b: BuildState = { ...emptyBuild(RK), lo: {} };
    const g0 = dataGeneration();
    const before = evaluate(b).sheet.maxHp;
    const r = raw();
    for (const k of Object.keys(r.classes.hpTables)) r.classes.hpTables[k] = r.classes.hpTables[k].map((v: number) => v * 2);
    use(r);
    expect(dataGeneration()).toBeGreaterThan(g0);
    expect(evaluate(b).sheet.maxHp).toBeGreaterThan(before * 1.5);
  });

  it('nerf de multiplicador e de recarga de habilidade mudam o DPS calculado', () => {
    const tree = skillTree(toHero(emptyBuild(RK)));
    const core = tree.find((n) => n.slot === 'CORE')!.id;
    const b: BuildState = { ...emptyBuild(RK), skillLv: { [core]: 5 }, lo: { cores: [core] } };
    const dps0 = evaluate(b).fight.dps;
    const r = raw();
    const s = r.skills.skills.find((x: any) => x.skill_id === core);
    s.base_mod_pct *= 0.5; s.per_level_pct *= 0.5;
    use(r);
    const dps1 = evaluate(b).fight.dps;
    expect(dps1).toBeLessThan(dps0 * 0.8);
    const r2 = raw();
    r2.skills.skills.find((x: any) => x.skill_id === core).cooldown_s *= 3;
    use(r2);
    expect(evaluate(b).fight.dps).not.toBeCloseTo(dps0, 3);
  });

  it('buff de duração e potência de buff (Support) muda os indicadores', () => {
    const tree = skillTree(toHero(emptyBuild('Acolyte|A|third')));
    const sup = tree.find((n) => n.slot === 'ENGINE' && (gd().skillById[n.id]?.effects?.length ?? 0) > 0)!.id;
    const b: BuildState = { ...emptyBuild('Acolyte|A|third'), skillLv: { [sup]: gd().skillById[sup].max_lv }, lo: { supports: [sup] } };
    const look = () => { const ev = evaluate(b); return JSON.stringify([ev.layers.total, ev.extra]); };
    const v0 = look();
    const r = raw();
    const s = r.skills.skills.find((x: any) => x.skill_id === sup);
    s.effects = s.effects.map((e: any) => ({ ...e, ...(e.per_lv != null ? { per_lv: e.per_lv * 3 } : {}), ...(e.value != null ? { value: e.value * 3 } : {}), ...(e.base != null ? { base: e.base * 3 } : {}) }));
    use(r);
    expect(look()).not.toBe(v0);
    expect(gd().skillById[sup].effects![0].per_lv).toBeCloseTo(original.skillById[sup].effects![0].per_lv! * 3, 9);
  });
});

describe('o gerador muda as escolhas quando o balanceamento justifica', () => {
  it('habilidades: nerf de 99% na Core escolhida tira ela da primeira posição', async () => {
    const a = (await generate(opts(RK))).build;
    const core = a.lo.cores![0];
    const r = raw();
    const s = r.skills.skills.find((x: any) => x.skill_id === core);
    s.base_mod_pct *= 0.01; s.per_level_pct *= 0.01;
    use(r);
    const b = (await generate(opts(RK))).build;
    expect(b.lo.cores![0]).not.toBe(core);
  }, 300_000);

  it('atributos: Core que passa a escalar com DEX leva o gerador a distribuir mais DEX', async () => {
    const a = (await generate(opts(RK))).build;
    const r = raw();
    for (const s of r.skills.skills) if (s.base_class === 'SWORD' && s.slot === 'CORE' && s.scaling_stat === 'STR') s.scaling_stat = 'DEX';
    use(r);
    const b = (await generate(opts(RK))).build;
    expect(b.stats!.dex).toBeGreaterThan(a.stats!.dex + 20);
    expect(b.stats!.str).toBeLessThan(a.stats!.str);
  }, 300_000);

  it('equipamentos: buff grande numa peça que não era escolhida faz o gerador escolhê-la (e as alternativas a colocam em 1º)', async () => {
    const a = (await generate(opts(RK))).build;
    const hero = toHero(emptyBuild(RK));
    const slot = 'garment';
    const pick = Object.entries(gd().items.equip).find(([k, it]) => it.builderSlots.includes(slot) && k !== a.eq[slot]?.aegis && canEquip(hero, k).ok && it.rarity !== 'mythic')![0];
    const r = raw();
    r.items.equip[pick].fx = { ...(r.items.equip[pick].fx ?? {}), atkPct: 500 };
    use(r);
    const b = (await generate(opts(RK))).build;
    expect(b.eq[slot]?.aegis).toBe(pick);
    expect(alternatives(a, slot, { objective: 'dps' }).list[0].aegis).toBe(pick);
  }, 300_000);

  it('cartas: buff grande numa carta de capa faz o gerador escolhê-la', async () => {
    const a = (await generate(opts(RK))).build;
    const used = new Set(Object.values(a.eq).flatMap((p) => p?.cards ?? []));
    const card = Object.entries(gd().items.cards).find(([k, c]) => c.cardSlot === 'garment' && !used.has(k) && c.rarity !== 'mythic')![0];
    const r = raw();
    r.items.cards[card].fx = { ...(r.items.cards[card].fx ?? {}), atkPct: 400 };
    use(r);
    const b = (await generate(opts(RK))).build;
    expect(Object.values(b.eq).some((p) => p?.cards.includes(card))).toBe(true);
  }, 300_000);

  it('gemas: faixa muito maior num status de dano faz o gerador usá-lo', async () => {
    const r0 = raw();
    const st = r0.gems.status.find((s: any) => s.s === 'atk_pct' || s.motor === 'atkPct') ?? r0.gems.status.find((s: any) => /atk/i.test(s.s));
    const a = (await generate(opts(RK, 'dps', { gemMax: 'mythic' }))).build;
    const lines = (b: BuildState) => Object.values(b.eq).flatMap((p) => p?.gemas ?? []).flatMap((g) => g.l);
    const before = lines(a).filter((l) => l.s === st.s).reduce((t, l) => t + l.v, 0);
    for (const k of Object.keys(st.faixa)) st.faixa[k] = [st.faixa[k][0] * 10, st.faixa[k][1] * 10];
    use(r0);
    const b = (await generate(opts(RK, 'dps', { gemMax: 'mythic' }))).build;
    const after = lines(b).filter((l) => l.s === st.s).reduce((t, l) => t + l.v, 0);
    expect(after).toBeGreaterThan(before);
  }, 600_000);

  it('arquétipos: arquétipo muito mais forte passa a ser o ativo na build gerada', async () => {
    const arqOf = (b: BuildState) => evaluate(b).arch.filter((x) => x.ok).sort((x, y) => y.valor - x.valor)[0]?.key ?? null;
    const a = (await generate(opts('Mage|A|third'))).build;
    const before = arqOf(a);
    // alvo: arquétipo inativo cuja condição a build já cumpre (o mais forte deles)
    const cand = evaluate(a).arch.filter((x) => x.condOk && x.key !== before).sort((x, y) => y.valor - x.valor)[0];
    const r = raw();
    // ref é o DENOMINADOR da maestria: menor = mais forte. o alvo fica 6× mais forte e o atual 20× mais fraco
    const REF: Record<string, string> = { INVOCADOR: 'pet', LETALIDADE: 'letal', COMBO: 'combo', ELEMENTAL: 'elem', GUARDIAO: 'guard', REGENCIA: 'regencia' };
    const target = cand.key;
    r.game.archetype.ref[REF[target]] /= 6;
    if (before) r.game.archetype.ref[REF[before]] *= 20;
    use(r);
    const b = (await generate(opts('Mage|A|third'))).build;
    expect(arqOf(b)).toBe(target);
  }, 300_000);

  it('composições: nerf geral das Core da classe vencedora troca a classe escolhida para a vaga', async () => {
    const limits = { eqMax: 'mythic' as const, cardMax: 'mythic' as const, maxRefine: 20, maxAwaken: 10 };
    const fast = (o: GenOptions) => generate({ ...o, depth: 1 });
    const members: MemberCfg[] = [{ chave: 'auto', role: 'dps' }];
    const p1 = await generateParty({ objective: 'dps', gender: 'm', members, limits, candidateLimit: 4 }, { generate: fast });
    const win = p1!.members[0].build.chave;
    const base = gd().classes.lineSkillClass[win.split('|')[0]];
    const r = raw();
    for (const s of r.skills.skills) if (s.base_class === base && s.slot === 'CORE') { s.base_mod_pct = (s.base_mod_pct ?? 0) * 0.01; s.per_level_pct = (s.per_level_pct ?? 0) * 0.01; }
    use(r);
    const p2 = await generateParty({ objective: 'dps', gender: 'm', members, limits, candidateLimit: 4 }, { generate: fast });
    expect(p2!.members[0].build.chave.split('|')[0]).not.toBe(win.split('|')[0]);
  }, 900_000);
});
