import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { generate, type GenOptions } from '../src/engine/optimizer';
import { evaluate, toHero } from '../src/engine/build';
import { canEquip, cardFits, classList, equipped, skillTotalCost, skillTree, totalSkillPoints } from '../src/engine/rules';
import { decodeHash, encodeHash } from '../src/utils/share';
import type { LoadoutKind } from '../src/types/game';

const data = loadData();
const base: GenOptions = {
  chave: 'Mage|A|third', gender: 'm', objective: 'dps', allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, speedPriority: 1,
};
const KINDS: LoadoutKind[] = ['core', 'support', 'passive'];
const SLOT_OF = { core: 'CORE', support: 'ENGINE', passive: 'SPICE' } as const;

function checkValid(build: Awaited<ReturnType<typeof generate>>['build']) {
  const hero = toHero(build);
  for (const [slot, p] of Object.entries(build.eq)) {
    expect(canEquip(hero, p!.aegis).ok, `${slot} ${p!.aegis}`).toBe(true);
    expect(data.items.equip[p!.aegis].builderSlots).toContain(slot);
    expect(p!.cards.length).toBeLessThanOrEqual(data.items.equip[p!.aegis].slots);
    for (const c of p!.cards) expect(cardFits(c, p!.aegis)).toBe(true);
  }
  const ev = evaluate(build);
  expect(ev.budget.free).toBeGreaterThanOrEqual(0);
  return ev;
}

/** O loadout que a interface mostra é `equipped(hero, tipo)` — o mesmo usado pelo motor. */
function expectFullLoadout(build: Awaited<ReturnType<typeof generate>>['build'], label: string) {
  const hero = toHero(build);
  const fase = classList(build.gender).find((c) => c.chave === build.chave)!.fase;
  const slots = data.classes.loadoutSlots[fase];
  const tree = skillTree(hero);
  for (const k of KINDS) {
    const avail = tree.filter((t) => t.slot === SLOT_OF[k]).length;
    const shown = equipped(hero, k);
    expect(shown.length, `${label}: ${k}`).toBe(Math.min(slots[k], avail));
    // equipada = aprendida (nível ≥ 1) e listada explicitamente no loadout
    for (const id of shown) expect(build.skillLv[id] ?? 0, `${label}: ${id} sem nível`).toBeGreaterThan(0);
    expect(build.lo[k === 'core' ? 'cores' : k === 'support' ? 'supports' : 'passives']?.length ?? 0, `${label}: lo.${k}`).toBe(shown.length);
  }
  // pré-requisitos respeitados
  const tmap = new Map(tree.map((t) => [t.id, t]));
  for (const [id, lv] of Object.entries(build.skillLv)) {
    if (lv <= 0) continue;
    for (const [req, rl] of tmap.get(id)?.requires ?? []) expect(build.skillLv[req] ?? 0, `${label}: ${id} exige ${req} ${rl}`).toBeGreaterThanOrEqual(rl);
  }
  const spent = Object.entries(build.skillLv).reduce((s, [id, lv]) => s + skillTotalCost(id, lv), 0);
  expect(spent, `${label}: pontos de habilidade`).toBeLessThanOrEqual(totalSkillPoints(fase));
}

