// =============================================================================
// Gerador automático de builds.
//
// Não é IA nem otimização global: é busca local sobre o MESMO motor validado
// contra o simulador oficial. Cada candidato é avaliado pelo motor e pontuado
// pelo objetivo escolhido. As fórmulas de PONTUAÇÃO dos objetivos (pesos de
// dano × sobrevivência, cura estimada) são
// heurísticas do RagnaForge; os valores de dano, HP, velocidade etc. que
// entram nelas são os do motor oficial.
//
// Fluxo: habilidades (aprende tudo para poder escolher) → rascunho de
// atributos → equipamentos/cartas/marcos → rodadas conjuntas (habilidades →
// atributos → equipamentos) até parar de melhorar → teste de rotações
// alternativas, cada uma com equipamento e atributos próprios → enxuga os
// níveis de habilidade para caber nos pontos do jogo SEM tirar nada do loadout.
// =============================================================================
import { gd, onDataReset } from './data';
import {
  canEquip, cardFits, classList, equipped, foodBuffs, learnWithPrereqs, skillDef, skillTree, statCost, statCap,
  STAT_KEYS, totalSkillPoints, traitOptions, skillTotalCost, isTwoHanded, kindOfSkill, heroRamo,
} from './rules';
import { AGI_MIN, agiImpossibleReason, agiOfBuild, agiOfHero, agiValidFast, type AgiBreakdown } from './agiRule';
import { buffPotency, combatSheet, computeSheet, defenseOnSheet, fightOnSheet, partyBuffs, supportBuffs } from './calculator';
import { emptyBuild, toHero, baseHero, type BuildPiece, type BuildState } from './build';
import { gemIdealValue, gemLineCount, gemRarities, gemSockets, gemStatus, gemTypeOfItem } from './gems';
import { healPerSecond } from './estimates';
import { FREE_REASON_TEXT, optimizeHeroGems, type GemOptReport } from './gemOpt';
import type { EquipSlot, Gem, GemLine, GemRarity, LoadoutKind, Ramo, Stats, StatKey, Target } from '../types/game';

/** 'hibrido' é interno (funções de party): dano e buffs de grupo juntos. */
export type Objective = 'dps' | 'suporte' | 'cura' | 'tanque' | 'hibrido';

export const OBJECTIVES: { key: Objective; nome: string; desc: string }[] = [
  { key: 'dps', nome: 'DPS', desc: 'Maior dano por segundo contra o alvo escolhido no painel de resultados.' },
  { key: 'suporte', nome: 'Suporte', desc: 'Potência e tempo ativo dos buffs de grupo, e sobrevivência.' },
  { key: 'cura', nome: 'Cura', desc: 'Cura por segundo estimada (skills de cura + curas de buff), recarga, SP e sobrevivência.' },
  { key: 'tanque', nome: 'Tanque', desc: 'Vida efetiva física e mágica, redução de dano e reflexão.' },
];

/** Elementos que o jogador travou (cadeado). */
export interface GenLocks {
  slots?: EquipSlot[];
  cards?: EquipSlot[];
  skills?: string[];
  stats?: StatKey[];
  archetype?: boolean;
  /** gemas travadas: "slot:casa" (gema inteira) ou "slot:casa:linha" (só aquela linha) */
  gems?: string[];
  /** pet travado: o gerador mantém o pet da build (ou a ausência dele) */
  pet?: boolean;
}

export interface GenOptions {
  chave: string;
  gender: 'm' | 'f';
  lv?: number;
  objective: Objective;
  cores?: string[];
  supports?: string[];
  passives?: string[];
  allowMythicEquip: boolean;
  allowMythicCards: boolean;
  /** false = gera sem cartas nos equipamentos */
  useCards?: boolean;
  /** true = só cartas épicas ou inferiores (sem lendárias e míticas) */
  cardsUpToEpic?: boolean;
  maxRefine: number;
  maxAwaken: number;
  /** raridade máxima das gemas (cumulativo, como as cartas); ausente/'none' = sem gemas */
  gemMax?: 'none' | GemRarity;
  /** @deprecated "Prioridade de movimento" foi removida (a regra global de AGI mínima a substitui). Aceita e
   *  ignorada para builds, links e configurações antigas que ainda mandam o campo. */
  speedPriority?: 0 | 1 | 2;
  archetype?: string | null;
  /** Alvo para o objetivo DPS (id de targets.json). */
  alvo?: string;
  foods?: string[];
  asc?: Record<string, number>;
  ramo?: Ramo;
  /** Build atual (ponto de partida ao otimizar; fonte dos itens travados ao gerar). */
  base?: BuildState;
  /** true = gerar do zero mantendo só o que está travado; false = otimizar a partir da build. */
  fresh?: boolean;
  locks?: GenLocks;
  /** Profundidade da busca (1 = rápida, 2 = padrão). */
  depth?: 1 | 2;
  /** Party: builds dos aliados (os buffs de grupo deles entram na conta, como no motor do jogo). */
  allies?: BuildState[];
  /** Party: DPS principal que recebe os buffs. A nota do suporte passa a ser o dano real que ele
   *  tira dos buffs (motor do jogo), e não a potência genérica. */
  beneficiary?: BuildState;
  /** Endgame: alvo explícito (ex.: chefe do World Boss ou do Guild Boss). Vale como alvo principal E como
   *  chefe (o DPS do beneficiário também é medido contra ele). Ausente = alvos de sempre (faixa de nível). */
  targetOverride?: Target;
  /** Endgame: vários beneficiários (Torre: os dois DPS; DPS da Party: os aliados de dano). Substitui
   *  `beneficiary` quando presente. O dano de cada um é medido pelo motor com os buffs da equipe. */
  beneficiaries?: BuildState[];
  /** Como juntar o dano dos beneficiários: 'sum' (dano somado) ou 'geo' (média geométrica, para que
   *  TODOS ganhem; usado na Torre). Padrão: 'sum'. */
  benefMode?: 'sum' | 'geo';
  /** identificador dos dados da página que pediu a geração (o worker confere se carregou os mesmos dados) */
  dataId?: string;
}

export interface GenProgress {
  stage: string;
  pct: number;
}

export interface GenResult {
  build: BuildState;
  score: number;
  metrics: Metrics;
  notes: string[];
  summary: string[];
  complete: boolean;
  evaluations: number;
  skillPointsUsed: number;
  skillPointsGame: number;
  seconds: number;
  /** gemas: casas, linhas e motivo das linhas livres (só com gemas) */
  gemReport?: GemOptReport;
  /** regra global de AGI na build final (base, equipamentos até +15, válida, total da ficha) */
  agi: AgiBreakdown;
  /** por que a regra não foi cumprida (impossível pelas travas/nível, ou a busca não achou) */
  agiProblem?: string;
}

export interface Metrics {
  dps: number;
  dpsBoss: number;
  speed: number;
  ehp: number;
  ehpMag: number;
  sustain: number;
  cdr: number;
  potency: number;
  partyBuffs: number;
  /** ESTIMATIVA: cura por segundo (skills de cura aliada + heal_pct dos buffs). */
  heal: number;
  reflect: number;
  /** Party: DPS do beneficiário contra o chefe da faixa, com os buffs da equipe (inclusive os deste herói). */
  benefDps?: number;
  /** AGI válida da regra global (base + equipamentos até +15; ver agiRule.ts) */
  agiValid: number;
  /** AGI que falta para a regra global (0 = cumpre) */
  agiShort: number;
}


// ---------------------------------------------------------------------------
// Alvos por objetivo
// ---------------------------------------------------------------------------
function bandTarget(lv: number, tipo: Target['tipo']): Target {
  const list = gd().targets.targets.filter((t) => t.tipo === tipo).sort((a, b) => a.nivel - b.nivel);
  const ok = list.filter((t) => t.nivel <= lv + 5);
  return ok[ok.length - 1] ?? list[0] ?? gd().targets.targets[0];
}

export function objectiveTargets(o: Pick<GenOptions, 'objective' | 'alvo' | 'targetOverride'>, lv: number) {
  const mob = bandTarget(lv, 'comum');
  if (o.targetOverride) return { boss: o.targetOverride, mob, main: o.targetOverride };
  const boss = bandTarget(lv, 'chefe');
  const chosen = gd().targets.targets.find((t) => t.id === o.alvo);
  const main = o.objective === 'dps' ? (chosen ?? boss) : boss;
  return { boss, mob, main };
}

// ---------------------------------------------------------------------------
// Métricas e pontuação
// ---------------------------------------------------------------------------
let heroCache = new WeakMap<BuildState, Map<string, ReturnType<typeof toHero>>>();
/** toHero com cache (aliados e beneficiário não mudam durante uma geração). */
function cachedHero(b: BuildState, id: string) {
  let m = heroCache.get(b);
  if (!m) heroCache.set(b, (m = new Map()));
  let h = m.get(id);
  if (!h) m.set(id, (h = toHero(b, id)));
  return h;
}

