// =============================================================================
// Otimização das gemas no HERÓI INTEIRO (não peça a peça).
//
// Por que assim: no motor (porte do jogo) a linha de gema não é multiplicada por refino/despertar e os
// bônus são somados (applyItemBonus); o teto da soma por status (y1), o teto das famílias e o aumento de
// teto (f1) também usam a soma do herói. Então o que importa é QUAIS linhas o herói tem, e não em qual
// peça cada uma está — desde que caibam: cada status só nasce em certas posições, cada gema tem N linhas
// (Épica 2, Lendária 3, Mítica 4) e o status não repete dentro da gema. A única parte do motor que olha a
// gema individualmente é a maestria elemental (soma o MAIOR "Dano contra elemento" de cada gema), tratada
// na distribuição e conferida pelo motor.
//
// Estratégia (busca local; NÃO garante o ótimo global):
//  A) guloso: adiciona, uma de cada vez, a linha que mais melhora a build completa (objetivo primeiro; a
//     nota secundária — sobrevivência, SP, velocidade… — só desempata). Um status no teto não interrompe
//     nada: ele só sai da disputa e os outros continuam.
//  B) refino: troca uma linha por outra (e remove linhas que atrapalham, ex.: família de atributos cheia),
//     aceitando só melhora, até parar ou acabar o orçamento.
//  Cada conjunto candidato é distribuído nas casas por fluxo máximo (status → casa elegível → linhas),
//  então um status exclusivo de uma posição (perfuração na Arma, por exemplo) nunca perde a vaga para um
//  status que cabe em qualquer lugar. Partidas: do zero e das gemas atuais; fica a melhor.
// Valores: o máximo da faixa, ou o menor valor que ainda chega ao teto da soma (gemIdealValue).
// =============================================================================
import { gemCapBreak, gemHasEffect, gemIdealValue, gemLineCount, gemSockets, gemStatus, gemStatusFor, gemTypeOfItem } from './gems';
import { gd } from './data';
import type { BuildState } from './build';
import type { EquipSlot, Gem, GemLine, GemRarity, GemType } from '../types/game';

export type Pair = readonly [number, number];
const EPS = 1e-12;
/** a é melhor que b? (objetivo primeiro; a nota secundária só desempata) */
export const lexGt = (a: Pair, b: Pair, eps = EPS) => a[0] > b[0] + eps || (a[0] >= b[0] - eps && a[1] > b[1] + eps);

const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'armor', 'garment', 'shoes', 'headTop', 'headMid', 'headLow', 'acc1', 'acc2'];
const gk = (slot: EquipSlot, i: number, j?: number) => (j === undefined ? `${slot}:${i}` : `${slot}:${i}:${j}`);

/** Uma casa de gema da build. */
export interface Socket {
  slot: EquipSlot;
  i: number;
  t: GemType;
  r: GemRarity;
  /** linhas que a gema dessa casa comporta */
  cap: number;
  /** linhas travadas, na posição original (índice da linha → linha) */
  fixed: Map<number, GemLine>;
  /** gema inteira travada: nada muda */
  whole: boolean;
}

export type FreeReason = 'travada' | 'teto' | 'familia' | 'sem-ganho';
export interface GemOptReport {
  sockets: number;
  /** casas com gema */
  filled: number;
  lines: number;
  capacity: number;
  /** casas com linhas livres e o motivo (o mesmo para a casa toda) */
  free: { slot: EquipSlot; i: number; lines: number; reason: FreeReason }[];
  /** status úteis que ficaram de fora por falta de casa (melhor primeiro); usados ao testar peças com mais casas */
  spare: string[];
  evaluations: number;
}

export interface GemOptInput {
  build: BuildState;
  rarity: GemRarity;
  evalBoth: (b: BuildState) => Pair;
  /** "slot:casa" (gema inteira) ou "slot:casa:linha" */
  locked?: Set<string>;
  /** parte também das gemas atuais (além do zero) */
  fromCurrent?: boolean;
  /** parte SÓ das gemas atuais (polimento: mais barato) */
  onlyCurrent?: boolean;
  /** limite de avaliações do refino (B) por partida */
  refineBudget?: number;
}

