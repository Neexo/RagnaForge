// Valida refino, despertar e bônus de cada item contra os valores exibidos
// pelo simulador oficial (snapshots +0, +10 e +10★10 de tests/fixtures/ragnaidle-itens/).
import { describe, expect, it } from 'vitest';
import { loadData, loadScraped } from './helpers';
import { awakenMult, scaleBonus, weaponRefineBonus, armorRefineBonus } from '../src/engine/calculator';
import { itemBaseFx, itemRefineFx } from '../src/engine/data';
import type { Bonus } from '../src/types/game';

const data = loadData();
const scraped = loadScraped();

function merge(...list: (Bonus | null)[]): Bonus {
  const out: Record<string, any> = {};
  for (const b of list) {
    if (!b) continue;
    for (const [k, v] of Object.entries(b)) {
      if (typeof v === 'number') out[k] = Math.round(((out[k] ?? 0) + v) * 10) / 10;
      else if (v && typeof v === 'object') {
        const o = (out[k] ??= {});
        for (const [s, n] of Object.entries(v)) o[s] = Math.round(((o[s] ?? 0) + n) * 10) / 10;
      }
    }
  }
  return out;
}
const sortDeep = (o: any): any =>
  Array.isArray(o) ? o.map(sortDeep) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortDeep(o[k])])) : o;

describe('itens: refino e despertar batem com o simulador oficial', () => {
  const equipKeys = Object.keys(scraped.equip).filter((a) => data.items.equip[a]);

  it('o pool de itens é o mesmo do simulador', () => {
    expect(Object.keys(data.items.equip).length).toBe(1070);
    // referência capturada no oficial em 30/11/2026 (118 cartas); o build de 03/12/2026 acrescentou só as 2 cartas de Natal
    for (const a of Object.keys(scraped.cards)) expect(data.items.cards[a], a).toBeDefined();
    const novas = Object.keys(data.items.cards).filter((a) => !scraped.cards[a]).sort();
    expect(novas).toEqual(['Natal_Hatii_Card', 'Natal_Ktullanux_Card']);
  });

  it('nomes, raridade, nível e encaixes', () => {
    for (const a of equipKeys) {
      const m = data.items.equip[a];
      const x = scraped.equip[a];
      expect(m.name, a).toBe(x.nome);
      expect(m.rarity, a).toBe(x.raridade);
      expect(m.reqLv, a).toBe(x.reqLv);
      expect(m.slots, a).toBe(x.encaixes);
    }
  });

  it('multiplicador do despertar, bônus de refino e de despertar (todos os itens, 3 cenários)', () => {
    let checked = 0;
    for (const a of equipKeys) {
      const m = data.items.equip[a];
      for (const sc of Object.values<any>(scraped.equip[a].efeitos)) {
        const mult = awakenMult(sc.despertar, m.rarity, a, sc.refino);
        // o site mostra o multiplicador arredondado em 3 casas
        expect(Math.abs(mult - sc.multiplicador), `${a} mult ${mult}`).toBeLessThanOrEqual(0.0006);
        const b = sc.basico;
        if (!b) continue;
        const isWeaponStat = b.alvo !== 'DEF';
        const ref = isWeaponStat ? weaponRefineBonus(m, sc.refino) : armorRefineBonus(m, sc.refino);
        expect(ref, `${a} refino +${sc.refino}`).toBe(b.bonusRefino);
        const base = isWeaponStat ? (m.atk || 0) + (m.matk || 0) : m.def || 0;
        expect(Math.round((base + ref) * mult) - (base + ref), `${a} despertar`).toBe(b.bonusDespertar);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2500);
  });

  it('atributos efetivos (base + trilha de refino, escalados pelo despertar)', () => {
    let checked = 0;
    const fails: string[] = [];
    for (const a of equipKeys) {
      const m = data.items.equip[a];
      for (const [label, sc] of Object.entries<any>(scraped.equip[a].efeitos)) {
        const mult = awakenMult(sc.despertar, m.rarity, a, sc.refino);
        const calc = (ramo: string | null) => merge(scaleBonus(itemBaseFx(a, ramo), mult), scaleBonus(itemRefineFx(a, sc.refino, ramo), mult));
        const exp = sc.atributos ?? {};
        const got = exp.taijutsu || exp.ninjutsu ? { taijutsu: calc('TAI'), ninjutsu: calc('NIN') } : calc(null);
        const want = exp.taijutsu || exp.ninjutsu ? exp : merge(exp);
        if (JSON.stringify(sortDeep(got)) !== JSON.stringify(sortDeep(want))) {
          fails.push(`${a} ${label}: esperado ${JSON.stringify(exp)} obtido ${JSON.stringify(got)}`);
        }
        checked++;
      }
    }
    expect(fails.slice(0, 10)).toEqual([]);
    expect(checked).toBeGreaterThan(3000);
  });

  it('efeitos das cartas', () => {
    for (const [a, c] of Object.entries<any>(scraped.cards)) {
      expect(sortDeep(data.items.cards[a].fx ?? {}), a).toEqual(sortDeep(c.efeitos['+0'].atributos ?? {}));
    }
  });
});
