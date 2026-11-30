// Comparações: troca simulada de peça/carta, alternativas por slot e diferença
// indicador a indicador entre duas builds. Tudo usa o motor e a nota do gerador;
// nenhuma build real é alterada aqui.
import { gd } from './data';
import { classOf, evaluate, toHero, type BuildPiece, type BuildState, type Evaluation } from './build';
import { measure, score, type Metrics, type Objective } from './optimizer';
import { autocastInfo, canEquip, cardFits, equipped, isTwoHanded, learnWithPrereqs, skillTotalCost, skillTree, totalSkillPoints, traitOptions } from './rules';
import type { EquipSlot, LoadoutKind } from '../types/game';

export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
const rank = (r: string) => RARITY_ORDER.indexOf(r);

export interface CompareCtx {
  objective: Objective;
  speedPriority: 0 | 1 | 2;
  /** limites atuais da forja (refino, despertar, raridades) */
  maxRefine?: number;
  maxAwaken?: number;
  eqMax?: 'legendary' | 'mythic';
  cardMax?: 'none' | 'epic' | 'legendary' | 'mythic';
}

export interface Snap {
  ev: Evaluation;
  m: Metrics;
  /** nota do objetivo (mesma do gerador; logarítmica) */
  score: number;
}

export function snapshot(b: BuildState, c: Pick<CompareCtx, 'objective' | 'speedPriority'>): Snap {
  const m = measure(b, { objective: c.objective, alvo: b.alvo, speedPriority: c.speedPriority });
  return { ev: evaluate(b), m, score: score(m, c) };
}

/** Desempenho relativo pela nota do objetivo: e^(Δnota). Para o objetivo DPS equivale à razão de DPS. */
export const relative = (from: number, to: number) => Math.exp(to - from);

// ---------------------------------------------------------------------------
// Indicadores comparáveis
// ---------------------------------------------------------------------------
export type MetricKind = 'num' | 'rate' | 'mult';
export interface MetricDef {
  k: string;
  label: string;
  /** rate = valor entre 0 e 1 (diferença em pontos percentuais); num/mult = diferença em % */
  kind: MetricKind;
  lowerBetter?: boolean;
  est?: boolean;
  get: (s: Snap) => number;
}

const bestArch = (ev: Evaluation) => ev.arch.filter((a) => a.ok).reduce((r, a) => Math.max(r, a.mult), 1);

export const METRICS: MetricDef[] = [
  { k: 'dps', label: 'DPS total (alvo escolhido)', kind: 'num', get: (s) => s.ev.fight.dps },
  { k: 'dpsBoss', label: 'DPS contra chefe da faixa', kind: 'num', get: (s) => s.m.dpsBoss },
  { k: 'hp', label: 'HP máximo', kind: 'num', get: (s) => s.ev.layers.total.maxHp },
  { k: 'sp', label: 'SP máximo', kind: 'num', get: (s) => s.ev.layers.total.maxSp },
  { k: 'atk', label: 'ATK', kind: 'num', get: (s) => s.ev.layers.total.atk },
  { k: 'matk', label: 'MATK', kind: 'num', get: (s) => s.ev.layers.total.matk },
  { k: 'def', label: 'DEF', kind: 'num', get: (s) => s.ev.layers.total.def },
  { k: 'mdef', label: 'MDEF', kind: 'num', get: (s) => s.ev.layers.total.mdef },
  { k: 'speed', label: 'Velocidade de movimento', kind: 'num', get: (s) => s.ev.sheet.speed },
  { k: 'crit', label: 'Chance de crítico', kind: 'rate', get: (s) => s.ev.ind.com.crit },
  { k: 'critDmg', label: 'Multiplicador crítico', kind: 'mult', get: (s) => s.ev.ind.com.critDmg },
  { k: 'pierceDef', label: 'Penetração de DEF', kind: 'rate', get: (s) => s.ev.extra.pierceDef },
  { k: 'pierceMag', label: 'Penetração de MDEF', kind: 'rate', get: (s) => s.ev.extra.pierceMag },
  { k: 'cdr', label: 'Redução de recarga', kind: 'rate', get: (s) => s.ev.ind.com.cdr },
  { k: 'dmgRed', label: 'Redução de dano', kind: 'rate', get: (s) => s.ev.extra.dmgRed },
  { k: 'ehp', label: 'Vida efetiva (dano físico)', kind: 'num', get: (s) => s.m.ehp },
  { k: 'ehpMag', label: 'Vida efetiva (dano mágico)', kind: 'num', get: (s) => s.m.ehpMag },
  { k: 'pot', label: 'Potência de buff', kind: 'mult', get: (s) => s.ev.extra.potency },
  { k: 'heal', label: 'Cura por segundo', kind: 'num', est: true, get: (s) => s.ev.extra.healEstimate },
  { k: 'arch', label: 'Maestria do arquétipo', kind: 'mult', get: (s) => bestArch(s.ev) },
  { k: 'spSupply', label: 'Regeneração de SP', kind: 'num', get: (s) => s.ev.extra.spSupply },
];