/** Casas da build (na ordem das peças). Peças sem posição de gema ficam de fora. */
export function buildSockets(b: BuildState, R: GemRarity, locked: Set<string> = new Set()): Socket[] {
  const out: Socket[] = [];
  for (const slot of SLOTS) {
    const p = b.eq[slot];
    if (!p) continue;
    const t = gemTypeOfItem(p.aegis);
    const n = gemSockets(p.aegis);
    if (!t || !n) continue;
    for (let i = 0; i < n; i++) {
      const old = p.gemas?.[i];
      if (old && locked.has(gk(slot, i))) { out.push({ slot, i, t, r: old.r, cap: old.l.length, fixed: new Map(old.l.map((l, j) => [j, l])), whole: true }); continue; }
      const fixed = new Map<number, GemLine>();
      old?.l.forEach((l, j) => { if (locked.has(gk(slot, i, j))) fixed.set(j, l); });
      out.push({ slot, i, t, r: R, cap: Math.max(gemLineCount(R), fixed.size ? Math.max(...fixed.keys()) + 1 : 0), fixed, whole: false });
    }
  }
  return out;
}

const elig = (s: string, k: Socket) => !k.whole && !!gemStatus(s)?.tipos.includes(k.t) && !!gemStatus(s)?.faixa[k.r] && ![...k.fixed.values()].some((l) => l.s === s);
const isEle = (s: string) => (gemStatus(s)?.motor ?? '').startsWith('vsEle.');
const freeCap = (k: Socket) => (k.whole ? 0 : k.cap - k.fixed.size);

/**
 * Distribui o conjunto de linhas (status → quantidade) nas casas: fluxo máximo com preferência
 * (status mais restrito primeiro; casa vazia primeiro, para cada casa ter gema; elementos em gemas
 * diferentes). Devolve null quando não cabe.
 */
export function layoutLines(sockets: Socket[], chosen: Map<string, number>): string[][] | null {
  const load = sockets.map((k) => freeCap(k));
  const at: Set<string>[] = sockets.map(() => new Set());
  const used = (k: number) => sockets[k].fixed.size + at[k].size;
  const order = [...chosen.entries()].filter(([, c]) => c > 0)
    .map(([s, c]) => ({ s, c, e: sockets.map((k, x) => (elig(s, k) ? x : -1)).filter((x) => x >= 0) }))
    .sort((a, b) => a.e.length - b.e.length || (isEle(a.s) ? 0 : 1) - (isEle(b.s) ? 0 : 1) || (a.s < b.s ? -1 : 1));
  const eleIn = (k: number) => [...at[k]].filter(isEle).length + [...sockets[k].fixed.values()].filter((l) => isEle(l.s)).length;
  const pending: string[] = [];
  for (const { s, c, e } of order) {
    for (let n = 0; n < c; n++) {
      const opts = e.filter((k) => load[k] > 0 && !at[k].has(s));
      if (!opts.length) { pending.push(s); continue; }
      opts.sort((a, b) => (used(a) === 0 ? 0 : 1) - (used(b) === 0 ? 0 : 1) || (isEle(s) ? eleIn(a) - eleIn(b) : 0) || load[b] - load[a] || a - b);
      const k = opts[0];
      at[k].add(s); load[k]--;
    }
  }
  // caminhos aumentantes: realoca linhas já postas para abrir vaga
  for (const s of pending) {
    const seen = new Set<number>();
    const tryPlace = (st: string): boolean => {
      for (let k = 0; k < sockets.length; k++) {
        if (seen.has(k) || at[k].has(st) || !elig(st, sockets[k])) continue;
        seen.add(k);
        if (load[k] > 0) { at[k].add(st); load[k]--; return true; }
        for (const other of [...at[k]]) {
          if (other === st) continue;
          at[k].delete(other);
          at[k].add(st);
          if (tryPlace(other)) return true;
          at[k].delete(st);
          at[k].add(other);
        }
      }
      return false;
    };
    if (!tryPlace(s)) return null;
  }
  // casa sem nenhuma linha: puxa uma linha de uma casa com 2+ linhas (mesmo efeito, mais casas com gema)
  for (let k = 0; k < sockets.length; k++) {
    if (used(k) > 0 || load[k] <= 0) continue;
    let moved = false;
    for (let j = 0; j < sockets.length && !moved; j++) {
      if (j === k || used(j) < 2) continue;
      for (const s of at[j]) if (elig(s, sockets[k])) { at[j].delete(s); load[j]++; at[k].add(s); load[k]--; moved = true; break; }
    }
  }
  return at.map((x) => [...x]);
}

