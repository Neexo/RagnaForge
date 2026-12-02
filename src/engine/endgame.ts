// =============================================================================
// Endgame: objetivos, classes elegíveis e funções de avaliação do Gerador Inteligente de Composições.
//
// O que é do jogo (motor portado do simulador oficial, sem fórmula nova):
//  - o DPS de cada herói com o grupo: combate com os buffs que chegam nele (scope, requer_na_party,
//    potência de quem lança; buffs iguais de heróis diferentes somam — modo GRUPO do oficial, sem party_size);
//  - os chefes (endgame.json, lidos do cliente): nível, ATK, MATK, DEF, MDEF do monstro da arena, raça,
//    tamanho e elemento do catálogo; a luta de chefe dura 60 s; regras da Torre (quota + chefe no tempo).
// O que é ESTIMATIVA/heurística do RagnaForge (sempre rotulado assim na interface):
//  - as notas de cada objetivo (pesos e logaritmos), a sobrevivência (vida efetiva do mais frágil + cura),
//    a cura por segundo, o "dano em 60 s" (= DPS sustentado × 60: o motor não simula o começo da rotação,
//    a janela de ruína nem a Ruína), o grupo de monstros da Torre (teto de alvos de área do motor).
// =============================================================================
import { gd } from './data';
import { toHero, type BuildState } from './build';
import { buffPotency, combatSheet, computeSheet, defenseOnSheet, fightOnSheet, partyBuffs, supportBuffs } from './calculator';
import { classList, findClass, foodBuffs, skillDef, type ClassEntry } from './rules';
import { healPerSecond } from './estimates';
import { objectiveTargets } from './optimizer';
import { effectiveParty } from './partySim';
import { AGI_MIN, agiOfHero } from './agiRule';
import type { EndgameBoss, Hero, Target } from '../types/game';

// ---------------------------------------------------------------------------
// Classes elegíveis
// ---------------------------------------------------------------------------
/**
 * Classes endgame: a última evolução de cada linha (fase "third" nos dados do jogo). No RagnaIdle a cadeia é
 * 1ª classe → 2ª classe → transcendental → 3ª classe (ex.: Espadachim → Cavaleiro → Lorde → Rune Knight); o
 * jogo chama essa última de "3ª classe" (o PvP diz "só para heróis de 3ª classe") e ela é a 4ª evolução da
 * cadeia. As classes expandidas (Rebellion, Star Emperor, Soul Reaper, Kagerou/Oboro) também estão nessa fase
 * e entram. Minstrel/Wanderer e Kagerou/Oboro são a mesma vaga (chave) com nome por gênero: 16 classes por
 * gênero, 18 nomes.
 */
export function endgameClasses(gender: 'm' | 'f'): ClassEntry[] {
  return classList(gender).filter((c) => c.fase === 'third');
}
export const isEndgameClass = (chave: string) => classList('m').some((c) => c.chave === chave && c.fase === 'third');

// ---------------------------------------------------------------------------
// Objetivos
// ---------------------------------------------------------------------------
export type GoalId = 'dpsPrincipal' | 'dpsParty' | 'torre' | 'worldBoss' | 'guildBoss';
export type BossFocus = 'principal' | 'party';
export interface GoalDef {
  id: GoalId;
  nome: string;
  desc: string;
  /** métrica principal (texto) */
  metrica: string;
}
export const GOALS: GoalDef[] = [
  { id: 'dpsPrincipal', nome: 'DPS Principal', desc: 'Um DPS principal e o resto da party como suportes escolhidos pelo dano real que somam a ele.', metrica: 'DPS efetivo do principal com a party' },
  { id: 'dpsParty', nome: 'DPS da Party', desc: 'Maior dano somado da party contra o mesmo alvo, com qualquer distribuição de funções.', metrica: 'DPS efetivo somado da party' },
  { id: 'torre', nome: 'Torre', desc: '2 DPS + 2 suportes que beneficiam os dois. Dano no chefe, dano em área e sobrevivência.', metrica: 'Nota de progressão da Torre (heurística)' },
  { id: 'worldBoss', nome: 'World Boss', desc: 'Dano contra o Chefe Mundial escolhido, em DPS e no total dos 60 s de luta.', metrica: 'Dano em 60 s contra o chefe' },
  { id: 'guildBoss', nome: 'Guild Boss', desc: 'Dano contra o Chefe de Guilda escolhido, em DPS e no total dos 60 s de luta.', metrica: 'Dano em 60 s contra o chefe' },
];
export const goalDef = (id: GoalId) => GOALS.find((g) => g.id === id)!;

