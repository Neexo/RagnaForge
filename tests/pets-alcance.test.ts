// Pets (mascotes que o herói carrega) e alcance por habilidade, conferidos contra as regras do cálculo oficial
// (gamedata do RagnaIdle, lido por análise estática): cada bônus de pet entra só para quem carrega, no mesmo ponto da
// fórmula do jogo; os bônus de grupo/economia não mudam o combate; o alcance por habilidade é só exibição.
import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { emptyBuild, evaluate, toHero, type BuildState } from '../src/engine/build';
import { petBuffs, skillRange, ALCANCE_CORPO, ALCANCE_LONGO } from '../src/engine/calculator';
import { gd } from '../src/engine/data';
import { packBuild, unpackBuild } from '../src/utils/share';
import { generate } from '../src/engine/optimizer';
import { petLinhas } from '../src/utils/format';

loadData();
const RK = 'Swordman|A|third';
const base = (pet?: string): BuildState => {
  const b = emptyBuild(RK, 'm');
  b.stats = { str: 90, agi: 130, vit: 60, int: 1, dex: 60, luk: 30 };
  if (pet) b.pet = pet;
  return b;
};
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

describe('pets: dados públicos do jogo', () => {
  it('a tabela de pets vem dos dados extraídos e não se confunde com os companheiros de classe', () => {
    const pets = gd().companions.pets!;
    expect(Object.keys(pets)).toHaveLength(11);
    expect(pets.Natal_Anjo_Helheim_Pet).toMatchObject({ name: 'Anjo de Helheim', buffs: { dmgRed: 0.1, maxHpPct: 0.1 } });
    const homun = new Set(gd().companions.homunculi.map((h) => h.id));
    expect(Object.keys(pets).some((k) => homun.has(k))).toBe(false);
    expect(petBuffs(null)).toMatchObject({ crit: 0, dmgRed: 0, maxHpPct: 0 });
  });
  it('rótulos: o que entra no cálculo e o que fica fora do simulador', () => {
    expect(petLinhas(gd().companions.pets!.Natal_Iwin_Pet.buffs as Record<string, number>)).toEqual({
      calculo: ['Dano crítico +15%'], fora: ['XP do grupo +20%', 'XP do Passe de Batalha +25%'],
    });
  });
});

describe('pets: cada bônus no ponto da fórmula oficial', () => {
  const sem = evaluate(base());
  it('Anjo de Helheim: −10% de dano recebido e +10% de HP máximo (só quem carrega)', () => {
    const c = evaluate(base('Natal_Anjo_Helheim_Pet'));
    near(c.extra.dmgRed - sem.extra.dmgRed, 0.1);
    expect(c.sheet.maxHp).toBeGreaterThan(sem.sheet.maxHp);
    // a fração entra junto das outras porcentagens de HP: ganho ≈ 10 p.p. sobre a base da fórmula
    // tabela de HP da classe: HP = tabela × (1 + VIT × 1%) × (1 + porcentagens + 10% do pet)
    expect(c.sheet.maxHp / sem.sheet.maxHp).toBeGreaterThan(1.05);
  });
  it('Deviruchi: +5 de crítico (como item) e +10% de dano crítico', () => {
    const c = evaluate(base('Deviruchi_Pet'));
    near((c.fight.sheet.gear.crit as number) - (sem.fight.sheet.gear.crit as number), 5);
    near((c.fight.sheet.gear.crit_dmg as number) - (sem.fight.sheet.gear.crit_dmg as number), 0.1);
    near(c.sheet.crit - sem.sheet.crit, 5);
  });
  it('Smokey de Natal: +5 de SOR (crítico da ficha: 0,34 por ponto), +5% de potência de buff e de velocidade de ataque', () => {
    const c = evaluate(base('Xmas_Smokey_Pet'));
    near(c.sheet.crit - sem.sheet.crit, 5 * 0.34);
    near(c.extra.potency - sem.extra.potency, 0.05);
    // herói lento (fora do piso de 120 ms do jogo): o intervalo cai com os +5% de velocidade de ataque
    const lento = (pet?: string) => { const b = base(pet); b.stats = { ...b.stats!, agi: 1, dex: 1 }; return evaluate(b).sheet.interval; };
    expect(lento('Xmas_Smokey_Pet')).toBeLessThan(lento());
  });
  it('Deviling: +10% de maestria em todos os arquétipos', () => {
    const c = evaluate(base('Deviling_Pet'));
    const soma = (e: typeof sem) => e.arch.reduce((a, r) => a + r.valor, 0);
    expect(soma(c)).toBeGreaterThan(soma(sem));
  });
  it('Súcubo: +15% de velocidade de movimento (ficha), sem mudar o combate', () => {
    const c = evaluate(base('Succubus_Pet'));
    near(c.sheet.speed / sem.sheet.speed, 1.15);
    expect(c.fight.dps).toBe(sem.fight.dps);
  });
  it('pets só de grupo ou economia não mudam o combate', () => {
    for (const p of ['Incubus_Pet', 'Jakk_Pet', 'Angeling_Pet', 'Bapho_Jr_Pet']) {
      const c = evaluate(base(p));
      expect(c.fight.dps).toBe(sem.fight.dps);
      expect(c.sheet.maxHp).toBe(sem.sheet.maxHp);
    }
  });
});