export function measure(b: BuildState, o: Pick<GenOptions, 'objective' | 'alvo' | 'speedPriority' | 'allies' | 'beneficiary' | 'beneficiaries' | 'benefMode' | 'targetOverride'>, tg = objectiveTargets(o, toHero(b).baseLevel)): Metrics {
  const hero = toHero(b);
  const bens = o.beneficiaries?.length ? o.beneficiaries : o.beneficiary ? [o.beneficiary] : [];
  const benHeroes = bens.map((x, i) => cachedHero(x, i ? `ben${i}` : 'ben'));
  const ben = benHeroes[0] ?? null;
  const team = [hero, ...benHeroes, ...(o.allies ?? []).map((a, i) => cachedHero(a, `a${i}`))];
  const buffs = [...partyBuffs(team, hero), ...foodBuffs(b.com)];
  const sheet = computeSheet(hero, team.length > 1 ? { buffFrom: team } : {});
  const cs = combatSheet(hero, buffs);
  const def = defenseOnSheet(cs);
  const lv = hero.baseLevel;
  const main = fightOnSheet(cs, lv, tg.main.mob, tg.main.chefe);
  const bossDps = tg.main === tg.boss ? main.dps : fightOnSheet(cs, lv, tg.boss.mob, true).dps;
  const pot = buffPotency(hero);
  const party = supportBuffs(hero).filter((s) => (skillDef(s.id)?.scope ?? 'party') === 'party');
  const heal = healPerSecond(hero, sheet, def.cdr, pot, cs.gear.hps ?? 0);
  return {
    dps: main.dps, dpsBoss: bossDps, speed: sheet.speed,
    ehp: sheet.maxHp / Math.max(0.01, def.red), ehpMag: sheet.maxHp / Math.max(0.01, def.redMag),
    sustain: main.sustain, cdr: def.cdr, potency: pot,
    partyBuffs: party.reduce((s, p) => s + p.lv * pot * Math.min(1, p.durationS / Math.max(1, p.cooldownS)), 0),
    heal,
    reflect: def.reflect,
    benefDps: ben ? joinBenef(benHeroes.map((h, i) => beneficiaryDps(h, bens[i], team, tg.boss)), o.benefMode) : undefined,
    ...agiMetrics(hero),
  };
}

/** dano dos beneficiários: soma ou média geométrica (todos precisam ganhar) */
function joinBenef(list: number[], mode: GenOptions['benefMode']): number {
  if (list.length <= 1) return list[0] ?? 0;
  if (mode === 'geo') return Math.exp(list.reduce((s, x) => s + Math.log(Math.max(1e-9, x)), 0) / list.length);
  return list.reduce((s, x) => s + x, 0);
}

/** regra global de AGI (agiRule.ts) */
function agiMetrics(hero: ReturnType<typeof toHero>) {
  const r = agiOfHero(hero);
  return { agiValid: r.valid, agiShort: r.short };
}

/** DPS do beneficiário contra o chefe, com os buffs que chegam nele vindos da equipe. */
/**
 * Cache EXATO do dano do beneficiário: ele só depende do próprio beneficiário (fixo durante uma geração), dos buffs
 * que chegam nele e do alvo. A maioria das candidatas do suporte (atributos, peças, cartas que não mexem nos buffs
 * nem na potência) manda exatamente os mesmos buffs, então o combate do beneficiário não precisa ser refeito.
 */
let benCache = new WeakMap<BuildState, Map<string, number>>();
onDataReset(() => { heroCache = new WeakMap(); benCache = new WeakMap(); });
let benCacheOn = true;
/** testes/benchmark: liga/desliga o cache do dano do beneficiário (o resultado tem de ser idêntico) */
export function setBeneficiaryCache(on: boolean) { benCacheOn = on; }
function beneficiaryDps(ben: ReturnType<typeof toHero>, bb: BuildState, team: ReturnType<typeof toHero>[], boss: Target) {
  const buffs = [...partyBuffs(team, ben), ...foodBuffs(bb.com)];
  let m = benCache.get(bb);
  if (!m) benCache.set(bb, (m = new Map()));
  const k = boss.id + '|' + JSON.stringify(buffs);
  const hit = benCacheOn ? m.get(k) : undefined;
  if (hit !== undefined) return hit;
  const dps = fightOnSheet(combatSheet(ben, buffs), ben.baseLevel, boss.mob, true).dps;
  if (m.size > 20000) m.clear();
  m.set(k, dps);
  return dps;
}

const L = (x: number) => Math.log(Math.max(1e-9, x));

/** cyrb53: hash de 53 bits (chave do cache de avaliações do gerador) */
export function hash53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** Pontuação do objetivo (heurística do RagnaForge, não é fórmula do jogo). */
export function score(m: Metrics, o: Pick<GenOptions, 'objective' | 'speedPriority'>): number {
  // a regra global de AGI NÃO entra aqui: esta nota também mede builds manuais (comparações, eficiência,
  // análise), que não são obrigadas a cumprir a regra. O gerador trata a regra em evalBoth (ensureAgi).
  return baseScore(m, o);
}

function baseScore(m: Metrics, o: Pick<GenOptions, 'objective' | 'speedPriority'>): number {
  // a "prioridade de movimento" saiu: velocidade não tem peso próprio (a regra global de AGI a substitui)
  const speedW = 0;
  const ehp = 0.65 * L(m.ehp) + 0.35 * L(m.ehpMag);
  if (m.benefDps !== undefined) {
    // party: suporte e cura existem para o DPS principal; o dano próprio só desempata.
    // Híbrido conta os dois (o dano dele também é da equipe).
    const ben = L(m.benefDps);
    if (o.objective === 'cura') return L(1 + m.heal) + 0.5 * ben + 0.3 * ehp + 0.3 * L(m.sustain) + 0.02 * L(m.dpsBoss);
    if (o.objective === 'suporte') return ben + 0.25 * ehp + 0.15 * L(m.sustain) + speedW * 0.2 * L(m.speed) + 0.02 * L(m.dpsBoss);
    if (o.objective === 'hibrido') return L(m.benefDps + m.dpsBoss) + 0.2 * ehp + 0.15 * L(m.sustain);
  }
  switch (o.objective) {
    case 'dps':
      return L(m.dps) + speedW * 0.3 * L(m.speed);
    case 'suporte':
      return L(1 + m.partyBuffs) + 0.6 * L(m.potency) + 0.35 * ehp + 0.1 * L(m.dpsBoss) + speedW * 0.3 * L(m.speed);
    case 'cura':
      return L(1 + m.heal) + 0.3 * L(m.potency) + 0.4 * L(m.sustain) + 0.35 * ehp + speedW * 0.3 * L(m.speed);
    case 'hibrido':
      return 0.6 * L(m.dps) + 0.4 * (L(1 + m.partyBuffs) + 0.6 * L(m.potency)) + 0.2 * ehp + speedW * 0.2 * L(m.speed);
    case 'tanque':
      return 0.6 * L(m.ehp) + 0.4 * L(m.ehpMag) + 0.15 * L(1 + m.reflect) + 0.08 * L(m.dpsBoss) + speedW * 0.2 * L(m.speed);
  }
}

/**
 * Nota SECUNDÁRIA (heurística do RagnaForge): só desempata quando a nota do objetivo fica igual. Serve para
 * escolher, entre opções que não mudam o objetivo (ex.: uma linha de gema de HP numa build de DPS cujo dano
 * não depende de HP), a que ajuda em algo real no motor: sobrevivência, SP, velocidade, dano, cura e buffs.
 * Nunca troca uma opção melhor para o objetivo por outra melhor só aqui.
 */
export function secondaryScore(m: Metrics): number {
  return 0.35 * L(m.ehp) + 0.25 * L(m.ehpMag) + 0.1 * L(m.sustain) + 0.1 * L(m.speed) + 0.1 * L(m.dpsBoss) + 0.05 * L(1 + m.heal) + 0.05 * L(m.potency);
}
/** a é melhor que b? (objetivo primeiro; a nota secundária só desempata) */
export function lexBetter(a: readonly [number, number], b: readonly [number, number], eps = 1e-12): boolean {
  if (a[0] > b[0] + eps) return true;
  if (a[0] < b[0] - eps) return false;
  return a[1] > b[1] + eps;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const clone = (b: BuildState): BuildState => JSON.parse(JSON.stringify(b));
const RAR_ORDER: Record<string, number> = { mythic: 0, legendary: 1, epic: 2, rare: 3, uncommon: 4, common: 5 };
const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'armor', 'garment', 'shoes', 'headTop', 'headMid', 'headLow', 'acc1', 'acc2'];
const LO_KEY: Record<LoadoutKind, 'cores' | 'supports' | 'passives'> = { core: 'cores', support: 'supports', passive: 'passives' };
const KIND_SLOT: Record<LoadoutKind, 'CORE' | 'ENGINE' | 'SPICE'> = { core: 'CORE', support: 'ENGINE', passive: 'SPICE' };

function combos<T>(list: T[], k: number, limit = 300): T[][] {
  const out: T[][] = [];
  const rec = (start: number, cur: T[]) => {
    if (out.length >= limit) return;
    if (cur.length === k) { out.push([...cur]); return; }
    for (let i = start; i < list.length; i++) rec(i + 1, [...cur, list[i]]);
  };
  rec(0, []);
  return out;
}
function perms<T>(list: T[], k: number, limit = 400): T[][] {
  const out: T[][] = [];
  const rec = (cur: T[]) => {
    if (out.length >= limit) return;
    if (cur.length === k) { out.push([...cur]); return; }
    for (const x of list) if (!cur.includes(x)) rec([...cur, x]);
  };
  rec([]);
  return out;
}

