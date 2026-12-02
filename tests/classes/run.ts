// Validação do gerador em TODAS as classes (66). Cada classe roda com uma combinação
// diferente de objetivo, raridades, cartas, refino/despertar, nível, skills manuais e
// cadeados. Checa só regras do jogo (não exige que toda classe seja boa em todo objetivo).
import { expect } from 'vitest';
import { loadData } from '../helpers';
import { generate, type GenOptions, type Objective } from '../../src/engine/optimizer';
import { emptyBuild, statBudget, toHero, type BuildState } from '../../src/engine/build';
import {
  canEquip, cardFits, classList, equipped, levelRange, skillTotalCost, skillTree, statCap, totalSkillPoints, traitOptions,
} from '../../src/engine/rules';
import type { EquipSlot, LoadoutKind } from '../../src/types/game';
import { agiImpossibleReason, agiOfBuild } from '../../src/engine/agiRule';

const data = loadData();
const OBJ: Objective[] = ['dps', 'suporte', 'cura', 'tanque'];
const CARD = ['mythic', 'none', 'epic', 'legendary'] as const;
const REF = [20, 7, 0, 15];
const AWK = [10, 3, 0, 6];
const RANK = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
export const ALL = (() => {
  const m = classList('m');
  const f = classList('f');
  // gênero que tem a classe (Bardo/Odalisca etc. existem só em um)
  return [...new Set([...m, ...f].map((c) => c.chave))].map((chave) => ({ chave, gender: (m.some((c) => c.chave === chave) ? 'm' : 'f') as 'm' | 'f' }));
})();