export interface Delta {
  def: MetricDef;
  a: number;
  b: number;
  /** diferença relativa (num/mult) ou em pontos percentuais (rate) */
  d: number;
  /** +1 melhora, -1 piora, 0 igual */
  sign: -1 | 0 | 1;
  /** true quando a base é zero/negativa/desprezível: a diferença é mostrada em valor absoluto */
  abs?: boolean;
}

const EPS = 1e-6;
export function deltaOf(def: MetricDef, a: number, b: number): Delta {
  const fa = Number.isFinite(a) ? a : 0, fb = Number.isFinite(b) ? b : 0;
  let d: number;
  let abs = false;
  if (def.kind === 'rate') d = (fb - fa) * 100;
  else if (fa > EPS * Math.max(1, Math.abs(fb))) d = (fb - fa) / fa;
  else {
    // base zero, negativa ou desprezível: porcentagem não tem interpretação, usa a diferença absoluta
    abs = true;
    d = fb - fa;
  }
  const tiny = def.kind === 'rate' ? Math.abs(d) < 0.05 : abs ? Math.abs(d) < 1e-9 : Math.abs(d) < 0.0005;
  const raw: -1 | 0 | 1 = tiny ? 0 : d > 0 ? 1 : -1;
  return { def, a: fa, b: fb, d, abs, sign: (def.lowerBetter ? -raw : raw) as -1 | 0 | 1 };
}

export function diff(a: Snap, b: Snap): Delta[] {
  return METRICS.map((m) => deltaOf(m, m.get(a), m.get(b)));
}

/** DPS por habilidade (união das Core das duas builds). */
export function skillDiff(a: Snap, b: Snap) {
  const map = new Map<string, { a: number; b: number }>();
  for (const p of a.ev.perSkill) map.set(p.id, { a: p.preview?.porSegundo ?? 0, b: 0 });
  for (const p of b.ev.perSkill) map.set(p.id, { a: map.get(p.id)?.a ?? 0, b: p.preview?.porSegundo ?? 0 });
  return [...map].map(([id, v]) => ({ id, ...v }));
}

export function formatDelta(x: Delta): string {
  if (x.sign === 0) return 'sem alteração';
  const n = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const s = x.d > 0 ? '+' : '';
  if (x.def.kind === 'rate') return `${s}${n.format(x.d)} p.p.`;
  if (x.abs) {
    const v = Math.abs(x.d);
    const txt = v >= 1e5 ? new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 2 }).format(v) : n.format(v);
    return `${x.d > 0 ? '+' : '−'}${txt} (antes ${x.a ? n.format(x.a) : '0'})`;
  }
  return `${s}${n.format(x.d * 100)}%`;
}

/** Texto do tooltip da eficiência para o objetivo. */
export const EFFICIENCY_HELP =
  'Eficiência para o objetivo: nota composta que o gerador usa (dano, vida efetiva, cura, potência, sustentação e velocidade, com pesos por objetivo). ' +
  'Não é a variação do DPS: veja os indicadores ao lado para DPS, HP, cura etc. No objetivo DPS ela acompanha o DPS (velocidade pesa pouco).';

// ---------------------------------------------------------------------------
// Troca simulada de peça (mesmas condições, respeitando os limites reais)
// ---------------------------------------------------------------------------
export interface SwapResult {
  build: BuildState;
  piece: BuildPiece;
  notes: string[];
}

