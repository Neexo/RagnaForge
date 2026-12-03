// Cartas de Natal do build de 03/12/2026 (gamedata-C5ZncH-F.js): dados como no jogo, encaixe, efeito no motor
// (incluindo a autoconjuração ao atacar, pela mesma regra do motor oficial) e escolha pelo gerador.
import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { emptyBuild, evaluate, type BuildState } from '../src/engine/build';
import { generate } from '../src/engine/optimizer';
import { cardAlternatives } from '../src/engine/compare';
import { cardFits } from '../src/engine/rules';

const data = loadData();

describe('cartas de Natal', () => {
  it('dados extraídos do jogo (nome, raridade, encaixe, bônus e autoconjurações)', () => {
    expect(data.items.cards.Natal_Hatii_Card).toMatchObject({
      name: 'Carta Hatii de Inverno', rarity: 'legendary', cardSlot: 'armor', fx: { bossDmg: 10 },
      proc: { autocast: [{ skill: 'MG_COLDBOLT', lv: 5, rate: 50, whenHit: false }, { skill: 'WZ_FROSTNOVA', lv: 3, rate: 100, whenHit: true }] },
    });
    expect(data.items.cards.Natal_Ktullanux_Card).toMatchObject({
      name: 'Carta do Ktullanux Desperto', rarity: 'mythic', cardSlot: 'garment', fx: { bossDmg: 30, atkPct: 15, matkPct: 15, dmgRed: 10 },
      proc: { autocast: [{ skill: 'WZ_STORMGUST', lv: 5, rate: 60, whenHit: false }] },
    });
  });

  it('encaixam só nas posições do jogo (armadura e capa)', () => {
    const armor = Object.keys(data.items.equip).find((a) => data.items.equip[a].builderSlots.includes('armor') && data.items.equip[a].slots > 0)!;
    const garment = Object.keys(data.items.equip).find((a) => data.items.equip[a].builderSlots.includes('garment') && data.items.equip[a].slots > 0)!;
    expect(cardFits('Natal_Hatii_Card', armor)).toBe(true);
    expect(cardFits('Natal_Hatii_Card', garment)).toBe(false);
    expect(cardFits('Natal_Ktullanux_Card', garment)).toBe(true);
    expect(cardFits('Natal_Ktullanux_Card', armor)).toBe(false);
  });

  it('efeito no motor: ATQ%/ATQM%, redução de dano e autoconjuração ao atacar (+5% e +6% de dano, como no motor oficial)', () => {
    const garment = Object.keys(data.items.equip).find((a) => data.items.equip[a].builderSlots.includes('garment') && data.items.equip[a].slots > 0 && !data.items.equip[a].jobs)!;
    const armor = Object.keys(data.items.equip).find((a) => data.items.equip[a].builderSlots.includes('armor') && data.items.equip[a].slots > 0 && !data.items.equip[a].jobs)!;
    const base: BuildState = { ...emptyBuild('Swordman|A|third'), eq: { garment: { aegis: garment, refino: 0, estrelas: 0, cards: [] }, armor: { aegis: armor, refino: 0, estrelas: 0, cards: [] } } };
    const withK: BuildState = { ...base, eq: { ...base.eq, garment: { ...base.eq.garment!, cards: ['Natal_Ktullanux_Card'] } } };
    const withH: BuildState = { ...base, eq: { ...base.eq, armor: { ...base.eq.armor!, cards: ['Natal_Hatii_Card'] } } };
    const e0 = evaluate(base), eK = evaluate(withK), eH = evaluate(withH);
    expect(eK.extra.dmgRed - e0.extra.dmgRed).toBeCloseTo(0.1, 9);
    expect(eK.fight.detail.autocast_mult - e0.fight.detail.autocast_mult).toBeCloseTo(0.06 * (0.4 + 5 * 0.12), 9);
    // só a autoconjuração AO ATACAR rende dano (a de "ao ser atingido" não entra no DPS, como no oficial)
    expect(eH.fight.detail.autocast_mult - e0.fight.detail.autocast_mult).toBeCloseTo(0.05 * (0.4 + 5 * 0.12), 9);
    expect(eK.fight.dps).toBeGreaterThan(e0.fight.dps * 1.1);
  });

  it('o gerador usa a carta mítica quando ela é a melhor para o objetivo; as alternativas de carta a mostram', async () => {
    const r = await generate({ chave: 'Swordman|A|third', gender: 'm', objective: 'dps', allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true, alvo: 'mvp-1832' });
    const g = r.build.eq.garment!;
    const cards = cardAlternatives(r.build, 'garment', 0, { objective: 'dps', cardMax: 'mythic' });
    const all = [g.cards[0], ...cards.list.map((x) => x.card)];
    expect(all).toContain('Natal_Ktullanux_Card');
    // contra um chefe, o +30% de dano em chefe pesa: a carta nova é a escolhida ou está entre as 3 melhores
    expect(g.cards[0] === 'Natal_Ktullanux_Card' || cards.list.slice(0, 3).some((x) => x.card === 'Natal_Ktullanux_Card')).toBe(true);
  }, 300000);
});
