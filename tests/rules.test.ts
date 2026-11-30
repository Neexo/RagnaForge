import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import {
  canEquip, cardFits, classList, createHero, equipped, findClass, levelRange, statCost, statSteps, totalStatPoints, skillTree, limitFoods,
} from '../src/engine/rules';
import { emptyBuild, toHero, statBudget, evaluate } from '../src/engine/build';
import { computeSheet } from '../src/engine/calculator';

const data = loadData();

describe('classes e níveis', () => {
  it('todas as classes do jogo, nas 5 fases', () => {
    const list = classList('m');
    const lines = Object.keys(data.classes.lines);
    expect(lines.length).toBeGreaterThanOrEqual(9);
    for (const l of lines) expect(list.some((c) => c.line === l && c.fase === 'first')).toBe(true);
    expect(list.filter((c) => c.fase === 'third').length).toBeGreaterThanOrEqual(15);
  });

  it('pontos de atributo seguem as regras de evolução (base 12 + Ta por nível, +52 no renascimento)', () => {
    // valor do simulador oficial para 3ª classe no Nv 175: 3596 (visto na tela)
    expect(totalStatPoints('third', true, 175)).toBe(3596);
    expect(createHero(findClass('Swordman|A|third', 'm')!, 'm').statPoints).toBe(3596);
    expect(totalStatPoints('first', false, 1)).toBe(12);
    expect(totalStatPoints('second', false, 99)).toBe(totalStatPoints('first', false, 99) + 5);
  });

  it('nível respeita a faixa da fase', () => {
    expect(levelRange('third')).toEqual([99, 175]);
    const h = createHero(findClass('Mage|A|third', 'm')!, 'm', 50);
    expect(h.baseLevel).toBe(99);
    const low = toHero({ ...emptyBuild('Mage|first'), lv: 30 });
    expect(low.baseLevel).toBe(30);
  });

  it('custo progressivo de atributo e teto', () => {
    expect(statCost(1)).toBe(2);
    expect(statCost(11)).toBe(3);
    expect(statCost(129)).toBe(14);
    expect(statSteps(129, 1e9).steps).toBe(1); // teto 130
    const b = { ...emptyBuild(), stats: { str: 130, agi: 130, vit: 130, int: 130, dex: 130, luk: 130 } };
    expect(statBudget(b).free).toBeLessThan(0);
  });

  it('AGI aumenta a velocidade de movimento: (60 + AGI×1,5)', () => {
    const b = emptyBuild();
    const a = computeSheet(toHero({ ...b, stats: { str: 9, agi: 6, vit: 8, int: 1, dex: 5, luk: 4 } })).speed;
    const c = computeSheet(toHero({ ...b, stats: { str: 9, agi: 106, vit: 8, int: 1, dex: 5, luk: 4 } })).speed;
    expect(c - a).toBeCloseTo(150, 6);
  });
});

describe('equipamentos e cartas', () => {
  const rk = toHero(emptyBuild('Swordman|A|third'));
  it('item exclusivo de outra classe é recusado', () => {
    expect(canEquip(rk, 'Ep172_Bh_Spear_Cobica').ok).toBe(true); // Lança da Luxúria: só Rune Knight
    const wl = toHero(emptyBuild('Mage|A|third'));
    const v = canEquip(wl, 'Ep172_Bh_Spear_Cobica');
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(/exclusivo/);
  });
  it('nível mínimo é respeitado', () => {
    const low = toHero({ ...emptyBuild('Swordman|first'), lv: 10 });
    const lv150 = Object.entries(data.items.equip).find(([, it]) => it.reqLv >= 150)![0];
    expect(canEquip(low, lv150).reason).toMatch(/nível/);
  });
  it('carta só encaixa na peça certa', () => {
    expect(cardFits('EP18_Demi_Freyja_Card', 'Ep172_Bh_Spear_Cobica')).toBe(true); // carta de arma
    const armor = Object.entries(data.items.equip).find(([, it]) => it.loc === 'Armor')![0];
    expect(cardFits('EP18_Demi_Freyja_Card', armor)).toBe(false);
  });
  it('arma de duas mãos remove o escudo', () => {
    const shield = Object.entries(data.items.equip).find(([a, it]) => it.loc === 'Left_Hand' && canEquip(rk, a).ok)![0];
    const b = emptyBuild('Swordman|A|third');
    b.eq.leftHand = { aegis: shield, refino: 0, estrelas: 0, cards: [] };
    b.eq.rightHand = { aegis: 'Ep172_Bh_Spear_Cobica', refino: 0, estrelas: 0, cards: [] };
    expect(toHero(b).equip.leftHand).toBeUndefined();
  });
});

describe('habilidades', () => {
  it('limites 3 Core / 2 Support / 3 Passivas na 3ª classe', () => {
    const b = emptyBuild('Swordman|A|third');
    for (const t of skillTree(toHero(b))) b.skillLv[t.id] = t.maxLv;
    b.lo = { cores: skillTree(toHero(b)).filter((t) => t.slot === 'CORE').map((t) => t.id) };
    const h = toHero(b);
    expect(equipped(h, 'core').length).toBe(3);
    expect(equipped(h, 'support').length).toBe(2);
    expect(equipped(h, 'passive').length).toBe(3);
  });
  it('limites menores nas outras fases', () => {
    expect(data.classes.loadoutSlots.first).toEqual({ core: 1, support: 1, passive: 0 });
    expect(data.classes.loadoutSlots.second).toEqual({ core: 2, support: 1, passive: 1 });
  });
  it('rotação 100% / 70% / 40%', () => {
    const b = emptyBuild('Swordman|A|third');
    for (const t of skillTree(toHero(b))) b.skillLv[t.id] = t.maxLv;
    expect(evaluate(b).rotation).toEqual(['100%', '70%', '40%']);
  });
  it('comidas: até 3 + 1 conversor', () => {
    const all = Object.keys(data.foods.foods);
    const r = limitFoods(all);
    const conv = r.filter((f) => data.foods.foods[f].grupo === 'conversor');
    expect(conv.length).toBe(1);
    expect(r.filter((f) => !data.foods.foods[f].grupo).length).toBe(data.foods.maxFoods);
  });
});