/** Valores ideais das linhas (máximo da faixa; a última de cada status para no teto da soma) → gemas. */
export function materialize(base: BuildState, sockets: Socket[], lay: string[][]): BuildState {
  const x: BuildState = JSON.parse(JSON.stringify(base));
  const sums = new Map<string, number>();
  for (const k of sockets) for (const l of k.fixed.values()) sums.set(l.s, (sums.get(l.s) ?? 0) + l.v);
  const bySlot = new Map<EquipSlot, Gem[]>();
  sockets.forEach((k, idx) => {
    let g: Gem;
    if (k.whole) g = { r: k.r, l: [...k.fixed.values()] };
    else {
      const free = [...lay[idx]].map((s) => {
        const v = gemIdealValue(s, k.r, sums.get(s) ?? 0);
        sums.set(s, (sums.get(s) ?? 0) + v);
        return { s, v };
      });
      // linhas travadas ficam no mesmo índice (o cadeado continua apontando para elas)
      const l: GemLine[] = [];
      const n = Math.max(k.fixed.size ? Math.max(...k.fixed.keys()) + 1 : 0, k.fixed.size + free.length);
      for (let j = 0; j < n; j++) { const f = k.fixed.get(j); if (f) l.push(f); else if (free.length) l.push(free.shift()!); }
      g = { r: k.r, l };
    }
    const arr = bySlot.get(k.slot) ?? [];
    arr.push(g);
    bySlot.set(k.slot, arr);
  });
  for (const slot of SLOTS) {
    const p = x.eq[slot];
    if (!p) continue;
    const gs = (bySlot.get(slot) ?? []).filter((g) => g.l.length);
    if (gs.length) p.gemas = gs;
    else delete p.gemas;
  }
  return x;
}

/** soma (bruta) do status nas linhas travadas + escolhidas, com os valores ideais */
function rawSum(sockets: Socket[], chosen: Map<string, number>, s: string, R: GemRarity): number {
  let t = 0;
  for (const k of sockets) for (const l of k.fixed.values()) if (l.s === s) t += l.v;
  for (let n = 0; n < (chosen.get(s) ?? 0); n++) t += gemIdealValue(s, R, t);
  return t;
}

export interface GemOptResult { build: BuildState; score: Pair; report: GemOptReport }

