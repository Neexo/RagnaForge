// =============================================================================
// Gerador Inteligente de Composições (endgame).
//
// Otimiza a COMPOSIÇÃO como uma unidade, sobre o mesmo motor e o mesmo gerador de builds:
//  1. classes elegíveis (só a última evolução: endgameClasses) menos as travadas/usadas;
//  2. funções possíveis de cada classe (DPS sempre; Suporte se a árvore tem buff de grupo; Cura na Torre se
//     a árvore tem cura aliada) — a função final é decidida pela contribuição medida, não por rótulo fixo;
//  3. builds candidatas por (classe, função) no Web Worker, com cache entre gerações;
//  4. busca em feixe por distribuição de funções (DPS antes, suportes depois), avaliando cada composição
//     parcial/completa com a função do objetivo (evalGoal) — nunca descarta classe pelo DPS individual;
//  5. otimização conjunta das melhores: cada integrante é refeito pelo gerador com os outros presentes
//     (aliados) e com quem ele deve beneficiar (principal, os dois DPS da Torre ou os aliados de dano), e
//     a troca só fica se a nota do objetivo da COMPOSIÇÃO sobe (a melhor composição nunca é perdida);
//  6. (Completo) substituição de classes vaga a vaga e mais uma volta de otimização;
//  7. alternativas com diferença real de classes ou de distribuição de funções.
// Notas de objetivo: heurísticas do RagnaForge (endgame.ts); danos: motor validado.
// =============================================================================
import { gd, onDataReset } from './data';
import type { BuildState } from './build';
import { classList, findClass } from './rules';
import { compact } from '../utils/format';
import { classAffinity, PARTY_MAX, PARTY_MIN, repeatedClasses, type PartyLimits } from './party';
import type { GenOptions, GenResult, Objective } from './optimizer';
import {
  className, contributions, endgameClasses, evalGoal, focusIsMain, goalTarget, isBossGoal, TOWER_MIN_AGI,
  type ContributionReport, type GoalCfg, type GoalEval,
} from './endgame';

export type SmartRole = 'dps' | 'suporte' | 'cura';
export const SMART_ROLES: { key: SmartRole | 'auto'; nome: string }[] = [
  { key: 'auto', nome: 'Automática' }, { key: 'dps', nome: 'DPS' }, { key: 'suporte', nome: 'Suporte' }, { key: 'cura', nome: 'Cura' },
];
export type Depth = 'rapido' | 'completo';

export interface SmartMemberCfg {
  /** classe travada ou 'auto' */
  chave: string | 'auto';
  /** função travada ou 'auto' */
  role: SmartRole | 'auto';
  /** build mantida EXATAMENTE (cadeado do integrante) */
  keep?: BuildState;
  /** build de partida: mantém a classe e reotimiza junto com a party */
  base?: BuildState;
  /** arquétipo pedido para esta vaga (só com classe travada; ausente = o gerador escolhe) */
  archetype?: string | null;
}
export interface SmartCfg {
  goal: GoalCfg;
  gender: 'm' | 'f';
  /** nível dos heróis (vazio = teto da fase) */
  lv?: number;
  members: SmartMemberCfg[];
  limits: PartyLimits;
  depth: Depth;
  /** restringe o universo de classes (benchmarks/testes com busca exaustiva de referência) */
  classPool?: string[];
  /** benchmark: enumera TODAS as composições possíveis com as mesmas candidatas (só em cenários pequenos) */
  exhaustiveCheck?: boolean;
  /** benchmark: refaz os suportes um a um (modo anterior) em vez de em paralelo */
  sequentialRefine?: boolean;
  /** benchmark: substituição de classes do modo anterior (K substitutas por vaga, sem parada antecipada) */
  substituteAll?: boolean;
}
export interface SmartMember {
  build: BuildState;
  role: SmartRole;
  kept: boolean;
  /** motivo da escolha (derivado dos números) */
  reason: string;
}
export interface SmartComposition {
  members: SmartMember[];
  eval: GoalEval;
  /** passou pela otimização conjunta (false = builds candidatas, sem refinamento com a party) */
  refined: boolean;
  contrib?: ContributionReport;
  strengths: string[];
  limits: string[];
}
export interface SmartStats {
  totalClasses: number;
  eligible: number;
  candidates: number;
  generations: number;
  cacheHits: number;
  evaluations: number;
  compositions: number;
  seconds: number;
  /** Completo: substitutas otimizadas e substitutas puladas (margem ou parada antecipada) */
  substitutions?: { tried: number; skipped: number };
  /** segundos gastos em cada etapa (candidatas, feixe, otimização conjunta, substituição, alternativas) */
  phases?: Record<string, number>;
  /** benchmark (exhaustiveCheck): melhor nota da enumeração completa × melhor do feixe, com as mesmas candidatas */
  exhaustive?: { compositions: number; bestScore: number; beamBestScore: number; bestLabel: string; beamLabel: string };
}
export interface SmartResult {
  best: SmartComposition;
  alternatives: SmartComposition[];
  stats: SmartStats;
  /** busca interrompida pelo jogador (o resultado é o melhor encontrado até ali) */
  interrupted: boolean;
  notes: string[];
  cfg: SmartCfg;
}
export interface SmartProgress {
  stage: string;
  detail?: string;
  elapsedS: number;
  evaluations: number;
  compositions: number;
  best?: { label: string; primary: number; kind: GoalEval['primaryKind'] };
}
export interface SmartDeps {
  generate: (o: GenOptions) => Promise<GenResult>;
  progress?: (p: SmartProgress) => void;
  cancelled?: () => boolean;
}