interface Ctx {
  o: GenOptions;
  evalB: (x: BuildState) => number;
  /** [nota do objetivo, nota secundária] (a secundária só desempata: ver secondaryScore) */
  evalBoth: (x: BuildState) => [number, number];
  /** última otimização das gemas: raridade, status úteis sem vaga e relatório */
  gem?: { r: GemRarity; spare: string[]; report: GemOptReport };
  slots: Record<LoadoutKind, number>;
  /** habilidades fixas por tipo (escolhidas à mão ou travadas), na ordem */
  fixed: Record<LoadoutKind, string[]>;
  lockedStats: Set<StatKey>;
  lockedSlots: Set<EquipSlot>;
  lockedCards: Set<EquipSlot>;
  /** gemas/linhas travadas (chaves de GenLocks.gems) */
  lockedGems: Set<string>;
  progress: (stage: string, pct: number) => Promise<void>;
}

// ---------------------------------------------------------------------------
export async function generate(o: GenOptions, onProgress: (p: GenProgress) => void = () => {}): Promise<GenResult> {
  const t0 = Date.now();
  const notes: string[] = [];
  let evals = 0;
  const entry = classList(o.gender).find((c) => c.chave === o.chave);
  if (!entry) throw new Error('Classe inválida');
  const locks = o.locks ?? {};
  let b = o.base && o.base.chave === o.chave ? clone(o.base) : emptyBuild(o.chave, o.gender);
  b.gender = o.gender;
  if (o.lv != null) b.lv = o.lv; else delete b.lv;
  if (o.ramo && entry.line === 'Ninja') b.ramo = o.ramo;
  if (o.alvo) b.alvo = o.alvo;
  b.com = o.foods ?? b.com ?? [];
  b.asc = o.asc ?? b.asc ?? {};
  if (!locks.archetype) b.arq = o.archetype ?? null;
  const hero0 = baseHero(b);
  const tg = objectiveTargets(o, hero0.baseLevel);
  if (!o.alvo) b.alvo = tg.main.id;
  const slots = gd().classes.loadoutSlots[entry.fase];
  const progress = async (stage: string, pct: number) => {
    onProgress({ stage, pct: Math.min(100, Math.round(pct)) });
    await new Promise((r) => setTimeout(r, 0));
  };
  // cache: a mesma build (mesmo conteúdo) não é recalculada
  // (nota do objetivo e nota secundária de desempate, calculadas da mesma medição)
  // chave = hash de 53 bits do conteúdo da build (antes era o JSON inteiro: até 60 mil strings de 2–5 KB por
  // geração, centenas de MB por worker). Mesmo resultado; colisão de 53 bits é desprezível.
  const memo = new Map<number, [number, number]>();
  const baseAgi = baseHero(b).stats.agi;
  const ramo0 = heroRamo(toHero(b));
  /**
   * Regra global de AGI como RESTRIÇÃO (não só penalidade): se a build candidata ficou abaixo da AGI válida
   * mínima (ex.: trocou uma peça com AGI, tirou pontos de AGI), compra os pontos que faltam — primeiro dos
   * pontos livres, depois do atributo cuja retirada menos piora a nota (medido pelo motor). Altera x no lugar,
   * então quem aceita a candidata leva a versão que cumpre a regra. Devolve false se não dá (AGI travada,
   * teto do atributo, pontos insuficientes).
   */
  const ensureAgi = (x: BuildState): boolean => {
    const short = AGI_MIN - agiValidFast(x, baseAgi, ramo0);
    if (short <= 0) return true;
    if (lockedStats.has('agi')) return false;
    const base = baseHero(x).stats;
    const stats: Stats = { ...(x.stats ?? base) };
    const target = stats.agi + short;
    if (target > statCap()) return false;
    let cost = 0;
    for (let v = stats.agi; v < target; v++) cost += statCost(v);
    let free = freePoints(x, stats);
    stats.agi = target;
    const donors = STAT_KEYS.filter((k) => k !== 'agi' && !lockedStats.has(k));
    while (free < cost) {
      let best: { k: StatKey; s: number; refund: number; v: number } | null = null;
      for (const k of donors) {
        if (stats[k] <= base[k]) continue;
        // tira até 5 pontos (ou o que falta) do atributo k e mede
        let v = stats[k], refund = 0;
        while (v > base[k] && free + refund < cost && stats[k] - v < 5) { v--; refund += statCost(v); }
        const y = { ...x, stats: { ...stats, [k]: v } };
        evals++;
        const sc = score(measure(y, o, tg), o);
        if (!best || sc > best.s) best = { k, s: sc, refund, v };
      }
      if (!best) return false;
      stats[best.k] = best.v;
      free += best.refund;
    }
    x.stats = stats;
    return true;
  };
  const evalBoth = (x: BuildState): [number, number] => {
    const feasible = ensureAgi(x);
    const k = hash53(JSON.stringify(x));
    const hit = memo.get(k);
    if (hit !== undefined) return hit;
    evals++;
    const m = measure(x, o, tg);
    // inviável pela regra de AGI (travas/pontos): perde de qualquer build válida, mas ainda ordena entre inviáveis
    const v: [number, number] = feasible && m.agiShort <= 0 ? [score(m, o), secondaryScore(m)] : [score(m, o) - 1000 - m.agiShort, secondaryScore(m)];
    if (memo.size > 60000) memo.clear();
    memo.set(k, v);
    return v;
  };
  const evalB = (x: BuildState) => evalBoth(x)[0];

  // ---- bloqueios vindos da build atual --------------------------------------
  const lockedSlots = new Set<EquipSlot>((locks.slots ?? []).filter((s) => o.base?.eq[s]));
  const lockedCards = new Set<EquipSlot>((locks.cards ?? []).filter((s) => o.base?.eq[s]?.cards.length));
  const lockedStats = new Set<StatKey>(o.base?.stats ? (locks.stats ?? []) : []);
  if (!o.base) b.eq = {};
  else if (o.fresh) for (const s of Object.keys(b.eq) as EquipSlot[]) if (!lockedSlots.has(s)) delete b.eq[s];
  for (const s of Object.keys(b.eq) as EquipSlot[]) {
    const p = b.eq[s]!;
    if (!canEquip(toHero(b), p.aegis).ok) {
      if (lockedSlots.has(s)) notes.push(`${gd().items.equip[p.aegis]?.name ?? p.aegis} (travado) não pode ser usado por ${entry.nome} neste nível, removido.`);
      lockedSlots.delete(s);
      delete b.eq[s];
    }
  }
  // cadeado × "Até lendários": a peça travada é mantida (o cadeado manda) e o conflito é informado
  if (!o.allowMythicEquip)
    for (const s of lockedSlots) {
      const it = gd().items.equip[b.eq[s]!.aegis];
      if (it?.rarity === 'mythic') notes.push(`${it.name} é mítico e está travado: foi mantido, embora a geração esteja em "Até lendários". Destrave a peça para gerar só com lendários ou inferiores.`);
    }
  if (!lockedStats.size && !o.base) b.stats = null;

  // ---- habilidades: aprende tudo (para escolher), fixa as escolhidas -------
  await progress('Lendo a árvore de habilidades', 2);
  const tree = skillTree(toHero(b));
  const treeIds = new Set(tree.map((t) => t.id));
  const all: Record<string, number> = {};
  for (const t of tree) all[t.id] = t.maxLv;
  const lockedSkills = (locks.skills ?? []).filter((id) => o.base && (o.base.skillLv[id] ?? 0) > 0);
  const fixed: Record<LoadoutKind, string[]> = { core: [], support: [], passive: [] };
  const want: Record<LoadoutKind, string[]> = { core: o.cores ?? [], support: o.supports ?? [], passive: o.passives ?? [] };
  for (const id of lockedSkills) want[kindOfSkill(id)].push(id);
  for (const k of ['core', 'support', 'passive'] as LoadoutKind[]) {
    for (const id of want[k]) {
      if (!treeIds.has(id)) { notes.push(`${skillDef(id)?.name ?? id} não existe na árvore de ${entry.nome}, ignorada.`); continue; }
      if (kindOfSkill(id) !== k) continue;
      if (fixed[k].includes(id)) continue;
      if (fixed[k].length >= slots[k]) { notes.push(`${skillDef(id)?.name ?? id}: só cabem ${slots[k]} habilidade(s) desse tipo, ignorada.`); continue; }
      fixed[k].push(id);
    }
  }
  b.skillLv = { ...all };
  b.lo = {};
  for (const k of ['core', 'support', 'passive'] as LoadoutKind[]) if (fixed[k].length) b.lo[LO_KEY[k]] = [...fixed[k]];
  const lockedGems = new Set<string>((locks.gems ?? []).filter((k) => { const [s, i] = k.split(':'); return !!o.base?.eq[s as EquipSlot]?.gemas?.[+i]; }));
  // gemas: as travadas ficam; as demais saem (com "Sem") ou são refeitas no fim
  for (const s of Object.keys(b.eq) as EquipSlot[]) b.eq[s] = keepLockedGems(b.eq[s]!, s, lockedGems);
  const ctx: Ctx = { o, evalB, evalBoth, slots, fixed, lockedStats, lockedSlots, lockedCards, lockedGems, progress };

  // ---- rascunho de atributos e equipamentos --------------------------------
  await progress('Distribuindo atributos (rascunho)', 5);
  b = await allocateStats(b, ctx, 20);
  b = fillLoadout(b, ctx, tree);
  await progress('Testando equipamentos', 8);
  b = await optimizeGear(b, ctx, 2, (p) => progress('Testando equipamentos', 8 + p * 22));

  // ---- rodadas conjuntas ----------------------------------------------------
  let cur = evalB(b);
  const rounds = o.depth === 1 ? 1 : 3;
  let coreRank: { cores: string[]; s: number }[] = [];
  for (let r = 0; r < rounds; r++) {
    const base = 30 + r * 15;
    await progress(`Rodada ${r + 1}: escolhendo habilidades`, base);
    const sk = chooseSkills(b, ctx, tree);
    b = sk.build;
    if (r === 0) coreRank = sk.coreRank;
    await progress(`Rodada ${r + 1}: atributos`, base + 5);
    b = await allocateStatsSeeds(b, ctx);
    await progress(`Rodada ${r + 1}: equipamentos`, base + 10);
    b = await optimizeGear(b, ctx, 1, (p) => progress(`Rodada ${r + 1}: equipamentos`, base + 10 + p * 5));
    const s = evalB(b);
    const gain = s - cur;
    cur = s;
    if (r > 0 && gain < 0.002) break;
  }

  // ---- rotações alternativas, cada uma otimizada por inteiro ---------------
  if (fixed.core.length < slots.core && coreRank.length > 1 && o.depth !== 1) {
    const curCores = (b.lo.cores ?? []).join('|');
    const alts = coreRank.filter((c) => c.cores.join('|') !== curCores).slice(0, 2);
    let i = 0;
    for (const alt of alts) {
      await progress(`Testando rotação alternativa ${++i}`, 78 + i * 4);
      let x = clone(b);
      x.lo = { ...x.lo, cores: alt.cores };
      x = await allocateStatsSeeds(x, ctx, true);
      x = await optimizeGear(x, ctx, 1, () => Promise.resolve());
      x = chooseSkills(x, ctx, tree, { keepCores: true }).build;
      const s = evalB(x);
      if (s > cur + 1e-9) { b = x; cur = s; }
    }
  }

  await progress('Ajuste fino', 88);
  b = await swapStats(b, ctx, 5, 40);

  // ---- refinamento conjunto peça + cartas + marcos (só aceita melhora) -------
  await progress('Equipamentos com cartas e marcos em conjunto', 90);
  const beforeJoint = evalB(b);
  const arqBefore = arqOf(b);
  let joint = await optimizeGear(b, ctx, 1, () => Promise.resolve(), { jointLast: true });
  if (arqOf(joint) !== arqBefore) {
    // a sinergia mudou (outro arquétipo): mais uma rodada de habilidades, atributos e equipamentos
    await progress('Sinergia mudou: rodada extra', 92);
    let extra = chooseSkills(joint, ctx, tree).build;
    extra = await allocateStatsSeeds(extra, ctx, true);
    extra = await optimizeGear(extra, ctx, 1, () => Promise.resolve(), { jointLast: true });
    if (evalB(extra) > evalB(joint)) joint = extra;
  }
  if (evalB(joint) > beforeJoint + 1e-9) b = await swapStats(joint, ctx, 5, 20);

  // ---- gemas: melhores linhas para o objetivo, na build inteira ---------------
  if (gemMaxRarity(o)) {
    await progress('Escolhendo as gemas', 92);
    let gb = optimizeGems(b, ctx);
    // refinamento conjunto: com as gemas no lugar, atributos, peças e cartas podem mudar (teto de recarga,
    // sinergias, um status que a gema já dá libera a carta para outro). A troca de peça enxerga as casas
    // novas (carryGems com os status sem vaga) e as gemas são refeitas em seguida. Medido (ablação, 18
    // configurações): a rodada de peças melhora 9; a variante com cartas e marcos em conjunto não melhorou
    // nenhuma a mais e custava ~22% do tempo, então ficou a rodada simples.
    await progress('Refinando a build com as gemas', 93);
    gb = await swapStats(gb, ctx, 5, 20);
    gb = await optimizeGear(gb, ctx, 1, () => Promise.resolve());
    gb = optimizeGems(gb, ctx, 'atual');
    // habilidades e ordem das Core com as gemas (só fica se melhorar; gemas refeitas para a rotação nova).
    // Medido: melhora 2 de 18 configurações (~2% de DPS no Espadachim), +~1,5 s por geração.
    const sk = chooseSkills(gb, ctx, tree).build;
    if (lexBetter(ctx.evalBoth(sk), ctx.evalBoth(gb))) {
      const sg = optimizeGems(await swapStats(sk, ctx, 5, 20), ctx, 'atual');
      if (lexBetter(ctx.evalBoth(sg), ctx.evalBoth(gb))) gb = sg;
    }
    if (lexBetter(ctx.evalBoth(gb), ctx.evalBoth(b))) b = gb;
  }

  // ---- enxuga níveis: equipadas + pré-requisitos + sinergias ----------------
  await progress('Conferindo pontos de habilidade', 95);
  b = fillLoadout(b, ctx, tree);
  const hero = toHero(b);
  const eq = { core: equipped(hero, 'core'), support: equipped(hero, 'support'), passive: equipped(hero, 'passive') };
  let levels: Record<string, number> = {};
  for (const id of [...eq.core, ...eq.support, ...eq.passive]) {
    levels = learnWithPrereqs(hero, id, all[id] ?? 1, levels);
    const syn = skillDef(id)?.sinergia as { skill: string } | undefined;
    if (syn && treeIds.has(syn.skill)) levels = learnWithPrereqs(hero, syn.skill, all[syn.skill] ?? 1, levels);
  }
  const before = evalB(b);
  const trimmed = clone(b);
  trimmed.skillLv = levels;
  trimmed.lo = { cores: eq.core, supports: eq.support, passives: eq.passive };
  if (evalB(trimmed) + 1e-6 >= before) b = trimmed;
  else {
    b.lo = { cores: eq.core, supports: eq.support, passives: eq.passive };
    notes.push('Algumas habilidades não equipadas influenciam o resultado (sinergia) e foram mantidas aprendidas.');
  }
  const spGame = totalSkillPoints(entry.fase);
  b = fitSkillPoints(b, spGame, ctx, tree);
  await progress('Otimizando com os níveis reais das habilidades', 97);
  b = optimizeRealLevels(b, spGame, ctx, tree);
  const spUsed = Object.entries(b.skillLv).reduce((s, [id, lv]) => s + skillTotalCost(id, lv), 0);
  if (spUsed > spGame) notes.push(`Mesmo com tudo no mínimo, o loadout usa ${spUsed} pontos de habilidade e o herói tem ${spGame} no jogo.`);

  // ---- pet: o que mais rende para o objetivo (só bônus de combate de quem carrega); travado = mantido
  if (!locks.pet) {
    const COMBATE = ['luk', 'crit', 'critDmg', 'aspdPct', 'dmgRed', 'maxHpPct', 'buffPotency', 'archetype'] as const;
    const pets = Object.entries(gd().companions.pets ?? {}).filter(([, p]) => COMBATE.some((k) => (p.buffs[k] ?? 0) !== 0)).map(([k]) => k);
    if (pets.length) {
      await progress('Escolhendo o pet', 98);
      let best = b, bs = ctx.evalBoth(b);
      for (const pid of [null, ...pets]) {
        const x = clone(b);
        if (pid) x.pet = pid; else delete x.pet;
        const s = ctx.evalBoth(x);
        if (lexBetter(s, bs)) { bs = s; best = x; }
      }
      b = best;
    }
  }
  // ---- conferência final ----------------------------------------------------
  const final = toHero(b);
  let complete = true;
  for (const k of ['core', 'support', 'passive'] as LoadoutKind[]) {
    const avail = tree.filter((t) => t.slot === KIND_SLOT[k]).length;
    const got = equipped(final, k).length;
    const need = Math.min(slots[k], avail);
    if (avail < slots[k]) notes.push(`${entry.nome} só tem ${avail} habilidade(s) de ${k === 'core' ? 'Core' : k === 'support' ? 'Support' : 'Passiva'} nesta fase (${slots[k]} slots).`);
    if (got < need) { complete = false; notes.push(`Faltou preencher ${need - got} slot(s) de ${k}.`); }
  }
  if (spUsed > spGame) complete = false;
  const emptySlots = SLOTS.filter((s) => !b.eq[s] && !(s === 'leftHand' && b.eq.rightHand && isTwoHanded(b.eq.rightHand.aegis)));
  for (const s of emptySlots) {
    const avail = Object.entries(gd().items.equip).filter(([a, it]) => it.builderSlots.includes(s) && canEquip(final, a).ok && (o.allowMythicEquip || it.rarity !== 'mythic')).map(([a]) => a);
    if (!avail.length) { notes.push(`Nenhum item de ${SLOT_PT[s]} disponível para ${entry.nome} no nível ${final.baseLevel}.`); continue; }
    // peça que não piora a nota entra; se todas pioram, o slot vazio é a escolha certa para o objetivo
    const cur = evalB(b);
    let best: BuildState | null = null;
    let bestS = -Infinity;
    for (const a of avail) {
      const x = clone(b);
      x.eq[s] = { aegis: a, refino: o.maxRefine, estrelas: o.maxAwaken, cards: [] };
      if (s === 'rightHand' && isTwoHanded(a)) delete x.eq.leftHand;
      const v = evalB(x);
      if (v > bestS) { bestS = v; best = x; }
    }
    if (best && bestS >= cur - 1e-9) b = best;
    else notes.push(`${SLOT_PT[s]} ficou vazio de propósito: todas as peças disponíveis pioram a nota deste objetivo para ${entry.nome}.`);
  }
  if (b.arq) {
    const row = combatSheet(final).spices.arquetipos?.find((r: { key: string }) => r.key === b.arq);
    if (row && !row.ok) notes.push(`O arquétipo ${row.nome} não ficou válido (${row.cond}; ${row.attr} mín. ${row.attrMin}). O motor usa o melhor arquétipo válido no lugar.`);
  }
  // gemas: polimento final com os níveis reais das habilidades e as peças finais (só aceita igual ou melhor)
  let gemReport: GemOptReport | undefined;
  if (gemMaxRarity(o)) {
    const gb = optimizeGems(b, ctx, 'polir');
    // gemas completas: o polimento completa com linhas flexíveis; se não for melhor, completa a build que ficou
    b = !lexBetter(ctx.evalBoth(b), ctx.evalBoth(gb)) ? gb : optimizeGems(b, ctx, 'completar');
    gemReport = ctx.gem?.report;
    if (gemReport) {
      const empty = gemReport.sockets - gemReport.filled;
      const why = [...new Set(gemReport.free.map((f) => FREE_REASON_TEXT[f.reason]))].join('; ');
      notes.push(`Gemas: ${gemReport.filled} de ${gemReport.sockets} casa(s) com gema, ${gemReport.lines} de ${gemReport.capacity} linha(s)` +
        (gemReport.flexible ? `, ${gemReport.flexible} flexível(is) (sem ganho mensurável: podem ser trocadas por outro atributo válido sem comprometer o objetivo)` : '') + '.' +
        (gemReport.free.length ? ` ${empty ? `${empty} casa(s) vazia(s); ` : ''}linhas livres: ${why}.` : ''));
    }
  }
  // ---- regra global de AGI: conferência obrigatória ---------------------------
  ensureAgi(b);
  const agi = agiOfBuild(b, true);
  let agiProblem: string | undefined;
  if (!agi.ok) {
    complete = false;
    agiProblem = agiImpossibleReason(b, lockedStats.has('agi'), statCap())
      ?? `A busca não encontrou uma build com AGI válida ≥ ${AGI_MIN} dentro das travas e do orçamento (AGI válida ${agi.valid}).`;
    notes.unshift(`Build NÃO cumpre a regra de AGI mínima do RagnaForge: ${agiProblem}`);
  }
  const metrics = measure(b, o, tg);
  await progress('Pronto', 100);
  return {
    agi, agiProblem,
    build: b, score: score(metrics, o), metrics, notes, summary: summarize(b, o, metrics, tg), complete, evaluations: evals, gemReport,
    skillPointsUsed: spUsed, skillPointsGame: spGame, seconds: (Date.now() - t0) / 1000,
  };
}