/** Melhores gemas para a build inteira (ver o cabeçalho). Não muda nada além das gemas. */
export function optimizeHeroGems(inp: GemOptInput): GemOptResult {
  const R = inp.rarity;
  const locked = inp.locked ?? new Set<string>();
  const sockets = buildSockets(inp.build, R, locked);
  let evals = 0;
  const memo = new Map<string, Pair>();
  const evalLay = (lay: string[][]) => {
    const b = materialize(inp.build, sockets, lay);
    const key = JSON.stringify(Object.values(b.eq).map((p) => p?.gemas ?? null));
    let v = memo.get(key);
    if (!v) { evals++; v = inp.evalBoth(b); memo.set(key, v); }
    return { b, v };
  };
  const top = (s: string) => gemStatus(s)?.faixa.mythic?.[1] ?? Infinity;
  const capSum = (s: string) => (gd().gems.somaLinhas ?? Infinity) * top(s);
  // status com efeito no motor que nascem em alguma casa livre
  const pool = [...new Set(sockets.filter((k) => !k.whole).flatMap((k) => gemStatusFor(k.t, k.r).map((x) => x.s)))].filter(gemHasEffect);
  /** o status ainda pode render mais? (abaixo do teto da soma; quem quebra teto pode passar uma linha) */
  const hasRoom = (chosen: Map<string, number>, s: string) => {
    const sum = rawSum(sockets, chosen, s, R);
    return gemCapBreak(s) ? sum < capSum(s) + (gemStatus(s)?.faixa[R]?.[1] ?? 0) : sum < capSum(s) - 1e-9;
  };
  const totalFree = sockets.reduce((a, k) => a + freeCap(k), 0);
  const count = (c: Map<string, number>) => [...c.values()].reduce((a, b) => a + b, 0);
  const plus = (c: Map<string, number>, s: string, d: number) => { const m = new Map(c); const v = (m.get(s) ?? 0) + d; if (v > 0) m.set(s, v); else m.delete(s); return m; };

  const run = (start: Map<string, number>) => {
    let chosen = start;
    let lay: string[][] = layoutLines(sockets, chosen) ?? (chosen = new Map(), layoutLines(sockets, chosen)!);
    let cur = evalLay(lay);
    // A) guloso
    const greedy = () => {
      while (count(chosen) < totalFree) {
        let best: { c: Map<string, number>; lay: string[][]; r: ReturnType<typeof evalLay> } | null = null;
        for (const s of pool) {
          if (!hasRoom(chosen, s)) continue;
          const c = plus(chosen, s, 1);
          const l = layoutLines(sockets, c);
          if (!l) continue;
          const r = evalLay(l);
          if (lexGt(r.v, best ? best.r.v : cur.v)) best = { c, lay: l, r };
        }
        if (!best) break;
        chosen = best.c; lay = best.lay; cur = best.r;
      }
    };
    greedy();
    // B) refino: tira um status e põe outro (ou só tira), primeira melhora; repete até parar
    const budget = inp.refineBudget ?? 2500;
    const e0 = evals;
    let improved = true;
    while (improved && evals - e0 < budget) {
      improved = false;
      outer: for (const a of [...chosen.keys()]) {
        const less = plus(chosen, a, -1);
        const opts: (string | null)[] = [null, ...pool.filter((s) => s !== a && hasRoom(less, s))];
        for (const s of opts) {
          const c = s ? plus(less, s, 1) : less;
          const l = layoutLines(sockets, c);
          if (!l) continue;
          const r = evalLay(l);
          if (lexGt(r.v, cur.v)) { chosen = c; lay = l; cur = r; improved = true; break outer; }
          if (evals - e0 >= budget) break outer;
        }
      }
      if (improved) greedy();
    }
    // maestria elemental: troca linhas de elemento entre gemas da mesma posição (o motor confere)
    for (let k = 0; k < sockets.length; k++) for (let j = k + 1; j < sockets.length; j++) {
      if (sockets[k].t !== sockets[j].t) continue;
      for (const s of lay[k]) for (const u of lay[j]) {
        if (!isEle(s) && !isEle(u)) continue;
        if (lay[k].includes(u) || lay[j].includes(s) || !elig(u, sockets[k]) || !elig(s, sockets[j])) continue;
        const l2: string[][] = lay.map((x) => [...x]);
        l2[k] = l2[k].map((x) => (x === s ? u : x));
        l2[j] = l2[j].map((x) => (x === u ? s : x));
        const r = evalLay(l2);
        if (lexGt(r.v, cur.v)) { lay = l2; cur = r; }
      }
    }
    return { chosen, lay, cur };
  };

  let best: ReturnType<typeof run> | null = inp.onlyCurrent ? null : run(new Map());
  if (inp.fromCurrent || inp.onlyCurrent) {
    const cur = new Map<string, number>();
    sockets.forEach((k) => {
      if (k.whole) return;
      const g = inp.build.eq[k.slot]?.gemas?.[k.i];
      g?.l.forEach((l, j) => { if (!k.fixed.has(j) && gemHasEffect(l.s)) cur.set(l.s, (cur.get(l.s) ?? 0) + 1); });
    });
    if (cur.size || !best) { const r = run(cur); if (!best || lexGt(r.cur.v, best.cur.v)) best = r; }
  }
  if (!best) best = run(new Map());

  // relatório: motivo das linhas livres e status úteis sem vaga
  const { chosen, lay } = best;
  const fam = gd().gems.familias;
  const famFull = (s: string) => fam.some((f) => f.membros.includes(s) && f.membros.reduce((a, m) => a + Math.min(rawSum(sockets, chosen, m, R), capSum(m)) / top(m), 0) >= f.linhas - 1e-9);
  const free: GemOptReport['free'] = [];
  sockets.forEach((k, idx) => {
    const n = k.cap - k.fixed.size - lay[idx].length;
    if (k.whole || n <= 0) return;
    const cands = gemStatusFor(k.t, k.r).map((x) => x.s).filter((s) => gemHasEffect(s) && elig(s, k) && !lay[idx].includes(s));
    const room = cands.filter((s) => hasRoom(chosen, s));
    const reason: FreeReason = !room.length ? 'teto' : room.every(famFull) ? 'familia' : 'sem-ganho';
    free.push({ slot: k.slot, i: k.i, lines: n, reason });
  });
  // status úteis que não couberam: testados numa gema extra numa peça da posição (só para ranquear)
  const spare: { s: string; v: Pair }[] = [];
  const fullTypes = new Set(sockets.filter((k, idx) => !k.whole && lay[idx].length + k.fixed.size >= k.cap).map((k) => k.t));
  for (const s of pool) {
    if (!hasRoom(chosen, s)) continue;
    const k = sockets.find((x) => elig(s, x) && fullTypes.has(x.t));
    if (!k || sockets.some((x, idx) => elig(s, x) && !lay[idx].includes(s) && lay[idx].length + x.fixed.size < x.cap)) continue;
    const b = JSON.parse(JSON.stringify(best.cur.b)) as BuildState;
    b.eq[k.slot]!.gemas = [...(b.eq[k.slot]!.gemas ?? []), { r: k.r, l: [{ s, v: gemIdealValue(s, k.r, rawSum(sockets, chosen, s, R)) }] }];
    evals++;
    const v = inp.evalBoth(b);
    if (lexGt(v, best.cur.v)) spare.push({ s, v });
  }
  spare.sort((a, b) => (lexGt(a.v, b.v) ? -1 : lexGt(b.v, a.v) ? 1 : 0));
  const out = best.cur.b;
  let filled = 0, lines = 0;
  for (const p of Object.values(out.eq)) for (const g of p?.gemas ?? []) { filled++; lines += g.l.length; }
  return {
    build: out,
    score: best.cur.v,
    report: { sockets: sockets.length, filled, lines, capacity: sockets.reduce((a, k) => a + k.cap, 0), free, spare: spare.map((x) => x.s), evaluations: evals },
  };
}

/** Texto curto do motivo de linhas livres/casa vazia (interface e notas). */
export const FREE_REASON_TEXT: Record<FreeReason, string> = {
  travada: 'gema travada',
  teto: 'todos os status com efeito que nascem nessa posição já estão no teto da soma no herói (o mesmo status rende no máximo uma linha Mítica somando todas as gemas)',
  familia: 'os status dessa posição que ainda têm espaço são da família já cheia (6 atributos: 2 linhas; HP, HP% e VIT: 1 linha) e tirariam rendimento das linhas atuais',
  'sem-ganho': 'nenhum status que ainda tem espaço muda o objetivo nem a sobrevivência, SP, velocidade, cura ou buffs desta build; no jogo, qualquer status serve',
};
