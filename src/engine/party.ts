// Party: avaliação conjunta e gerador de composição.
//
// O que é regra do jogo (motor portado do simulador oficial):
//  - tamanho da party: de 1 a 4 heróis, sem repetir classe (regra do RagnaIdle; o 4º exige o nó
//    "Legião" da Ascensão no jogo; o modo GRUPO do simulador oficial também vai até 4 heróis);
//  - buffs de Support com scope "party" chegam em todos; scope "self" só no próprio herói (br/a2);
//  - "requer_na_party": o buff só vale se outro herói tiver a skill pedida (gr);
//  - cada herói aplica a PRÓPRIA potência de buff aos buffs que lança (m6l), uma vez;
//  - buffs de heróis diferentes somam (confirmado no modo GRUPO do simulador oficial);
//  - DPS de cada herói como no simulador oficial em modo GRUPO: combate com os buffs do grupo,
//    SEM party_size (validado contra o oficial: tests/party-official.test.ts).
// O que é ESTIMATIVA do RagnaForge: a nota de cada objetivo de equipe e a sobrevivência
// (vida efetiva do herói mais frágil + 10 s da cura da equipe). O DPS de cada herói com o grupo
// é conferido contra o modo GRUPO do simulador oficial (tests/party-official.test.ts).
import { gd, onDataReset } from './data';
import { toHero, type BuildState } from './build';
import { buffPotency, combatSheet, computeSheet, defenseOnSheet, fightOnSheet, partyBuffs, supportBuffs } from './calculator';
import { classList, findClass, foodBuffs, skillDef, skillTree, type ClassEntry } from './rules';
import { healPerSecond } from './estimates';
import { AGI_MIN, agiOfBuild } from './agiRule';
import { objectiveTargets, type GenOptions, type GenResult, type Objective } from './optimizer';


/** máximo de heróis na party (modo GRUPO do simulador oficial: até 4) */
export const PARTY_MAX = 4;
export const PARTY_MIN = 1;
/** @deprecated use PARTY_MAX */
export const PARTY_SIZE = PARTY_MAX;
/** quantos heróis a party começa tendo (familiar para quem já usava) */
export const PARTY_DEFAULT = 3;

/** classes repetidas numa lista de builds/chaves (o RagnaIdle não deixa repetir classe) */
export function repeatedClasses(chaves: string[]): string[] {
  const seen = new Set<string>(), rep = new Set<string>();
  for (const c of chaves) { if (seen.has(c)) rep.add(c); seen.add(c); }
  return [...rep];
}

/** A party sempre busca o maior DPS da equipe. */
export type TeamObjective = 'dps';
export const TEAM_OBJECTIVES: { key: TeamObjective; nome: string; desc: string }[] = [
  { key: 'dps', nome: 'DPS', desc: 'Soma do dano por segundo da equipe contra o chefe da faixa.' },
];

export type Role = 'auto' | 'dps' | 'suporte' | 'cura' | 'tanque' | 'hibrido';
export type FixedRole = Exclude<Role, 'auto'>;
export const ROLES: { key: Role; nome: string }[] = [
  { key: 'auto', nome: 'Automático' }, { key: 'dps', nome: 'DPS' }, { key: 'suporte', nome: 'Suporte' },
  { key: 'cura', nome: 'Cura' }, { key: 'tanque', nome: 'Tanque' }, { key: 'hibrido', nome: 'Híbrido' },
];
const ROLE_OBJECTIVE: Record<FixedRole, Objective> = { dps: 'dps', suporte: 'suporte', cura: 'cura', tanque: 'tanque', hibrido: 'hibrido' };

// ---------------------------------------------------------------------------
// Afinidade de função (lida da árvore de habilidades real da classe)
// ---------------------------------------------------------------------------
const affinityCache = new Map<string, { partyBuffs: number; heals: number; defensive: number }>();
onDataReset(() => affinityCache.clear());
export function classAffinity(c: ClassEntry) {
  const key = c.chave;
  let a = affinityCache.get(key);
  if (!a) {
    const t = skillTree({ ...createProbe(c) });
    a = {
      partyBuffs: t.filter((n) => n.slot === 'ENGINE' && (skillDef(n.id)?.scope ?? 'party') === 'party').length,
      heals: t.filter((n) => n.slot === 'CORE' && skillDef(n.id)?.target === 'ally').length,
      defensive: t.filter((n) => n.slot !== 'CORE' && (skillDef(n.id)?.effects ?? []).some((e) => /dmg_red|def|max_hp/.test(e.stat))).length,
    };
    affinityCache.set(key, a);
  }
  return a;
}
function createProbe(c: ClassEntry) {
  // herói mínimo só para ler a árvore (mesma função que o resto do app usa)
  return toHero({ chave: c.chave, gender: 'm', stats: null, eq: {}, skillLv: {}, arq: null, asc: {}, lo: {}, com: [], cia: {} });
}

