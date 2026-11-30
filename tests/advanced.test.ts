// Prioridade de aprimoramento, comparação de habilidades (pontos reais), ordem das Core,
// diagnóstico da build e métricas de eficiência. Builds reais do simulador oficial.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { classOf, toHero, type BuildState } from '../src/engine/build';
import { upgradeOptions, nextAwakenMark } from '../src/engine/upgrades';
import { deltaOf, formatDelta, METRICS, skillAlternatives, swapSkill, snapshot } from '../src/engine/compare';
import { coreOrders } from '../src/engine/optimizer';
import { diagnose } from '../src/engine/diagnose';
import { equipped, skillTotalCost, skillTree, totalSkillPoints } from '../src/engine/rules';
import type { EquipSlot } from '../src/types/game';

const data = loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const C = { objective: 'dps' as const, speedPriority: 1 as const };
const cost = (b: BuildState) => Object.entries(b.skillLv).reduce((t, [id, l]) => t + skillTotalCost(id, l), 0);
const prereqsOk = (b: BuildState) => {
  const tree = new Map(skillTree(toHero(b)).map((n) => [n.id, n]));
  return Object.entries(b.skillLv).every(([id, lv]) => !lv || (tree.get(id)?.requires ?? []).every(([r, l]) => (b.skillLv[r] ?? 0) >= l));
};

describe('prioridade de aprimoramento', () => {
  it('lista refino/despertar dentro dos limites do jogo, ordenada pela eficiência, mexendo só na peça', async () => {
    const b = await load('Swordman|A|third');
    // tira alguns níveis para haver o que aprimorar
    const low: BuildState = { ...b, eq: Object.fromEntries(Object.entries(b.eq).map(([s, p]) => [s, { ...p!, refino: 12, estrelas: 5, marcos: undefined }])) };
    const opts = upgradeOptions(low, C);
    expect(opts.length).toBeGreaterThan(10);
    for (let i = 1; i < opts.length; i++) expect(opts[i - 1].rel).toBeGreaterThanOrEqual(opts[i].rel);
    for (const o of opts) {
      expect(o.to).toBeLessThanOrEqual(o.kind === 'refino' ? data.game.refine.max : data.game.awaken.max);
      expect(o.to).toBeGreaterThan(o.from);
      for (const s of Object.keys(low.eq) as EquipSlot[]) if (s !== o.slot) expect(o.build.eq[s]).toEqual(low.eq[s]);
    }
    // ★5 → ★6 cruza o marco: o traço é escolhido e aparece como efeito novo
    expect(nextAwakenMark(5)).toBe(6);
    const star = opts.find((o) => o.kind === 'despertar' && o.to === 6)!;
    expect(star.unlocks.some((u) => /Marco ★6/.test(u))).toBe(true);
    expect(star.build.eq[star.slot]!.marcos?.[1]).toBeTruthy();
    // "até o marco/máximo" existe para refino (+12 → +20)
    expect(opts.some((o) => o.kind === 'refino' && o.reach !== 'imediato' && o.to === 20)).toBe(true);
  });

  it('simulação acumulada: depois de aplicar a melhor, a lista é recalculada sobre a nova build', async () => {
    const b = await load('Mage|A|third');
    const low: BuildState = { ...b, eq: Object.fromEntries(Object.entries(b.eq).map(([s, p]) => [s, { ...p!, refino: 10 }])) };
    const first = upgradeOptions(low, C)[0];
    const second = upgradeOptions(first.build, C);
    expect(second.find((o) => o.key === first.key)).toBeUndefined();
    expect(snapshot(first.build, C).score).toBeGreaterThanOrEqual(snapshot(low, C).score);
  });
});

