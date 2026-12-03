// Comparações: troca simulada de peça/carta, alternativas por slot e diferença
// indicador a indicador entre duas builds. Tudo usa o motor e a nota do gerador;
// nenhuma build real é alterada aqui.
import { gd, onDataReset } from './data';
import { classOf, evaluate, toHero, type BuildPiece, type BuildState, type Evaluation } from './build';
import { gemCapBreak, gemHasEffect, gemIdealValue, gemLineCount, gemProblems, gemScale, gemSockets, gemStatus, gemStatusFor, gemStatusSum, gemTypeOfItem } from './gems';
import { lexGt, type FreeReason, type Pair } from './gemOpt';
import { AGI_MIN, agiOfBuild } from './agiRule';
import { evalParty } from './party';
import { measure, score, secondaryScore, type Metrics, type Objective } from './optimizer';
import { autocastInfo, canEquip, cardFits, equipped, isTwoHanded, learnWithPrereqs, skillTotalCost, skillTree, totalSkillPoints, traitOptions } from './rules';
import type { EquipSlot, LoadoutKind, Gem, GemLine, GemRarity } from '../types/game';

export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
const rank = (r: string) => RARITY_ORDER.indexOf(r);

/**
 * Contexto de party para comparar peças de um herói aberto da party: a nota passa a ser a da FUNÇÃO dele na
 * equipe (mesmo critério do gerador de party), com os aliados reais e, para suporte/cura/híbrido, o DPS
 * principal como beneficiário (o suporte vale pelo dano que tira dos buffs, não pelo próprio DPS).
 */
export interface PartyCompareCtx {
  /** builds da party na ordem (a do herói `index` é a build aberta) */
  builds: BuildState[];
  index: number;
  role: 'dps' | 'suporte' | 'cura' | 'tanque' | 'hibrido';
  /** índice do DPS principal (beneficiário dos buffs) */
  main: number;
}

export interface CompareCtx {
  objective: Objective;
  /** limites atuais da forja (refino, despertar, raridades) */
  maxRefine?: number;
  maxAwaken?: number;
  /** raridade máxima da GERAÇÃO automática. Não limita as alternativas de equipamento (veja AltRarity). */
  eqMax?: 'legendary' | 'mythic';
  cardMax?: 'none' | 'epic' | 'legendary' | 'mythic';
  gemMax?: 'none' | 'epic' | 'legendary' | 'mythic';
  /** herói aberto a partir de uma party: alternativas avaliadas pela função dele na equipe */
  party?: PartyCompareCtx;
}

const PARTY_ROLE_OBJECTIVE: Record<PartyCompareCtx['role'], Objective> = { dps: 'dps', suporte: 'suporte', cura: 'cura', tanque: 'tanque', hibrido: 'hibrido' };
const BENEFIT_ROLES = new Set<PartyCompareCtx['role']>(['suporte', 'cura', 'hibrido']);

/** Opções de medida para a build `b` (com o contexto de party, quando houver). */
export function measureOpts(b: BuildState, c: CompareCtx) {
  const p = c.party;
  if (!p) return { objective: c.objective, alvo: b.alvo };
  const others = p.builds.filter((_, i) => i !== p.index);
  const ben = BENEFIT_ROLES.has(p.role) && p.main !== p.index ? p.builds[p.main] : undefined;
  return {
    objective: PARTY_ROLE_OBJECTIVE[p.role], alvo: b.alvo,
    allies: ben ? others.filter((x) => x !== ben) : others,
    beneficiary: ben,
  };
}
/** Nota usada nas comparações de peça (objetivo da forja ou, na party, o da função do herói). */
export function compareScore(b: BuildState, c: CompareCtx): number {
  const o = measureOpts(b, c);
  return score(measure(b, o), o);
}

export interface Snap {
  ev: Evaluation;
  m: Metrics;
  /** nota do objetivo (mesma do gerador; logarítmica) */
  score: number;
}

/**
 * Retrato da build pelo motor. `withParty` = usar o contexto de party (função do herói, aliados e
 * beneficiário), só nas comparações de PEÇA; cartas, gemas, habilidades e análise continuam individuais.
 */