/** Funções automáticas para a classe (objetivo DPS: dano ou suporte; Cura, Tanque e Híbrido só escolhendo à mão). */
export function rolesFor(c: ClassEntry): FixedRole[] {
  const out: FixedRole[] = ['dps'];
  if (classAffinity(c).partyBuffs >= 2) out.push('suporte');
  return out;
}

// ---------------------------------------------------------------------------
// Avaliação conjunta
// ---------------------------------------------------------------------------
export interface MemberEval {
  dpsBoss: number;
  ehp: number;
  ehpMag: number;
  heal: number;
  potency: number;
  speed: number;
  sustain: number;
  maxHp: number;
  /** buffs que este herói passa para a equipe */
  gives: { id: string; name: string }[];
  /** buffs que só valem no próprio herói */
  selfOnly: { id: string; name: string }[];
  /** buffs que pedem outra skill na party e não estão ativos */
  missing: { id: string; name: string; needs: string }[];
}
export interface PartyEval {
  members: MemberEval[];
  teamDpsBoss: number;
  minEhp: number;
  teamHeal: number;
  survival: number;
  score: number;
}

const L = (x: number) => Math.log(Math.max(1e-9, x));

export function evalParty(builds: BuildState[], objective: TeamObjective): PartyEval {
  const heroes = builds.map((b, i) => toHero(b, `p${i}`));
  const n = heroes.length;
  const members = heroes.map((hero, i): MemberEval => {
    const buffs = [...partyBuffs(heroes, hero), ...foodBuffs(builds[i].com)];
    const sheet = computeSheet(hero, { buffFrom: heroes });
    const cs = combatSheet(hero, buffs);
    const lv = hero.baseLevel;
    const tg = objectiveTargets({ objective: 'dps' }, lv);
    const boss = fightOnSheet(cs, lv, tg.boss.mob, true);
    const def = defenseOnSheet(cs);
    const pot = buffPotency(hero);
    const sup = supportBuffs(hero);
    const gives: MemberEval['gives'] = [];
    const selfOnly: MemberEval['selfOnly'] = [];
    const missing: MemberEval['missing'] = [];
    for (const s of sup) {
      const d = skillDef(s.id);
      const needs = d?.requer_na_party as string | undefined;
      if (needs && !heroes.some((o) => o.id !== hero.id && supportBuffs(o).some((x) => x.id === needs))) {
        missing.push({ id: s.id, name: s.name, needs: gd().skillById[needs]?.name ?? needs });
        continue;
      }
      ((d?.scope ?? 'party') === 'party' ? gives : selfOnly).push({ id: s.id, name: s.name });
    }
    return {
      dpsBoss: boss.dps, sustain: boss.sustain,
      ehp: sheet.maxHp / Math.max(0.01, def.red), ehpMag: sheet.maxHp / Math.max(0.01, def.redMag),
      heal: healPerSecond(hero, sheet, def.cdr, pot, cs.gear.hps ?? 0), potency: pot, speed: sheet.speed, maxHp: sheet.maxHp,
      gives, selfOnly, missing,
    };
  });
  const mix = (m: MemberEval) => 1 / (0.65 / Math.max(1, m.ehp) + 0.35 / Math.max(1, m.ehpMag));
  const teamDpsBoss = members.reduce((s, m) => s + m.dpsBoss, 0);
  const minEhp = Math.min(...members.map(mix));
  const teamHeal = members.reduce((s, m) => s + m.heal, 0);
  const avgHp = members.reduce((s, m) => s + m.maxHp, 0) / Math.max(1, n);
  const survival = minEhp * (1 + Math.min(5, (teamHeal * 10) / Math.max(1, avgHp)));
  const sustain = Math.min(...members.map((m) => m.sustain));
  void objective;
  const score = L(teamDpsBoss) + 0.05 * L(survival) + 0.2 * L(sustain);
  return { members, teamDpsBoss, minEhp, teamHeal, survival, score };
}