/** Conteúdos investigados e não disponibilizados como objetivo (motivo exibido na interface e na documentação). */
export const DISCARDED_GOALS: { nome: string; motivo: string }[] = [
  { nome: 'PvP (Coliseu)', motivo: 'Luta 3 × 3 por turnos calculada no servidor, com coeficientes por classe e fatores de PvP que o servidor envia (não estão no cliente). Sem eles qualquer nota seria inventada.' },
  { nome: 'Abismo / Pesadelo', motivo: 'Dificuldade, multiplicador de cura e veredito ("vence") vêm do servidor ao abrir o mapa. Não há dados para avaliar a progressão.' },
  { nome: 'Ascensão', motivo: 'A experiência e o progresso de Ascensão são calculados no servidor; não há como medir progressão por tempo sem inventar taxas.' },
  { nome: 'Farm', motivo: 'Taxas de drop, movimentação e tempo entre combates do mapa não são reproduzíveis com confiança; seria só o DPS com outro nome.' },
  { nome: 'Covil (expedições)', motivo: 'Expedição por fases de 2 a 3 heróis com decks; regras de fase e escala por volta dependem do servidor. Fora do formato de party de 1 a 4.' },
];

/** AGI válida mínima: agora é a regra GLOBAL do gerador (agiRule.ts), para todos os objetivos. */
export const TOWER_MIN_AGI = AGI_MIN;
/** Monstros comuns atingidos por uma habilidade em área na Torre: o teto de alvos de área do motor (TARGET_CAPS.AOE). */
export const towerPack = () => gd().game.combatCaps.TARGET_CAPS.AOE ?? 7;

export interface GoalCfg {
  goal: GoalId;
  /** World/Guild Boss: foco da otimização */
  focus?: BossFocus;
  /** World/Guild Boss: id do chefe (endgame.json) */
  bossId?: string;
  /** DPS Principal / DPS da Party: id do alvo (targets); ausente = chefe da faixa de nível */
  alvo?: string;
  /** índice do DPS principal (DPS Principal e foco principal) */
  main?: number;
}

export const bossList = (goal: GoalId): EndgameBoss[] =>
  goal === 'worldBoss' ? gd().endgame.chefesMundiais : goal === 'guildBoss' ? gd().endgame.chefesGuilda : [];

/** Alvo do combate do objetivo (como Target, para o motor e o simulador). */
export function goalTarget(cfg: GoalCfg, lv: number): Target {
  if (cfg.goal === 'worldBoss' || cfg.goal === 'guildBoss') {
    const list = bossList(cfg.goal);
    const b = list.find((x) => x.id === cfg.bossId) ?? list[0];
    const id = (cfg.goal === 'worldBoss' ? 'wb-' : 'gb-') + b.id;
    return gd().targets.targets.find((t) => t.id === id) ?? { id, nome: b.nome, nivel: b.stats.level, chefe: true, tipo: cfg.goal === 'worldBoss' ? 'mundial' : 'guilda', mob: b.mob };
  }
  if (cfg.goal === 'torre') return objectiveTargets({ objective: 'dps' }, lv).boss;
  return objectiveTargets({ objective: 'dps', alvo: cfg.alvo }, lv).main;
}
/** Torre: o comum da faixa (dano em área contra o grupo de monstros). */
export const towerMobTarget = (lv: number) => objectiveTargets({ objective: 'dps' }, lv).mob;

/** O objetivo mede o DPS de um principal (true) ou da party inteira (false)? */
export const focusIsMain = (cfg: GoalCfg) => cfg.goal === 'dpsPrincipal' || ((cfg.goal === 'worldBoss' || cfg.goal === 'guildBoss') && (cfg.focus ?? 'principal') === 'principal');
export const isBossGoal = (g: GoalId) => g === 'worldBoss' || g === 'guildBoss';

