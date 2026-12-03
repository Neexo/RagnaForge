// Analisar build com gemas: problemas, desperdício (teto da soma), linhas sem efeito, aumento de teto
// não aproveitado, casa livre (com ganho confirmado pela simulação) e o teto mostrado com a parte das gemas.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData, useLegacyGemCap } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate, type BuildState } from '../src/engine/build';
import { capWaste, diagnose } from '../src/engine/diagnose';
import type { CompareCtx } from '../src/engine/compare';

loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const ctx = (gemMax: CompareCtx['gemMax']): CompareCtx => ({ objective: 'dps', maxRefine: 20, maxAwaken: 10, eqMax: 'mythic', cardMax: 'mythic', gemMax });

describe('Analisar build com gemas', () => {
  it('gema impossível, teto da soma (regra até 30/11/2026), linha sem efeito e casa livre', async () => {
    const restore = useLegacyGemCap();
    try {
    const b0 = await load('Mage|A|third');
    const b: BuildState = {
      ...b0,
      eq: {
        ...b0.eq,
        acc1: { ...b0.eq.acc1!, gemas: [{ r: 'mythic', l: [{ s: 'matk_pct', v: 12 }, { s: 'cura_causada', v: 12 }] }, { r: 'mythic', l: [{ s: 'matk_pct', v: 12 }] }] },
        acc2: { ...b0.eq.acc2!, gemas: [{ r: 'mythic', l: [{ s: 'def_pierce', v: 7 }] }] }, // perfuração não nasce em acessório
      },
    };
    const d = (await diagnose(b, ctx('mythic')))!;
    const t = (re: RegExp) => d.find((x) => re.test(x.title));
    expect(t(/gema 1 impossível/)?.level).toBe('problema');
    expect(t(/Gemas acima do teto da soma/)?.what).toMatch(/MATK: soma 24, rende 12/);
    expect(t(/sem efeito no combate/)?.what).toMatch(/Cura causada/);
    // a casa livre só vira oportunidade com ganho confirmado pela simulação (e com correção aplicável)
    for (const x of d.filter((y) => /casa de gema livre/.test(y.title))) {
      expect(x.gain!).toBeGreaterThanOrEqual(1.01);
      expect(x.fix).toBeTruthy();
    }
    expect(d.some((x) => /casa de gema livre/.test(x.title))).toBe(true);
    } finally { restore(); }
  }, 300000);

  it('build de 03/12/2026 (sem teto da soma): a mesma build não aponta excedente de gema', async () => {
    const b0 = await load('Mage|A|third');
    const b: BuildState = { ...b0, eq: { ...b0.eq, acc1: { ...b0.eq.acc1!, gemas: [{ r: 'mythic', l: [{ s: 'matk_pct', v: 12 }] }, { r: 'mythic', l: [{ s: 'matk_pct', v: 12 }] }] } } };
    const d = (await diagnose(b, ctx('mythic')))!;
    expect(d.some((x) => /acima do teto da soma/.test(x.title))).toBe(false);
  }, 300000);

  it('"Sem gemas" na forja: casa livre não vira oportunidade', async () => {
    const b = await load('Mage|A|third');
    const d = (await diagnose(b, ctx('none')))!;
    expect(d.some((x) => /gema/i.test(x.title))).toBe(false);
  }, 300000);

  it('teto de recarga com gemas aparece como "do jogo + das gemas" e o aumento não aproveitado é apontado', async () => {
    const wl = await load('Mage|A|third');
    const over: BuildState = { ...wl, eq: { ...wl.eq, acc1: { ...wl.eq.acc1!, gemas: [{ r: 'mythic', l: [{ s: 'cdr', v: 4 }] }] } } };
    const cdr = capWaste(over).find((x) => /Redução de recarga acima do teto/.test(x.title))!;
    expect(cdr.what).toMatch(/teto 63,0% \(60,0% do jogo \+ 3,0 p\.p\. das gemas\)/);
    expect(cdr.what).toMatch(/Gema 1 \(Acessório 1\)/);
    // crítico: Warlock no fixture tem crítico bruto abaixo do teto? se sim, a linha de crítico não aproveita o teto extra
    const ev = evaluate(wl).fight.sheet.raw!;
    if (ev.crit < 0.95) {
      const c: BuildState = { ...wl, eq: { ...wl.eq, acc1: { ...wl.eq.acc1!, gemas: [{ r: 'mythic', l: [{ s: 'crit', v: 4 }] }] } } };
      const d = (await diagnose(c, ctx('mythic')))!;
      expect(d.find((x) => /Aumento de teto das gemas não aproveitado/.test(x.title))?.what).toMatch(/crítico/);
    }
  }, 300000);
});