export function swapPiece(b: BuildState, slot: EquipSlot, aegis: string, c?: Pick<CompareCtx, 'maxRefine' | 'maxAwaken'>): SwapResult {
  const items = gd().items;
  const it = items.equip[aegis];
  const prev = b.eq[slot];
  const notes: string[] = [];
  const refMax = Math.min(gd().game.refine.max, c?.maxRefine ?? 99);
  const awkMax = Math.min(gd().game.awaken.max, c?.maxAwaken ?? 99);
  const refino = Math.min(prev?.refino ?? 0, refMax);
  const estrelas = Math.min(prev?.estrelas ?? 0, awkMax);
  if (prev && refino < prev.refino) notes.push(`Refino limitado a +${refino} (limite atual).`);
  if (prev && estrelas < prev.estrelas) notes.push(`Despertar limitado a ★${estrelas} (limite atual).`);
  if (!prev) notes.push('Slot vazio na build: a peça entra +0 ★0, sem cartas.');
  const slots = it?.slots ?? 0;
  const keptCards: string[] = [];
  const lost: string[] = [];
  for (const card of prev?.cards ?? []) {
    if (keptCards.length < slots && cardFits(card, aegis)) keptCards.push(card);
    else lost.push(items.cards[card]?.name ?? card);
  }
  if (lost.length) notes.push(`Cartas que não cabem nesta peça: ${lost.join(', ')}.`);
  if (slots > keptCards.length && prev) notes.push(`${slots - keptCards.length} encaixe(s) de carta livre(s) nesta peça.`);
  if (prev && slots < (items.equip[prev.aegis]?.slots ?? 0)) notes.push(`Menos encaixes que a atual (${slots} contra ${items.equip[prev.aegis]?.slots ?? 0}).`);
  const opts = new Set(traitOptions(aegis));
  const marcos = prev?.marcos?.map((m) => (m && opts.has(m) ? m : ''));
  const lostMarks = (prev?.marcos ?? []).filter((m) => m && !opts.has(m));
  if (lostMarks.length) notes.push(`Marco(s) de despertar sem equivalente nesta peça: ${lostMarks.map((m) => gd().game.awaken.traits[m]?.label ?? m).join(', ')}.`);
  const piece: BuildPiece = { aegis, refino, estrelas, cards: keptCards, ...(marcos?.some(Boolean) ? { marcos } : {}) };
  const eq = { ...b.eq, [slot]: piece };
  if (slot === 'rightHand' && isTwoHanded(aegis) && eq.leftHand) {
    notes.push(`Arma de duas mãos: tira ${items.equip[eq.leftHand.aegis]?.name ?? 'a mão esquerda'}.`);
    delete eq.leftHand;
  }
  if (slot === 'leftHand' && eq.rightHand && isTwoHanded(eq.rightHand.aegis)) {
    notes.push(`A arma atual é de duas mãos: sai ${items.equip[eq.rightHand.aegis]?.name ?? 'a arma'}.`);
    delete eq.rightHand;
  }
  return { build: { ...b, eq }, piece, notes };
}

export function swapCard(b: BuildState, slot: EquipSlot, index: number, card: string | null): BuildState {
  const p = b.eq[slot];
  if (!p) return b;
  const n = gd().items.equip[p.aegis]?.slots ?? 0;
  const cards = Array.from({ length: n }, (_, k) => p.cards[k] ?? '');
  cards[index] = card ?? '';
  return { ...b, eq: { ...b.eq, [slot]: { ...p, cards: cards.filter(Boolean) } } };
}

// ---------------------------------------------------------------------------
// Alternativas por slot
// ---------------------------------------------------------------------------
export interface Alternative {
  aegis: string;
  rarity: string;
  /** desempenho relativo à peça atual (1 = 100%) pela nota do objetivo */
  rel: number;
  score: number;
  notes: string[];
  build: BuildState;
}

export function equipCandidates(b: BuildState, slot: EquipSlot, c: CompareCtx & { rarity?: string | null }) {
  const hero = evaluateHero(b);
  return Object.entries(gd().items.equip)
    .filter(([, it]) => it.builderSlots.includes(slot))
    .filter(([, it]) => (c.eqMax === 'legendary' ? it.rarity !== 'mythic' : true))
    .filter(([, it]) => !c.rarity || it.rarity === c.rarity)
    .filter(([a]) => canEquip(hero, a).ok)
    .map(([a]) => a);
}
const heroCache = new WeakMap<BuildState, Evaluation['hero']>();
function evaluateHero(b: BuildState) {
  let h = heroCache.get(b);
  if (!h) {
    h = evaluate(b).hero;
    heroCache.set(b, h);
  }
  return h;
}