// ---------------------------------------------------------------------------
// Avaliação
// ---------------------------------------------------------------------------
export interface MemberGoalEval {
  /** DPS contra o alvo do objetivo SEM buff de Support nenhum (só comidas) — o "sozinho seria" do simulador oficial */
  dpsSolo: number;
  /** DPS contra o alvo do objetivo COM os buffs da party — motor (modo GRUPO do oficial) */
  dpsTeam: number;
  /** Torre: DPS com a party contra o grupo de monstros comuns (área) — motor */
  dpsPack: number;
  sustain: number;
  maxHp: number;
  ehp: number;
  ehpMag: number;
  /** ESTIMATIVA */
  heal: number;
  potency: number;
  speed: number;
  /** regra global de AGI: base, equipamentos até +15, válida (base + equip), total da ficha e velocidade */
  agi: number;
  agiBase: number;
  agiEquip: number;
  agiTotal: number;
  gives: { id: string; name: string }[];
  selfOnly: { id: string; name: string }[];
  missing: { id: string; name: string; needs: string }[];
}
export interface GoalEval {
  goal: GoalId;
  target: Target;
  members: MemberGoalEval[];
  /** índice do principal (objetivos com foco no principal) ou -1 */
  main: number;
  mainDps: number;
  teamDps: number;
  teamDpsSolo: number;
  teamPack: number;
  teamHeal: number;
  minEhp: number;
  /** ESTIMATIVA: vida efetiva do mais frágil × (1 + cura da equipe em 10 s ÷ HP médio) */
  survival: number;
  /** métrica principal no formato do objetivo (DPS, dano em 60 s ou nota da Torre) */
  primary: number;
  primaryKind: 'dps' | 'dano60' | 'nota';
  /** dano no tempo da luta de chefe (DPS sustentado × duração) — estimativa */
  windowDamage?: number;
  windowS?: number;
  /** heróis abaixo da AGI mínima (Torre) */
  agiShort: { i: number; agi: number; falta: number }[];
  /** nota usada para comparar composições (heurística, log) */
  score: number;
}

const L = (x: number) => Math.log(Math.max(1e-9, x));
const mixEhp = (m: { ehp: number; ehpMag: number }) => 1 / (0.65 / Math.max(1, m.ehp) + 0.35 / Math.max(1, m.ehpMag));

/** DPS de cada herói da party contra um alvo, com os heróis "efetivos" dados (para desligar buffs). */
function memberEval(builds: BuildState[], heroes: Hero[], i: number, eff: Hero[], target: Target, pack: Target | null): MemberGoalEval {
  const hero = heroes[i];
  const lv = hero.baseLevel;
  const team = [...partyBuffs(eff, hero), ...foodBuffs(builds[i].com)];
  const foods = foodBuffs(builds[i].com);
  const cs = combatSheet(hero, team);
  const fight = fightOnSheet(cs, lv, target.mob, target.chefe);
  const soloDps = fightOnSheet(combatSheet(hero, foods.length ? foods : undefined), lv, target.mob, target.chefe).dps;
  const dpsPack = pack ? fightOnSheet(cs, lv, pack.mob, pack.chefe, towerPack()).dps : 0;
  const sheet = computeSheet(hero, { buffFrom: eff });
  const def = defenseOnSheet(cs);
  const pot = buffPotency(hero);
  const gives: MemberGoalEval['gives'] = [];
  const selfOnly: MemberGoalEval['selfOnly'] = [];
  const missing: MemberGoalEval['missing'] = [];
  for (const s of supportBuffs(hero)) {
    const d = skillDef(s.id);
    const needs = d?.requer_na_party as string | undefined;
    if (needs && !heroes.some((o) => o.id !== hero.id && supportBuffs(o).some((x) => x.id === needs))) {
      missing.push({ id: s.id, name: s.name, needs: gd().skillById[needs]?.name ?? needs });
      continue;
    }
    ((d?.scope ?? 'party') === 'party' ? gives : selfOnly).push({ id: s.id, name: s.name });
  }
  return {
    dpsSolo: soloDps, dpsTeam: fight.dps, dpsPack, sustain: fight.sustain, maxHp: sheet.maxHp,
    ehp: sheet.maxHp / Math.max(0.01, def.red), ehpMag: sheet.maxHp / Math.max(0.01, def.redMag),
    heal: healPerSecond(hero, sheet, def.cdr, pot, cs.gear.hps ?? 0), potency: pot, speed: sheet.speed,
    ...(() => { const r = agiOfHero(hero, true); return { agi: r.valid, agiBase: r.base, agiEquip: r.equip, agiTotal: r.total ?? 0 }; })(),
    gives, selfOnly, missing,
  };
}