/** DPS contra o chefe da faixa sem a party (para mostrar o ganho de cada herói com a equipe). */
export function soloDpsBoss(b: BuildState): number {
  return evalParty([b], 'dps').members[0].dpsBoss;
}

// ---------------------------------------------------------------------------
// Gerador
// ---------------------------------------------------------------------------
export interface MemberCfg {
  /** chave da classe ou 'auto' */
  chave: string | 'auto';
  role: Role;
  /** habilidade(s) Core desejadas */
  cores?: string[];
  /** build mantida exatamente como está (personagem travado) */
  keep?: BuildState;
  /** build de partida que pode ser otimizada junto com a equipe */
  base?: BuildState;
  /** nível do herói (vazio = teto da fase) */
  lv?: number;
}
export interface PartyLimits {
  eqMax: 'legendary' | 'mythic';
  cardMax: 'none' | 'epic' | 'legendary' | 'mythic';
  /** raridade máxima das gemas ('none' = sem gemas) */
  gemMax?: 'none' | 'epic' | 'legendary' | 'mythic';
  maxRefine: number;
  maxAwaken: number;
}
export interface PartyCfg {
  objective: TeamObjective;
  gender: 'm' | 'f';
  lv?: number;
  members: MemberCfg[];
  limits: PartyLimits;
  /** limite de classes candidatas por vaga automática (testes) */
  candidateLimit?: number;
  /** DPS principal escolhido pelo jogador (índice em members); ausente = o de maior DPS */
  main?: number;
}
export interface PartyMember {
  build: BuildState;
  role: FixedRole;
  kept?: boolean;
}
export interface PartyResult {
  /** DPS principal usado na especialização dos suportes */
  main: number;
  objective: TeamObjective;
  members: PartyMember[];
  eval: PartyEval;
  /** próximas melhores composições (classes e desempenho relativo) */
  runnersUp: { chaves: string[]; roles: FixedRole[]; rel: number }[];
  evaluations: number;
  seconds: number;
}
export interface PartyDeps {
  generate: (o: GenOptions) => Promise<GenResult>;
  progress?: (stage: string, pct: number) => void;
  cancelled?: () => boolean;
}

const phaseOf = (cfg: PartyCfg) => {
  const main = cfg.members.find((m) => m.keep || m.base);
  const src = main?.keep ?? main?.base;
  return src ? findClass(src.chave, src.gender)?.fase ?? 'third' : 'third';
};

function genOptions(cfg: PartyCfg, chave: string, role: FixedRole, m: MemberCfg, allies?: BuildState[], beneficiary?: BuildState): GenOptions {
  const lv = m.base?.lv ?? m.keep?.lv ?? m.lv ?? cfg.lv;
  return {
    chave, gender: m.base?.gender ?? cfg.gender, lv, objective: ROLE_OBJECTIVE[role],
    cores: m.cores?.filter(Boolean), allowMythicEquip: cfg.limits.eqMax === 'mythic', allowMythicCards: cfg.limits.cardMax === 'mythic',
    useCards: cfg.limits.cardMax !== 'none', cardsUpToEpic: cfg.limits.cardMax === 'epic', gemMax: cfg.limits.gemMax ?? 'none', maxRefine: cfg.limits.maxRefine, maxAwaken: cfg.limits.maxAwaken,
    depth: 1, fresh: !m.base, base: m.base,
    foods: m.base?.com, asc: m.base?.asc, ramo: m.base?.ramo, allies,
    beneficiary: SUPPORT_ROLES.has(role) ? beneficiary : undefined,
  };
}
const SUPPORT_ROLES = new Set<FixedRole>(['suporte', 'cura', 'hibrido']);

/** Índice do DPS principal: o herói de dano com maior DPS contra chefe na party. */
export function mainDpsIndex(roles: FixedRole[], ev: PartyEval): number {
  let best = -1;
  roles.forEach((r, i) => {
    if (!SUPPORT_ROLES.has(r) && (best < 0 || ev.members[i].dpsBoss > ev.members[best].dpsBoss)) best = i;
  });
  if (best >= 0) return best;
  return ev.members.reduce((b, m, i) => (m.dpsBoss > ev.members[b].dpsBoss ? i : b), 0);
}

const key = (chave: string, role: FixedRole) => `${chave}#${role}`;