/** Calcula todas as alternativas do slot e devolve ordenadas pela nota do objetivo (melhor primeiro). */
export function alternatives(b: BuildState, slot: EquipSlot, c: CompareCtx & { rarity?: string | null }): { current: number; list: Alternative[] } {
  const o = { objective: c.objective, alvo: b.alvo, speedPriority: c.speedPriority };
  const current = score(measure(b, o), c);
  const cur = b.eq[slot]?.aegis;
  const list: Alternative[] = [];
  for (const a of equipCandidates(b, slot, c)) {
    if (a === cur) continue;
    const s = swapPiece(b, slot, a, c);
    const sc = score(measure(s.build, o), c);
    list.push({ aegis: a, rarity: gd().items.equip[a].rarity, rel: relative(current, sc), score: sc, notes: s.notes, build: s.build });
  }
  list.sort((x, y) => y.score - x.score || rank(y.rarity) - rank(x.rarity));
  return { current, list };
}

/** Cartas que cabem no encaixe, ordenadas pela nota do objetivo. */
export function cardAlternatives(b: BuildState, slot: EquipSlot, index: number, c: CompareCtx) {
  const p = b.eq[slot];
  if (!p) return { current: 0, list: [] as { card: string; rel: number; score: number; build: BuildState }[] };
  const o = { objective: c.objective, alvo: b.alvo, speedPriority: c.speedPriority };
  const current = score(measure(b, o), c);
  const maxRank = c.cardMax === 'epic' ? rank('epic') : c.cardMax === 'legendary' ? rank('legendary') : 99;
  const list = Object.entries(gd().items.cards)
    .filter(([id, card]) => cardFits(id, p.aegis) && rank(card.rarity) <= maxRank && id !== p.cards[index])
    .map(([id]) => {
      const nb = swapCard(b, slot, index, id);
      const sc = score(measure(nb, o), c);
      return { card: id, rel: relative(current, sc), score: sc, build: nb };
    })
    .sort((x, y) => y.score - x.score);
  return { current, list };
}

/** Principais ganhos e perdas de uma troca (para listas curtas). */
export function topChanges(a: Snap, b: Snap, n = 3) {
  const ds = diff(a, b).filter((d) => d.sign !== 0 && Number.isFinite(d.d));
  const mag = (d: Delta) => (d.def.kind === 'rate' ? Math.abs(d.d) / 100 : Math.abs(d.d));
  return {
    gains: ds.filter((d) => d.sign > 0).sort((x, y) => mag(y) - mag(x)).slice(0, n),
    losses: ds.filter((d) => d.sign < 0).sort((x, y) => mag(y) - mag(x)).slice(0, n),
  };
}