export const STAGES = {
  classes: 'Identificando classes elegíveis',
  candidates: 'Preparando builds candidatas',
  synergy: 'Analisando sinergias',
  compositions: 'Avaliando composições',
  members: 'Otimizando integrantes',
  refine: 'Refinando resultados',
  alternatives: 'Comparando alternativas',
} as const;

/** parâmetros de cada profundidade (medidos no benchmark, ver a documentação) */
/** margem (escala log da nota, ~5%) abaixo da classe atual crua a partir da qual uma substituta não é otimizada */
const SUB_MARGIN = 0.05;

export const DEPTHS: Record<Depth, { beam: number; refineTop: number; rounds: number; genDepth: 1 | 2; minPartyBuffs: number; substitute: number }> = {
  rapido: { beam: 6, refineTop: 2, rounds: 1, genDepth: 1, minPartyBuffs: 2, substitute: 0 },
  completo: { beam: 14, refineTop: 4, rounds: 2, genDepth: 1, minPartyBuffs: 1, substitute: 3 },
};

// ---------------------------------------------------------------------------
// Cache de builds candidatas (entre gerações da mesma sessão)
// ---------------------------------------------------------------------------
const candidateCache = new Map<string, BuildState>();
export function clearCandidateCache() { candidateCache.clear(); }
onDataReset(clearCandidateCache);
export const candidateCacheSize = () => candidateCache.size;

// ---------------------------------------------------------------------------
// Funções por objetivo
// ---------------------------------------------------------------------------
/** distribuições de funções a testar para n integrantes (multiconjuntos; a ordem é DPS → suportes) */
export function rolePatterns(goal: GoalCfg, n: number): SmartRole[][] {
  const rep = (r: SmartRole, k: number) => Array.from({ length: Math.max(0, k) }, () => r);
  if (n <= 1) return [['dps']];
  if (focusIsMain(goal)) return [['dps', ...rep('suporte', n - 1)]];
  if (goal.goal === 'torre') {
    // 2 DPS + 2 suportes na party completa; com menos vagas, adapta sem quebrar a regra (DPS primeiro)
    const dps = n >= 3 ? 2 : 1;
    const sup = n - dps;
    // suporte pode ser de buffs ou de cura (sustentação conta na Torre)
    const out: SmartRole[][] = [];
    for (let c = 0; c <= sup; c++) out.push([...rep('dps', dps), ...rep('suporte', sup - c), ...rep('cura', c)]);
    return out;
  }
  // DPS da Party (e foco "party" dos chefes): de n DPS até 1 DPS + (n−1) suportes
  const out: SmartRole[][] = [];
  for (let s = 0; s < n; s++) out.push([...rep('dps', n - s), ...rep('suporte', s)]);
  return out;
}

const OBJ: Record<SmartRole, Objective> = { dps: 'dps', suporte: 'suporte', cura: 'cura' };

/** funções possíveis de uma classe (pela árvore real), para o objetivo */
function rolesOfClass(chave: string, gender: 'm' | 'f', goal: GoalCfg, minPartyBuffs: number): SmartRole[] {
  const c = findClass(chave, gender);
  if (!c) return [];
  const a = classAffinity(c);
  const out: SmartRole[] = ['dps'];
  if (a.partyBuffs >= minPartyBuffs) out.push('suporte');
  if (goal.goal === 'torre' && a.heals >= 1) out.push('cura');
  return out;
}

// ---------------------------------------------------------------------------
// Gerador
// ---------------------------------------------------------------------------
interface Cand { chave: string; role: SmartRole; build: BuildState; slot?: number }
interface State { picks: (Cand | null)[]; ev: GoalEval; sig: string }

const sigOf = (picks: (Cand | null)[]) => picks.filter(Boolean).map((p) => `${p!.chave}#${p!.role}`).sort().join('|');

