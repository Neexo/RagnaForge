// Prioridade de aprimoramento: qual refino/despertar dos equipamentos atuais rende mais
// para o objetivo. Cada opção é simulada na build inteira pelo motor; nada é aplicado sem
// confirmação. Regras do jogo usadas: refino 0..máx. (game.refine.max), despertar 0..máx.
// (game.awaken.max), marcos de despertar em game.awaken.milestones (★3/★6/★9) com os traços
// válidos para o tipo de peça (traitOptions), bônus de refino por nível (item.refine[nível]).
import { gd } from './data';
import type { BuildState } from './build';
import { relative, snapshot, topChanges, type CompareCtx, type Delta, type Snap } from './compare';
import { measure, score } from './optimizer';
import { traitOptions } from './rules';
import { bonusLines } from '../utils/format';
import type { EquipSlot } from '../types/game';

export type UpgradeKind = 'refino' | 'despertar';
export type UpgradeReach = 'imediato' | 'marco' | 'maximo';

export interface UpgradeOption {
  key: string;
  slot: EquipSlot;
  kind: UpgradeKind;
  reach: UpgradeReach;
  from: number;
  to: number;
  build: BuildState;
  snap: Snap;
  /** eficiência para o objetivo depois ÷ antes */
  rel: number;
  /** DPS depois − antes (contra o alvo escolhido) */
  dpsGain: number;
  dpsPct: number;
  gains: Delta[];
  losses: Delta[];
  /** efeitos novos (marco de despertar com o traço escolhido, bônus de refino que muda) */
  unlocks: string[];
}

const refineTrack = (aegis: string) => gd().items.equip[aegis]?.refine ?? [];
/** próximo nível de refino em que o bônus de refino da peça muda (marco de refino), se houver */
export function nextRefineMark(aegis: string, from: number): number | null {
  const t = refineTrack(aegis);
  const max = gd().game.refine.max;
  const sig = (i: number) => JSON.stringify(t[i] ?? null);
  for (let i = from + 1; i <= max; i++) if (sig(i) !== sig(from) && t[i] && Object.keys(t[i]!).length) return i;
  return null;
}
export function nextAwakenMark(from: number): number | null {
  return gd().game.awaken.milestones.find((m) => m > from) ?? null;
}

/** Aplica um nível de refino/despertar; ao passar por um marco de despertar escolhe o melhor traço válido. */
function apply(b: BuildState, slot: EquipSlot, kind: UpgradeKind, to: number, evalScore: (x: BuildState) => number) {
  const x: BuildState = { ...b, eq: { ...b.eq, [slot]: { ...b.eq[slot]! } } };
  const p = x.eq[slot]!;
  const unlocks: string[] = [];
  if (kind === 'refino') {
    const before = refineTrack(p.aegis)[p.refino];
    p.refino = to;
    const after = refineTrack(p.aegis)[to];
    if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null) && after && Object.keys(after).length)
      unlocks.push(`Bônus de refino no +${to}: ${bonusLines(after).join(' · ')}`);
    return { build: x, unlocks };
  }
  const ms = gd().game.awaken.milestones;
  const traits = gd().game.awaken.traits;
  const from = p.estrelas;
  p.estrelas = to;
  const marcos = Array.from({ length: ms.length }, (_, i) => p.marcos?.[i] ?? '');
  const opts = traitOptions(p.aegis);
  ms.forEach((m, i) => {
    if (m <= from || m > to || marcos[i] || !opts.length) return;
    let bestK = opts[0];
    let bestS = -Infinity;
    for (const k of opts) {
      const y: BuildState = { ...x, eq: { ...x.eq, [slot]: { ...p, marcos: marcos.map((v, j) => (j === i ? k : v)) } } };
      const s = evalScore(y);
      if (s > bestS) { bestS = s; bestK = k; }
    }
    marcos[i] = bestK;
    unlocks.push(`Marco ★${m}: ${traits[bestK]?.label ?? bestK}`);
  });
  if (marcos.some(Boolean)) p.marcos = marcos;
  return { build: x, unlocks };
}