// ---------------------------------------------------------------------------
// Habilidades
// ---------------------------------------------------------------------------
/** Garante loadout explícito e cheio (fixas primeiro, depois a regra automática do jogo). */
function fillLoadout(b: BuildState, ctx: Ctx, tree: ReturnType<typeof skillTree>): BuildState {
  const x = clone(b);
  for (const k of ['core', 'support', 'passive'] as LoadoutKind[]) {
    const key = LO_KEY[k];
    const learned = tree.filter((t) => t.slot === KIND_SLOT[k] && (x.skillLv[t.id] ?? 0) > 0).map((t) => t.id);
    const list = (x.lo[key] ?? []).filter((id) => learned.includes(id));
    for (const id of ctx.fixed[k]) if (!list.includes(id) && learned.includes(id)) list.unshift(id);
    const auto = equipped({ ...toHero({ ...x, lo: { ...x.lo, [key]: undefined } }) }, k);
    for (const id of [...auto, ...learned]) if (list.length < ctx.slots[k] && !list.includes(id)) list.push(id);
    x.lo[key] = list.slice(0, ctx.slots[k]);
  }
  return x;
}

/** Escolhe Core (rotação inteira, pela nota do objetivo), Support e Passivas (combinações). */
function chooseSkills(b: BuildState, ctx: Ctx, tree: ReturnType<typeof skillTree>, opt: { keepCores?: boolean } = {}) {
  let cur = fillLoadout(b, ctx, tree);
  const { slots, fixed, evalB } = ctx;
  let coreRank: { cores: string[]; s: number }[] = [];
  // --- Core: candidatos ranqueados sozinhos, depois permutações (a ordem importa: 100/70/40%)
  const freeCore = slots.core - fixed.core.length;
  if (!opt.keepCores && freeCore > 0) {
    const pool = tree.filter((t) => t.slot === 'CORE' && !fixed.core.includes(t.id)).map((t) => t.id);
    const solo = pool.map((id) => {
      const x = clone(cur);
      x.lo.cores = [...fixed.core, id];
      return { id, s: evalB(x) };
    }).sort((a, c) => c.s - a.s);
    const top = solo.slice(0, ctx.o.depth === 1 ? 7 : 9).map((v) => v.id);
    const n = Math.min(freeCore, top.length);
    const rank: { cores: string[]; s: number }[] = [];
    for (const p of perms(top, n, ctx.o.depth === 1 ? 260 : 520)) {
      const x = clone(cur);
      x.lo.cores = [...fixed.core, ...p];
      rank.push({ cores: x.lo.cores, s: evalB(x) });
    }
    rank.sort((a, c) => c.s - a.s);
    coreRank = rank;
    if (rank[0]) cur.lo.cores = rank[0].cores;
  }
  // --- Support e Passivas: combinações completas
  for (const kind of ['support', 'passive'] as const) {
    if (!slots[kind]) continue;
    const key = LO_KEY[kind];
    const pool = tree.filter((t) => t.slot === KIND_SLOT[kind] && !fixed[kind].includes(t.id)).map((t) => t.id);
    const need = Math.min(slots[kind] - fixed[kind].length, pool.length);
    if (need <= 0) { cur.lo[key] = [...fixed[kind]]; continue; }
    let best = cur;
    let bestS = -Infinity;
    for (const c of combos(pool, need)) {
      const x = clone(cur);
      x.lo[key] = [...fixed[kind], ...c];
      const s = evalB(x);
      if (s > bestS + 1e-12) { bestS = s; best = x; }
    }
    cur = best;
  }
  return { build: cur, coreRank };
}

