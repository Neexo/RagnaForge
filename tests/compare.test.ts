// Comparação de equipamentos/cartas, alternativas por slot e diferenças entre builds.
// Usa builds reais do simulador oficial (fixtures) como ponto de partida.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import type { BuildState } from '../src/engine/build';
import {
  alternatives, cardAlternatives, deltaOf, diff, formatDelta, METRICS, relative, snapshot, swapCard, swapPiece,
} from '../src/engine/compare';
import { measure, score } from '../src/engine/optimizer';
import { cardFits, isTwoHanded, traitOptions, canEquip } from '../src/engine/rules';
import { evaluate } from '../src/engine/build';
import type { EquipSlot } from '../src/types/game';

const data = loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;

describe('deltas', () => {
  const rate = METRICS.find((m) => m.kind === 'rate')!;
  const num = METRICS.find((m) => m.k === 'dps')!;
  it('taxas em pontos percentuais e o resto em %', () => {
    expect(formatDelta(deltaOf(rate, 0.2, 0.25))).toBe('+5,0 p.p.');
    expect(formatDelta(deltaOf(num, 100, 112.8))).toBe('+12,8%');
    expect(formatDelta(deltaOf(num, 100, 96.8))).toBe('-3,2%');
    expect(formatDelta(deltaOf(num, 100, 100))).toBe('sem alteração');
  });
  it('menor é melhor inverte o sinal (cor) mas não o número', () => {
    const d = deltaOf({ ...num, lowerBetter: true }, 100, 90);
    expect(d.sign).toBe(1);
    expect(d.d).toBeCloseTo(-0.1);
  });
  it('build igual: nenhum indicador muda', async () => {
    const b = await load('Acolyte|A|third');
    const s = snapshot(b, { objective: 'suporte' });
    expect(diff(s, s).every((d) => d.sign === 0)).toBe(true);
  });
});

describe('troca simulada de peça', () => {
  it('mantém refino, despertar e cartas compatíveis; não altera a build original', async () => {
    const b = await load('Swordman|A|third');
    const before = JSON.stringify(b);
    const slot = (Object.keys(b.eq) as EquipSlot[]).find((s) => (b.eq[s]?.cards.length ?? 0) > 0 && (b.eq[s]?.refino ?? 0) > 0)!;
    expect(slot).toBeTruthy();
    const cur = b.eq[slot]!;
    const hero = evaluate(b).hero;
    const other = Object.entries(data.items.equip).find(([a, it]) => a !== cur.aegis && it.builderSlots.includes(slot) && canEquip(hero, a).ok && it.slots >= cur.cards.length && cur.cards.every((c) => cardFits(c, a)));
    expect(other).toBeTruthy();
    const r = swapPiece(b, slot, other![0]);
    expect(r.piece.refino).toBe(cur.refino);
    expect(r.piece.estrelas).toBe(cur.estrelas);
    expect(r.piece.cards).toEqual(cur.cards);
    expect(JSON.stringify(b)).toBe(before);
  });

  it('respeita os limites da forja (refino e despertar máximos)', async () => {
    const b = await load('Mage|A|third');
    const slot = (Object.keys(b.eq) as EquipSlot[]).find((s) => (b.eq[s]?.refino ?? 0) > 5 && (b.eq[s]?.estrelas ?? 0) > 3)!;
    const r = swapPiece(b, slot, b.eq[slot]!.aegis, { maxRefine: 5, maxAwaken: 3 });
    expect(r.piece.refino).toBe(5);
    expect(r.piece.estrelas).toBe(3);
    expect(r.notes.join(' ')).toMatch(/Refino limitado/);
  });

  it('peça com menos encaixes: cartas que sobram saem e isso é avisado', async () => {
    const b = await load('Swordman|A|third');
    const hero = evaluate(b).hero;
    const slot = (Object.keys(b.eq) as EquipSlot[]).find((s) => (b.eq[s]?.cards.length ?? 0) > 0)!;
    const zero = Object.entries(data.items.equip).find(([a, it]) => it.builderSlots.includes(slot) && it.slots === 0 && canEquip(hero, a).ok);
    expect(zero).toBeTruthy();
    const r = swapPiece(b, slot, zero![0]);
    expect(r.piece.cards).toEqual([]);
    expect(r.notes.some((n) => /não cabem|Menos encaixes/.test(n))).toBe(true);
  });

  it('marcos sem equivalente na peça nova são avisados', async () => {
    for (const fb of fixture.builds) {
      const b = (await decodeHash(fb.hash))!.build;
      const hero = evaluate(b).hero;
      for (const s of Object.keys(b.eq) as EquipSlot[]) {
        const p = b.eq[s]!;
        const mk = (p.marcos ?? []).filter(Boolean);
        if (!mk.length) continue;
        const alt = Object.keys(data.items.equip).find((a) => a !== p.aegis && data.items.equip[a].builderSlots.includes(s) && canEquip(hero, a).ok && mk.some((m) => !traitOptions(a).includes(m)));
        if (!alt) continue;
        const r = swapPiece(b, s, alt);
        expect(r.notes.some((n) => /Marco/.test(n))).toBe(true);
        return;
      }
    }
  });

  it('arma de duas mãos tira a mão esquerda', async () => {
    const b = await load('Swordman|A|third');
    const hero = evaluate(b).hero;
    const two = Object.keys(data.items.equip).find((a) => data.items.equip[a].builderSlots.includes('rightHand') && isTwoHanded(a) && canEquip(hero, a).ok);
    if (!two) return; // classe sem arma de duas mãos
    const withShield: BuildState = { ...b, eq: { ...b.eq, leftHand: b.eq.leftHand ?? undefined } };
    const r = swapPiece(withShield, 'rightHand', two);
    expect(r.build.eq.leftHand).toBeUndefined();
  });
});