function check(o: GenOptions, b: BuildState, label: string) {
  const hero = toHero(b);
  const entry = classList(o.gender).find((c) => c.chave === o.chave)!;
  const slots = data.classes.loadoutSlots[entry.fase];
  const tree = skillTree(hero);
  const tmap = new Map(tree.map((n) => [n.id, n]));
  // habilidades: orçamento, pré-requisitos, loadout cheio, equipadas aprendidas
  const spent = Object.entries(b.skillLv).reduce((t, [id, l]) => t + skillTotalCost(id, l), 0);
  expect(spent, `${label}: pontos de habilidade`).toBeLessThanOrEqual(totalSkillPoints(entry.fase));
  for (const [id, lv] of Object.entries(b.skillLv)) if (lv) for (const [r, rl] of tmap.get(id)?.requires ?? []) expect(b.skillLv[r] ?? 0, `${label}: ${id} pede ${r}`).toBeGreaterThanOrEqual(rl);
  for (const k of ['core', 'support', 'passive'] as LoadoutKind[]) {
    const avail = tree.filter((t) => t.slot === ({ core: 'CORE', support: 'ENGINE', passive: 'SPICE' } as const)[k]).length;
    const got = equipped(hero, k);
    expect(got.length, `${label}: slots de ${k}`).toBe(Math.min(slots[k], avail));
    for (const id of got) expect(b.skillLv[id] ?? 0, `${label}: ${id} equipada sem nível`).toBeGreaterThanOrEqual(1);
  }
  for (const id of o.cores ?? []) expect(equipped(hero, 'core'), `${label}: Core escolhida à mão`).toContain(id);
  // atributos
  const bud = statBudget(b);
  expect(bud.free, `${label}: pontos de atributo`).toBeGreaterThanOrEqual(0);
  for (const v of Object.values(bud.stats)) expect(v).toBeLessThanOrEqual(statCap());
  // equipamentos, cartas, marcos e limites
  const ms = data.game.awaken.milestones;
  for (const [s, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
    if (!p) continue;
    const it = data.items.equip[p.aegis];
    expect(canEquip(hero, p.aegis).ok, `${label}: ${s} ${p.aegis} equipável`).toBe(true);
    if (!o.allowMythicEquip) expect(it.rarity, `${label}: ${s} sem mítico`).not.toBe('mythic');
    expect(p.refino).toBeLessThanOrEqual(o.maxRefine);
    expect(p.estrelas).toBeLessThanOrEqual(o.maxAwaken);
    expect(p.cards.length).toBeLessThanOrEqual(it.slots);
    if (o.useCards === false) expect(p.cards, `${label}: sem cartas`).toEqual([]);
    for (const c of p.cards) {
      expect(cardFits(c, p.aegis), `${label}: carta ${c} em ${p.aegis}`).toBe(true);
      const r = RANK.indexOf(data.items.cards[c].rarity);
      if (o.cardsUpToEpic) expect(r).toBeLessThanOrEqual(RANK.indexOf('epic'));
      if (!o.allowMythicCards) expect(r).toBeLessThan(RANK.indexOf('mythic'));
    }
    (p.marcos ?? []).forEach((m, i) => {
      if (!m) return;
      expect(p.estrelas, `${label}: marco ★${ms[i]} atingido`).toBeGreaterThanOrEqual(ms[i]);
      expect(traitOptions(p.aegis), `${label}: marco válido`).toContain(m);
    });
  }
}

/** regra global de AGI: cumprida, ou impossibilidade COMPROVADA (pontos do nível/travas), nunca "válida" sem cumprir */
function agiCheck(r: Awaited<ReturnType<typeof generate>>, tag: string) {
  expect(r.agi.valid, `${tag}: AGI válida coerente`).toBe(agiOfBuild(r.build).valid);
  if (r.agi.ok) return;
  expect(agiImpossibleReason(r.build, false, statCap()), `${tag}: AGI válida ${r.agi.valid} < 130 sem impossibilidade comprovada`).not.toBeNull();
  expect(r.complete, `${tag}: build fora da regra não pode sair completa`).toBe(false);
}

export async function runChunk(part: number, parts: number) {
  const list = ALL.filter((_, i) => i % parts === part);
  const report: string[] = [];
  for (const [n, { chave, gender }] of list.entries()) {
    const i = ALL.findIndex((x) => x.chave === chave);
    const entry = classList(gender).find((c) => c.chave === chave)!;
    const [lo, hi] = levelRange(entry.fase);
    const card = CARD[i % 4];
    const o: GenOptions = {
      chave, gender, objective: OBJ[i % 4], lv: i % 3 === 1 ? Math.round((lo + hi) / 2) : undefined,
      allowMythicEquip: i % 2 === 0, allowMythicCards: card === 'mythic', useCards: card !== 'none', cardsUpToEpic: card === 'epic',
      maxRefine: REF[i % 4], maxAwaken: AWK[(i >> 1) % 4], speedPriority: (i % 3) as 0 | 1 | 2, depth: 1, fresh: true,
    } as GenOptions;
    // Core escolhida à mão (a 2ª da árvore) em 1 de cada 3 classes
    if (i % 3 === 2) {
      const cores = skillTree(toHero(emptyBuild(chave, gender))).filter((t) => t.slot === 'CORE');
      if (cores[1]) o.cores = [cores[1].id];
    }
    const t0 = Date.now();
    const r = await generate(o);
    check(o, r.build, `${chave}/${o.objective}`);
    agiCheck(r, `${chave}/${o.objective}`);
    let lockMsg = '';
    // cadeados em 1 de cada 4: arma e FOR travadas, nova geração com outro objetivo
    if (i % 4 === 3 && r.build.eq.rightHand && r.build.stats) {
      const o2: GenOptions = { ...o, objective: OBJ[(i + 1) % 4], base: r.build, locks: { slots: ['rightHand'], stats: ['str'] } };
      const r2 = await generate(o2);
      check(o2, r2.build, `${chave}/travas`);
      agiCheck(r2, `${chave}/travas`);
      expect(r2.build.eq.rightHand?.aegis, `${chave}: arma travada`).toBe(r.build.eq.rightHand.aegis);
      expect(r2.build.stats?.str, `${chave}: FOR travada`).toBe(r.build.stats.str);
      lockMsg = ' · travas ok';
    }
    report.push(`AGI válida ${r.agi.valid}${r.agi.ok ? '' : ' (impossível: ' + r.agiProblem + ')'} · ${chave} ${gender} ${o.objective} lv=${o.lv ?? 'máx'} mítico=${o.allowMythicEquip ? 's' : 'n'} cartas=${card} +${o.maxRefine}★${o.maxAwaken}${o.cores ? ' core-manual' : ''} · ${((Date.now() - t0) / 1000).toFixed(1)}s · ${r.complete ? 'completa' : 'incompleta: ' + r.notes.join(' / ')}${lockMsg}`);
    void n;
  }
  console.log(report.join('\n'));
}