/** Cabe nos pontos do jogo cortando níveis. nunca tira uma skill do loadout (mín. Nv 1). */
function fitSkillPoints(b: BuildState, budget: number, ctx: Ctx, tree: ReturnType<typeof skillTree>): BuildState {
  let cur = clone(b);
  const cost = (lv: Record<string, number>) => Object.entries(lv).reduce((s, [id, l]) => s + skillTotalCost(id, l), 0);
  const tmap = new Map(tree.map((n) => [n.id, n]));
  const inLoadout = new Set([...(cur.lo.cores ?? []), ...(cur.lo.supports ?? []), ...(cur.lo.passives ?? [])]);
  let guard = 0;
  while (cost(cur.skillLv) > budget && guard++ < 300) {
    let best: BuildState | null = null;
    let bestS = -Infinity;
    for (const [id, lv] of Object.entries(cur.skillLv)) {
      if (lv <= 0) continue;
      let min = inLoadout.has(id) ? 1 : 0;
      for (const [other, ol] of Object.entries(cur.skillLv))
        if (ol > 0) for (const [req, rl] of tmap.get(other)?.requires ?? []) if (req === id) min = Math.max(min, rl);
      if (lv - 1 < min) continue;
      const x = clone(cur);
      if (lv - 1 === 0) delete x.skillLv[id];
      else x.skillLv[id] = lv - 1;
      const s = ctx.evalB(x);
      if (s > bestS) { bestS = s; best = x; }
    }
    if (!best) break;
    cur = best;
  }
  return cur;
}

/**
 * Etapa final com os níveis REAIS (dentro do orçamento): gasta pontos livres onde rendem mais,
 * move pontos entre habilidades, testa trocas de Core/Support/Passiva já no nível que cabe e a
 * ordem das Core. Sempre respeita orçamento, pré-requisitos e o mínimo Nv 1 das equipadas.
 */