describe('gerador: loadout sempre completo (Core / Support / Passivas)', () => {
  // 1ª classe tem só 10 pontos de habilidade: era aqui que Support ficava vazio
  const firsts = classList('m').filter((c) => c.fase === 'first');
  for (const c of firsts) {
    it(`${c.nome} (1ª classe), suporte`, async () => {
      const r = await generate({ ...base, chave: c.chave, objective: 'suporte', depth: 1 });
      expect(r.complete).toBe(true);
      expectFullLoadout(r.build, c.nome);
    });
  }
  for (const [chave, objective] of [['Thief|A|third', 'dps'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque'], ['Merchant|B|third', 'suporte']] as const) {
    it(`${chave} — ${objective} (3ª classe: 3/2/3)`, async () => {
      const r = await generate({ ...base, chave, objective, depth: 1 });
      expect(r.complete).toBe(true);
      expectFullLoadout(r.build, chave);
      const ev = checkValid(r.build);
      expect([equipped(ev.hero, 'core').length, equipped(ev.hero, 'support').length, equipped(ev.hero, 'passive').length]).toEqual([3, 2, 3]);
    });
  }
});

describe('gerador: opções e restrições', () => {
  it('sem míticos, refino e despertar limitados', async () => {
    const r = await generate({ ...base, allowMythicEquip: false, allowMythicCards: false, maxRefine: 7, maxAwaken: 3, depth: 1 });
    checkValid(r.build);
    for (const p of Object.values(r.build.eq)) {
      expect(data.items.equip[p!.aegis].rarity).not.toBe('mythic');
      expect(p!.refino).toBeLessThanOrEqual(7);
      expect(p!.estrelas).toBeLessThanOrEqual(3);
      for (const c of p!.cards) expect(data.items.cards[c].rarity).not.toBe('mythic');
    }
  });

  it('sem cartas: nenhuma peça recebe carta', async () => {
    const r = await generate({ ...base, useCards: false, depth: 1 });
    checkValid(r.build);
    for (const p of Object.values(r.build.eq)) expect(p!.cards).toEqual([]);
    expectFullLoadout(r.build, 'sem cartas');
  });

  it('só cartas épicas ou inferiores: nenhuma lendária ou mítica', async () => {
    const r = await generate({ ...base, cardsUpToEpic: true, depth: 1 });
    checkValid(r.build);
    const used = Object.values(r.build.eq).flatMap((p) => p!.cards);
    expect(used.length).toBeGreaterThan(0);
    for (const c of used) expect(['legendary', 'mythic']).not.toContain(data.items.cards[c].rarity);
  });

  it('preserva a habilidade escolhida à mão e completa o resto', async () => {
    const r = await generate({ ...base, chave: 'Swordman|A|third', objective: 'dps', cores: ['RK_DRAGONBREATH'], depth: 1 });
    expectFullLoadout(r.build, 'RK');
    expect(equipped(toHero(r.build), 'core')[0]).toBe('RK_DRAGONBREATH');
  });

  it('cadeados: peça, habilidade e atributo travados permanecem ao gerar de novo', async () => {
    const first = await generate({ ...base, chave: 'Swordman|A|third', objective: 'dps', depth: 1 });
    const weapon = first.build.eq.rightHand!.aegis;
    const core1 = first.build.lo.cores![0];
    const str = first.build.stats!.str;
    const again = await generate({
      ...base, chave: 'Swordman|A|third', objective: 'tanque', depth: 1, base: first.build, fresh: true,
      locks: { slots: ['rightHand'], cards: [], skills: [core1], stats: ['str'], archetype: false },
    });
    expect(again.build.eq.rightHand!.aegis).toBe(weapon);
    expect(equipped(toHero(again.build), 'core')).toContain(core1);
    expect(again.build.stats!.str).toBe(str);
    expectFullLoadout(again.build, 'RK travado');
  });

  it('nível baixo: só equipa o que o nível permite', async () => {
    const r = await generate({ ...base, chave: 'Swordman|A|second', lv: 60, objective: 'dps', depth: 1 });
    const ev = checkValid(r.build);
    expect(ev.hero.baseLevel).toBe(60);
    for (const p of Object.values(r.build.eq)) expect(data.items.equip[p!.aegis].reqLv).toBeLessThanOrEqual(60);
    expectFullLoadout(r.build, 'Knight 60');
  });

  it('prioridade de movimento alta não reduz a velocidade de movimento', async () => {
    const lo = await generate({ ...base, chave: 'Thief|A|third', objective: 'dps', speedPriority: 0, depth: 1 });
    const hi = await generate({ ...base, chave: 'Thief|A|third', objective: 'dps', speedPriority: 2, depth: 1 });
    expect(hi.metrics.speed).toBeGreaterThanOrEqual(lo.metrics.speed);
  });

  it('build gerada continua editável, e o link (formato oficial) preserva tudo', async () => {
    const r = await generate({ ...base, objective: 'tanque', chave: 'Swordman|B|third', depth: 1 });
    const before = evaluate(r.build);
    const edited = { ...r.build, eq: { ...r.build.eq } };
    delete edited.eq.armor;
    expect(evaluate(edited).sheet.def).toBeLessThan(before.sheet.def);
    const back = (await decodeHash(await encodeHash(r.build)))!;
    expect(back.build.lo).toEqual(r.build.lo);
    expect(evaluate(back.build).fight.dps).toBe(before.fight.dps);
  });
});