export async function generateSmartParty(cfg: SmartCfg, deps: SmartDeps): Promise<SmartResult | null> {
  const t0 = performance.now();
  const n = cfg.members.length;
  if (n < PARTY_MIN || n > PARTY_MAX) throw new Error(`A party tem de ${PARTY_MIN} a ${PARTY_MAX} heróis.`);
  const P = DEPTHS[cfg.depth];
  const goal: GoalCfg = { ...cfg.goal };
  const notes: string[] = [];
  let evaluations = 0, compositions = 0, generations = 0, cacheHits = 0, subTried = 0, subSkipped = 0;
  let best: { picks: Cand[]; ev: GoalEval; refined: boolean } | null = null;
  const cancelled = () => !!deps.cancelled?.();
  const labelOf = (picks: (Cand | null)[]) => picks.filter(Boolean).map((p) => className(p!.build)).join(' + ');
  const say = (stage: string, detail?: string) => deps.progress?.({
    stage, detail, elapsedS: (performance.now() - t0) / 1000, evaluations, compositions,
    best: best ? { label: labelOf(best.picks), primary: best.ev.primary, kind: best.ev.primaryKind } : undefined,
  });
  let slice = performance.now();
  const yieldUi = async () => {
    if (performance.now() - slice > 30) { await new Promise((r) => setTimeout(r, 0)); slice = performance.now(); }
  };
  const evalPicks = (picks: (Cand | null)[]) => {
    const list = picks.map((p, i) => ({ p, i })).filter((x) => x.p);
    const builds = list.map((x) => x.p!.build);
    const roles = list.map((x) => x.p!.role);
    const mainIdx = goal.main != null ? list.findIndex((x) => x.i === goal.main) : -1;
    evaluations++;
    return evalGoal(builds, { ...goal, main: mainIdx >= 0 ? mainIdx : undefined }, { roles });
  };
  const consider = (picks: Cand[], ev: GoalEval, refined: boolean) => {
    if (picks.some((p) => !p) || picks.length !== n) return;
    if (!best || ev.score > best.ev.score + 1e-12) best = { picks: picks.slice(), ev, refined };
  };

  // ---- 1) classes elegíveis -------------------------------------------------
  // tempo por etapa (medição real, para achar gargalos)
  const phases: Record<string, number> = {};
  let phaseName = 'classes', phaseT = performance.now();
  const phase = (name: string) => { const now = performance.now(); phases[phaseName] = (phases[phaseName] ?? 0) + (now - phaseT) / 1000; phaseName = name; phaseT = now; };
  say(STAGES.classes);
  const fixedChaves = cfg.members.map((m) => m.keep?.chave ?? m.base?.chave ?? (m.chave !== 'auto' ? m.chave : null)).filter(Boolean) as string[];
  const dup = repeatedClasses(fixedChaves);
  if (dup.length) throw new Error(`Classe repetida na party: ${dup.map((c) => findClass(c, cfg.gender)?.nome ?? c).join(', ')}. O RagnaIdle não deixa repetir classe.`);
  const allEligible = endgameClasses(cfg.gender);
  const eligible = cfg.classPool ? allEligible.filter((c) => cfg.classPool!.includes(c.chave)) : allEligible;
  const outside = fixedChaves.filter((c) => !allEligible.some((e) => e.chave === c));
  if (outside.length) notes.push(`Integrante(s) travado(s) fora do endgame (${outside.map((c) => findClass(c, cfg.gender)?.nome ?? c).join(', ')}): mantido(s), mas o gerador só escolhe classes da última evolução.`);
  if (n === 4) notes.push('No RagnaIdle o 4º integrante exige o nó "Legião" da Ascensão. A simulação não depende disso.');

  // ---- 2+3) funções e builds candidatas -----------------------------------
  const lim = cfg.limits;
  const target = goalTarget(goal, cfg.lv ?? 175);
  const genBase = (chave: string, role: SmartRole, base?: BuildState): GenOptions => ({
    chave, gender: base?.gender ?? cfg.gender, lv: base?.lv ?? cfg.lv, objective: OBJ[role],
    allowMythicEquip: lim.eqMax === 'mythic', allowMythicCards: lim.cardMax === 'mythic',
    useCards: lim.cardMax !== 'none', cardsUpToEpic: lim.cardMax === 'epic', gemMax: lim.gemMax ?? 'none',
    maxRefine: lim.maxRefine, maxAwaken: lim.maxAwaken, depth: P.genDepth,
    fresh: !base, base, foods: base?.com, asc: base?.asc, ramo: base?.ramo,
    ...(isBossGoal(goal.goal) ? { targetOverride: target } : goal.alvo && goal.goal !== 'torre' ? { alvo: goal.alvo } : {}),
  });
  const cacheKey = (o: GenOptions) => JSON.stringify([o.chave, o.gender, o.lv ?? null, o.objective, lim, o.depth, o.targetOverride?.id ?? o.alvo ?? null, `agi${TOWER_MIN_AGI}`, o.archetype ?? null, o.base ? JSON.stringify(o.base) : null]);
  const gen = async (o: GenOptions, cache: boolean): Promise<BuildState> => {
    const k = cache ? cacheKey(o) : '';
    if (cache && candidateCache.has(k)) { cacheHits++; return candidateCache.get(k)!; }
    generations++;
    const r = await deps.generate(o);
    const b = { ...r.build, look: o.base?.look };
    if (cache) {
      if (candidateCache.size > 400) candidateCache.delete(candidateCache.keys().next().value!);
      candidateCache.set(k, b);
    }
    return b;
  };

  // pool de candidatas por função (classes livres) e por vaga travada em classe
  const takenByKeep = new Set(cfg.members.map((m) => m.keep?.chave).filter(Boolean) as string[]);
  const lockedClass = new Set(cfg.members.map((m) => (m.keep ? null : m.base?.chave ?? (m.chave !== 'auto' ? m.chave : null))).filter(Boolean) as string[]);
  const freeClasses = eligible.filter((c) => !takenByKeep.has(c.chave) && !lockedClass.has(c.chave));
  // só as funções que alguma vaga livre pode ocupar (ex.: DPS Principal com o principal mantido não precisa
  // de candidatas de DPS das outras classes)
  /** funções de cada vaga numa distribuição: travadas em função primeiro, depois as demais (o principal
   *  escolhido e os mantidos primeiro, DPS nas primeiras vagas); null = distribuição incompatível */
  const assignRoles = (pattern: SmartRole[]): SmartRole[] | null => {
    const roles: (SmartRole | null)[] = cfg.members.map((m) => (m.role !== 'auto' ? m.role : null));
    const left = pattern.slice();
    for (const r of roles) if (r) { const k = left.indexOf(r); if (k < 0) return null; left.splice(k, 1); }
    const order = cfg.members.map((_, i) => i).filter((i) => !roles[i]);
    if (goal.main != null && order.includes(goal.main)) order.sort((a, b) => (a === goal.main ? -1 : b === goal.main ? 1 : a - b));
    else order.sort((a, b) => (cfg.members[a].keep ? 0 : 1) - (cfg.members[b].keep ? 0 : 1) || a - b);
    for (const i of order) roles[i] = left.shift() ?? 'dps';
    return roles as SmartRole[];
  };
  const isFreeSlot = (m: SmartMemberCfg) => !m.keep && !m.base && m.chave === 'auto';
  const neededFree = new Set<SmartRole>();
  for (const pat of rolePatterns(goal, n)) {
    const roles = assignRoles(pat);
    if (roles) cfg.members.forEach((m, i) => { if (isFreeSlot(m)) neededFree.add(roles[i]); });
  }
  const jobs: { key: string; slot?: number; chave: string; role: SmartRole; o: GenOptions }[] = [];
  for (const c of freeClasses) for (const role of rolesOfClass(c.chave, cfg.gender, goal, P.minPartyBuffs).filter((r) => neededFree.has(r))) jobs.push({ key: `${c.chave}#${role}`, chave: c.chave, role, o: genBase(c.chave, role) });
  cfg.members.forEach((m, i) => {
    if (m.keep) return;
    const chave = m.base?.chave ?? (m.chave !== 'auto' ? m.chave : null);
    if (!chave) return;
    const roles = m.role !== 'auto' ? [m.role] : rolesOfClass(chave, cfg.gender, goal, 1);
    for (const role of roles) jobs.push({ key: `${chave}#${role}@${i}`, slot: i, chave, role, o: { ...genBase(chave, role, m.base), ...(m.archetype ? { archetype: m.archetype } : {}) } });
  });
  phase('candidatas');
  say(STAGES.candidates, `${eligible.length} classes elegíveis de ${classList(cfg.gender).length} · ${jobs.length} builds candidatas`);
  const cands: Cand[] = [];
  let done = 0;
  try {
    await Promise.all(jobs.map(async (j) => {
      if (cancelled()) return;
      const build = await gen(j.o, true);
      cands.push({ chave: j.chave, role: j.role, build, slot: j.slot });
      done++;
      say(STAGES.candidates, `${done}/${jobs.length} builds candidatas`);
    }));
  } catch (e) {
    if (!cancelled()) throw e;
  }
  if (cancelled()) return null;
  // ordem estável (o paralelismo termina fora de ordem)
  cands.sort((a, b) => (a.chave + a.role + (a.slot ?? '')).localeCompare(b.chave + b.role + (b.slot ?? '')));

  // ---- 4) busca em feixe por distribuição de funções ----------------------
  phase('feixe');
  say(STAGES.synergy);
  const keptPick = (i: number): Cand | null => {
    const m = cfg.members[i];
    return m.keep ? { chave: m.keep.chave, role: m.role !== 'auto' ? m.role : 'dps', build: m.keep } : null;
  };
  const patterns = rolePatterns(goal, n);
  const beams: State[] = [];
  for (const pattern of patterns) {
    if (cancelled()) break;
    const roles = assignRoles(pattern);
    if (!roles) continue;
    const slotOrder = cfg.members.map((_, i) => i).sort((a, b) => {
      const ka = cfg.members[a].keep ? 0 : 1, kb = cfg.members[b].keep ? 0 : 1;
      const ra = roles[a] === 'dps' ? 0 : 1, rb = roles[b] === 'dps' ? 0 : 1;
      return ka - kb || ra - rb || a - b;
    });
    let states: State[] = [{ picks: cfg.members.map(() => null), ev: null as unknown as GoalEval, sig: '' }];
    for (const i of slotOrder) {
      if (cancelled()) break;
      const next = new Map<string, State>();
      for (const st of states) {
        const taken = new Set(st.picks.filter(Boolean).map((p) => p!.chave));
        const kp = keptPick(i);
        const m = cfg.members[i];
        const classLocked = !!(m.base?.chave ?? (m.chave !== 'auto' ? m.chave : null));
        // vaga mantida: a própria build; travada em classe: as candidatas daquela vaga; livre: as do pool
        const options: Cand[] = kp ? [{ ...kp, role: roles[i]! }]
          : cands.filter((c) => c.role === roles[i] && (classLocked ? c.slot === i : c.slot == null) && !taken.has(c.chave));
        for (const c of options) {
          const picks = st.picks.slice();
          picks[i] = c;
          const sig = sigOf(picks) + `@${i}`;
          if (next.has(sig)) continue;
          const ev = evalPicks(picks);
          next.set(sig, { picks, ev, sig });
          await yieldUi();
        }
      }
      states = [...next.values()].sort((a, b) => b.ev.score - a.ev.score).slice(0, P.beam);
      say(STAGES.compositions, `distribuição ${pattern.map((r) => (r === 'dps' ? 'D' : r === 'cura' ? 'C' : 'S')).join('')} · ${states.length} no feixe`);
    }
    for (const st of states) if (st.picks.every(Boolean)) {
      compositions++;
      beams.push(st);
      consider(st.picks as Cand[], st.ev, false);
    }
  }
  if (!beams.length) {
    if (cancelled()) return null;
    throw new Error('Não há classes candidatas suficientes para montar a party sem repetir classe. Destrave classes ou deixe mais vagas em automático.');
  }
  // composições distintas (mesmo conjunto classe#função = mesma composição)
  const uniq = new Map<string, State>();
  for (const st of beams.sort((a, b) => b.ev.score - a.ev.score)) {
    const s = sigOf(st.picks);
    if (!uniq.has(s)) uniq.set(s, st);
  }
  const ranked = [...uniq.values()];
  say(STAGES.compositions, `${ranked.length} composições completas avaliadas`);
  let exhaustive: SmartStats['exhaustive'];
  if (cfg.exhaustiveCheck) {
    // referência: todas as atribuições válidas (todas as distribuições, classes distintas) com as mesmas candidatas
    let count = 0, bestS = -Infinity, bestPicks: Cand[] = [];
    for (const pattern of patterns) {
      const roles = assignRoles(pattern);
      if (!roles) continue;
      const picks: (Cand | null)[] = cfg.members.map(() => null);
      const rec = (i: number) => {
        if (i === n) {
          const ev = evalGoal(picks.map((p) => p!.build), { ...goal, main: goal.main }, { roles: picks.map((p) => p!.role) });
          count++;
          if (ev.score > bestS) { bestS = ev.score; bestPicks = picks.slice() as Cand[]; }
          return;
        }
        const m = cfg.members[i];
        const kp = keptPick(i);
        const classLocked = !!(m.base?.chave ?? (m.chave !== 'auto' ? m.chave : null));
        const taken = new Set(picks.slice(0, i).map((p) => p!.chave));
        const options = kp ? [{ ...kp, role: roles[i] }] : cands.filter((c) => c.role === roles[i] && (classLocked ? c.slot === i : c.slot == null) && !taken.has(c.chave));
        for (const c of options) { picks[i] = c; rec(i + 1); }
        picks[i] = null;
      };
      rec(0);
    }
    exhaustive = { compositions: count, bestScore: bestS, beamBestScore: ranked[0].ev.score, bestLabel: labelOf(bestPicks), beamLabel: labelOf(ranked[0].picks) };
  }

  // ---- 5) otimização conjunta ---------------------------------------------
  const roleOpts = (picks: Cand[], i: number): GenOptions => {
    const me = picks[i];
    const m = cfg.members[i];
    const o = genBase(me.chave, me.role, me.build);
    const others = picks.filter((_, j) => j !== i).map((p) => p.build);
    const ev = evalPicks(picks);
    const dpsIdx = picks.map((p, j) => (p.role === 'dps' ? j : -1)).filter((j) => j >= 0 && j !== i);
    o.fresh = false;
    o.base = me.build;
    if (m.archetype) o.archetype = m.archetype;
    if (m.base && !m.keep) o.lv = m.base.lv ?? o.lv;
    if (me.role === 'dps') {
      // DPS: o próprio dano com os buffs da party; na party/chefe-party, se tem buffs de grupo, também o
      // dano que dá aos outros DPS (híbrido: dano próprio + dano dos aliados)
      o.allies = others;
      const hasGroupBuffs = ev.members[i]?.gives.length > 0;
      if (!focusIsMain(goal) && goal.goal !== 'torre' && hasGroupBuffs && dpsIdx.length) {
        o.objective = 'hibrido';
        o.beneficiaries = dpsIdx.map((j) => picks[j].build);
        o.benefMode = 'sum';
        o.allies = picks.filter((p, j) => j !== i && !dpsIdx.includes(j)).map((p) => p.build);
      }
      return o;
    }
    // suporte/cura: o dano real que chega em quem deve ser beneficiado
    const mainI = ev.main;
    const bens = focusIsMain(goal) && mainI >= 0 && mainI !== i ? [mainI] : dpsIdx.length ? dpsIdx : picks.map((_, j) => j).filter((j) => j !== i);
    o.beneficiaries = bens.map((j) => picks[j].build);
    o.benefMode = goal.goal === 'torre' ? 'geo' : 'sum';
    o.allies = picks.filter((_, j) => j !== i && !bens.includes(j)).map((p) => p.build);
    return o;
  };
  const refineComp = async (start: Cand[], rounds: number, genDepth: 1 | 2): Promise<{ picks: Cand[]; ev: GoalEval }> => {
    let picks = start.slice();
    let ev = evalPicks(picks);
    for (let r = 0; r < rounds; r++) {
      let improved = false;
      // DPS primeiro (recebem os buffs atuais), depois os suportes (miram nos DPS já ajustados)
      const free = picks.map((_, i) => i).filter((i) => !cfg.members[i].keep);
      const roleTxt = (i: number) => (picks[i].role === 'dps' ? 'DPS' : picks[i].role === 'cura' ? 'Cura' : 'Suporte');
      const tryAccept = (i: number, nb: BuildState) => {
        const next = picks.map((p, j) => (j === i ? { ...p, build: { ...nb, look: p.build.look } } : p));
        const ne = evalPicks(next);
        compositions++;
        if (ne.score > ev.score + 1e-9) { picks = next; ev = ne; improved = true; consider(picks, ev, true); }
      };
      // DPS um a um (recebem os buffs atuais); no modo sequencial (benchmark), os suportes também
      for (const i of free.filter((k) => picks[k].role === 'dps' || cfg.sequentialRefine)) {
        if (cancelled()) return { picks, ev };
        say(STAGES.members, `${className(picks[i].build)} (${roleTxt(i)}) com ${picks.filter((_, j) => j !== i).map((p) => className(p.build)).join(', ')}`);
        const o = { ...roleOpts(picks, i), depth: genDepth };
        // DPS com buffs de grupo (DPS da Party): além do híbrido (dano próprio + dano dado aos outros DPS), também a
        // versão "DPS com os aliados" (o caminho do gerador de party anterior); fica a que der mais nota à party.
        // Medido: só o híbrido perdia 3,4% para o gerador anterior no cenário de refino +10 (build do Soul Reaper).
        const variants: GenOptions[] = [o];
        if (o.objective === 'hibrido' && picks[i].role === 'dps') variants.push({ ...o, objective: 'dps', beneficiaries: undefined, benefMode: undefined, allies: picks.filter((_, j) => j !== i).map((p) => p.build) });
        let built: BuildState[];
        try { built = await Promise.all(variants.map((v) => gen(v, false))); } catch (e) { if (cancelled()) return { picks, ev }; throw e; }
        for (const nb of built) tryAccept(i, nb);
      }
      // suportes: refeitos AO MESMO TEMPO (um por worker no navegador), todos no contexto dos DPS já ajustados;
      // depois cada nova build é testada na composição corrente e só fica se a nota da party subir
      const sups = cfg.sequentialRefine ? [] : free.filter((k) => picks[k].role !== 'dps');
      if (sups.length) {
        if (cancelled()) return { picks, ev };
        say(STAGES.members, `${sups.map((i) => `${className(picks[i].build)} (${roleTxt(i)})`).join(', ')} para ${picks.filter((p) => p.role === 'dps').map((p) => className(p.build)).join(', ') || 'a party'}`);
        const snapshot = picks;
        let built: BuildState[];
        try {
          built = await Promise.all(sups.map((i) => gen({ ...roleOpts(snapshot, i), depth: genDepth }, false)));
        } catch (e) { if (cancelled()) return { picks, ev }; throw e; }
        sups.forEach((i, k) => tryAccept(i, built[k]));
        // um suporte aceito muda o contexto dos outros: se mais de um mudou, a próxima volta reajusta
      }
      if (!improved) break;
    }
    consider(picks, ev, true);
    return { picks, ev };
  };

  phase('otimizacao-conjunta');
  const refined: { picks: Cand[]; ev: GoalEval }[] = [];
  const top = ranked.slice(0, P.refineTop);
  say(STAGES.members, `${top.length} composição(ões) em otimização conjunta`);
  const results = await Promise.all(top.map((st) => refineComp(st.picks as Cand[], P.rounds, P.genDepth)));
  refined.push(...results);
  if (cancelled()) return finish(true);

  // ---- 6) substituição de classes (Completo) ------------------------------
  if (P.substitute > 0 && best) {
    phase('substituicao');
    say(STAGES.refine, 'testando substituições de classe');
    for (let i = 0; i < n; i++) {
      if (cancelled()) break;
      if (cfg.members[i].keep || cfg.members[i].base || cfg.members[i].chave !== 'auto') continue;
      // referência = a melhor composição ATUAL (uma troca aceita numa vaga vale para as vagas seguintes)
      const cur = (best as { picks: Cand[] }).picks;
      const taken = new Set(cur.filter((_, j) => j !== i).map((p) => p.chave));
      const alts = cands.filter((c) => c.slot == null && c.role === cur[i].role && c.chave !== cur[i].chave && !taken.has(c.chave));
      const scored: { c: Cand; s: number }[] = [];
      for (const c of alts) {
        const picks = cur.slice(); picks[i] = c;
        scored.push({ c, s: evalPicks(picks).score });
        await yieldUi();
      }
      scored.sort((a, b) => b.s - a.s);
      if (cfg.substituteAll) {
        // modo anterior (benchmark): as K melhores substitutas refeitas, sem parada antecipada
        const tries = await Promise.all(scored.slice(0, P.substitute).map(({ c }) => { const picks = cur.slice(); picks[i] = c; return refineComp(picks, 1, P.genDepth); }));
        for (const t of tries) { refined.push(t); subTried++; }
        continue;
      }
      // comparação justa antes de gastar uma otimização: a substituta crua contra a classe atual também crua
      // (build candidata genérica da mesma função). Muito abaixo dela, a otimização dificilmente compensa.
      const curGeneric = cands.find((c) => c.slot == null && c.chave === cur[i].chave && c.role === cur[i].role);
      const ref = curGeneric ? (() => { const picks = cur.slice(); picks[i] = curGeneric; return evalPicks(picks).score; })() : -Infinity;
      for (const { c, s: sc } of scored.slice(0, P.substitute)) {
        if (cancelled()) break;
        if (sc < ref - SUB_MARGIN) { subSkipped++; continue; }
        const picks = (best as { picks: Cand[] }).picks.slice(); picks[i] = c;
        const before = (best as { ev: GoalEval }).ev.score;
        const t = await refineComp(picks, 1, P.genDepth);
        refined.push(t);
        subTried++;
        // parada antecipada: as substitutas vêm em ordem de promessa; se esta não superou a melhor, as próximas
        // (menos promissoras) também dificilmente superam
        if (t.ev.score <= before + 1e-9) { subSkipped += Math.max(0, Math.min(P.substitute, scored.length) - scored.findIndex((x) => x.c === c) - 1); break; }
      }
    }
    if (!cancelled() && best) {
      say(STAGES.refine, 'última volta de otimização conjunta');
      refined.push(await refineComp((best as { picks: Cand[] }).picks, 1, 2));
    }
  }
  return finish(cancelled());

  // ---- 7) alternativas e relatório -----------------------------------------
  function finish(interrupted: boolean): SmartResult | null {
    if (!best) return null;
    phase('alternativas');
    say(STAGES.alternatives);
    const pool: { picks: Cand[]; ev: GoalEval; refined: boolean }[] = [
      ...refined.map((r) => ({ ...r, refined: true })),
      ...ranked.map((s) => ({ picks: s.picks as Cand[], ev: s.ev, refined: false })),
    ].sort((a, b) => b.ev.score - a.ev.score);
    const b0 = best as { picks: Cand[]; ev: GoalEval; refined: boolean };
    const classSet = (p: Cand[]) => p.map((x) => x.chave).sort().join('|');
    const rolesSet = (p: Cand[]) => p.map((x) => x.role).sort().join('|');
    const chosen: typeof pool = [];
    const seenSets = new Set([`${classSet(b0.picks)}/${rolesSet(b0.picks)}`]);
    for (const c of pool) {
      if (chosen.length >= 3) break;
      const k = `${classSet(c.picks)}/${rolesSet(c.picks)}`;
      if (seenSets.has(k)) continue; // só diferença de equipamento não é outra composição
      seenSets.add(k);
      chosen.push(c);
    }
    const toComp = (c: { picks: Cand[]; ev: GoalEval; refined: boolean }): SmartComposition => {
      const builds = c.picks.map((p) => p.build);
      const roles = c.picks.map((p) => p.role);
      const contrib = contributions(builds, { ...goal, main: c.ev.main >= 0 ? c.ev.main : undefined }, roles);
      evaluations += builds.length + 2;
      return {
        members: c.picks.map((p, i) => ({ build: p.build, role: p.role, kept: !!cfg.members[i].keep, reason: reasonFor(i, c.picks, c.ev, contrib) })),
        eval: c.ev, refined: c.refined, contrib, strengths: strengthsOf(c.ev, contrib, c.picks), limits: limitsOf(c.ev, contrib, c.picks, goal),
      };
    };
    return {
      best: toComp(b0),
      alternatives: chosen.map(toComp),
      stats: {
        totalClasses: classList(cfg.gender).length,
        eligible: eligible.length, candidates: cands.length, generations, cacheHits, evaluations, compositions,
        seconds: (performance.now() - t0) / 1000, ...(exhaustive ? { exhaustive } : {}), phases: (phase('fim'), { ...phases }), substitutions: { tried: subTried, skipped: subSkipped },
      },
      interrupted, notes, cfg,
    };
  }
}