export async function generateParty(cfg: PartyCfg, deps: PartyDeps): Promise<PartyResult | null> {
  const t0 = performance.now();
  const say = deps.progress ?? (() => {});
  if (cfg.members.length < PARTY_MIN || cfg.members.length > PARTY_MAX) throw new Error(`A party tem de ${PARTY_MIN} a ${PARTY_MAX} heróis.`);
  const fixedChaves = cfg.members.map((m) => m.keep?.chave ?? m.base?.chave ?? (m.chave !== 'auto' ? m.chave : null)).filter(Boolean) as string[];
  const dup = repeatedClasses(fixedChaves);
  if (dup.length) throw new Error(`Classe repetida na party: ${dup.map((c) => findClass(c, cfg.gender)?.nome ?? c).join(', ')}. O RagnaIdle não deixa repetir classe.`);
  const fase = phaseOf(cfg);
  const pool = classList(cfg.gender).filter((c) => c.fase === fase);
  const kept = cfg.members.map((m) => m.keep ?? null);
  const usedFixed = new Set(cfg.members.map((m) => m.keep?.chave ?? (m.chave !== 'auto' ? m.chave : null)).filter(Boolean) as string[]);

  // 1) candidatos de cada vaga
  const slots = cfg.members.map((m) => {
    if (m.keep) return [] as { chave: string; role: FixedRole }[];
    const classes = m.chave === 'auto' ? pool.filter((c) => !usedFixed.has(c.chave)) : pool.filter((c) => c.chave === m.chave).concat(m.chave !== 'auto' && !pool.some((c) => c.chave === m.chave) ? [findClass(m.chave, cfg.gender)!].filter(Boolean) : []);
    // limite de candidatas (testes): conta CLASSES diferentes, não pares classe/função
    const cls = cfg.candidateLimit && m.chave === 'auto' ? classes.slice(0, cfg.candidateLimit) : classes;
    return cls.flatMap((c) => (m.role === 'auto' ? rolesFor(c) : [m.role]).map((role) => ({ chave: c.chave, role })));
  });

  // 2) uma build por (classe, função), em paralelo (a fila do PartyDeps decide quantas por vez)
  const jobs = new Map<string, { chave: string; role: FixedRole; m: MemberCfg }>();
  slots.forEach((list, i) => list.forEach((c) => {
    const k = cfg.members[i].base ? `${key(c.chave, c.role)}@${i}` : key(c.chave, c.role);
    if (!jobs.has(k)) jobs.set(k, { ...c, m: cfg.members[i] });
  }));
  // DPS principal conhecido de antemão (herói mantido ou otimizado que causa dano)
  const km = cfg.members.find((m) => (m.keep || m.base) && !SUPPORT_ROLES.has(m.role as FixedRole));
  const knownMain = km ? { m: km, b: (km.keep ?? km.base)! } : null;
  const built = new Map<string, BuildState>();
  let done = 0;
  say('Forjando os candidatos', 0);
  await Promise.all([...jobs].map(async ([k, j]) => {
    if (deps.cancelled?.()) return;
    const r = await deps.generate(genOptions(cfg, j.chave, j.role, j.m, undefined, j.m === knownMain?.m ? undefined : knownMain?.b));
    built.set(k, { ...r.build, look: j.m.base?.look });
    done++;
    say(`Forjando os candidatos (${done}/${jobs.size})`, Math.round((done / jobs.size) * 70));
  }));
  if (deps.cancelled?.()) return null;
  const buildOf = (i: number, c: { chave: string; role: FixedRole }) => built.get(cfg.members[i].base ? `${key(c.chave, c.role)}@${i}` : key(c.chave, c.role))!;

  // 3) composição: avalia as combinações com classes diferentes (pré-seleção quando são muitas)
  say('Combinando a equipe', 72);
  let evaluations = 0;
  const free = cfg.members.map((m, i) => (m.keep ? -1 : i)).filter((i) => i >= 0);
  const fixedBuilds = () => kept.filter((x): x is BuildState => !!x);
  let cands = slots.map((l) => l.slice());
  const total = free.reduce((p, i) => p * Math.max(1, cands[i].length), 1);
  // pré-seleção: com muitas combinações, cada vaga livre fica com as K melhores candidatas (avaliadas
  // junto com os heróis fixos). K diminui com o número de vagas para o total ficar perto de MAX_COMBOS:
  // 1 vaga → todas; 2 → 38; 3 → 11; 4 → 6 (o 3 continua como antes: 14 quando o total passa de 400).
  const MAX_COMBOS = 1500;
  if (total > 400) {
    const K = free.length <= 1 ? Infinity : free.length === 3 ? 14 : Math.max(5, Math.floor(Math.pow(MAX_COMBOS, 1 / free.length)));
    for (const i of free) {
      const scored: { c: { chave: string; role: FixedRole }; s: number }[] = [];
      let t0 = performance.now();
      for (const c of cands[i]) {
        scored.push({ c, s: evalParty([...fixedBuilds(), buildOf(i, c)], cfg.objective).score });
        if (performance.now() - t0 > 30) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
      }
      evaluations += scored.length;
      cands[i] = scored.sort((a, b) => b.s - a.s).slice(0, K).map((x) => x.c);
    }
  }
  const best: { pick: { chave: string; role: FixedRole }[]; score: number }[] = [];
  const pick: ({ chave: string; role: FixedRole } | null)[] = cfg.members.map(() => null);
  const seen = new Set<string>();
  // devolve o controle ao navegador a cada ~30 ms (por tempo, não por contagem: com 4 heróis e gemas
  // cada avaliação pesa mais; medido no Edge, a contagem fixa gerava tarefas de até 157 ms)
  let slice0 = performance.now();
  const walk = async (d: number): Promise<void> => {
    if (deps.cancelled?.()) return;
    if (d === free.length) {
      const sig = free.map((i) => key(pick[i]!.chave, pick[i]!.role)).sort().join('|');
      if (seen.has(sig)) return;
      seen.add(sig);
      const builds = cfg.members.map((m, i) => m.keep ?? buildOf(i, pick[i]!));
      const s = evalParty(builds, cfg.objective).score;
      evaluations++;
      best.push({ pick: cfg.members.map((m, i) => (m.keep ? { chave: m.keep.chave, role: (m.role === 'auto' ? 'dps' : m.role) as FixedRole } : pick[i]!)), score: s });
      best.sort((a, b) => b.score - a.score);
      best.length = Math.min(best.length, 4);
      if (performance.now() - slice0 > 30) {
        await new Promise((r) => setTimeout(r, 0));
        slice0 = performance.now();
      }
      return;
    }
    const i = free[d];
    const taken = new Set([...fixedBuilds().map((b) => b.chave), ...free.slice(0, d).map((j) => pick[j]!.chave)]);
    for (const c of cands[i]) {
      if (taken.has(c.chave)) continue;
      pick[i] = c;
      await walk(d + 1);
    }
    pick[i] = null;
  };
  await walk(0);
  if (deps.cancelled?.()) return null;
  if (!best.length) throw new Error('Não há classes candidatas suficientes para montar a party sem repetir classe. Escolha classes diferentes ou deixe mais vagas em automático.');

  // 4) otimização conjunta: refaz quem causa dano já contando os buffs que recebe da equipe
  const top = best[0];
  let builds = cfg.members.map((m, i) => m.keep ?? buildOf(i, top.pick[i]));
  let ev = evalParty(builds, cfg.objective);
  const refine = free.filter((i) => ['dps', 'hibrido', 'tanque'].includes(top.pick[i].role));
  let r = 0;
  for (const i of refine) {
    if (deps.cancelled?.()) return null;
    say(`Ajustando ${findClass(top.pick[i].chave, cfg.gender)?.nome ?? 'herói'} com os buffs da equipe`, 80 + Math.round((r++ / Math.max(1, refine.length)) * 18));
    const allies = builds.filter((_, j) => j !== i);
    const res = await deps.generate({ ...genOptions(cfg, top.pick[i].chave, top.pick[i].role, cfg.members[i], allies), base: builds[i], fresh: false });
    const next = builds.map((b, j) => (j === i ? { ...res.build, look: b.look } : b));
    const ne = evalParty(next, cfg.objective);
    evaluations++;
    if (ne.score > ev.score) {
      builds = next;
      ev = ne;
    }
  }

  // 5) suportes contextuais e conjuntos: cada suporte é refeito para maximizar o dano que o DPS principal
  //    realmente recebe (pelo motor), já com o outro suporte presente; duas voltas para um complementar o outro.
  const roles = top.pick.map((p) => p.role);
  const main = cfg.main != null && cfg.main >= 0 && cfg.main < builds.length ? cfg.main : mainDpsIndex(roles, ev);
  const sups = free.filter((i) => i !== main && SUPPORT_ROLES.has(roles[i]));
  const rounds = sups.length > 1 ? 2 : 1;
  for (let round = 0; round < rounds; round++) {
    for (const i of sups) {
      if (deps.cancelled?.()) return null;
      say(`Especializando ${findClass(top.pick[i].chave, cfg.gender)?.nome ?? 'suporte'} para ${findClass(builds[main].chave, cfg.gender)?.nome ?? 'o DPS'}`, 90 + round * 4);
      const allies = builds.filter((_, j) => j !== i && j !== main);
      const res = await deps.generate({ ...genOptions(cfg, top.pick[i].chave, roles[i], cfg.members[i], allies, builds[main]), base: builds[i], fresh: false });
      const next = builds.map((b, j) => (j === i ? { ...res.build, look: b.look } : b));
      const ne = evalParty(next, cfg.objective);
      evaluations++;
      // suporte/híbrido: vale se o DPS principal recebe mais; cura: vale se a party como um todo melhora
      const better = roles[i] === 'cura' ? ne.score > ev.score : ne.members[main].dpsBoss > ev.members[main].dpsBoss * (1 + 1e-9);
      if (better) {
        builds = next;
        ev = ne;
      }
    }
  }
  say('Pronto', 100);
  return {
    main,
    objective: cfg.objective,
    members: builds.map((b, i) => ({ build: b, role: top.pick[i].role, kept: !!cfg.members[i].keep })),
    eval: ev,
    runnersUp: best.slice(1).map((x) => ({ chaves: x.pick.map((p) => p.chave), roles: x.pick.map((p) => p.role), rel: Math.exp(x.score - top.score) })),
    evaluations,
    seconds: (performance.now() - t0) / 1000,
  };
}