describe('pets: builds, links, importação e gerador', () => {
  it('o pet viaja no link/JSON e um pet que não existe mais vira aviso (nunca outro pet)', () => {
    const r = unpackBuild(packBuild(base('Deviruchi_Pet')))!;
    expect(r.build.pet).toBe('Deviruchi_Pet');
    expect(toHero(r.build).pet).toBe('Deviruchi_Pet');
    const x = unpackBuild({ ...packBuild(base()), pt: 'Pet_Removido' })!;
    expect(x.build.pet).toBeUndefined();
    expect(x.perdidos).toContain('pet Pet_Removido');
  });
  it('gerador: escolhe o pet que mais rende para o objetivo; pet travado é mantido', async () => {
    const opts = { chave: RK, gender: 'm' as const, objective: 'dps' as const, allowMythicEquip: false, allowMythicCards: false, maxRefine: 10, maxAwaken: 0, depth: 1 as const, fresh: true };
    const r = await generate(opts);
    const combate = ['Deviruchi_Pet', 'Xmas_Smokey_Pet', 'Garm_Baby_Pet', 'Natal_Iwin_Pet', 'Deviling_Pet', 'Natal_Anjo_Helheim_Pet'];
    expect(combate).toContain(r.build.pet);
    const travado = await generate({ ...opts, base: base('Jakk_Pet'), locks: { pet: true } });
    expect(travado.build.pet).toBe('Jakk_Pet');
  }, 300_000);
});

describe('alcance por habilidade (como no jogo; só exibição)', () => {
  it('regra: aliado/próprio sem limite, mágicas e de longo alcance ≥ 190, Basílica usa o da ficha, o resto o da ficha', () => {
    const sk = gd().skills.skills;
    const magica = sk.find((s) => s.dmg_type === 'MAGIC' && s.target !== 'ally' && s.target !== 'self')!.skill_id;
    expect(skillRange(magica, ALCANCE_CORPO)).toBe(ALCANCE_LONGO);
    expect(skillRange('SW_BASH', ALCANCE_CORPO)).toBe(ALCANCE_CORPO);
    expect(skillRange('SW_BASH', ALCANCE_LONGO)).toBe(ALCANCE_LONGO);
    const longe = (gd().game.conjuntos as Record<string, string[]>).skillRangeLong.find((id) => gd().skillById[id] && gd().skillById[id].dmg_type !== 'MAGIC');
    if (longe) expect(skillRange(longe, ALCANCE_CORPO)).toBe(ALCANCE_LONGO);
    const aliado = sk.find((s) => s.target === 'ally' || s.target === 'self');
    if (aliado) expect(skillRange(aliado.skill_id, ALCANCE_CORPO)).toBe(Infinity);
    expect((gd().game.conjuntos as Record<string, string[]>).skillRangeBase).toEqual(['HP_BASILICA']);
  });
  it('alcance próprio da habilidade (campo alcance) vence a regra geral', () => {
    const s = gd().skillById.SW_BASH;
    s.alcance = 120;
    try { expect(skillRange('SW_BASH', ALCANCE_CORPO)).toBe(120); } finally { delete s.alcance; }
  });
  it('a ficha mostra o alcance da arma/classe e com habilidades; o DPS não muda', () => {
    const e = evaluate(base());
    expect([e.sheet.range, e.sheet.rangeLinha].every((v) => v === ALCANCE_CORPO || v === ALCANCE_LONGO)).toBe(true);
  });
});