function optimizeRealLevels(b: BuildState, budget: number, ctx: Ctx, tree: ReturnType<typeof skillTree>): BuildState {
  const tmap = new Map(tree.map((n) => [n.id, n]));
  const cost = (lv: Record<string, number>) => Object.entries(lv).reduce((t, [id, l]) => t + skillTotalCost(id, l), 0);
  const loadout = (x: BuildState) => new Set([...(x.lo.cores ?? []), ...(x.lo.supports ?? []), ...(x.lo.passives ?? [])]);
  /** nível mínimo de uma skill: 1 se equipada, e o que as outras aprendidas exigem dela */
  const minLv = (x: BuildState, id: string) => {
    let m = loadout(x).has(id) ? 1 : 0;
    for (const [other, ol] of Object.entries(x.skillLv)) if (ol > 0) for (const [req, rl] of tmap.get(other)?.requires ?? []) if (req === id) m = Math.max(m, rl);
    return m;
  };
  const reqOk = (x: BuildState, id: string) => (tmap.get(id)?.requires ?? []).every(([r, l]) => (x.skillLv[r] ?? 0) >= l);
  let cur = clone(b);
  let curS = ctx.evalB(cur);
  if (cost(cur.skillLv) > budget) return cur;

  /** gasta pontos livres, um nível por vez, onde a nota mais sobe (para quando nada melhora) */
  const spend = (x0: BuildState): BuildState => {
    let x = x0;
    let xs = ctx.evalB(x);
    for (let guard = 0; guard < 60; guard++) {
      const free = budget - cost(x.skillLv);
      if (free <= 0) break;
      let best: BuildState | null = null;
      let bestS = xs + 1e-9;
      for (const id of Object.keys(x.skillLv)) {
        const lv = x.skillLv[id] ?? 0;
        const node = tmap.get(id);
        if (!node || lv <= 0 || lv >= node.maxLv || skillTotalCost(id, lv + 1) - skillTotalCost(id, lv) > free || !reqOk(x, id)) continue;
        const y = clone(x);
        y.skillLv[id] = lv + 1;
        const s = ctx.evalB(y);
        if (s > bestS) { bestS = s; best = y; }
      }
      if (!best) break;
      x = best;
      xs = bestS;
    }
    return x;
  };
  cur = spend(cur);
  curS = ctx.evalB(cur);

  // move 1 nível de A para B (o que couber), enquanto melhorar
  for (let it = 0; it < 25; it++) {
    let best: BuildState | null = null;
    let bestS = curS + 1e-9;
    const ids = Object.keys(cur.skillLv).filter((id) => (cur.skillLv[id] ?? 0) > 0);
    for (const a of ids) {
      const la = cur.skillLv[a];
      if (la - 1 < minLv(cur, a)) continue;
      const down = clone(cur);
      if (la - 1 === 0) delete down.skillLv[a];
      else down.skillLv[a] = la - 1;
      for (const bId of ids) {
        if (bId === a) continue;
        const lb = down.skillLv[bId] ?? 0;
        const node = tmap.get(bId);
        if (!node || lb >= node.maxLv || !reqOk(down, bId)) continue;
        const up = clone(down);
        up.skillLv[bId] = lb + 1;
        if (cost(up.skillLv) > budget) continue;
        const s = ctx.evalB(up);
        if (s > bestS) { bestS = s; best = up; }
      }
    }
    if (!best) break;
    cur = best;
    curS = bestS;
  }

  // troca uma skill do loadout por outra da árvore, já no maior nível que cabe
  const swapIn = (x: BuildState, kind: LoadoutKind, idx: number, id: string): BuildState | null => {
    const key = LO_KEY[kind];
    const list = [...(x.lo[key] ?? [])];
    const old = list[idx];
    if (!old || list.includes(id)) return null;
    list[idx] = id;
    let y = clone(x);
    y.lo = { ...y.lo, [key]: list };
    if (minLv(y, old) === 0) delete y.skillLv[old];
    const node = tmap.get(id);
    if (!node) return null;
    for (let target = node.maxLv; target >= 1; target--) {
      const lv = learnWithPrereqs(toHero(y), id, target, y.skillLv);
      if (cost(lv) <= budget) {
        y.skillLv = lv;
        y = spend(y);
        return y;
      }
    }
    return null;
  };
  for (const kind of ['support', 'passive', 'core'] as LoadoutKind[]) {
    const key = LO_KEY[kind];
    const fixedSet = new Set(ctx.fixed[kind]);
    const pool = tree.filter((t) => t.slot === KIND_SLOT[kind]).map((t) => t.id);
    for (let idx = 0; idx < (cur.lo[key] ?? []).length; idx++) {
      if (fixedSet.has((cur.lo[key] ?? [])[idx])) continue;
      let best: BuildState | null = null;
      let bestS = curS + 1e-9;
      for (const id of pool) {
        const y = swapIn(cur, kind, idx, id);
        if (!y) continue;
        const s = ctx.evalB(y);
        if (s > bestS) { bestS = s; best = y; }
      }
      if (best) { cur = best; curS = bestS; }
    }
  }

  // ordem das Core (100/70/40%) nos níveis reais
  const order = bestCoreOrder(cur, ctx.evalB, ctx.fixed.core);
  if (order.s > curS + 1e-9) { cur = order.build; curS = order.s; }
  return cur;
}

/** Melhor ordem das Core equipadas (permutações; as fixadas à mão ficam onde estão). */
function bestCoreOrder(b: BuildState, evalB: (x: BuildState) => number, fixed: string[] = []) {
  const cores = b.lo.cores ?? [];
  let best = { build: b, s: evalB(b) };
  if (cores.length < 2) return best;
  for (const p of perms(cores, cores.length, 24)) {
    if (fixed.some((id) => p.indexOf(id) !== cores.indexOf(id))) continue;
    const x = clone(b);
    x.lo = { ...x.lo, cores: p };
    const s = evalB(x);
    if (s > best.s + 1e-12) best = { build: x, s };
  }
  return best;
}

/** Todas as ordens possíveis das Core equipadas, com nota e DPS (para a tela). */
export function coreOrders(b: BuildState, o: Pick<GenOptions, 'objective' | 'speedPriority' | 'alvo'>) {
  const cores = b.lo.cores ?? [];
  const evalOne = (x: BuildState) => {
    const m = measure(x, { ...o, alvo: x.alvo });
    return { m, s: score(m, o) };
  };
  return perms(cores, cores.length, 24).map((p) => {
    const x = clone(b);
    x.lo = { ...x.lo, cores: p };
    return { cores: p, build: x, ...evalOne(x) };
  }).sort((u, v) => v.s - u.s);
}

const arqOf = (b: BuildState) => {
  const r = combatSheet(toHero(b)).spices.arquetipos?.filter((x: { ok: boolean }) => x.ok).sort((x: { valor: number }, y: { valor: number }) => y.valor - x.valor)[0];
  return b.arq ?? r?.key ?? null;
};

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------
function freePoints(b: BuildState, stats: Stats): number {
  const base = baseHero(b);
  let spent = 0;
  for (const k of STAT_KEYS) for (let v = base.stats[k]; v < stats[k]; v++) spent += statCost(v);
  return base.statPoints - spent;
}

function addPoints(stats: Stats, k: StatKey, n: number, budget: number): { stats: Stats; cost: number } | null {
  let cost = 0;
  let v = stats[k];
  let added = 0;
  const cap = statCap();
  while (added < n && v < cap) {
    const c = statCost(v);
    if (cost + c > budget) break;
    cost += c;
    v++;
    added++;
  }
  return added ? { stats: { ...stats, [k]: v }, cost } : null;
}

/** Atributos de partida: base da classe, mantendo os travados. */
function seedStats(b: BuildState, ctx: Ctx): Stats {
  const base = baseHero(b).stats;
  const s = { ...base };
  const from = ctx.o.base?.stats;
  if (from) for (const k of ctx.lockedStats) s[k] = from[k];
  // regra global de AGI desde o início: reserva só a AGI que os equipamentos atuais não dão (não 130 cheios)
  if (!ctx.lockedStats.has('agi')) {
    const need = AGI_MIN - agiValidFast({ ...b, stats: s }, base.agi, heroRamo(toHero(b)));
    if (need > 0) {
      const r = addPoints(s, 'agi', need, freePoints(b, s));
      if (r) return r.stats;
    }
  }
  return s;
}