// ---------------------------------------------------------------------------
// Resumo textual (derivado dos números)
// ---------------------------------------------------------------------------
export function partySynergies(members: PartyMember[], ev: PartyEval): string[] {
  const out: string[] = [];
  members.forEach((m, i) => {
    const e = ev.members[i];
    const nome = findClass(m.build.chave, m.build.gender)?.nome ?? m.build.chave;
    if (e.gives.length) out.push(`${nome} passa para a equipe: ${e.gives.map((g) => g.name).join(', ')} (potência ×${e.potency.toFixed(2).replace('.', ',')}).`);
  });
  const healers = members.filter((_, i) => ev.members[i].heal > 0);
  if (healers.length) out.push(`Cura da equipe: ~${Math.round(ev.teamHeal).toLocaleString('pt-BR')}/s (estimativa).`);
  return out;
}

export function partyLimits(members: PartyMember[], ev: PartyEval): string[] {
  const out: string[] = [];
  members.forEach((m, i) => {
    const e = ev.members[i];
    const nome = findClass(m.build.chave, m.build.gender)?.nome ?? m.build.chave;
    if (e.selfOnly.length) out.push(`${nome}: ${e.selfOnly.map((g) => g.name).join(', ')} só vale(m) no próprio herói.`);
    for (const x of e.missing) out.push(`${nome}: ${x.name} precisa de ${x.needs} em outro herói da party e não está ativo.`);
    if (e.sustain < 0.95) out.push(`${nome}: falta SP, a rotação fica ativa ${Math.round(e.sustain * 100)}% do tempo.`);
  });
  members.forEach((m) => {
    const r = agiOfBuild(m.build);
    if (!r.ok) out.push(`${findClass(m.build.chave, m.build.gender)?.nome ?? m.build.chave}: AGI válida ${r.valid}/${AGI_MIN} (base ${r.base} + equipamentos até +15 ${r.equip}), abaixo da regra de geração do RagnaForge${m.kept ? ' — integrante mantido como está, não foi alterado' : ''}.`);
  });
  if (!ev.teamHeal) out.push('Nenhum herói cura a equipe.');
  out.push('O DPS de cada herói com o grupo segue o modo GRUPO do simulador oficial (conferido contra ele, ver a documentação). A soma da equipe, a sobrevivência e a cura são estimativas.');
  return out;
}

// ---------------------------------------------------------------------------
// Importar / exportar / salvar
// ---------------------------------------------------------------------------
export interface SavedParty {
  nome: string;
  salvoEm: string;
  objective: TeamObjective;
  members: { role: FixedRole; build: Record<string, unknown> }[];
}