export function snapshot(b: BuildState, c: Pick<CompareCtx, 'objective' | 'party'>, withParty = false): Snap {
  const o = measureOpts(b, withParty ? c : { objective: c.objective });
  const m = measure(b, o);
  return { ev: evaluate(b), m, score: score(m, o) };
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
  { k: 'cdrCap', label: 'Teto de recarga', kind: 'rate', get: (s) => s.ev.fight.sheet.raw?.cdrCap ?? 0 },
  { k: 'critCap', label: 'Teto de crítico', kind: 'rate', get: (s) => s.ev.fight.sheet.raw?.critCap ?? 0 },
  { k: 'pierceCap', label: 'Teto de penetração', kind: 'rate', get: (s) => Math.max(0, ...(s.ev.fight.sheet.raw?.pierce ?? []).map((p) => p.cap)) },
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
  /** a troca pede ajustes do jogador: cartas/gemas/marcos que não cabem, encaixes livres, outra mão que sai */
  adjust: boolean;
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
  const n0 = notes.length;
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
  // gemas: vão junto quando a posição é a mesma, até as casas da nova peça
  const gemT = gemTypeOfItem(aegis);
  const prevGems = prev?.gemas ?? [];
  const keptGems = prev && gemT && gemT === gemTypeOfItem(prev.aegis) ? prevGems.slice(0, gemSockets(aegis)) : [];
  if (prevGems.length > keptGems.length) notes.push(`${prevGems.length - keptGems.length} gema(s) não cabe(m) nesta peça (${gemT && prev && gemT === gemTypeOfItem(prev.aegis) ? 'menos casas' : 'outra posição'}).`);
  const piece: BuildPiece = { aegis, refino, estrelas, cards: keptCards, ...(marcos?.some(Boolean) ? { marcos } : {}), ...(keptGems.length ? { gemas: keptGems } : {}) };
  const eq = { ...b.eq, [slot]: piece };
  if (slot === 'rightHand' && isTwoHanded(aegis) && eq.leftHand) {
    notes.push(`Arma de duas mãos: tira ${items.equip[eq.leftHand.aegis]?.name ?? 'a mão esquerda'}.`);
    delete eq.leftHand;
  }
  if (slot === 'leftHand' && eq.rightHand && isTwoHanded(eq.rightHand.aegis)) {
    notes.push(`A arma atual é de duas mãos: sai ${items.equip[eq.rightHand.aegis]?.name ?? 'a arma'}.`);
    delete eq.rightHand;
  }
  return { build: { ...b, eq }, piece, notes, adjust: notes.length > n0 };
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
  /** refino e despertar considerados na peça alternativa (mesmas condições da atual, dentro dos limites) */
  refino: number;
  estrelas: number;
  /** regra global de AGI (130 válida, refino contado até +15) antes e depois da troca */
  agi: { before: number; after: number; ok: boolean; wasOk: boolean };
  /** a troca pede ajustes (cartas/gemas/marcos que não cabem, encaixes livres, AGI abaixo do mínimo...) */
  adjust: boolean;
}

/**
 * Filtro de raridade da janela de alternativas. É INDEPENDENTE da raridade máxima da geração automática
 * (CompareCtx.eqMax): uma build gerada "até lendários" continua podendo consultar e equipar míticos.
 */
export type AltRarity = 'all' | 'upToLegendary' | 'mythic';
export const ALT_RARITY_LABEL: Record<AltRarity, string> = { all: 'Todas', upToLegendary: 'Até lendários', mythic: 'Míticos' };
export const altRarityOk = (f: AltRarity | undefined, rarity: string) =>
  !f || f === 'all' ? true : f === 'mythic' ? rarity === 'mythic' : rarity !== 'mythic';

/** Peças que a classe pode usar no slot (todas as raridades, ou as do filtro das alternativas). */
export function equipCandidates(b: BuildState, slot: EquipSlot, filter: AltRarity = 'all') {
  const hero = evaluateHero(b);
  return Object.entries(gd().items.equip)
    .filter(([, it]) => it.builderSlots.includes(slot))
    .filter(([, it]) => altRarityOk(filter, it.rarity))
    .filter(([a]) => canEquip(hero, a).ok)
    .map(([a]) => a);
}
let heroCache = new WeakMap<BuildState, Evaluation['hero']>();
function evaluateHero(b: BuildState) {
  let h = heroCache.get(b);
  if (!h) {
    h = evaluate(b).hero;
    heroCache.set(b, h);
  }
  return h;
}

