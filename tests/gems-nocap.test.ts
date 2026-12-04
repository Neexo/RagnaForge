// Otimizador de gemas depois do build de 03/12/2026 (sem teto da soma por status e por família):
// - não restringe mais a seleção pelos tetos antigos (valores no máximo da faixa, status útil repetido além de
//   uma linha Mítica, nenhuma linha "flexível" por excesso);
// - aproveita a acumulação: na regra nova, o resultado é pelo menos tão bom quanto as gemas escolhidas sob a regra
//   antiga (avaliadas nas condições novas), e melhor quando acumular rende.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadData, useLegacyGemCap } from './helpers';
import { generate, measure, objectiveTargets, score, secondaryScore, type GenOptions, type Objective } from '../src/engine/optimizer';
import { lexGt, optimizeHeroGems, type Pair } from '../src/engine/gemOpt';
import { gemCapBreak, gemScale, gemStatus } from '../src/engine/gems';
import { gd } from '../src/engine/data';
import { toHero, type BuildState } from '../src/engine/build';
import type { GemRarity } from '../src/types/game';

loadData();
const opts = (chave: string, objective: Objective): GenOptions => ({ chave, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1 });
const evaluator = (o: GenOptions, b: BuildState) => {
  const tg = objectiveTargets(o, toHero(b).baseLevel);
  return (x: BuildState): Pair => { const m = measure(x, o, tg); return [score(m, o), secondaryScore(m)]; };
};
/** soma por status das linhas da build */
const sums = (b: BuildState) => {
  const m = new Map<string, number>();
  for (const p of Object.values(b.eq)) for (const g of p?.gemas ?? []) for (const l of g.l) m.set(l.s, (m.get(l.s) ?? 0) + l.v);
  return m;
};
/** mesma build com as gemas de `src` (peças iguais) */
const withGemsOf = (b: BuildState, src: BuildState): BuildState => ({ ...b, eq: Object.fromEntries(Object.entries(b.eq).map(([s, p]) => [s, p && { ...p, gemas: src.eq[s as keyof BuildState['eq']]?.gemas }])) });

const CASES: [string, Objective, GemRarity][] = [['Mage|A|third', 'dps', 'mythic'], ['Swordman|A|third', 'dps', 'mythic'], ['Acolyte|A|third', 'cura', 'legendary']];
const base: Record<string, { o: GenOptions; b: BuildState }> = {};
beforeAll(async () => {
  for (const [chave, obj] of CASES) { const o = opts(chave, obj); base[chave] = { o, b: (await generate(o)).build }; }
}, 600000);

describe('otimizador de gemas sem os tetos antigos', () => {
  it('os dados atuais não têm teto da soma nem famílias', () => {
    expect(gd().gems.somaLinhas).toBeNull();
    expect(gd().gems.familias).toEqual([]);
  });

  for (const [chave, obj, R] of CASES) {
    it(`${chave} · ${obj} · ${R}: valores no máximo da faixa, nenhum fator de redução, acumula status útil`, () => {
      const { o, b } = base[chave];
      const res = optimizeHeroGems({ build: b, rarity: R, evalBoth: evaluator(o, b) });
      expect(gemScale(toHero(res.build))).toBeNull();
      for (const p of Object.values(res.build.eq)) for (const g of p?.gemas ?? []) for (const l of g.l) {
        // o valor ideal é sempre o máximo da faixa da raridade (antes podia parar no teto da soma)
        expect(l.v, `${l.s}`).toBe(gemStatus(l.s)!.faixa[g.r]![1]);
      }
    });

    it(`${chave} · ${obj} · ${R}: na regra nova o resultado é ≥ o das gemas escolhidas sob a regra antiga`, () => {
      const { o, b } = base[chave];
      const ev = evaluator(o, b);
      const now = optimizeHeroGems({ build: b, rarity: R, evalBoth: ev }).build;
      const restore = useLegacyGemCap();
      let legacy: BuildState;
      try { legacy = optimizeHeroGems({ build: b, rarity: R, evalBoth: evaluator(o, b) }).build; } finally { restore(); }
      // as gemas antigas avaliadas nas condições NOVAS (sem teto): a escolha nova não perde
      const vNow = ev(now), vOld = ev(withGemsOf(b, legacy));
      expect(lexGt(vOld, vNow)).toBe(false);
    });
  }

  it('acumulação: o que rende de um status passa de 1 linha Mítica na regra nova, e nunca passava na antiga', () => {
    let novo = 0, antigo = 0;
    for (const [chave, , R] of CASES) {
      const { o, b } = base[chave];
      const now = optimizeHeroGems({ build: b, rarity: R, evalBoth: evaluator(o, b) }).build;
      const over = (m: Map<string, number>) => [...m].filter(([s, v]) => !gemCapBreak(s) && v > gemStatus(s)!.faixa.mythic![1] + 1e-9).length;
      novo += over(sums(now));
      // regra antiga: a soma BRUTA podia passar (linhas flexíveis completavam a gema), mas o que RENDIA (soma × fator
      // do teto) nunca passava de 1 linha Mítica
      const restore = useLegacyGemCap();
      try {
        const legacy = optimizeHeroGems({ build: b, rarity: R, evalBoth: evaluator(o, b) }).build;
        const f = gemScale(toHero(legacy)) ?? {};
        antigo += over(new Map([...sums(legacy)].map(([s, v]) => [s, v * (f[s] ?? 1)])));
      } finally { restore(); }
    }
    expect(novo).toBeGreaterThan(0);
    expect(antigo).toBe(0);
  });

  it('gerador completo com gemas Míticas: sem fator de redução e com acumulação', async () => {
    const r = await generate({ ...opts('Mage|A|third', 'dps'), gemMax: 'mythic' });
    expect(gemScale(toHero(r.build))).toBeNull();
    const over = [...sums(r.build)].filter(([s, v]) => !gemCapBreak(s) && v > gemStatus(s)!.faixa.mythic![1] + 1e-9);
    expect(over.length).toBeGreaterThan(0);
  }, 300000);
});