async function allocateStats(b: BuildState, ctx: Ctx, chunk: number, seed?: Stats): Promise<BuildState> {
  const cur = clone(b);
  let stats = seed ?? seedStats(b, ctx);
  let free = freePoints(b, stats);
  let guard = 0;
  const keys = STAT_KEYS.filter((k) => !ctx.lockedStats.has(k));
  while (free > 0 && guard++ < 400) {
    let best: { stats: Stats; cost: number; s: number } | null = null;
    for (const k of keys) {
      const r = addPoints(stats, k, chunk, free);
      if (!r) continue;
      cur.stats = r.stats;
      const s = ctx.evalB(cur);
      if (!best || s > best.s) best = { ...r, s };
    }
    if (!best) break;
    stats = best.stats;
    free -= best.cost;
    if (guard % 10 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  cur.stats = stats;
  return cur;
}

const ARQ_ATTR: Record<string, StatKey> = { INVOCADOR: 'int', LETALIDADE: 'agi', ELEMENTAL: 'int', GUARDIAO: 'vit', REGENCIA: 'dex' };

/** Várias sementes: o arquétipo só vale com o mínimo de atributo distribuído, que a busca gulosa não "enxerga". */
async function allocateStatsSeeds(b: BuildState, ctx: Ctx, quick = false): Promise<BuildState> {
  const ar = gd().game.archetype;
  const comboAttr: StatKey = ctx.o.chave.startsWith('Gunslinger') ? 'dex' : 'str';
  let seeds: (StatKey | null)[] = [null, 'str', 'agi', 'vit', 'int', 'dex'];
  const lockArq = b.arq ? (b.arq === 'COMBO' ? comboAttr : ARQ_ATTR[b.arq]) : undefined;
  if (lockArq) seeds = [lockArq, ...seeds.filter((s) => s !== lockArq)];
  if (quick) seeds = seeds.slice(0, 3);
  let bestB = b;
  let bestS = -Infinity;
  for (const k of seeds) {
    let seed = seedStats(b, ctx);
    if (k && !ctx.lockedStats.has(k)) {
      const min = ar.minAttrBy[k.toUpperCase()] ?? ar.minAttr;
      const r = addPoints(seed, k, Math.max(0, min - seed[k]), freePoints(b, seed));
      if (r) seed = r.stats;
    }
    const x = await allocateStats(b, ctx, 10, seed);
    const s = ctx.evalB(x);
    if (s > bestS) { bestS = s; bestB = x; }
  }
  return swapStats(bestB, ctx, 5, 25);
}

/** Pequenas trocas de pontos entre atributos enquanto melhorar. */
async function swapStats(b: BuildState, ctx: Ctx, step: number, maxIter: number): Promise<BuildState> {
  let cur = clone(b);
  let curS = ctx.evalB(cur);
  const base = baseHero(b).stats;
  const keys = STAT_KEYS.filter((k) => !ctx.lockedStats.has(k));
  for (let it = 0; it < maxIter; it++) {
    let improved = false;
    const stats = { ...(cur.stats ?? base) };
    for (const from of keys) {
      if (stats[from] - step < base[from]) continue;
      for (const to of keys) {
        if (from === to) continue;
        const reduced = { ...stats, [from]: stats[from] - step };
        const r = addPoints(reduced, to, step * 2, freePoints(b, reduced));
        if (!r) continue;
        const x = clone(cur);
        x.stats = r.stats;
        const s = ctx.evalB(x);
        if (s > curS + 1e-9) { cur = x; curS = s; improved = true; break; }
      }
      if (improved) break;
    }
    if (!improved) break;
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Equipamentos, cartas e marcos
// ---------------------------------------------------------------------------
async function optimizeGear(b: BuildState, ctx: Ctx, passes: number, tick: (pct: number) => Promise<void>, opt: { jointLast?: boolean } = {}): Promise<BuildState> {
  const { o, evalB } = ctx;
  const items = gd().items;
  let cur = clone(b);
  let curS = evalB(cur);
  const hero = toHero(cur);
  const cards = o.useCards === false ? [] : Object.entries(items.cards)
    .filter(([, c]) => (o.allowMythicCards || c.rarity !== 'mythic') && (!o.cardsUpToEpic || (c.rarity !== 'legendary' && c.rarity !== 'mythic')))
    .map(([a]) => a);
  let done = 0;
  const total = passes * SLOTS.length;
  for (let p = 0; p < passes; p++) {
    const joint = !!opt.jointLast && p === passes - 1;
    for (const slot of SLOTS) {
      done++;
      if (ctx.lockedSlots.has(slot)) { await tick(done / total); continue; }
      if (slot === 'leftHand' && cur.eq.rightHand && isTwoHanded(cur.eq.rightHand.aegis)) { await tick(done / total); continue; }
      const keepCards = ctx.lockedCards.has(slot) ? (o.base?.eq[slot]?.cards ?? []) : [];
      const cands = Object.entries(items.equip)
        .filter(([a, it]) => it.builderSlots.includes(slot) && (o.allowMythicEquip || it.rarity !== 'mythic') && canEquip(hero, a).ok)
        .filter(([a, it]) => !keepCards.length || (it.slots >= keepCards.length && keepCards.every((c) => cardFits(c, a))))
        .filter(([a]) => !(slot === 'rightHand' && isTwoHanded(a) && ctx.lockedSlots.has('leftHand')))
        .filter(([a]) => { const need = lockedGemCount(slot, ctx.lockedGems); return !need || (gemTypeOfItem(a) === gemTypeOfItem(cur.eq[slot]?.aegis ?? '') && gemSockets(a) >= need); })
        .sort((x, y) => RAR_ORDER[x[1].rarity] - RAR_ORDER[y[1].rarity])
        .map(([a]) => a);
      // 1) todas as candidatas já com o potencial de cartas e marcos (não só a peça "nua"):
      //    cartas da peça atual que encaixam + a melhor carta da categoria nos encaixes livres,
      //    e os marcos atuais quando valem para a peça
      const prev = cur.eq[slot];
      const shortlist = new Map<string, string[]>();
      const cardsFor = (a: string) => {
        const fit = cards.filter((c) => cardFits(c, a));
        const key = fit.join('|');
        let sl = shortlist.get(key);
        if (!sl) {
          // ranking das cartas da categoria num encaixe, na própria candidata (uma vez por categoria)
          const probe = clone(cur);
          probe.eq[slot] = { aegis: a, refino: o.maxRefine, estrelas: o.maxAwaken, cards: [...keepCards] };
          if (slot === 'rightHand' && isTwoHanded(a)) delete probe.eq.leftHand;
          sl = (gd().items.equip[a]?.slots ?? 0) > keepCards.length
            ? fit.map((c) => { const y = clone(probe); y.eq[slot]!.cards = [...keepCards, c]; return { c, s: evalB(y) }; }).sort((u, v) => v.s - u.s).slice(0, 8).map((u) => u.c)
            : [];
          shortlist.set(key, sl);
        }
        return sl;
      };
      const withPotential = (a: string): BuildState => {
        const x = clone(cur);
        const n = gd().items.equip[a]?.slots ?? 0;
        const carried = (prev?.cards ?? []).filter((c) => cardFits(c, a));
        const list = [...keepCards];
        for (const c of carried) if (list.length < n && !keepCards.includes(c)) list.push(c);
        const best = list.length < n ? cardsFor(a)[0] : undefined;
        while (best && list.length < n) list.push(best);
        const valid = new Set(traitOptions(a));
        const marcos = prev?.marcos?.map((m) => (m && valid.has(m) ? m : ''));
        x.eq[slot] = { aegis: a, refino: o.maxRefine, estrelas: o.maxAwaken, cards: list.slice(0, n), ...(marcos?.some(Boolean) ? { marcos } : {}), ...carryGems(prev, a, ctx.gem) };
        if (slot === 'rightHand' && isTwoHanded(a)) delete x.eq.leftHand;
        return x;
      };
      // passada comum (igual à versão validada): peça com as cartas travadas, sem cartas novas
      const naked: { a: string; s: number }[] = [];
      for (const a of cands) {
        if (cur.eq[slot]?.aegis === a) continue;
        const x = clone(cur);
        x.eq[slot] = { aegis: a, refino: o.maxRefine, estrelas: o.maxAwaken, cards: [...keepCards], ...carryGems(cur.eq[slot], a, ctx.gem) };
        if (slot === 'rightHand' && isTwoHanded(a)) delete x.eq.leftHand;
        const s = evalB(x);
        naked.push({ a, s });
        if (s > curS + 1e-12) { cur = x; curS = s; }
      }
      // passada conjunta: finalistas pelos dois rankings (sem cartas e com potencial de cartas/marcos),
      // cada uma com marcos e cartas otimizados ANTES da escolha; só fica o que melhorar a nota
      if (joint && naked.length) {
        const K = o.depth === 1 ? 5 : 8;
        const potential = naked.map((n) => ({ a: n.a, s: evalB(withPotential(n.a)) }));
        const slotsOf = (a: string) => gd().items.equip[a]?.slots ?? 0;
        const byPot = [...potential].sort((u, v) => v.s - u.s);
        const picks = new Set<string>([
          ...[...naked].sort((u, v) => v.s - u.s).slice(0, K).map((u) => u.a),
          ...byPot.slice(0, K).map((u) => u.a),
          // diversidade: 2 entre as 20 melhores com mais encaixes de carta
          ...byPot.slice(K, 20).sort((u, v) => slotsOf(v.a) - slotsOf(u.a)).slice(0, 2).map((u) => u.a),
        ]);
        for (const a of picks) {
          if (cur.eq[slot]?.aegis === a) continue;
          let x = bestTraits(withPotential(a), slot, evalB);
          x = bestCards(x, slot, cardsFor(a), evalB, keepCards.length);
          const s = evalB(x);
          if (s > curS + 1e-12) { cur = x; curS = s; }
        }
      }
      if (cur.eq[slot]) {
        // garante limites de refino/despertar também em peças vindas da build atual
        const pc = cur.eq[slot]!;
        pc.refino = Math.min(pc.refino || o.maxRefine, o.maxRefine);
        pc.estrelas = Math.min(pc.estrelas || o.maxAwaken, o.maxAwaken);
        cur = bestTraits(cur, slot, evalB);
        cur = bestCards(cur, slot, cards, evalB, keepCards.length);
        curS = evalB(cur);
      }
      await tick(done / total);
    }
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Gemas
// ---------------------------------------------------------------------------
const gemMaxRarity = (o: Pick<GenOptions, 'gemMax'>): GemRarity | null => (o.gemMax && o.gemMax !== 'none' && gemRarities().includes(o.gemMax) ? o.gemMax : null);
const gk = (slot: EquipSlot, i: number, j?: number) => (j === undefined ? `${slot}:${i}` : `${slot}:${i}:${j}`);
/** quantas casas da peça precisam continuar existindo por causa de gemas/linhas travadas */
function lockedGemCount(slot: EquipSlot, locked: Set<string>): number {
  let n = 0;
  for (const k of locked) { const [s, i] = k.split(':'); if (s === slot) n = Math.max(n, +i + 1); }
  return n;
}
/** mantém só as gemas (ou linhas) travadas da peça */
function keepLockedGems(p: BuildPiece, slot: EquipSlot, locked: Set<string>): BuildPiece {
  if (!p.gemas?.length) return p;
  const out: Gem[] = [];
  p.gemas.forEach((g, i) => {
    if (locked.has(gk(slot, i))) { out.push(g); return; }
    const lines = g.l.filter((_, j) => locked.has(gk(slot, i, j)));
    if (lines.length) out.push({ r: g.r, l: lines });
  });
  const { gemas: _g, ...rest } = p;
  void _g;
  return out.length ? { ...rest, gemas: out } : rest;
}
/**
 * ao trocar a peça do slot, as gemas vão junto quando a posição é a mesma (até as casas da nova peça).
 * Casa a mais (ou peça nova sem gemas vindas): recebe os status úteis que ficaram sem vaga na última
 * otimização das gemas (`fill.spare`, do melhor para o pior), para a troca de peça enxergar o valor da casa.
 * Sem status sobrando, a casa fica livre (antes era uma cópia da 1ª gema, que não rendia nada pelo teto da soma).
 */
export function carryGems(prev: BuildPiece | undefined, aegis: string, fill?: { r: GemRarity; spare: string[] }): { gemas?: Gem[] } {
  const t = gemTypeOfItem(aegis);
  if (!t) return {};
  const n = gemSockets(aegis);
  const g = prev && t === gemTypeOfItem(prev.aegis) ? prev.gemas ?? [] : [];
  const out = g.slice(0, n);
  if (fill && out.length < n) {
    const inHero = new Set<string>();
    const spare = fill.spare.filter((s) => gemStatus(s)?.tipos.includes(t) && gemStatus(s)?.faixa[fill.r]);
    while (out.length < n && spare.length) {
      const l: GemLine[] = [];
      while (l.length < gemLineCount(fill.r) && spare.length) {
        const s = spare.shift()!;
        if (inHero.has(s)) continue;
        inHero.add(s);
        l.push({ s, v: gemIdealValue(s, fill.r) });
      }
      if (l.length) out.push({ r: fill.r, l });
    }
  }
  return out.length ? { gemas: out } : {};
}
/**
 * Melhores gemas para o objetivo, na build inteira (src/engine/gemOpt.ts): escolhe o conjunto de linhas do
 * herói e distribui nas casas respeitando posição, raridade e cadeados. Raridade = a máxima permitida e
 * valores = o máximo da faixa, ou o menor que ainda chega ao teto da soma (configuração IDEAL: no jogo os
 * valores são sorteados). Guarda o relatório (casas, linhas livres e motivo, status sem vaga) no ctx.
 */
/** novo/atual: etapas intermediárias (sem linhas flexíveis); polir: final, completa as gemas;
 *  completar: só completa (todas as linhas atuais ficam como estão) */
function optimizeGems(b: BuildState, ctx: Ctx, mode: 'novo' | 'atual' | 'polir' | 'completar' = 'novo'): BuildState {
  const R = gemMaxRarity(ctx.o);
  if (!R) return b;
  const x = clone(b);
  for (const slot of SLOTS) {
    const p = x.eq[slot];
    if (!p?.gemas) continue;
    const n = p && gemTypeOfItem(p.aegis) ? gemSockets(p.aegis) : 0;
    if (!n) delete p.gemas;
    else if (p.gemas.length > n) p.gemas = p.gemas.slice(0, n);
  }
  const locked = new Set(ctx.lockedGems);
  if (mode === 'completar') for (const slot of SLOTS) (x.eq[slot]?.gemas ?? []).forEach((g, i) => g.l.forEach((_, j) => locked.add(gk(slot, i, j))));
  const r = optimizeHeroGems({ build: x, rarity: R, evalBoth: ctx.evalBoth, locked, fromCurrent: mode === 'atual', onlyCurrent: mode === 'polir', fill: mode === 'polir' || mode === 'completar' });
  ctx.gem = { r: R, spare: r.report.spare, report: r.report };
  return r.build;
}

function bestTraits(b: BuildState, slot: EquipSlot, evalB: (x: BuildState) => number): BuildState {
  const cur = clone(b);
  const p = cur.eq[slot]!;
  const ms = gd().game.awaken.milestones;
  const opts = traitOptions(p.aegis);
  const marcos = Array.from({ length: ms.length }, (_, i) => p.marcos?.[i] ?? '');
  for (let i = 0; i < ms.length; i++) {
    if (p.estrelas < ms[i]) { marcos[i] = ''; continue; }
    let bestK = marcos[i];
    let bestS = -Infinity;
    for (const k of opts) {
      const x = clone(cur);
      const m = [...marcos];
      m[i] = k;
      x.eq[slot]!.marcos = m;
      const s = evalB(x);
      if (s > bestS) { bestS = s; bestK = k; }
    }
    marcos[i] = bestK;
    cur.eq[slot]!.marcos = [...marcos];
  }
  if (!marcos.some(Boolean)) delete cur.eq[slot]!.marcos;
  return cur;
}

function bestCards(b: BuildState, slot: EquipSlot, cards: string[], evalB: (x: BuildState) => number, keep: number): BuildState {
  const cur = clone(b);
  const p = cur.eq[slot]!;
  const n = gd().items.equip[p.aegis]?.slots ?? 0;
  if (!n) { p.cards = []; return cur; }
  const fit = cards.filter((c) => cardFits(c, p.aegis));
  const chosen = Array.from({ length: n }, (_, i) => p.cards[i] ?? '');
  for (let i = keep; i < n; i++) {
    let best = chosen[i];
    let bestS = -Infinity;
    for (const c of ['', ...fit]) {
      const x = clone(cur);
      const list = [...chosen];
      list[i] = c;
      x.eq[slot]!.cards = list.filter(Boolean);
      const s = evalB(x);
      if (s > bestS) { bestS = s; best = c; }
    }
    chosen[i] = best;
    cur.eq[slot]!.cards = chosen.filter(Boolean);
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Resumo derivado dos números reais
// ---------------------------------------------------------------------------
const SLOT_PT: Record<string, string> = { headTop: 'Topo', headMid: 'Meio', headLow: 'Baixo', rightHand: 'Arma', leftHand: 'Escudo', armor: 'Armadura', garment: 'Capa', shoes: 'Botas', acc1: 'Acessório 1', acc2: 'Acessório 2' };
const nf = (n: number, d = 0) => n.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });
const big = (n: number) => (n >= 1e12 ? nf(n / 1e12, 2) + ' tri' : n >= 1e9 ? nf(n / 1e9, 2) + ' bi' : n >= 1e6 ? nf(n / 1e6, 2) + ' mi' : nf(n));

function summarize(b: BuildState, o: GenOptions, m: Metrics, tg: ReturnType<typeof objectiveTargets>): string[] {
  const hero = toHero(b);
  const cs = combatSheet(hero, [...partyBuffs([hero], hero), ...foodBuffs(b.com)]);
  const cores = equipped(hero, 'core');
  const out: string[] = [];
  const anchor = skillDef(cores[0]);
  if (anchor) out.push(`Âncora ${anchor.name}, dano ${anchor.dmg_type === 'MAGIC' ? 'mágico' : 'físico'}${anchor.scaling_stat ? ` (escala com ${anchor.scaling_stat === 'DEX' ? 'DES' : anchor.scaling_stat === 'STR' ? 'FOR' : anchor.scaling_stat})` : ''}; rotação ${cores.map((c) => skillDef(c)?.name ?? c).join(' → ')}.`);
  const arq = (cs.spices.arquetipos ?? []).filter((a: { ok: boolean }) => a.ok).sort((a: { valor: number }, c: { valor: number }) => c.valor - a.valor);
  const win = b.arq ? arq.find((a: { key: string }) => a.key === b.arq) ?? arq[0] : arq[0];
  if (win) out.push(`Arquétipo ${win.nome} ×${nf(win.mult, 2)} (${win.cond}; ${win.attr} ${Math.round(win.attrVal)}; peças ${Math.round(win.gearFrac * 100)}% do canal).`);
  else out.push('Nenhum arquétipo ativo nesta combinação.');
  const st = b.stats ?? hero.stats;
  out.push(`Velocidade de movimento ${nf(m.speed, 1)} (AGI ${st.agi}).`);
  // peças que amplificam as skills da rotação
  const amp: string[] = [];
  for (const [slot, p] of Object.entries(b.eq)) {
    const it = gd().items.equip[p!.aegis];
    const tot: Record<string, number> = {};
    const add = (fx?: Record<string, unknown>) => {
      const sa = fx?.skillAtk as Record<string, number> | undefined;
      if (sa) for (const [k, v] of Object.entries(sa)) tot[k] = (tot[k] ?? 0) + v;
    };
    add(it?.fx);
    add(it?.refine?.[p!.refino] as Record<string, unknown> | undefined);
    for (const c of p!.cards) add(gd().items.cards[c]?.fx);
    for (const c of cores) {
      const alias = gd().skills.legacyAlias[c];
      const v = (tot[c] ?? 0) + (alias ? tot[alias] ?? 0 : 0);
      if (v > 0) amp.push(`${it?.name ?? p!.aegis} (${SLOT_PT[slot] ?? slot}) +${nf(v)}% em ${skillDef(c)?.name ?? c}`);
    }
  }
  if (amp.length) out.push(`Sinergia de equipamento: ${amp.slice(0, 3).join('; ')}.`);
  out.push(`Recarga ${nf(m.cdr * 100, 1)}% · crítico ${nf(Math.min(0.95, cs.gear.crit / (cs.gear.crit_full ? 1 : 2) / 100) * 100, 1)}% ×${nf(cs.gear.crit_dmg, 2)}.`);
  if (o.objective === 'tanque')
    out.push(`Vida efetiva ${big(m.ehp)} contra físico e ${big(m.ehpMag)} contra mágico; DPS contra ${tg.boss.mob.name}: ${big(m.dpsBoss)}.`);
  if (o.objective === 'suporte') out.push(`Potência de buff ×${nf(m.potency, 2)}; ${supportBuffs(hero).length} buff(s) equipados.`);
  if (o.objective === 'cura') out.push(`Cura estimada ~${big(m.heal)}/s (estimativa do RagnaForge).`);
  if (m.sustain < 0.95) out.push(`Atenção: falta SP, a rotação fica ativa ${nf(m.sustain * 100)}% do tempo.`);
  return out;
}