/**
 * Cache das alternativas: a lista COMPLETA (todas as raridades) por build, contexto de party e
 * slot/objetivo/limites. O filtro de raridade só recorta essa lista (trocar o filtro não recalcula nada).
 * O alvo vem da própria build; a party entra pela identidade do objeto de contexto (muda quando a party muda).
 */
const NO_PARTY = {};
let altCache = new WeakMap<BuildState, WeakMap<object, Map<string, { current: number; list: Alternative[] }>>>();
let altEvaluations = 0;
/** avaliações feitas pelas alternativas desde o início (testes de cache e desempenho) */
export const altEvaluationCount = () => altEvaluations;

function allAlternatives(b: BuildState, slot: EquipSlot, c: CompareCtx): { current: number; list: Alternative[] } {
  let byParty = altCache.get(b);
  if (!byParty) altCache.set(b, (byParty = new WeakMap()));
  let byKey = byParty.get(c.party ?? NO_PARTY);
  if (!byKey) byParty.set(c.party ?? NO_PARTY, (byKey = new Map()));
  const key = `${slot}|${c.objective}|${c.maxRefine ?? ''}|${c.maxAwaken ?? ''}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const current = compareScore(b, c);
  const agiBefore = agiOfBuild(b).valid;
  const cur = b.eq[slot]?.aegis;
  const list: Alternative[] = [];
  for (const a of equipCandidates(b, slot, 'all')) {
    if (a === cur) continue;
    const s = swapPiece(b, slot, a, c);
    const sc = compareScore(s.build, c);
    altEvaluations++;
    const after = agiOfBuild(s.build).valid;
    const agi = { before: agiBefore, after, ok: after >= AGI_MIN, wasOk: agiBefore >= AGI_MIN };
    const an = agiSwapNote(agiBefore, after);
    const notes = an ? [...s.notes, an] : s.notes;
    list.push({
      aegis: a, rarity: gd().items.equip[a].rarity, rel: relative(current, sc), score: sc, notes, build: s.build,
      refino: s.piece.refino, estrelas: s.piece.estrelas, agi, adjust: s.adjust || (!agi.ok && agi.wasOk),
    });
  }
  // só o benefício conta: raridade NÃO desempata (empate exato = mesma nota; ordem estável pelo nome)
  list.sort((x, y) => y.score - x.score || gd().items.equip[x.aegis].name.localeCompare(gd().items.equip[y.aegis].name, 'pt-BR'));
  const res = { current, list };
  byKey.set(key, res);
  return res;
}

/**
 * Alternativas do slot ordenadas pelo benefício real para o objetivo (melhor primeiro), de TODAS as raridades
 * que a classe pode usar; `altRarity` recorta a lista antes de o chamador escolher as primeiras. A raridade
 * máxima da geração (c.eqMax) não entra aqui.
 */
export function alternatives(b: BuildState, slot: EquipSlot, c: CompareCtx & { altRarity?: AltRarity }): { current: number; list: Alternative[] } {
  const all = allAlternatives(b, slot, c);
  const f = c.altRarity ?? 'all';
  return f === 'all' ? all : { current: all.current, list: all.list.filter((x) => altRarityOk(f, x.rarity)) };
}

/**
 * Regra global de AGI numa troca (AGI válida = base + equipamentos com refino contado até +15): texto quando a
 * troca deixa a build abaixo de 130 ou muda a AGI de uma build que já estava abaixo. A peça nunca é escondida
 * e os atributos não são redistribuídos: o jogador decide.
 */
export function agiSwapNote(before: number, after: number): string | null {
  if (after >= AGI_MIN) return null;
  if (before >= AGI_MIN) return `AGI válida cai de ${before} para ${after}: a build deixa de cumprir o mínimo de ${AGI_MIN} (faltam ${AGI_MIN - after}). Ajuste os atributos se equipar.`;
  return after !== before ? `AGI válida ${before} → ${after} (a build já estava abaixo do mínimo de ${AGI_MIN}).` : null;
}

/** Impacto de trocar a build do herói na party (DPS da equipe contra o chefe e sobrevivência), sem mudar ninguém. */
export function partyImpact(p: PartyCompareCtx, nb: BuildState) {
  const before = evalParty(p.builds, 'dps');
  const after = evalParty(p.builds.map((x, i) => (i === p.index ? nb : x)), 'dps');
  return { teamDps: after.teamDpsBoss / Math.max(1e-9, before.teamDpsBoss) - 1, survival: after.survival / Math.max(1e-9, before.survival) - 1, rel: relative(before.score, after.score) };
}

/** Cartas que cabem no encaixe, ordenadas pela nota do objetivo. */
export function cardAlternatives(b: BuildState, slot: EquipSlot, index: number, c: CompareCtx) {
  const p = b.eq[slot];
  if (!p) return { current: 0, list: [] as { card: string; rel: number; score: number; build: BuildState }[] };
  const o = { objective: c.objective, alvo: b.alvo };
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
  const o = { objective: c.objective, alvo: b.alvo };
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

// ---------------------------------------------------------------------------
// Gemas: trocar, comparar e melhores alternativas (build inteira, pelo motor)
// ---------------------------------------------------------------------------
/** coloca (ou tira, com null) a gema da casa i da peça */
export function setGem(b: BuildState, slot: EquipSlot, i: number, gem: Gem | null): BuildState {
  const p = b.eq[slot];
  if (!p) return b;
  const gemas = [...(p.gemas ?? [])];
  if (gem) gemas[i] = gem; else gemas.splice(i, 1);
  const list = gemas.filter(Boolean);
  const { gemas: _g, ...rest } = p;
  void _g;
  return { ...b, eq: { ...b.eq, [slot]: list.length ? { ...rest, gemas: list } : rest } };
}
/** raridade usada nas comparações: a máxima da forja ou, com "Sem", a Mítica (só para comparar) */
export const gemCompareRarity = (c: Pick<CompareCtx, 'gemMax'>): GemRarity => (c.gemMax && c.gemMax !== 'none' ? c.gemMax : 'mythic');
/** [nota do objetivo, nota secundária de desempate] com memo (mesmo critério do gerador) */
const gemPairFn = (c: CompareCtx) => {
  const memo = new Map<string, Pair>();
  return (x: BuildState): Pair => {
    const k = JSON.stringify(x.eq);
    let v = memo.get(k);
    if (v === undefined) {
      const m = measure(x, { objective: c.objective, alvo: x.alvo });
      memo.set(k, (v = [score(m, c), secondaryScore(m)]));
    }
    return v;
  };
};
const gemScoreFn = (c: CompareCtx) => { const f = gemPairFn(c); return (x: BuildState) => f(x)[0]; };
/** linha com o valor ideal: máximo da faixa, ou o menor que chega ao teto da soma do herói (sem a casa i) */
function idealLine(b: BuildState, slot: EquipSlot, i: number, g: Gem, s: string, r: GemRarity): GemLine {
  const eq = { ...b.eq, [slot]: { ...b.eq[slot]!, gemas: (b.eq[slot]!.gemas ?? []).filter((_, k) => k !== i).concat(g) } };
  return { s, v: gemIdealValue(s, r, gemStatusSum(eq, s)) };
}
/**
 * Gema ideal para a casa i, completada linha a linha pelo status que mais rende na build inteira (objetivo
 * primeiro; a nota secundária só desempata). Um status no teto só sai da disputa: os outros continuam.
 * `keep` mantém linhas já escolhidas. As linhas que nada mais melhora recebem um status FLEXÍVEL (válido,
 * sem piorar nada; mesma preferência do gerador): a gema sugerida é completa, como as do jogo.
 */
function completeGem(b: BuildState, slot: EquipSlot, i: number, r: GemRarity, evalP: (x: BuildState) => Pair, pool: string[], keep: GemLine[] = []): Gem {
  const t = gemTypeOfItem(b.eq[slot]!.aegis)!;
  const others = (b.eq[slot]!.gemas ?? []).filter((_, k) => k !== i);
  const g: Gem = { r, l: [...keep] };
  while (g.l.length < gemLineCount(r)) {
    const now = evalP(setGem(b, slot, i, g.l.length ? g : null));
    let best: GemLine | null = null, bestS: Pair = now;
    for (const st of pool) {
      const ln = idealLine(b, slot, i, g, st, r);
      const trial: Gem = { r, l: [...g.l, ln] };
      if (gemProblems(trial, t, others).length) continue;
      const v = evalP(setGem(b, slot, i, trial));
      if (lexGt(v, bestS)) { bestS = v; best = ln; }
    }
    if (!best) break;
    g.l.push(best);
  }
  // linhas flexíveis: com efeito e abaixo do teto → sem efeito no combate → repetição acima do teto
  const cap = (st: string) => (gd().gems.somaLinhas ?? Infinity) * (gemStatus(st)?.faixa.mythic?.[1] ?? Infinity);
  while (g.l.length < gemLineCount(r)) {
    const now = evalP(setGem(b, slot, i, g));
    const eqNow = setGem(b, slot, i, g).eq;
    const rank = (st: string) => (gemHasEffect(st) ? (gemStatusSum(eqNow, st) < cap(st) - 1e-9 ? 0 : 2) : 1);
    const cands = gemStatusFor(t, r).map((x) => x.s).filter((st) => !g.l.some((l) => l.s === st)).sort((a, c) => rank(a) - rank(c));
    let added = false;
    for (const st of cands) {
      const trial: Gem = { r, l: [...g.l, idealLine(b, slot, i, g, st, r)] };
      if (gemProblems(trial, t, others).length) continue;
      if (lexGt(now, evalP(setGem(b, slot, i, trial)))) continue;
      g.l = trial.l;
      added = true;
      break;
    }
    if (!added) break;
  }
  return g;
}
/** status da posição ranqueados pelo ganho de uma linha sozinha na casa i (build inteira) */
function rankGemStatus(b: BuildState, slot: EquipSlot, i: number, r: GemRarity, evalP: (x: BuildState) => Pair) {
  const t = gemTypeOfItem(b.eq[slot]!.aegis)!;
  const empty = setGem(b, slot, i, null);
  const s0 = evalP(empty);
  const others = (b.eq[slot]!.gemas ?? []).filter((_, k) => k !== i);
  return gemStatusFor(t, r).filter((x) => gemHasEffect(x.s)).map((st) => {
    const g: Gem = { r, l: [idealLine(empty, slot, i, { r, l: [] }, st.s, r)] };
    if (gemProblems(g, t, others).length) return { s: st.s, gain: [-Infinity, -Infinity] as Pair };
    const v = evalP(setGem(b, slot, i, g));
    return { s: st.s, gain: [v[0] - s0[0], v[1] - s0[1]] as Pair };
  }).filter((x) => Number.isFinite(x.gain[0])).sort((u, v) => (lexGt(u.gain, v.gain) ? -1 : lexGt(v.gain, u.gain) ? 1 : 0));
}
export interface GemAlternative { gem: Gem; rel: number; build: BuildState; ideal: true }
/**
 * Até `n` gemas ideais diferentes para a casa i: cada uma começa por um dos melhores status e é completada
 * pelo que mais rende junto (os tetos, o teto da soma por status e as outras gemas entram na conta).
 */
export function gemAlternatives(b: BuildState, slot: EquipSlot, i: number, c: CompareCtx, n = 5): { rarity: GemRarity; current: number; list: GemAlternative[] } {
  const r = gemCompareRarity(c);
  const evalP = gemPairFn(c);
  const cur = evalP(b)[0];
  const ranked = rankGemStatus(b, slot, i, r, evalP);
  // completa só com status que mudam algo sozinhos (objetivo ou nota secundária) e os que quebram teto
  // (podem render juntos): o resto foi medido e não muda nada nesta casa
  const pool = ranked.filter((x) => x.gain[0] > 1e-12 || x.gain[1] > 1e-12 || gemCapBreak(x.s)).map((x) => x.s);
  const seen = new Set<string>();
  const list: GemAlternative[] = [];
  const base = setGem(b, slot, i, null);
  for (const seed of pool.slice(0, n + 3)) {
    const g = completeGem(b, slot, i, r, evalP, pool, [idealLine(base, slot, i, { r, l: [] }, seed, r)]);
    const key = g.l.map((l) => l.s).sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const build = setGem(b, slot, i, g);
    list.push({ gem: g, rel: relative(cur, evalP(build)[0]), build, ideal: true });
  }
  list.sort((u, v) => v.rel - u.rel);
  return { rarity: r, current: cur, list: list.slice(0, n) };
}

/** essencial: tirar a linha piora o objetivo; complementar: só a nota secundária (sobrevivência, SP…);
 *  flexível: nada muda — pode ser trocada por outro status válido sem comprometer a build */
export type GemLineKind = 'essencial' | 'complementar' | 'flexivel';
let classCache = new WeakMap<BuildState, Map<string, Map<string, GemLineKind>>>();
onDataReset(() => { heroCache = new WeakMap(); altCache = new WeakMap(); classCache = new WeakMap(); });
/**
 * Classifica cada linha de cada gema da build pelo motor, por remoção CUMULATIVA: as linhas marcadas como
 * flexíveis podem sair TODAS juntas sem mudar objetivo nem nota secundária (uma linha repetida acima do teto
 * não esconde a que de fato rende). Ordem de teste: sem efeito no combate → status acima do teto da soma →
 * menor valor relativo → última posição. Chave "slot:casa:linha". Resultado guardado por build (tooltip).
 */
export function classifyGemLines(b: BuildState, c: CompareCtx, only?: { slot: EquipSlot; i: number }): Map<string, GemLineKind> {
  const ck = `${c.objective}`;
  let byCtx = classCache.get(b);
  if (!byCtx) classCache.set(b, (byCtx = new Map()));
  let all = byCtx.get(ck);
  if (!all) {
    all = new Map();
    const evalP = gemPairFn(c);
    const lines: { key: string; slot: EquipSlot; i: number; j: number; s: string; v: number }[] = [];
    for (const [slot, pc] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
      (pc?.gemas ?? []).forEach((g, i) => g.l.forEach((l, j) => lines.push({ key: `${slot}:${i}:${j}`, slot, i, j, s: l.s, v: l.v })));
    }
    const cap = (st: string) => (gd().gems.somaLinhas ?? Infinity) * (gemStatus(st)?.faixa.mythic?.[1] ?? Infinity);
    const over = (st: string) => gemStatusSum(b.eq, st) > cap(st) + 1e-9;
    const rel = (x: { s: string; v: number }) => x.v / (gemStatus(x.s)?.faixa.mythic?.[1] ?? 1);
    const order = [...lines].sort((x, y) => (gemHasEffect(x.s) ? 1 : 0) - (gemHasEffect(y.s) ? 1 : 0) || (over(y.s) ? 1 : 0) - (over(x.s) ? 1 : 0) || rel(x) - rel(y) || y.j - x.j);
    const removed = new Set<string>();
    const without = (extra: string) => {
      const eq = { ...b.eq };
      for (const [slot, pc] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
        if (!pc?.gemas?.length) continue;
        const gs = pc.gemas.map((g, i) => ({ r: g.r, l: g.l.filter((_, j) => { const k = `${slot}:${i}:${j}`; return k !== extra && !removed.has(k); }) })).filter((g) => g.l.length);
        const { gemas: _g, ...rest } = pc;
        void _g;
        eq[slot] = gs.length ? { ...rest, gemas: gs } : rest;
      }
      return { ...b, eq };
    };
    let cur = evalP(b);
    for (const x of order) {
      if (!gemHasEffect(x.s)) { all.set(x.key, 'flexivel'); removed.add(x.key); continue; }
      const v = evalP(without(x.key));
      if (cur[0] > v[0] + 1e-9) all.set(x.key, 'essencial');
      else if (cur[1] > v[1] + 1e-9) all.set(x.key, 'complementar');
      else { all.set(x.key, 'flexivel'); removed.add(x.key); cur = v; }
    }
    byCtx.set(ck, all);
  }
  if (!only) return all;
  return new Map([...all].filter(([k]) => k.startsWith(`${only.slot}:${only.i}:`)));
}

export interface GemContribution {
  /** nota do objetivo com ÷ sem a gema (resto igual) */
  rel: number;
  dps: number; dpsBoss: number; heal: number; potency: number; ehp: number; ehpMag: number;
  /** por linha: quanto do valor rende (fator do teto da soma) e se a linha tem efeito no combate */
  lines: { s: string; v: number; rende: number; effect: boolean }[];
}
/**
 * Contribuição INDIVIDUAL da gema i: build completa com a gema × a mesma build sem ela (as outras gemas,
 * peças, cartas e habilidades iguais). Não é a contribuição conjunta de todas as gemas.
 */
export function gemContribution(b: BuildState, slot: EquipSlot, i: number, c: CompareCtx): GemContribution | null {
  const g = b.eq[slot]?.gemas?.[i];
  if (!g) return null;
  const o = { objective: c.objective, alvo: b.alvo };
  const a = measure(b, o), z = measure(setGem(b, slot, i, null), o);
  const d = (x: number, y: number) => (y > 0 ? x / y - 1 : 0);
  const sc = gemScale(toHero(b)) ?? {};
  return {
    rel: relative(score(z, c), score(a, c)),
    dps: d(a.dps, z.dps), dpsBoss: d(a.dpsBoss, z.dpsBoss), heal: d(a.heal, z.heal), potency: d(a.potency, z.potency), ehp: d(a.ehp, z.ehp), ehpMag: d(a.ehpMag, z.ehpMag),
    lines: g.l.map((l) => ({ s: l.s, v: l.v, rende: l.v * (sc[l.s] ?? 1), effect: gemHasEffect(l.s) })),
  };
}
/**
 * Por que a casa i está vazia (ou a gema tem linhas livres): null quando alguma linha ainda melhora a build.
 * Mesmos motivos do gerador (FREE_REASON_TEXT em gemOpt.ts).
 */
export function gemFreeReason(b: BuildState, slot: EquipSlot, i: number, c: CompareCtx): FreeReason | null {
  const p = b.eq[slot];
  const t = p && gemTypeOfItem(p.aegis);
  if (!p || !t) return null;
  const r = p.gemas?.[i]?.r ?? gemCompareRarity(c);
  const g = p.gemas?.[i] ?? { r, l: [] };
  if (g.l.length >= gemLineCount(r)) return null;
  const evalP = gemPairFn(c);
  const now = evalP(b);
  const others = (p.gemas ?? []).filter((_, k) => k !== i);
  const cands = gemStatusFor(t, r).filter((x) => gemHasEffect(x.s) && !g.l.some((l) => l.s === x.s)).map((x) => x.s);
  const cap = (s: string) => (gd().gems.somaLinhas ?? Infinity) * (gemStatus(s)?.faixa.mythic?.[1] ?? Infinity);
  const room = cands.filter((s) => gemCapBreak(s) || gemStatusSum(b.eq, s) < cap(s) - 1e-9);
  for (const s of room) {
    const ng: Gem = { r, l: [...g.l, idealLine(b, slot, i, g, s, r)] };
    if (gemProblems(ng, t, others).length) continue;
    if (lexGt(evalP(setGem(b, slot, i, ng)), now)) return null;
  }
  if (!room.length) return 'teto';
  const fam = gd().gems.familias;
  const famFull = (s: string) => fam.some((f) => f.membros.includes(s) && f.membros.reduce((a, m) => a + Math.min(gemStatusSum(b.eq, m), cap(m)) / (gemStatus(m)?.faixa.mythic?.[1] ?? 1), 0) >= f.linhas - 1e-9);
  return room.every(famFull) ? 'familia' : 'sem-ganho';
}
/** Alternativas para a linha j da gema i: outros status (valor máximo) e o valor máximo do status atual. */
export function gemLineAlternatives(b: BuildState, slot: EquipSlot, i: number, j: number, c: CompareCtx, n = 5) {
  const p = b.eq[slot]!;
  const g = p.gemas![i];
  const t = gemTypeOfItem(p.aegis)!;
  const evalS = gemScoreFn(c);
  const cur = evalS(b);
  const others = (p.gemas ?? []).filter((_, k) => k !== i);
  const out: { line: GemLine; rel: number; build: BuildState }[] = [];
  for (const st of gemStatusFor(t, g.r).filter((x) => gemHasEffect(x.s))) {
    const line = { s: st.s, v: st.faixa[g.r]![1] };
    if (st.s === g.l[j].s && line.v === g.l[j].v) continue;
    const ng: Gem = { r: g.r, l: g.l.map((l, q) => (q === j ? line : l)) };
    if (gemProblems(ng, t, others).length) continue;
    const build = setGem(b, slot, i, ng);
    out.push({ line, rel: relative(cur, evalS(build)), build });
  }
  return out.sort((u, v) => v.rel - u.rel).slice(0, n);
}