/** Índice do DPS principal: o escolhido, ou o de maior DPS com a party entre os que não são suporte. */
export function pickMain(members: MemberGoalEval[], roles: (string | undefined)[], want?: number): number {
  if (want != null && want >= 0 && want < members.length) return want;
  let best = -1;
  members.forEach((m, i) => {
    if (roles[i] && roles[i] !== 'dps' && roles[i] !== 'hibrido') return;
    if (best < 0 || m.dpsTeam > members[best].dpsTeam) best = i;
  });
  return best >= 0 ? best : members.reduce((b, m, i) => (m.dpsTeam > members[b].dpsTeam ? i : b), 0);
}

export interface EvalOpts {
  /** funções (para escolher o principal automaticamente) */
  roles?: (string | undefined)[];
  /** heróis cujos buffs ficam desligados (análise de contribuição) */
  providersOff?: Set<number>;
  /** buffs desligados ("herói:skill") */
  buffsOff?: Set<string>;
}

/**
 * Avalia uma composição para o objetivo. Uma única função por objetivo (nota diferente em cada um);
 * todos os números de dano vêm do motor validado.
 */
export function evalGoal(builds: BuildState[], cfg: GoalCfg, opts: EvalOpts = {}): GoalEval {
  const heroes = builds.map((b, i) => toHero(b, `p${i}`));
  const lv = heroes[0]?.baseLevel ?? 175;
  const target = goalTarget(cfg, lv);
  const pack = cfg.goal === 'torre' ? towerMobTarget(lv) : null;
  const toggles = { providersOff: opts.providersOff ?? new Set<number>(), buffsOff: opts.buffsOff ?? new Set<string>() };
  const members = heroes.map((_, i) => memberEval(builds, heroes, i, effectiveParty(heroes, i, toggles), target, pack));
  const main = focusIsMain(cfg) ? pickMain(members, opts.roles ?? [], cfg.main) : -1;
  const teamDps = members.reduce((s, m) => s + m.dpsTeam, 0);
  const teamDpsSolo = members.reduce((s, m) => s + m.dpsSolo, 0);
  const teamPack = members.reduce((s, m) => s + m.dpsPack, 0);
  const teamHeal = members.reduce((s, m) => s + m.heal, 0);
  const minEhp = members.length ? Math.min(...members.map(mixEhp)) : 0;
  const avgHp = members.reduce((s, m) => s + m.maxHp, 0) / Math.max(1, members.length);
  const survival = minEhp * (1 + Math.min(5, (teamHeal * 10) / Math.max(1, avgHp)));
  const sustain = members.length ? Math.min(...members.map((m) => m.sustain)) : 1;
  const mainDps = main >= 0 ? members[main].dpsTeam : 0;
  // regra global de AGI (todos os objetivos): integrante abaixo torna a composição inválida
  const agiShort = members.map((m, i) => ({ i, agi: m.agi, falta: Math.max(0, AGI_MIN - m.agi) })).filter((x) => x.falta > 0);

  let primary: number, primaryKind: GoalEval['primaryKind'], score: number;
  let windowDamage: number | undefined, windowS: number | undefined;
  const focusDps = main >= 0 ? mainDps : teamDps;
  switch (cfg.goal) {
    case 'dpsPrincipal':
      primary = mainDps; primaryKind = 'dps';
      score = L(mainDps) + 0.02 * L(survival);
      break;
    case 'dpsParty':
      primary = teamDps; primaryKind = 'dps';
      score = L(teamDps) + 0.02 * L(survival);
      break;
    case 'worldBoss':
    case 'guildBoss':
      windowS = gd().endgame.arena.duracaoS;
      windowDamage = focusDps * windowS;
      primary = windowDamage; primaryKind = 'dano60';
      score = L(focusDps) + 0.02 * L(survival);
      break;
    case 'torre': {
      // vence o andar quem mata a quota (dano em área), derruba o chefe (dano em alvo único) e não cai
      // (sobrevivência), tudo no tempo do andar. Pesos: heurística do RagnaForge.
      primaryKind = 'nota';
      score = 0.4 * L(teamDps) + 0.4 * L(teamPack) + 0.2 * L(survival) + 0.05 * L(sustain);
      primary = score;
      break;
    }
  }
  // composição com integrante fora da regra (só acontece com build mantida/travada) perde de qualquer válida
  const short = agiShort.reduce((s, x) => s + x.falta, 0);
  if (short > 0) score -= 1000 + short;
  return { goal: cfg.goal, target, members, main, mainDps, teamDps, teamDpsSolo, teamPack, teamHeal, minEhp, survival, primary, primaryKind, windowDamage, windowS, agiShort, score };
}