// ---------------------------------------------------------------------------
// Textos derivados dos números
// ---------------------------------------------------------------------------
const fmt = (x: number) => compact(x);
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1).replace('.', ',')}%`;

function reasonFor(i: number, picks: Cand[], ev: GoalEval, c: ContributionReport): string {
  const me = picks[i], m = ev.members[i], k = c.members[i];
  const nome = (j: number) => className(picks[j].build);
  if (me.role === 'dps') {
    const parts = [`DPS ${fmt(m.dpsTeam)} com a party (${fmt(m.dpsSolo)} sem buff nenhum).`];
    if (i === ev.main) parts.push('DPS principal.');
    if (k.allyGain > 0) parts.push(`Os buffs dele ainda somam ${fmt(k.allyGain)} de DPS aos aliados.`);
    return parts.join(' ');
  }
  const best = [...k.perAlly].sort((a, b) => b.gain - a.gain).filter((x) => x.gain > 0);
  const parts: string[] = [];
  if (best.length) parts.push(`Buffs: ${best.slice(0, 2).map((x) => `${pct(x.pct)} no DPS de ${nome(x.j)}`).join(', ')}.`);
  else parts.push('Os buffs não mudam o DPS de nenhum aliado neste alvo.');
  if (m.heal > 0) parts.push(`Cura ~${fmt(m.heal)}/s (estimativa).`);
  return parts.join(' ');
}

function strengthsOf(ev: GoalEval, c: ContributionReport, picks: Cand[]): string[] {
  const out: string[] = [];
  if (c.joint > 0 && c.noBuffs > 0) out.push(`Buffs da party: ${pct(c.full / c.noBuffs - 1)} na métrica de dano do objetivo.`);
  if (ev.teamHeal > 0) out.push(`Cura da equipe ~${fmt(ev.teamHeal)}/s (estimativa).`);
  if (c.interaction > 0.01 * Math.max(1, c.full)) out.push('Sinergia: os buffs juntos rendem mais que a soma das contribuições separadas.');
  if (!ev.agiShort.length) out.push(`Todos cumprem a regra de AGI válida ≥ ${TOWER_MIN_AGI} (base + equipamentos até +15).`);
  const sup = picks.filter((p) => p.role !== 'dps').length;
  if (sup) out.push(`${picks.length - sup} DPS e ${sup} suporte(s): a distribuição foi escolhida pela nota do objetivo.`);
  return out;
}

function limitsOf(ev: GoalEval, c: ContributionReport, picks: Cand[], goal: GoalCfg): string[] {
  const out: string[] = [];
  ev.members.forEach((m, i) => {
    const nome = className(picks[i].build);
    if (m.selfOnly.length && picks[i].role !== 'dps') out.push(`${nome}: ${m.selfOnly.map((s) => s.name).join(', ')} só vale(m) no próprio herói.`);
    for (const x of m.missing) out.push(`${nome}: ${x.name} precisa de ${x.needs} em outro herói e não está ativo.`);
    if (m.sustain < 0.95) out.push(`${nome}: falta SP, a rotação fica ativa ${Math.round(m.sustain * 100)}% do tempo.`);
  });
  for (const a of ev.agiShort) out.push(`${className(picks[a.i].build)}: AGI válida ${Math.round(a.agi)} abaixo de ${TOWER_MIN_AGI} (falta ${Math.ceil(a.falta)}).`);
  if (c.interaction < -0.01 * Math.max(1, c.full)) out.push(`Sobreposição: os buffs juntos rendem ${fmt(-c.interaction)} a menos que a soma das contribuições separadas (tetos ou efeitos que se cobrem).`);
  if (!ev.teamHeal && goal.goal === 'torre') out.push('Nenhum integrante cura a equipe.');
  if (goal.goal === 'torre') out.push('Andares, quota e chefes da Torre vêm do servidor: a nota usa o chefe e o comum da faixa de nível (estimativa).');
  if (isBossGoal(goal.goal)) out.push('Dano em 60 s = DPS sustentado × 60 (estimativa): não inclui a janela de ruína, a Ruína nem o começo da rotação.');
  if (goal.goal === 'guildBoss') out.push('Tier do chefe, árvore da guilda e HP global vêm do servidor e não entram na conta.');
  return out;
}

// ---------------------------------------------------------------------------
// Comparação com a party atual (mesmas condições)
// ---------------------------------------------------------------------------
export interface CompareRow { label: string; atual: number; nova: number; menorMelhor?: boolean }
export interface PartyComparison {
  rows: CompareRow[];
  classes: { sai: string[]; entra: string[] };
  roles: { atual: string[]; nova: string[] };
  buffs: { sai: string[]; entra: string[] };
  skills: { sai: string[]; entra: string[] };
  /** diferenças de condição (nível, refino, raridade, alvo) que tornam a comparação menos justa */
  conditions: string[];
}

const maxRefine = (b: BuildState) => Math.max(0, ...Object.values(b.eq).map((p) => p?.refino ?? 0));
const maxAwaken = (b: BuildState) => Math.max(0, ...Object.values(b.eq).map((p) => p?.estrelas ?? 0));
const hasMythic = (b: BuildState) => Object.values(b.eq).some((p) => p && gd().items.equip[p.aegis]?.rarity === 'mythic');
const gemCount = (b: BuildState) => Object.values(b.eq).reduce((s, p) => s + (p?.gemas?.length ?? 0), 0);

export function compareWithCurrent(current: BuildState[], currentRoles: (string | undefined)[], rec: SmartComposition, goal: GoalCfg): PartyComparison {
  const a = evalGoal(current, goal, { roles: currentRoles });
  const b = rec.eval;
  const rows: CompareRow[] = [];
  if (a.main >= 0 || b.main >= 0) rows.push({ label: 'DPS principal', atual: a.main >= 0 ? a.mainDps : a.teamDps, nova: b.main >= 0 ? b.mainDps : b.teamDps });
  rows.push({ label: 'DPS da party', atual: a.teamDps, nova: b.teamDps });
  if (goal.goal === 'torre') rows.push({ label: 'DPS em área (grupo de comuns)', atual: a.teamPack, nova: b.teamPack });
  if (b.windowDamage != null) rows.push({ label: `Dano em ${b.windowS} s (estimativa)`, atual: (a.main >= 0 ? a.mainDps : a.teamDps) * (b.windowS ?? 60), nova: b.windowDamage });
  rows.push({ label: 'Cura da equipe/s (estimativa)', atual: a.teamHeal, nova: b.teamHeal });
  rows.push({ label: 'Sobrevivência (estimativa)', atual: a.survival, nova: b.survival });
  const recB = rec.members.map((m) => m.build);
  const names = (l: BuildState[]) => l.map(className);
  const ca = names(current), cb = names(recB);
  const buffsOf = (ev: GoalEval) => new Set(ev.members.flatMap((m) => m.gives.map((g) => g.name)));
  const ba = buffsOf(a), bb = buffsOf(b);
  const skillsOf = (l: BuildState[]) => new Set(l.flatMap((x) => [...(x.lo.cores ?? []), ...(x.lo.supports ?? [])].map((id) => gd().skillById[id]?.name ?? id)));
  const sa = skillsOf(current), sb = skillsOf(recB);
  const conditions: string[] = [];
  const lvs = (l: BuildState[]) => new Set(l.map((x) => x.lv ?? 'teto'));
  if ([...lvs(current)].join() !== [...lvs(recB)].join()) conditions.push(`Níveis diferentes (atual: ${[...lvs(current)].join(', ')}; nova: ${[...lvs(recB)].join(', ')}).`);
  const mr = (l: BuildState[]) => Math.max(...l.map(maxRefine)), ma = (l: BuildState[]) => Math.max(...l.map(maxAwaken));
  if (mr(current) !== mr(recB)) conditions.push(`Refino máximo diferente (atual +${mr(current)}; nova +${mr(recB)}).`);
  if (ma(current) !== ma(recB)) conditions.push(`Despertar máximo diferente (atual ★${ma(current)}; nova ★${ma(recB)}).`);
  if (current.some(hasMythic) !== recB.some(hasMythic)) conditions.push('Uma das parties usa equipamento Mítico e a outra não.');
  if ((current.reduce((s, x) => s + gemCount(x), 0) > 0) !== (recB.reduce((s, x) => s + gemCount(x), 0) > 0)) conditions.push('Uma das parties tem gemas e a outra não.');
  if (current.length !== recB.length) conditions.push(`Tamanhos diferentes (atual ${current.length}; nova ${recB.length}).`);
  return {
    rows,
    classes: { sai: ca.filter((x) => !cb.includes(x)), entra: cb.filter((x) => !ca.includes(x)) },
    roles: { atual: currentRoles.map((r) => r ?? '—'), nova: rec.members.map((m) => m.role) },
    buffs: { sai: [...ba].filter((x) => !bb.has(x)), entra: [...bb].filter((x) => !ba.has(x)) },
    skills: { sai: [...sa].filter((x) => !sb.has(x)), entra: [...sb].filter((x) => !sa.has(x)) },
    conditions,
  };
}