/** Todas as opções de aprimoramento da build, ordenadas pela eficiência para o objetivo. */
export function upgradeOptions(b: BuildState, c: CompareCtx, base: Snap = snapshot(b, c)): UpgradeOption[] {
  const it = upgradeSteps(b, c, base);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/**
 * Mesmo cálculo de upgradeOptions, em etapas (uma por opção), para a tela devolver o controle ao
 * navegador entre elas e não travar a interface (medido no Edge: antes, até 301 ms por recálculo).
 */
export async function upgradeOptionsAsync(b: BuildState, c: CompareCtx, base: Snap, cancelled: () => boolean = () => false): Promise<UpgradeOption[] | null> {
  const it = upgradeSteps(b, c, base);
  let t0 = performance.now();
  let r = it.next();
  while (!r.done) {
    if (performance.now() - t0 > 30) {
      await new Promise((res) => setTimeout(res, 0));
      if (cancelled()) return null;
      t0 = performance.now();
    }
    r = it.next();
  }
  return r.value;
}

function* upgradeSteps(b: BuildState, c: CompareCtx, base: Snap): Generator<void, UpgradeOption[], void> {
  const rMax = gd().game.refine.max;
  const aMax = gd().game.awaken.max;
  const cache = new Map<string, Snap>();
  const snapOf = (x: BuildState) => {
    const k = JSON.stringify(x.eq);
    let s = cache.get(k);
    if (!s) cache.set(k, (s = snapshot(x, c)));
    return s;
  };
  // escolher o traço de um marco só precisa da nota do objetivo (measure), não da ficha completa da tela
  const scoreCache = new Map<string, number>();
  const evalScore = (x: BuildState) => {
    const k = JSON.stringify(x.eq);
    let v = scoreCache.get(k);
    if (v === undefined) scoreCache.set(k, (v = score(measure(x, { objective: c.objective, alvo: x.alvo, speedPriority: c.speedPriority }), c)));
    return v;
  };
  const out: UpgradeOption[] = [];
  for (const slot of Object.keys(b.eq) as EquipSlot[]) {
    const p = b.eq[slot];
    if (!p) continue;
    const targets: [UpgradeKind, UpgradeReach, number][] = [];
    if (p.refino < rMax) {
      targets.push(['refino', 'imediato', p.refino + 1]);
      const mark = nextRefineMark(p.aegis, p.refino);
      if (mark && mark > p.refino + 1) targets.push(['refino', 'marco', mark]);
      if (rMax > p.refino + 1 && rMax !== mark) targets.push(['refino', 'maximo', rMax]);
    }
    if (p.estrelas < aMax) {
      targets.push(['despertar', 'imediato', p.estrelas + 1]);
      const mark = nextAwakenMark(p.estrelas);
      if (mark && mark > p.estrelas + 1) targets.push(['despertar', 'marco', mark]);
      if (aMax > p.estrelas + 1 && aMax !== mark) targets.push(['despertar', 'maximo', aMax]);
    }
    for (const [kind, reach, to] of targets) {
      const r = apply(b, slot, kind, to, evalScore);
      const snap = snapOf(r.build);
      const { gains, losses } = topChanges(base, snap, 3);
      const dpsGain = snap.ev.fight.dps - base.ev.fight.dps;
      out.push({
        key: `${slot}:${kind}:${to}`, slot, kind, reach, from: kind === 'refino' ? p.refino : p.estrelas, to,
        build: r.build, snap, rel: relative(base.score, snap.score), dpsGain,
        dpsPct: base.ev.fight.dps > 0 ? dpsGain / base.ev.fight.dps : 0, gains, losses, unlocks: r.unlocks,
      });
      yield;
    }
  }
  return out.sort((x, y) => y.rel - x.rel);
}