// ---------------------------------------------------------------------------
// Contribuição de cada integrante (motor; interações explícitas)
// ---------------------------------------------------------------------------
export interface MemberContribution {
  i: number;
  /** DPS próprio com a party */
  ownDps: number;
  /** métrica principal com todos menos os buffs deste herói (o herói continua causando dano) */
  withoutBuffs: number;
  /** contribuição marginal dos buffs: métrica(todos) − métrica(sem os buffs dele) */
  marginal: number;
  /** ganho de DPS que os buffs dele dão a cada outro integrante (índice → DPS a mais) */
  perAlly: { j: number; gain: number; pct: number }[];
  /** dano adicional total que ele dá aos aliados */
  allyGain: number;
  heal: number;
}
export interface ContributionReport {
  members: MemberContribution[];
  /** métrica com a party inteira */
  full: number;
  /** métrica sem nenhum buff de aliado (cada um só com os próprios) */
  noBuffs: number;
  /** contribuição conjunta dos buffs = full − noBuffs */
  joint: number;
  /** soma das marginais (≠ conjunta quando há interação: buffs que se somam, tetos, sobreposição) */
  sumMarginal: number;
  /** interação = conjunta − soma das marginais (negativo: sobreposição/teto; positivo: sinergia) */
  interaction: number;
  primaryKind: GoalEval['primaryKind'];
}

/** métrica de contribuição: o dano do objetivo (principal ou party; na Torre, o DPS somado no chefe) */
const contribMetric = (e: GoalEval) => (e.main >= 0 ? e.mainDps : e.teamDps);

export function contributions(builds: BuildState[], cfg: GoalCfg, roles?: (string | undefined)[]): ContributionReport {
  const full = evalGoal(builds, cfg, { roles });
  const main = full.main;
  const cfgM = { ...cfg, main: main >= 0 ? main : cfg.main };
  const all = new Set(builds.map((_, i) => i));
  const none = evalGoal(builds, cfgM, { roles, providersOff: all });
  const members = builds.map((_, i): MemberContribution => {
    const off = evalGoal(builds, cfgM, { roles, providersOff: new Set([i]) });
    const perAlly = full.members.map((m, j) => ({ j, gain: m.dpsTeam - off.members[j].dpsTeam, pct: off.members[j].dpsTeam > 0 ? m.dpsTeam / off.members[j].dpsTeam - 1 : 0 })).filter((x) => x.j !== i);
    return {
      i, ownDps: full.members[i].dpsTeam, withoutBuffs: contribMetric(off), marginal: contribMetric(full) - contribMetric(off),
      perAlly, allyGain: perAlly.reduce((s, x) => s + x.gain, 0), heal: full.members[i].heal,
    };
  });
  const sumMarginal = members.reduce((s, m) => s + m.marginal, 0);
  const joint = contribMetric(full) - contribMetric(none);
  return { members, full: contribMetric(full), noBuffs: contribMetric(none), joint, sumMarginal, interaction: joint - sumMarginal, primaryKind: full.primaryKind };
}

/** nome da classe para textos */
export const className = (b: BuildState) => findClass(b.chave, b.gender)?.nome ?? b.chave;