describe('habilidades com os pontos reais', () => {
  it('trocar uma Support respeita orçamento e pré-requisitos, e libera os pontos da que sai', async () => {
    const b = await load('Acolyte|A|third');
    const hero = toHero(b);
    const sup = equipped(hero, 'support');
    const tree = skillTree(hero).filter((n) => n.slot === 'ENGINE' && !sup.includes(n.id));
    const budget = totalSkillPoints(classOf(b).fase);
    for (const n of tree.slice(0, 6)) {
      const r = swapSkill(b, 'support', 0, n.id);
      if (!r.feasible) continue;
      expect(cost(r.build)).toBeLessThanOrEqual(budget);
      expect(prereqsOk(r.build)).toBe(true);
      expect(equipped(toHero(r.build), 'support')[0]).toBe(n.id);
      expect(r.level).toBeGreaterThanOrEqual(1);
    }
  });

  it('trocar com uma já equipada só troca as posições', async () => {
    const b = await load('Swordman|A|third');
    const cores = equipped(toHero(b), 'core');
    const r = swapSkill(b, 'core', 0, cores[1]);
    expect(equipped(toHero(r.build), 'core').slice(0, 2)).toEqual([cores[1], cores[0]]);
    expect(r.build.skillLv).toEqual(b.skillLv);
  });

  it('alternativas: as que cabem nos pontos vêm primeiro, ordenadas pela eficiência', async () => {
    const b = await load('Mage|A|third');
    const { list } = skillAlternatives(b, 'core', 1, C);
    const feas = list.filter((x) => x.feasible);
    for (let i = 1; i < feas.length; i++) expect(feas[i - 1].score).toBeGreaterThanOrEqual(feas[i].score);
    expect(list.findIndex((x) => !x.feasible)).toSatisfy((i: number) => i === -1 || i >= feas.length);
  });

  it('ordem das Core: 6 ordens para 3 Core, a melhor nunca é pior que a atual', async () => {
    const b = await load('Swordman|A|third');
    const cores = equipped(toHero(b), 'core');
    const list = coreOrders({ ...b, lo: { ...b.lo, cores } }, { ...C, alvo: b.alvo });
    expect(list.length).toBe(6);
    const cur = list.find((x) => x.cores.join() === cores.join())!;
    expect(list[0].s).toBeGreaterThanOrEqual(cur.s);
  });
});

describe('analisar build', () => {
  it('aponta problemas reais numa build inválida e oferece correções válidas', async () => {
    const b = await load('Swordman|A|third');
    const slot = (Object.keys(b.eq) as EquipSlot[]).find((s) => (b.eq[s]?.cards.length ?? 0) > 0)!;
    const wrongCard = Object.keys(data.items.cards).find((c) => !b.eq[slot]!.cards.includes(c) && data.items.cards[c].cardSlot !== data.items.cards[b.eq[slot]!.cards[0]].cardSlot)!;
    const bad: BuildState = { ...b, eq: { ...b.eq, [slot]: { ...b.eq[slot]!, refino: 25, cards: [wrongCard] } } };
    const r = (await diagnose(bad, C))!;
    const probs = r.filter((d) => d.level === 'problema').map((d) => d.title).join(' | ');
    expect(probs).toMatch(/carta em lugar errado/);
    expect(probs).toMatch(/refino\/despertar fora do limite/);
    const fixRef = r.find((d) => /fora do limite/.test(d.title))!.fix!.build;
    expect(fixRef.eq[slot]!.refino).toBe(data.game.refine.max);
  });

  it('build válida do oficial: sem incompatibilidades, com pontos positivos; elemento travado não recebe correção', async () => {
    const b = await load('Mage|A|third');
    const r = (await diagnose(b, C, { locks: { slots: Object.keys(b.eq) as EquipSlot[], cards: Object.keys(b.eq) as EquipSlot[] } }))!;
    expect(r.some((d) => d.level === 'positivo')).toBe(true);
    expect(r.filter((d) => d.level === 'problema' && /não pode ser usado|carta em lugar/.test(d.title))).toEqual([]);
    expect(r.some((d) => /alternativa melhor|encaixe de carta livre|carta pouco eficiente/.test(d.title))).toBe(false);
    for (const d of r) if (d.fix) expect(d.fix.build).toBeTruthy();
  });

  it('pontos de habilidade além do jogo aparecem como problema', async () => {
    const b = await load('Acolyte|A|third');
    const tree = skillTree(toHero(b));
    const maxed: BuildState = { ...b, skillLv: Object.fromEntries(tree.map((n) => [n.id, n.maxLv])) };
    const r = (await diagnose(maxed, C))!;
    expect(r.some((d) => d.level === 'problema' && /Pontos de habilidade além do jogo/.test(d.title))).toBe(true);
  });
});

describe('métricas de eficiência', () => {
  it('base zero usa diferença absoluta (não % infinita)', () => {
    const heal = METRICS.find((m) => m.k === 'heal')!;
    const d = deltaOf(heal, 0, 5000);
    expect(d.abs).toBe(true);
    expect(formatDelta(d)).toMatch(/^\+5\.?000|^\+5 mil|\+5,0 mil|\+5000/);
    expect(formatDelta(deltaOf(heal, 0, 0))).toBe('sem alteração');
    expect(formatDelta(deltaOf(heal, Number.NaN, 10))).not.toMatch(/NaN|Infinity/);
  });
});