describe('alternativas por slot', () => {
  it('ordenadas pela nota do objetivo; desempenho relativo = e^(Δnota); referência = peça atual', async () => {
    const b = await load('Acolyte|A|third');
    const c = { objective: 'suporte' as const };
    const r = alternatives(b, 'rightHand', c);
    expect(r.list.length).toBeGreaterThan(3);
    for (let i = 1; i < r.list.length; i++) expect(r.list[i - 1].score).toBeGreaterThanOrEqual(r.list[i].score);
    const top = r.list[0];
    expect(top.rel).toBeCloseTo(relative(r.current, score(measure(top.build, { ...c, alvo: b.alvo }), c)), 10);
    expect(r.list.some((x) => x.aegis === b.eq.rightHand?.aegis)).toBe(false);
  });

  it('o objetivo muda a ordem (suporte não é classificado só pelo DPS)', async () => {
    const b = await load('Acolyte|A|third');
    const dps = alternatives(b, 'rightHand', { objective: 'dps' }).list.map((x) => x.aegis);
    const sup = alternatives(b, 'rightHand', { objective: 'suporte' }).list.map((x) => x.aegis);
    expect(dps.slice(0, 5)).not.toEqual(sup.slice(0, 5));
  });

  it('para DPS máximo, o desempenho relativo acompanha o DPS (velocidade pesa pouco)', async () => {
    const b = await load('Mage|A|third');
    const c = { objective: 'dps' as const };
    const r = alternatives(b, 'rightHand', c);
    const base = measure(b, { ...c, alvo: b.alvo });
    for (const x of r.list.slice(0, 3)) {
      const m = measure(x.build, { ...c, alvo: b.alvo });
      expect(x.rel).toBeCloseTo(m.dps / base.dps, 6);
    }
  });

  it('raridade: o limite da GERAÇÃO não filtra as alternativas; o filtro próprio da consulta sim', async () => {
    const b = await load('Swordman|A|third');
    const c = { objective: 'dps' as const };
    const slots = (Object.keys(b.eq) as EquipSlot[]);
    const both = slots.find((s) => { const l = alternatives(b, s, { ...c, eqMax: 'legendary' }).list; return l.some((x) => x.rarity === 'mythic') && l.some((x) => x.rarity !== 'mythic'); });
    expect(both).toBeDefined();
    const noMyth = alternatives(b, both!, { ...c, altRarity: 'upToLegendary' });
    expect(noMyth.list.length).toBeGreaterThan(0);
    expect(noMyth.list.every((x) => x.rarity !== 'mythic')).toBe(true);
    const myth = alternatives(b, both!, { ...c, altRarity: 'mythic' });
    expect(myth.list.length).toBeGreaterThan(0);
    expect(myth.list.every((x) => x.rarity === 'mythic')).toBe(true);
  });

  it('cartas: mesma lógica, respeitando o limite de raridade', async () => {
    const b = await load('Swordman|A|third');
    const slot = (Object.keys(b.eq) as EquipSlot[]).find((s) => (data.items.equip[b.eq[s]!.aegis]?.slots ?? 0) > 0)!;
    const r = cardAlternatives(b, slot, 0, { objective: 'dps', cardMax: 'epic' });
    expect(r.list.length).toBeGreaterThan(0);
    expect(r.list.every((x) => !['legendary', 'mythic'].includes(data.items.cards[x.card].rarity))).toBe(true);
    for (let i = 1; i < r.list.length; i++) expect(r.list[i - 1].score).toBeGreaterThanOrEqual(r.list[i].score);
    const nb = swapCard(b, slot, 0, r.list[0].card);
    expect(nb.eq[slot]!.cards).toContain(r.list[0].card);
  });
});