/** Sinergias que mudam com a troca: arquétipo ativo e autoconjurações. */
export function synergyNotes(a: Snap, b: Snap, aegis?: string): string[] {
  const out: string[] = [];
  const win = (s: Snap) => s.ev.arch.filter((x) => x.ok).sort((x, y) => y.valor - x.valor)[0];
  const wa = win(a), wb = win(b);
  if (wa?.key !== wb?.key) out.push(`Arquétipo ativo: ${wa?.nome ?? 'nenhum'} → ${wb?.nome ?? 'nenhum'}.`);
  else if (wa && wb && Math.abs(wa.gearFrac - wb.gearFrac) > 0.001) out.push(`Peças do arquétipo ${wb.nome}: ${Math.round(wa.gearFrac * 100)}% → ${Math.round(wb.gearFrac * 100)}%.`);
  const it = aegis ? gd().items.equip[aegis] : undefined;
  for (const ac of it?.proc?.autocast ?? []) {
    const info = autocastInfo(ac.skill);
    out.push(`Autoconjura ${info.nome ?? `habilidade sem nome nos dados (${ac.skill})`} Nv ${ac.lv} (${ac.rate / 10}%${ac.whenHit ? ', ao ser atingido' : ''}).`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Habilidades: troca simulada com os pontos REAIS do jogo
// ---------------------------------------------------------------------------

const LO_KEY: Record<LoadoutKind, 'cores' | 'supports' | 'passives'> = { core: 'cores', support: 'supports', passive: 'passives' };
const KIND_SLOT: Record<LoadoutKind, string> = { core: 'CORE', support: 'ENGINE', passive: 'SPICE' };
const skillCost = (lv: Record<string, number>) => Object.entries(lv).reduce((t, [id, l]) => t + skillTotalCost(id, l), 0);

export interface SkillSwap {
  build: BuildState;
  /** nível da habilidade que entra, dentro do orçamento */
  level: number;
  /** false = não cabe nos pontos do jogo nem no Nv 1 (a simulação usa Nv 1 e avisa) */
  feasible: boolean;
  notes: string[];
}

/** Coloca `id` no slot `index` do tipo `kind`, respeitando pré-requisitos e o orçamento de pontos do jogo. */
export function swapSkill(b: BuildState, kind: LoadoutKind, index: number, id: string): SkillSwap {
  const hero = toHero(b);
  const tree = skillTree(hero);
  const tmap = new Map(tree.map((n) => [n.id, n]));
  const key = LO_KEY[kind];
  const list = [...equipped(hero, kind)];
  const old = list[index];
  const notes: string[] = [];
  const at = list.indexOf(id);
  if (at >= 0) {
    // já equipada em outro slot: só troca as posições (níveis não mudam)
    [list[at], list[index]] = [list[index], list[at]];
    notes.push('Só troca a posição com a habilidade do outro slot; nenhum nível muda.');
    return { build: { ...b, lo: { ...b.lo, [key]: list.filter(Boolean) } }, level: b.skillLv[id] ?? 0, feasible: true, notes };
  }
  list[index] = id;
  let levels = { ...b.skillLv };
  const name = (s: string) => gd().skillById[s]?.name ?? s;
  const inLoadout = new Set([...equipped(hero, 'core'), ...equipped(hero, 'support'), ...equipped(hero, 'passive')].filter((s) => s !== old).concat(id));
  if (old && !inLoadout.has(old)) {
    const needed = Object.entries(levels).some(([other, ol]) => ol > 0 && other !== old && (tmap.get(other)?.requires ?? []).some(([r]) => r === old));
    if (!needed && (levels[old] ?? 0) > 0) {
      notes.push(`${name(old)} sai e libera ${skillTotalCost(old, levels[old])} ponto(s).`);
      delete levels[old];
    }
  }
  const budget = totalSkillPoints(classOf(b).fase);
  const node = tmap.get(id);
  if (!node) return { build: b, level: 0, feasible: false, notes: ['Habilidade fora da árvore desta classe.'] };
  let level = 0;
  let feasible = false;
  for (let target = node.maxLv; target >= 1; target--) {
    const lv = learnWithPrereqs(hero, id, target, levels);
    if (skillCost(lv) <= budget) {
      for (const [k, v] of Object.entries(lv)) if (k !== id && v > (levels[k] ?? 0)) notes.push(`Aprende o pré-requisito ${name(k)} Nv ${v}.`);
      levels = lv;
      level = target;
      feasible = true;
      break;
    }
  }
  if (!feasible) {
    const lv = learnWithPrereqs(hero, id, 1, levels);
    notes.push(`Faltam ${skillCost(lv) - budget} ponto(s) de habilidade: seria preciso tirar níveis de outras habilidades.`);
    levels = lv;
    level = 1;
  } else if (level < node.maxLv) notes.push(`Cabe no Nv ${level} de ${node.maxLv} com os pontos do jogo (${budget}).`);
  return { build: { ...b, skillLv: levels, lo: { ...b.lo, [key]: list.filter(Boolean) } }, level, feasible, notes };
}

export interface SkillAlternative extends SkillSwap {
  id: string;
  rel: number;
  score: number;
}

/** Habilidades que podem ocupar o slot, ordenadas pela eficiência para o objetivo (pontos reais). */
export function skillAlternatives(b: BuildState, kind: LoadoutKind, index: number, c: CompareCtx) {
  const hero = toHero(b);
  const o = { objective: c.objective, alvo: b.alvo, speedPriority: c.speedPriority };
  const current = score(measure(b, o), c);
  const cur = equipped(hero, kind);
  const list: SkillAlternative[] = [];
  for (const n of skillTree(hero).filter((t) => t.slot === KIND_SLOT[kind])) {
    if (n.id === cur[index]) continue;
    const s = swapSkill(b, kind, index, n.id);
    const sc = score(measure(s.build, o), c);
    list.push({ ...s, id: n.id, score: sc, rel: relative(current, sc) });
  }
  list.sort((x, y) => (y.feasible ? 1 : 0) - (x.feasible ? 1 : 0) || y.score - x.score);
  return { current, list };
}
