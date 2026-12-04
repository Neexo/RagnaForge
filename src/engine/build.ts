// Estado de uma build (mesmo formato do simulador oficial, para os links
// serem compatíveis) e avaliação completa: ficha, DPS, arquétipos, buffs.
import { gd } from './data';
import {
  activeTraits, ascensionFx, classList, createHero, equipPiece, findClass, foodBuffs, heroPhase, levelRange, makeLoadout,
  statPointsSpent, totalSkillPoints,
} from './rules';
import {
  archetypes, combat, combatIndicators, computeSheet, partyBuffs, rotationBreakdown, rotationLabels, sheetLayers, supportBuffs, buffPotency, skillPreview,
} from './calculator';
import { equipped } from './rules';
import { healPerSecond } from './estimates';
import type { EquipSlot, Hero, Ramo, Stats, Target, Gem } from '../types/game';

export interface BuildPiece {
  aegis: string;
  refino: number;
  estrelas: number;
  cards: string[];
  marcos?: string[];
  /** Extensão do RagnaForge: gemas engastadas (formato do jogo: { r, l: [{ s, v }] }); o link oficial não tem gemas */
  gemas?: Gem[];
}

export interface BuildState {
  chave: string;
  gender: 'm' | 'f';
  /** Extensão do RagnaForge: nível base (ausente = teto da fase, como no oficial). */
  lv?: number;
  stats: Stats | null;
  eq: Partial<Record<EquipSlot, BuildPiece>>;
  skillLv: Record<string, number>;
  arq: string | null;
  asc: Record<string, number>;
  lo: { cores?: string[]; supports?: string[]; passives?: string[] };
  com: string[];
  cia: { homun?: { species: string; lv: number }; elem?: string; turret?: string };
  ramo?: Ramo;
  /** Extensão do RagnaForge: alvo do DPS. */
  alvo?: string;
  /** Aparência (cabelo, cor, montaria) — não muda número nenhum. */
  look?: { hair: number; hairColor: number; mounted?: boolean };
  /** Extensão do RagnaForge: pet que o herói carrega (aegis de companions.pets). Não é companheiro de classe. */
  pet?: string;
}

export const DEFAULT_CLASS = 'Swordman|A|third';

/** $e: build vazia. */
export function emptyBuild(chave = DEFAULT_CLASS, gender: 'm' | 'f' = 'm'): BuildState {
  return { chave, gender, stats: null, eq: {}, skillLv: {}, arq: null, asc: {}, lo: {}, com: [], cia: {} };
}

export function classOf(b: BuildState) {
  return findClass(b.chave, b.gender) ?? classList(b.gender)[0];
}

/** Herói "nu" da classe (base de atributos e pontos). */
export function baseHero(b: BuildState): Hero {
  return createHero(classOf(b), b.gender, b.lv, 'base');
}

/** Builder `i`: transforma a build no herói que o motor calcula. */
export function toHero(b: BuildState, id = 'h0'): Hero {
  const entry = classOf(b);
  let h = createHero(entry, b.gender, b.lv, id);
  if (b.stats) h.stats = { ...b.stats };
  for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, BuildPiece][]) {
    if (!p) continue;
    h = equipPiece(h, slot, {
      aegis: p.aegis, refine: p.refino, awaken: p.estrelas, cards: p.cards,
      awakenTraits: activeTraits({ aegis: p.aegis, refine: p.refino, awaken: p.estrelas, cards: p.cards, awakenTraits: p.marcos }),
      ...(p.gemas?.length ? { gemas: p.gemas } : {}),
    });
  }
  h.loadout = makeLoadout(b.skillLv, b.arq, b.lo, b.cia, entry.line === 'Ninja' ? (b.ramo ?? 'TAI') : undefined);
  h.skillPoints = Number.MAX_SAFE_INTEGER;
  h.accFx = ascensionFx(b.asc) ?? undefined;
  h.pet = b.pet && gd().companions.pets?.[b.pet] ? b.pet : null;
  return h;
}

export function targetOf(b: BuildState): Target {
  const list = gd().targets.targets;
  return list.find((t) => t.id === b.alvo) ?? list[0];
}

export function statBudget(b: BuildState) {
  const base = baseHero(b);
  const stats = b.stats ?? base.stats;
  const spent = statPointsSpent(base.stats, stats);
  return { total: base.statPoints, spent, free: base.statPoints - spent, base: base.stats, stats };
}

/** Avaliação completa (o que o painel "Os números" mostra). */
export function evaluate(b: BuildState) {
  const hero = toHero(b);
  const target = targetOf(b);
  const party = [hero];
  const foods = foodBuffs(b.com);
  const buffs = [...partyBuffs(party, hero), ...foods];
  const sheet = computeSheet(hero);
  const layers = sheetLayers(hero, party);
  const fight = combat(hero, target.mob, target.chefe, buffs);
  const solo = combat(hero, target.mob, target.chefe, foods.length ? foods : undefined);
  const arch = archetypes(hero);
  const ind = { so: combatIndicators(hero), com: combatIndicators(hero, buffs) };
  const cores = equipped(hero, 'core');
  const breakdown = rotationBreakdown(hero);
  const pot = buffPotency(hero);
  const activeBuffs = supportBuffs(hero).map((s) => ({ ...s, effLv: s.lv * pot }));
  const cs = fight.sheet;
  const g = cs.gear;
  // dano por segundo de cada Core contra o alvo (golpes/s × dano por golpe, fora da rotação)
  const perSkill = cores.map((id) => ({ id, preview: skillPreview(hero, id, target.mob, target.chefe, buffs) }));
  const extra = {
    pierceDef: Math.min(1, cs._aux.fis),
    pierceMag: Math.min(1, cs._aux.mag),
    dmgRed: g.dmg_red as number,
    potency: pot,
    spSupply: fight.detail.sp_supply,
    spRegen: g.sp_regen as number,
    /** ESTIMATIVA do RagnaForge (ver estimates.ts) */
    healEstimate: healPerSecond(hero, sheet, ind.com.cdr, pot, g.hps ?? 0),
    autocast: (g.autocast_pct ?? 0) as number,
  };
  return {
    hero, target, sheet, layers, fight, solo, arch, ind, cores, rotation: rotationLabels(cores), breakdown, perSkill, extra,
    activeBuffs, budget: statBudget(b), phase: heroPhase(hero), levelRange: levelRange(classOf(b).fase),
    skillPointsInGame: totalSkillPoints(classOf(b).fase), buffs,
  };
}

export type Evaluation = ReturnType<typeof evaluate>;
