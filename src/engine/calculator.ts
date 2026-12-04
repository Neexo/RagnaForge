// =============================================================================
// Motor de cálculo — porte fiel do motor de combate usado pelo simulador
// oficial do RagnaIdle (bundle gamedata). Cada função indica o nome minificado
// original para conferência. Nenhum valor aqui é inventado: constantes vêm de
// public/data/game.json e as fórmulas reproduzem o código oficial.
// =============================================================================
import { gd, equipItem, itemBaseFx, itemFx, itemProc, itemRefineFx, itemRarity, onDataReset } from './data';
import {
  equipped, heroPhase, heroRamo, itemCategory, kindOfSkill, learnedOfKind, skillDef, skillLv, traitsFx, HOMUN_SKILL,
} from './rules';
import type { AppliedBuff, Bonus, EquipSlot, Hero, Mob, SkillEffect, StatKey } from '../types/game';
import { gemCapExtra, gemScale, pieceGemBonuses } from './gems';

const sc = () => gd().game.scalars;
const caps = () => gd().game.combatCaps;
const SLOTS = (): EquipSlot[] => gd().game.equipSlots;
const STATS6: StatKey[] = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];

// Conjuntos fixos do código oficial ------------------------------------------
// Lidos dos dados (game.json → conjuntos, extraídos do bundle: Ops, Gps, Ips, qps, p3s, k5, N4s); os valores
// abaixo são a reserva para dados antigos sem esse campo. Uma mudança deles no jogo chega pela sincronização.
const CODE_SETS: Record<string, string[]> = {
  casterJobs: ['Mage', 'Wizard', 'Sage', 'Acolyte', 'Priest'],
  rangedWeapons: ['Bow', 'Musical', 'Whip', 'Staff', '2hStaff', '1hStaff', 'Book', 'Revolver', 'Rifle', 'Shotgun', 'Gatling', 'Grenade'],
  rangedJobs: ['Archer', 'Hunter', 'Sniper', 'Ranger', 'Bard', 'Dancer', 'Clown', 'Gypsy', 'Minstrel', 'Wanderer', 'Mage', 'Wizard', 'High Wizard', 'Warlock', 'Sage', 'Scholar', 'Sorcerer', 'Priest', 'High Priest', 'Arch Bishop', 'Gunslinger', 'High Gunslinger', 'Rebellion', 'Soul Linker', 'Soul Reaper'],
  rangedSkills: ['GN_CARTCANNON', 'ME_ARMCANNON', 'SH_TRIANGLESHOT', 'GN_ACIDDEMON', 'NJ_KOUENKA', 'NJ_BAKUENRYU', 'NJ_HYOUSENSOU', 'NJ_HYOUSYOURAKU', 'NJ_HUUJIN', 'NJ_RAIGEKISAI', 'KO_KAHU_ENTEN', 'KO_KAIHOU', 'KO_ZENKAI', 'NJ_KUNAI', 'KO_BAKURETSU'],
  critFullJobs: ['Thief', 'High Thief', 'Assassin', 'Assassin Cross', 'Guillotine Cross', 'Rogue', 'Stalker', 'Shadow Chaser', 'Rune Knight', 'Warlock', 'Ranger', 'Mechanic'],
  dexComboLines: ['Gunslinger'],
  magicReceivedStats: ['dano_magico_recebido'],
  // alcance por habilidade (builds a partir de 03/12/2026; dados antigos sem esses conjuntos = regra ausente)
  skillRangeLong: [],
  skillRangeBase: [],
};
let codeSetCache: Record<string, Set<string>> | null = null;
onDataReset(() => (codeSetCache = null));
function codeSet(k: string): Set<string> {
  if (!codeSetCache) {
    const c = gd().game.conjuntos ?? {};
    codeSetCache = Object.fromEntries(Object.entries(CODE_SETS).map(([n, fb]) => [n, new Set(Array.isArray(c[n]) ? c[n] : fb)]));
  }
  return codeSetCache[k];
}
/** alcance corpo a corpo e longo alcance (constantes do jogo, mesmos valores da ficha) */
export const ALCANCE_CORPO = 46;
export const ALCANCE_LONGO = 190;
/**
 * Alcance de uma habilidade, como no jogo (alcance próprio > aliado/própria = ilimitado > as que usam o alcance da
 * ficha > mágicas e de longo alcance = no mínimo o longo alcance > o alcance da ficha). No jogo ele decide se a
 * habilidade alcança o alvo no combate em tempo real; o dano (curto × longo alcance) segue o atributo de escala, como
 * no cálculo oficial: por isso o alcance é exibido, sem efeito no DPS.
 */
export function skillRange(skillId: string, fichaRange: number): number {
  const s = gd().skillById[skillId];
  if (!s) return fichaRange;
  if (typeof s.alcance === 'number') return s.alcance;
  if (s.target === 'ally' || s.target === 'self') return Infinity;
  if (codeSet('skillRangeBase').has(skillId)) return fichaRange;
  if (s.dmg_type === 'MAGIC' || codeSet('rangedSkills').has(skillId) || codeSet('skillRangeLong').has(skillId)) return Math.max(fichaRange, ALCANCE_LONGO);
  return fichaRange;
}
const VENTUS = 'SO_SUMMON_VENTUS'; // hr
const DECOY = 'ME_MAGICDECOY'; // _9s
const SEVENWIND = 'TK_SEVENWIND'; // lt
const TALISMAN = 'KO_KAHU_ENTEN'; // it

// =============================================================================
// Itens: despertar e refino
// =============================================================================
/** ka: multiplicador do despertar (★). */
export function awakenMult(awaken: number, rarity: string | undefined, aegis?: string, refine?: number): number {
  const aw = gd().game.awaken;
  const G0 = aw.max;
  const r = Math.max(0, Math.min(G0, Math.floor(awaken || 0)));
  const s = aegis ? gd().items.awakenMultOverride[aegis] : undefined;
  const l = s !== undefined ? (s - 1) / G0 : (aw.rarityMult[rarity ?? ''] ?? aw.defaultMult);
  const i = r ? 1 + l * r : 1;
  const p = aegis ? gd().items.mythicRefineFloor[aegis] : undefined;
  if (p === undefined || r >= G0) return i;
  const _ = s ?? 1 + aw.rarityMult.mythic * G0;
  const m = Math.max(0, Math.min(20, Math.floor(refine || 0)));
  const c = (1 + ((p - 1) * m) / 20) * (1 + (_ / p - 1) * (1 - (1 - r / G0) ** 2));
  return c > i ? c : i;
}

/** Sr: ATK/MATK de refino de arma. */
export function weaponRefineBonus(it: { atk?: number; matk?: number; weaponLevel?: number }, refine: number): number {
  if (!refine) return 0;
  const t = (it.atk || 0) + (it.matk || 0);
  const n = refine * (2 + (it.weaponLevel || 1));
  return Math.max(Math.round(t * gd().game.refine.coef * refine), n);
}

/** xr: DEF de refino de armadura. */
export function armorRefineBonus(it: { def?: number }, refine: number): number {
  return refine ? Math.max(Math.round((it.def || 0) * gd().game.refine.coef * refine), refine * 2) : 0;
}

/** $e: escala um bônus pelo despertar (só valores positivos, 1 casa). */
export function scaleBonus(e: Bonus | null | undefined, a: number): Bonus | null {
  if (!e || a === 1) return e ?? null;
  const t: Bonus = {};
  for (const [n, r] of Object.entries(e)) {
    if (typeof r === 'number') t[n] = r > 0 ? Math.round(r * a * 10) / 10 : r;
    else if (r && typeof r === 'object') {
      const s: Record<string, number> = {};
      for (const [l, i] of Object.entries(r)) s[l] = i > 0 ? Math.round(i * a * 10) / 10 : i;
      t[n] = s;
    } else t[n] = r;
  }
  return t;
}

/** t5: rastreia itens repetidos cujos efeitos não acumulam (vn). */
function dupTracker() {
  const seen = new Set<string>();
  return (a: string) => {
    if (!gd().items.nonStacking[a]) return false;
    const t = seen.has(a);
    seen.add(a);
    return t;
  };
}
/** na: remove as chaves que não acumulam na cópia repetida. */
function stripNonStacking(aegis: string, a: Bonus | null, dup: boolean): Bonus | null {
  const n = gd().items.nonStacking[aegis];
  if (!a || !dup || !n) return a;
  const r = { ...a };
  for (const s of n) delete r[s];
  return r;
}

const num = (v: unknown) => (typeof v === 'number' ? v : 0);
const rec = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, number>) : undefined);

// =============================================================================
// Passivas e buffs (Vps / D1 / da / fr / sa / m6l)
// =============================================================================
export interface BuffMods {
  atk: number; atkPct: number; matk: number; matkPct: number; def: number; defPct: number; mdef: number;
  hpPct: number; spPct: number; crit: number; flee: number; hit: number; aspdFlat: number; aspdPct: number;
  moveSpd: number; strToInt: number; intToStr: number;
}
const emptyMods = (): BuffMods => ({ atk: 0, atkPct: 0, matk: 0, matkPct: 0, def: 0, defPct: 0, mdef: 0, hpPct: 0, spPct: 0, crit: 0, flee: 0, hit: 0, aspdFlat: 0, aspdPct: 0, moveSpd: 0, strToInt: 0, intToStr: 0 });

/** D1: efeito de passiva/buff na ficha. */
function applySheetEffect(e: BuffMods, stat: string, t: number) {
  switch (stat) {
    case 'atk_pct': e.atkPct += t; break;
    case 'matk_pct': e.matkPct += t; break;
    case 'flat_atk': e.atk += t; break;
    case 'flat_matk': e.matk += t; break;
    case 'str': e.atk += t * 2; break;
    case 'def': e.def += t; break;
    case 'def_pct': e.defPct += t; break;
    case 'mdef': e.mdef += t; break;
    case 'max_hp_pct': e.hpPct += t; break;
    case 'max_sp_pct': e.spPct += t; break;
    case 'crit': e.crit += t; break;
    case 'flee': e.flee += t; break;
    case 'hit': e.hit += t; break;
    case 'dex': e.atk += t * 2; break;
    case 'agi': e.flee += t; break;
    case 'int': e.matk += t * 2; break;
    case 'aspd': e.aspdFlat += t; break;
    case 'aspd_pct': e.aspdPct += t; break;
    case 'move_spd': e.moveSpd += t; break;
    case 'str_to_int': e.strToInt += t; break;
    case 'int_to_str': e.intToStr += t; break;
  }
}

/** X5: passiva que exige um tipo de arma está ativa? */
function weaponReqOk(e: Hero, id: string): boolean {
  const t = skillDef(id)?.requer_arma as string | undefined;
  if (!t) return true;
  const rh = e.equip.rightHand ? equipItem(e.equip.rightHand.aegis)?.subType : null;
  return rh === t;
}

/** aa: nível efetivo de um buff. */
export const buffLevel = (e: { lv: number; pot?: number }) => e.lv * (e.pot ?? 1);

/** da: soma de um stat das passivas equipadas (+ aura do homúnculo). */
function passiveStat(e: Hero, stat: string): number {
  let n = 0;
  for (const s of equipped(e, 'passive')) {
    if (!weaponReqOk(e, s)) continue;
    const l = skillDef(s);
    const i = skillLv(e, s);
    if (l?.effects) for (const p of l.effects) if (p.stat === stat) n += p.per_lv * i;
  }
  const r = homunAuraBuff(e);
  if (r) for (const s of r.effects) if (s.stat === stat) n += s.per_lv * r.lv;
  return n;
}

/** y1: soma de uma chave de bônus em todos os itens (÷100). */
function gearStat(e: Hero, key: string): number {
  let t = 0;
  const dup = dupTracker();
  const ramo = heroRamo(e);
  const gs = gemScale(e);
  for (const slot of SLOTS()) {
    const i = e.equip[slot];
    if (!i) continue;
    const p = dup(i.aegis);
    const rar = itemRarity(i.aegis);
    const m = awakenMult(i.awaken, rar, i.aegis, i.refine);
    const c = stripNonStacking(i.aegis, scaleBonus(itemBaseFx(i.aegis, ramo), m), p);
    t += num(c?.[key]);
    const u = stripNonStacking(i.aegis, scaleBonus(itemRefineFx(i.aegis, i.refine, ramo), m), p);
    t += num(u?.[key]);
    const d = traitsFx(i.awakenTraits, rar);
    t += num(d?.[key]);
    for (const y of i.cards ?? []) t += num(itemFx(y)?.[key]);
    for (const y of pieceGemBonuses(i, gs)) t += num(y[key]);
  }
  return t / 100;
}

/** fr: potência de buff do herói. */
/**
 * Bônus de COMBATE do pet que o herói carrega (como no jogo: só valem para quem carrega). Os de grupo (XP, drop,
 * zeny, MVP, passe de batalha) e o vigor não entram no simulador. Sem pet (ou pet desconhecido) = zero.
 */
/** sistemas do jogo que o motor modela por inteiro (a Central de Novidades mede o suporte por esta declaração) */
export const SISTEMAS_MODELADOS = ['pet'] as const;
export function petBuffs(aegis?: string | null) {
  const b = (aegis ? gd().companions.pets?.[aegis]?.buffs : undefined) ?? {};
  return {
    regenHpS: b.regenHpS ?? 0, moveSpeed: b.moveSpeed ?? 0, archetype: b.archetype ?? 0, crit: b.crit ?? 0, critDmg: b.critDmg ?? 0,
    buffPotency: b.buffPotency ?? 0, aspdPct: b.aspdPct ?? 0, luk: b.luk ?? 0, dmgRed: b.dmgRed ?? 0, maxHpPct: b.maxHpPct ?? 0,
  };
}
export function buffPotency(e: Hero): number {
  return 1 + passiveStat(e, 'buff_potency') + gearStat(e, 'buffPotency') + petBuffs(e.pet).buffPotency;
}

export interface SupportBuff {
  id: string; name: string; icon: string; trigger: string; hpThreshold: number | null;
  durationS: number; cooldownS: number; effects: SkillEffect[]; lv: number;
}
/** sa: supports equipados como buffs. */
export function supportBuffs(e: Hero, max?: number): SupportBuff[] {
  const a = max ?? gd().classes.loadoutSlots[heroPhase(e)].support;
  if (a <= 0) return [];
  return equipped(e, 'support', a).map((t) => {
    const n = skillDef(t)!;
    return {
      id: t, name: n.name, icon: (n.icon as string) ?? '✨', trigger: (n.trigger as string) ?? 'auto_recast',
      hpThreshold: (n.hp_threshold as number) ?? null,
      durationS: (n.duration_s ?? 30) + (n.duration_s_per_lv ?? 0) * skillLv(e, t),
      cooldownS: n.cooldown_s_engine ?? 30, effects: n.effects ?? [], lv: skillLv(e, t),
    };
  });
}

const buffScope = (id: string) => skillDef(id)?.scope ?? 'party'; // a2
const buffReaches = (id: string, from: string, to: string) => buffScope(id) === 'party' || from === to; // br
function partyReq(id: string, caster: Hero, party: Hero[]): boolean { // gr
  const n = skillDef(id)?.requer_na_party as string | undefined;
  return n ? party.some((s) => s.id !== caster.id && equipped(s, 'support').includes(n)) : true;
}
const fixedPotency = (id: string, a: number) => (skillDef(id)?.potencia_fixa ? 1 : a); // rr

/** m6l: buffs que chegam no herói `target` vindos do grupo. */
export function partyBuffs(party: Hero[], target?: Hero): AppliedBuff[] {
  const t: AppliedBuff[] = [];
  for (const n of party) {
    const r = buffPotency(n);
    for (const s of supportBuffs(n)) {
      if (target && !buffReaches(s.id, n.id, target.id)) continue;
      if (partyReq(s.id, n, party)) t.push({ effects: s.effects, lv: s.lv, pot: fixedPotency(s.id, r), proprio: !!target && n.id === target.id });
    }
  }
  return t;
}

/** Vps: bônus de passivas e buffs para a ficha. */
function sheetMods(e: Hero, buffFrom: Hero[] = []): BuffMods {
  const t = emptyMods();
  for (const s of equipped(e, 'passive')) {
    if (!weaponReqOk(e, s)) continue;
    const l = skillDef(s);
    const i = skillLv(e, s);
    if (l?.effects) for (const p of l.effects) applySheetEffect(t, p.stat, p.per_lv * i);
  }
  const r = homunAuraBuff(e);
  if (r) for (const s of r.effects) applySheetEffect(t, s.stat, s.per_lv * r.lv);
  for (const s of buffFrom) {
    const l = buffPotency(s);
    for (const i of supportBuffs(s)) {
      if (!buffReaches(i.id, s.id, e.id) || !partyReq(i.id, s, buffFrom)) continue;
      const p = fixedPotency(i.id, l);
      for (const _ of i.effects) applySheetEffect(t, _.stat, _.per_lv * i.lv * p);
    }
  }
  return t;
}

// =============================================================================
// Ficha (Ne)
// =============================================================================
interface GearTotals {
  str: number; agi: number; vit: number; int: number; dex: number; luk: number;
  atk: number; matk: number; def: number; mdef: number; atkPct: number; matkPct: number;
  hpFlat: number; hpPct: number; spFlat: number; spPct: number; crit: number; flee: number; aspd: number; aspdPct: number;
}

/** jps: ATK de arma, DEF e MATK das peças, elemento da arma. */
function gearBase(e: Hero) {
  let wAtk = 0, def = 0, matk = 0, element = 'Neutral';
  for (const slot of SLOTS()) {
    const i = e.equip[slot];
    if (!i) continue;
    const p = equipItem(i.aegis);
    if (!p) continue;
    const isWeapon = (slot === 'rightHand' || slot === 'leftHand') && (p.atk || 0) + (p.matk || 0) > 0;
    const m = awakenMult(i.awaken, p.rarity, i.aegis, i.refine);
    if (isWeapon) {
      wAtk += Math.round(((p.atk || 0) + (p.matk || 0) + weaponRefineBonus(p, i.refine)) * m);
      if (p.element) element = p.element;
    } else {
      def += Math.round(((p.def || 0) + armorRefineBonus(p, i.refine)) * m);
      wAtk += Math.round((p.atk || 0) * m);
      matk += Math.round((p.matk || 0) * m);
    }
  }
  return { wAtk, def, matk, element };
}

/** Kps: soma dos bônus de itens/cartas/marcos/Ascensão para a ficha. */
function gearTotals(e: Hero): GearTotals {
  const a: GearTotals = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0, atk: 0, matk: 0, def: 0, mdef: 0, atkPct: 0, matkPct: 0, hpFlat: 0, hpPct: 0, spFlat: 0, spPct: 0, crit: 0, flee: 0, aspd: 0, aspdPct: 0 };
  const ramo = heroRamo(e);
  const acc = e.accFx;
  if (acc) {
    a.def += num(acc.def); a.mdef += num(acc.mdef); a.atkPct += num(acc.atkPct); a.matkPct += num(acc.matkPct);
    a.hpPct += num(acc.hpPct); a.spPct += num(acc.maxSpPct);
  }
  const gs = gemScale(e);
  for (const slot of SLOTS()) {
    const p = e.equip[slot];
    if (!p) continue;
    const rar = itemRarity(p.aegis);
    const m = awakenMult(p.awaken, rar, p.aegis, p.refine);
    const list = [
      scaleBonus(itemBaseFx(p.aegis, ramo), m),
      scaleBonus(itemRefineFx(p.aegis, p.refine, ramo), m),
      traitsFx(p.awakenTraits, rar),
      ...(p.cards ?? []).map((d) => itemFx(d)),
      ...pieceGemBonuses(p, gs),
    ];
    for (const d of list) {
      if (!d) continue;
      for (const y of STATS6) a[y] += num(d[y]);
      a.atk += num(d.atk); a.matk += num(d.matk); a.def += num(d.def); a.mdef += num(d.mdef);
      a.atkPct += num(d.atkPct); a.matkPct += num(d.matkPct); a.hpFlat += num(d.hp); a.hpPct += num(d.hpPct);
      a.spFlat += num(d.maxSp); a.spPct += num(d.maxSpPct); a.crit += num(d.crit); a.flee += num(d.flee);
      a.aspd += num(d.aspd); a.aspdPct += num(d.aspdPct);
    }
    const u = itemProc(p.aegis)?.autobonus;
    if (u) {
      a.atk += num(u.atk); a.matk += num(u.matk);
      for (const d of STATS6) a[d] += num(u[d]);
    }
  }
  return a;
}

/** Bps: multiplicador de HP da classe (fórmula legada; só entra se não houver tabela). */
function classHpMult(e: Hero): number {
  const a = `${e.line} ${e.job}`;
  if (/Crusader|Paladin|Royal ?Guard/i.test(a)) return 1.45;
  if (e.line === 'Swordman') return 1.3;
  if (/Monk|Champion|Sura/i.test(a)) return 1.2;
  if (e.line === 'Merchant') return 1.1;
  if (/Assassin|Guillotine/i.test(a)) return 0.9;
  if (e.line === 'Archer') return 0.95;
  if (/Priest|Bishop/i.test(a)) return 0.85;
  if (e.line === 'Mage') return 0.75;
  return 1;
}

/** Dps: HP da tabela do job no nível. */
function hpFromTable(job: string, lv: number): number | null {
  const t = gd().classes.hpTables[job];
  return !t || !t.length ? null : (t[Math.max(1, Math.min(t.length, Math.round(lv))) - 1] ?? null);
}

/** i5: intervalo base de ataque a partir do ASPD. */
export function aspdInterval(aspd: number, third = false): number {
  const h = caps().HARD_CAPS;
  const t = third ? h.ASPD_CAP_3RD : h.ASPD_CAP;
  return Math.max(h.ATTACK_INTERVAL_FLOOR_S, (200 - Math.min(aspd, t)) / 50);
}

const mdefBase = (lv: number) => 25 + 60 * Math.max(0, Math.min(1, lv / 175)); // Tps
const aspdBase = (lv: number) => 148 + 28 * Math.max(0, Math.min(1, lv / 175)); // wps
/** Zps: fator de intervalo por buffs de ASPD. */
const buffAspdFactor = (flat: number, pct: number) => Math.max(sc().buffAspdFloor, 1 / ((1 + sc().buffAspdFlatCoef * flat) * (1 + Math.max(sc().aspdPctFloor, pct))));

export interface Sheet {
  maxHp: number; maxSp: number; atk: number; matk: number; def: number; mdef: number; hit: number; flee: number;
  crit: number; interval: number; range: number; rangeLinha: number; speed: number; element: string; caster: boolean;
  softDef: number; softMdef: number; hpLegado: number;
  totalStats: Record<StatKey, number>;
}

/** Ne: a ficha do herói. */
export function computeSheet(e: Hero, opts: { noSkills?: boolean; buffFrom?: Hero[] } = {}): Sheet {
  const S = sc();
  const t = Math.min(S.maxLevelClamp, Math.max(1, e.baseLevel || 1));
  const n = e.stats;
  const s = codeSet('casterJobs').has(e.job);
  const l = gearBase(e);
  const i = gearTotals(e);
  const p = opts.noSkills ? emptyMods() : sheetMods(e, opts.buffFrom);
  const pet = petBuffs(e.pet);
  const c = { str: n.str + i.str, agi: n.agi + i.agi, vit: n.vit + i.vit, int: n.int + i.int, dex: n.dex + i.dex, luk: n.luk + i.luk + pet.luk };
  const u = c.str + c.int * p.intToStr;
  const d = c.int + c.str * p.strToInt;
  const y = u + Math.floor(c.dex / 5) + Math.floor(c.luk / 5) + l.wAtk + i.atk + p.atk + t;
  const f = d + Math.floor((d * d) / 100) + Math.floor(c.dex / 5) + l.wAtk + l.matk + i.matk + p.matk + t;
  const v = hpFromTable(e.job, t); // x0() = true no jogo atual
  const h = Math.max(1, Math.floor((40 + t * 12 + c.vit * 12) * classHpMult(e) * (1 + c.vit * S.vitHpCoef + i.hpPct / 100 + p.hpPct + pet.maxHpPct + (s ? 0 : 0.1)) + i.hpFlat));
  const g = v != null ? Math.max(1, Math.floor(v * (1 + c.vit * 0.01) * (e.reborn ? 1.25 : 1) * (1 + i.hpPct / 100 + p.hpPct + pet.maxHpPct) + i.hpFlat)) : h; // o pet entra nos dois ramos, como no jogo
  const A = Math.max(1, Math.floor(((11 + t * 3 + c.int * 4) * (1 + p.spPct + (s ? 0.15 : 0)) + i.spFlat) * (1 + i.spPct / 100)));
  const C = Math.floor((c.vit * 0.7 + l.def + i.def + p.def + t * 0.3) * (1 + p.defPct));
  const R = Math.floor(mdefBase(t) + c.int * S.intMdefCoef + i.mdef + p.mdef);
  const N = t + c.dex + 80 + p.hit;
  const k = 100 + t + c.agi + Math.floor(c.luk / 5) + i.flee + p.flee;
  const B = c.luk * 0.34 + i.crit + p.crit + pet.crit;
  const M = aspdBase(t) + c.agi * S.agiAspdCoef + c.dex * S.dexAspdCoef + i.aspd;
  const T = Math.max(120, Math.round(((aspdInterval(M, t >= 100) * 1e3) / (1 + Math.max(S.aspdPctFloor, i.aspdPct / 100 + pet.aspdPct))) * buffAspdFactor(p.aspdFlat, p.aspdPct)));
  const Q = Math.floor(y * (1 + i.atkPct / 100 + p.atkPct));
  const X = Math.floor(f * (1 + i.matkPct / 100 + p.matkPct));
  const E = e.equip.rightHand ? equipItem(e.equip.rightHand.aegis)?.subType : null;
  const V = equipped(e, 'core');
  // Be (build de 03/12/2026): o alcance da ficha vem só da arma/classe; o alcance da linha também conta as
  // habilidades à distância (antes os dois eram um só). Só exibição: nenhum cálculo de dano usa o alcance.
  const rangedBase = E ? codeSet('rangedWeapons').has(E) : codeSet('rangedJobs').has(e.job);
  const range = rangedBase ? 190 : 46;
  const rangeLinha = rangedBase || V.some((x) => codeSet('rangedSkills').has(x)) ? 190 : 46;
  const speed = (60 + c.agi * 1.5) * (1 + p.moveSpd + pet.moveSpeed);
  return {
    maxHp: g, maxSp: A, atk: Q, matk: X, def: C, mdef: R, hit: N, flee: k, crit: B, interval: T, range, rangeLinha, speed,
    element: l.element, caster: s,
    softDef: Math.floor((t + c.vit) / 2 + c.agi / 5),
    softMdef: Math.floor(c.int + t / 4 + (c.dex + c.vit) / 5),
    hpLegado: h,
    totalStats: c,
  };
}

/** c6l: camadas da ficha (atributos → equipamento → passivas → buffs). */
export function sheetLayers(e: Hero, party: Hero[] = []) {
  const base = { ...e, id: `${e.id}#base`, equip: {} };
  const r = party.some((s) => s.id === e.id) ? party : [e];
  return {
    base: computeSheet(base, { noSkills: true }),
    equip: computeSheet(e, { noSkills: true }),
    skills: computeSheet(e),
    total: computeSheet(e, { buffFrom: r }),
  };
}

// =============================================================================
// Homúnculo / invocações
// =============================================================================
function homunCompanion(e: Hero) {
  return e.loadout?.companion?.homun;
}
/** ir: nível pela nutrição. */
function homunNutritionLv(id: string, meals: Record<string, number> | undefined): number {
  const S = sc();
  if (!meals) return S.homunMinLv;
  const h = gd().homunById[id];
  let t = S.homunMaxLv;
  for (const n of h.pratos) {
    const r = Math.max(0, meals[n.aegis] ?? 0);
    const s = gd().homunFood[h.id][n.aegis];
    let l = 0, i = s.length - 1;
    while (l < i) {
      const p = Math.ceil((l + i) / 2);
      if (s[p] <= r) l = p; else i = p - 1;
    }
    t = Math.min(t, S.homunMinLv + l);
  }
  return Math.max(S.homunMinLv, t);
}
/** U4s: teto do homúnculo pelo nível de Chamar Homúnculo. */
function homunCap(lv: number): number {
  const S = sc();
  return lv <= 0 ? 0 : Math.min(S.homunMaxLv, S.homunMinLv + Math.round((S.homunMaxLv - S.homunMinLv) * (Math.min(5, lv) / 5)));
}
/** Z5: estado do homúnculo. */
export function homunState(e: Hero, callLv: number) {
  const t = homunCompanion(e);
  if (!t?.species) return null;
  const n = gd().homunById[t.species];
  if (!n || callLv <= 0) return null;
  const r = t.pratos?.[t.species] ?? {};
  const s = homunNutritionLv(n.id, r);
  const l = homunCap(callLv);
  const i = Math.max(sc().homunMinLv, Math.min(s, l));
  return { def: n, lv: i, teto: l, abertas: n.skills.filter((c) => c.lv <= i) };
}
const homunChannel = (h: { abertas: { canal: string; v: number }[] }, canal: string) => h.abertas.reduce((t, n) => (n.canal === canal ? t + n.v : t), 0); // q0

/** e2: aura do homúnculo como "passiva". */
function homunAuraBuff(e: Hero): AppliedBuff | null {
  const a = skillLv(e, HOMUN_SKILL);
  if (a <= 0 || !equipped(e, 'passive').includes(HOMUN_SKILL)) return null;
  const t = homunState(e, a);
  return t ? { effects: [{ stat: t.def.auraStat, per_lv: homunChannel(t, 'aura') }], lv: 1 } : null;
}

/** z4s: golpe do homúnculo como invocação. */
function homunSummon(h: NonNullable<ReturnType<typeof homunState>>) {
  const S = sc();
  const a = h.def.golpe;
  const frac = (Math.max(S.homunMinLv, Math.min(S.homunMaxLv, h.lv)) - S.homunMinLv) / (S.homunMaxLv - S.homunMinLv);
  const t = a.pctLv100 + (a.pctLv230 - a.pctLv100) * frac;
  const n = a.intervalo / (1 + homunChannel(h, 'cadencia'));
  const s = h.abertas.filter((m) => m.canal === 'especial').reduce<{ v: number; elem?: string } | null>((m, c) => (!m || c.v > m.v ? c : m), null);
  const l = h.abertas.filter((m) => m.canal === 'combo');
  const i = Math.min(caps().TARGET_CAPS.AOE, 1 + Math.round(homunChannel(h, 'area')));
  const p = Math.min(3, 1 + Math.round(homunChannel(h, 'legiao')));
  const _ = homunChannel(h, 'veneno');
  return {
    count: p,
    dmg_pct: Math.round(t * (1 + homunChannel(h, 'golpe'))),
    attack_interval_s: Math.round(Math.max(0.5, n) * 100) / 100,
    element: s?.elem,
    targets: i > 1 ? i : undefined,
    dot_pct: _ > 0 ? Math.round(Math.min(0.5, _) * 100) : undefined,
    dot_dur_s: _ > 0 ? 8 : undefined, dot_tick_s: _ > 0 ? 2 : undefined, dot_max: _ > 0 ? 3 : undefined,
    proc_pct: s ? Math.min(0.5, s.v) : undefined, proc_mult: s ? 2.2 : undefined,
    combo_cada: l.length ? 5 : undefined, combo_mult: l.length ? Math.max(...l.map((m) => m.v)) : undefined,
  };
}

/** Ar: elemento do espírito elemental. */
export function elementalElement(e: Hero, set?: Set<string>): string {
  const t = e.loadout?.companion?.elem;
  if (t && gd().companions.elementals.some((l) => l.el === t)) return t;
  const n = set ?? new Set([...equipped(e, 'core'), ...equipped(e, 'support')]);
  return n.has('SC_ENDOWFIRE') ? 'FIRE' : n.has('SC_ENDOWWATER') ? 'WATER' : n.has('SC_EARTHGRAVE') ? 'EARTH' : 'WIND';
}
/** c9s: torreta escolhida. */
export const turretType = (e: Hero) => (e.loadout?.companion?.turret === 'cacadora' ? 'cacadora' : 'arcana');

/** f5: invocações equipadas. */
function summons(e: Hero): { skillId: string; block: Record<string, unknown> }[] {
  const t = [...equipped(e, 'core'), ...equipped(e, 'support'), ...equipped(e, 'passive')];
  const n = new Set(t);
  const r: { skillId: string; block: Record<string, unknown> }[] = [];
  for (const l of t) {
    const i = skillDef(l)?.summon as Record<string, unknown> | undefined;
    if (!i) continue;
    if (l === VENTUS) {
      const p = elementalElement(e, n);
      r.push({ skillId: l, block: p === i.element ? i : { ...i, element: p } });
      continue;
    }
    if (l === DECOY) {
      const p = gd().companions.turrets.find((x) => x.tipo === turretType(e))!;
      r.push({ skillId: l, block: { ...i, dmg_pct: p.dmg_pct_v2, attack_interval_s: p.attack_interval_s, dmg_type: p.dmg_type, scaling: p.scaling } });
      continue;
    }
    if (l === HOMUN_SKILL) {
      const p = homunState(e, skillLv(e, l));
      r.push({ skillId: l, block: p ? homunSummon(p) : i });
      continue;
    }
    r.push({ skillId: l, block: i });
  }
  return r;
}

/** u8s: "vida" das invocações (quanto tempo ficam em campo). */
function summonVitals(e: Hero, id: string, hp: number) {
  const S = sc();
  const comp = gd().companions;
  if (id === HOMUN_SKILL) {
    const r = homunState(e, skillLv(e, HOMUN_SKILL));
    if (r) {
      const s = comp.roles[r.def.papel] ?? comp.roleDefault;
      const l = (S.homunHpBase + (r.def.cresce.hp * (r.lv - S.homunMinLv)) / S.homunHpDiv) * (1 + homunChannel(r, 'vida'));
      return { skillId: id, maxHp: Math.max(1, Math.round(hp * l)), aggro: Math.min(0.9, s.aggro + homunChannel(r, 'ameaca')), respawnS: s.respawnS, dmgRed: Math.min(0.6, s.couraca + homunChannel(r, 'couraca')) };
    }
  }
  const n = comp.petVitals[id] ?? comp.petVitalsDefault;
  return { skillId: id, maxHp: Math.max(1, Math.round(hp * n.hpFrac)), aggro: n.aggro, respawnS: n.respawnS, dmgRed: n.dmgRed };
}

// =============================================================================
// Skills CORE
// =============================================================================
export type CoreSkill = ReturnType<typeof coreSkill> & {};

/** g0: dados de combate de uma skill CORE. */
export function coreSkill(id: string | null | undefined) {
  const a = skillDef(id);
  if (!a || a.slot !== 'CORE') return null;
  const sr = !!a.consumes_charges && !a.finalizador_com_cdr;
  return {
    ...a,
    hits: a.hits ?? 1,
    base_mod_pct: a.base_mod_pct ?? 0,
    per_level_pct: a.per_level_pct ?? 0,
    cooldown_s: a.cooldown_s ?? 4,
    sp_cost: a.sp_cost ?? 0,
    cd_fixo: sr || undefined,
  } as Record<string, any> & { skill_id: string; base_mod_pct: number; per_level_pct: number; cooldown_s: number; sp_cost: number; hits: number };
}

/** b5: id "legado" para casar "Dano de X" dos itens. */
function legacyId(id: string | null | undefined): string | null {
  if (!id) return null;
  return gd().skills.legacyAlias[id] ?? (gd().selfAliasSet.has(id) ? id : null);
}

/** d9s / u9s / vr: elemento escolhido (Brisa / Talismã / Ventus). */
function breezeElement(e: Hero): string | null {
  const a = (e.loadout?.companion as Record<string, string> | undefined)?.brisa;
  const opts = skillDef(SEVENWIND)?.endow_escolha as string[] | undefined;
  if (!a || !opts?.includes(a)) return null;
  return equipped(e, 'support').includes(SEVENWIND) ? a : null;
}
function talismanElement(e: Hero): string | null {
  const a = (skillDef(TALISMAN)?.talisma_escolha as string[] | undefined) ?? [];
  const t = (e.loadout?.companion as Record<string, string> | undefined)?.talisma ?? a[0];
  if (!t || !a.includes(t)) return null;
  return equipped(e, 'core').includes(TALISMAN) ? t : null;
}
function skillElement(e: Hero, id: string, fallback: string): string {
  if (id === VENTUS) return elementalElement(e);
  if (skillDef(id)?.elemento_da_brisa) return breezeElement(e) ?? fallback;
  if (skillDef(id)?.elemento_do_talisma) return talismanElement(e) ?? fallback;
  return fallback;
}

/** ua / o9s: cores equipados com metadados. */
export function coreList(e: Hero, max?: number) {
  return equipped(e, 'core', max).map((t, n) => {
    const g = coreSkill(t);
    return {
      id: t, coreId: t, aegis: legacyId(t), cd: g?.cooldown_s ?? 4, lv: skillLv(e, t) || 1,
      archetype: (g?.archetype as string) ?? '-', element: skillElement(e, t, (g?.element as string) ?? 'NEUTRAL'),
      active: n === 0, target: (skillDef(t)?.target as string) ?? 'enemy',
    };
  });
}

/** Q5: sinergia (outra skill aprendida aumenta o multiplicador). */
function withSynergy(e: Hero, a: ReturnType<typeof coreSkill> & {}) {
  const t = skillDef(a.skill_id)?.sinergia as { skill: string; pct_por_nivel: number } | undefined;
  if (!t) return a;
  const n = 1 + t.pct_por_nivel * skillLv(e, t.skill);
  return n === 1 ? a : { ...a, base_mod_pct: a.base_mod_pct * n, per_level_pct: a.per_level_pct * n };
}

/** y5: a skill exige um buff que não está equipado? (devolve o id do buff faltante) */
export function missingRequiredBuff(e: Hero, id: string): string | null {
  const t = skillDef(id)?.requer_buff as string | undefined;
  if (!t) return null;
  const n = kindOfSkill(t);
  return equipped(e, n).includes(t) ? null : t;
}

/** xt: skill CORE resolvida (sinergia + elemento). */
function resolvedCore(e: Hero, id: string) {
  const t = coreSkill(id);
  if (!t) return null;
  const n = withSynergy(e, t);
  const r = skillElement(e, id, n.element as string);
  return r === n.element ? n : { ...n, element: r };
}

/** l9s / b1: força da rotação (100% / 70% / 40%). */
export const rotationPowers = (list: unknown[]) => list.map((_, i) => gd().game.rotationPower[Math.min(i, gd().game.rotationPower.length - 1)] ?? 1);

/** ta: teto de cargas. */
function chargeCap(e: Hero, cores: string[], supports: string[]): number {
  let n = 0;
  for (const i of cores) n = Math.max(n, (skillDef(i)?.max_charges as number) ?? 0);
  for (const i of supports) {
    const p = skillDef(i);
    if (p?.builds_charges) n = Math.max(n, (p.max_charges as number) ?? 0, ((p.max_charges_per_lv as number) ?? 0) * skillLv(e, i));
  }
  if (n > 0) for (const i of supports) n += ((skillDef(i)?.teto_almas_extra_per_lv as number) ?? 0) * skillLv(e, i);
  return n > 0 ? n : 0;
}

/** ls: multiplicador de nível de uma invocação. */
function summonLvMult(e: Hero, id: string): number {
  const t = coreSkill(id);
  return !t || t.base_mod_pct <= 0 ? 1 : (t.base_mod_pct + (t.per_level_pct ?? 0) * Math.max(0, skillLv(e, id) - 1)) / t.base_mod_pct;
}

/** y9s / b9s: tempo invulnerável. */
function invulnUptime(e: Hero): number {
  for (const t of equipped(e, 'core')) {
    const n = skillDef(t);
    const r = n?.invuln_s ? (n.invuln_s as number) + Math.max(0, skillLv(e, t) - 1) * ((n.invuln_per_lv_s as number) ?? 0) : 0;
    if (r > 0) return Math.min(0.9, r / Math.max(1, n!.cooldown_s ?? 24));
  }
  return 0;
}
/** h9s: cura de ressurreição por segundo. */
function reviveHps(e: Hero): number {
  const pt = sc().reviveDefault;
  for (const t of equipped(e, 'core')) {
    const n = skillDef(t);
    if (n?.revive) {
      const r = n.revive_heal_pct_per_lv as number[] | undefined;
      if (r?.length) return (r[Math.min(r.length - 1, Math.max(0, skillLv(e, t) - 1))] ?? pt) / Math.max(1, n.cooldown_s ?? 30);
      return pt / Math.max(1, n.cooldown_s ?? 30);
    }
  }
  return 0;
}
/** S2o: cura de item (Santuário da carta Arcanjo etc.). */
function itemHealHps(e: Hero): number {
  let best: { curaPct: number; periodS: number } | null = null;
  const consider = (r?: { curaPct: number; periodS: number }) => {
    if (r && (!best || r.curaPct / r.periodS > best.curaPct / best.periodS)) best = r;
  };
  for (const slot of SLOTS()) {
    const s = e.equip[slot];
    if (!s) continue;
    consider(gd().items.itemHealProcs[s.aegis]);
    for (const l of s.cards ?? []) consider(gd().items.itemHealProcs[l.replace(/\+[1-9]$/, '').replace(/_Selada$/, '')]);
  }
  const b = best as { curaPct: number; periodS: number } | null;
  return b ? b.curaPct / b.periodS : 0;
}

// =============================================================================
// Ficha de combate (D0)
// =============================================================================
export interface ArchetypeRow {
  key: string; nome: string; cond: string; condOk: boolean; attr: string; attrVal: number; attrMin: number;
  gearFrac: number; asc: number; ok: boolean; valor: number; mult: number;
}

type Gear = Record<string, any>;
interface Spices {
  race_dmg: Record<string, number>; size_dmg: Record<string, number>; boss_dmg: number; vs_elem_dmg: Record<string, number>;
  [k: string]: any;
}

/** e8s: base da ficha de combate. */
function baseGear(lv: number, magic: boolean): Gear {
  const t = Math.max(0, Math.min(1, lv / 175));
  return {
    weapon_atk: magic ? 0 : 25 + 80 * t, equip_atk: magic ? 0 : 15 + 55 * t, atk_pct: magic ? 1 : 1 + 0.35 * t,
    matk: magic ? 25 + 340 * t : 0, matk_pct: magic ? 1 + 0.35 * t : 1, aspd: 148 + 28 * t, crit: 5,
    crit_dmg: gd().game.baseCritDmg, sp_regen: 45 + 40 * t, max_hp: 6e3 + 16e3 * t, max_sp: 200 + 1200 * t,
    def: 40 + 90 * t, mdef: 25 + 60 * t, dmg_red: 0.08, cdr: 0.1,
  };
}

const castToCdr = () => gd().game.castToCdr;

/** _e: aplica um bônus de item à ficha de combate. */
function applyItemBonus(e: Bonus, a: Gear, t: Spices, n: Record<StatKey, number>, r: { pierce: number; mpierce?: number; skillAtk: Record<string, number>; mestria: Record<string, number> }) {
  if (e.atk) a.equip_atk += num(e.atk);
  if (e.matk) a.matk += num(e.matk);
  if (e.def) a.def += num(e.def);
  if (e.mdef) a.mdef += num(e.mdef);
  if (e.crit) a.crit += num(e.crit);
  if (e.aspd) a.aspd += num(e.aspd);
  if (e.atkPct) a.atk_pct += num(e.atkPct) / 100;
  if (e.matkPct) a.matk_pct += num(e.matkPct) / 100;
  if (e.bossDmg) t.boss_dmg += num(e.bossDmg) / 100;
  if (e.dmgRed) a.dmg_red += num(e.dmgRed) / 100;
  if (e.cdr) a.cdr += num(e.cdr) / 100;
  if (e.critDmg) a.crit_dmg += num(e.critDmg) / 100;
  if (e.hpDmg) a.hp_dmg_pct = (a.hp_dmg_pct ?? 0) + num(e.hpDmg) / 100;
  if (e.aspdPct) a.aspd_pct = (a.aspd_pct ?? 0) + num(e.aspdPct) / 100;
  if (e.cast) a.cdr += (-num(e.cast) / 100) * castToCdr();
  if (e.longAtk) a.long_atk_pct = (a.long_atk_pct ?? 0) + num(e.longAtk) / 100;
  if (e.shortAtk) a.short_atk_pct = (a.short_atk_pct ?? 0) + num(e.shortAtk) / 100;
  if (e.flee) a.flee = (a.flee ?? 0) + num(e.flee);
  const vsEle = rec(e.vsEle);
  if (vsEle) {
    const s = t.vs_elem_dmg ?? (t.vs_elem_dmg = {});
    for (const l in vsEle) s[l] = (s[l] ?? 0) + vsEle[l] / 100;
  }
  if (e.defPierce) r.pierce += num(e.defPierce);
  if (e.mdefPierce) r.mpierce = (r.mpierce ?? 0) + num(e.mdefPierce);
  if (e.magicDmg) t.dano_magico_item = (t.dano_magico_item ?? 0) + num(e.magicDmg) / 100;
  const sa = rec(e.skillAtk);
  if (sa) for (const s in sa) r.skillAtk[s] = (r.skillAtk[s] ?? 0) + sa[s];
  const ms = r.mestria;
  if (e.comboDmg) t.combo_dmg = (t.combo_dmg ?? 0) + num(e.comboDmg) / 100;
  if (e.summonDmg) ms.pet = (ms.pet ?? 0) + num(e.summonDmg) / 100;
  if (e.summonDmg) t.summon_dmg = (t.summon_dmg ?? 0) + num(e.summonDmg) / 100;
  if (e.dotMastery) ms.dot = (ms.dot ?? 0) + num(e.dotMastery) / 100;
  if (e.comboMastery) ms.combo = (ms.combo ?? 0) + num(e.comboMastery) / 100;
  if (e.elemMastery) ms.elem = (ms.elem ?? 0) + num(e.elemMastery) / 100;
  if (e.guardMastery) ms.guard = (ms.guard ?? 0) + num(e.guardMastery) / 100;
  if (e.comboDmg) ms.combo = (ms.combo ?? 0) + num(e.comboDmg) / 100;
  if (e.hpPct) ms.guard = (ms.guard ?? 0) + num(e.hpPct) / 200;
  if (e.critDmg) ms.letal = (ms.letal ?? 0) + num(e.critDmg) / 100;
  if (e.hpDmg) ms.guard = (ms.guard ?? 0) + num(e.hpDmg) / 100;
  if (e.buffPotency) ms.regencia = (ms.regencia ?? 0) + num(e.buffPotency) / 100;
  if (vsEle) {
    let s = -Infinity;
    for (const l in vsEle) s = Math.max(s, vsEle[l]);
    if (Number.isFinite(s)) ms.elem = (ms.elem ?? 0) + s / 100;
  }
  const race = rec(e.race);
  if (race) for (const s in race) t.race_dmg[s] = (t.race_dmg[s] ?? 0) + race[s] / 100;
  const size = rec(e.size);
  if (size) for (const s in size) t.size_dmg[s] = (t.size_dmg[s] ?? 0) + size[s] / 100;
  for (const s of STATS6) if (e[s]) n[s] += num(e[s]);
}

/** d5: efeito de passiva/buff na ficha de combate. */
function applyCombatEffect(e: SkillEffect, a: number, t: Gear, n: Spices) {
  const r = e.per_lv * a;
  const H = caps().HARD_CAPS;
  switch (e.stat) {
    case 'atk_pct': t.atk_pct += r; break;
    case 'matk_pct': t.matk_pct += r; break;
    case 'flat_atk': t.equip_atk += r; break;
    case 'flat_matk': t.matk += r; break;
    case 'aspd': t.aspd += r; break;
    case 'aspd_pct': t.aspd_pct = (t.aspd_pct ?? 0) + r; break;
    case 'long_atk': t.long_atk_pct = (t.long_atk_pct ?? 0) + r; break;
    case 'dex': t.equip_atk += r * 2; break;
    case 'agi': t.flee = (t.flee ?? 0) + r; break;
    case 'hit': t.hit_bonus = (t.hit_bonus ?? 0) + r; break;
    case 'crit': t.crit += r; break;
    case 'crit_dmg': t.crit_dmg += r; break;
    case 'def': t.def += r; break;
    case 'def_pct': t.def *= 1 + r; break;
    case 'mdef': t.mdef += r; break;
    case 'flee': t.flee = (t.flee ?? 0) + r; break;
    case 'dmg_red': {
      const nv = Math.min(H.DMG_RED_MAX, t.dmg_red + r);
      t.dmg_red_lost = (t.dmg_red_lost ?? 0) + (t.dmg_red + r - nv);
      t.dmg_red = nv;
      break;
    }
    case 'max_hp_pct': t.max_hp *= 1 + r; break;
    case 'max_sp_pct': t.max_sp = (t.max_sp ?? 0) * (1 + r); break;
    case 'str': t.equip_atk += r * 2; break;
    case 'vit': t.max_hp *= 1 + r * 0.003; t.def += r; break;
    case 'int': t.matk += r * 2; break;
    case 'luk': t.crit += r * 0.3; t.equip_atk += r / 3; break;
    case 'mdef_pct': t.mdef *= 1 + r; break;
    case 'def_pct_fixo': t.def *= 1 + e.per_lv; break;
    case 'boss_dmg_por_membro': n.boss_dmg_por_membro = (n.boss_dmg_por_membro ?? 0) + r; break;
    case 'sp_regen': t.sp_regen += r; break;
    case 'cdr_pct': {
      // o jogo limita aqui mesmo; guardamos o que passou do teto só para o valor bruto (análise)
      const nv = Math.min(H.CDR_MAX + (t.teto_gema?.cdr ?? 0), t.cdr + r);
      t.cdr_lost = (t.cdr_lost ?? 0) + (t.cdr + r - nv);
      t.cdr = nv;
      break;
    }
    case 'leech_hp': t.leech_hp = (t.leech_hp ?? 0) + r * 100; break;
    case 'heal_power': t.hps = (t.hps ?? 0) + r; break;
    case 'boss_dmg': n.boss_dmg += r; break;
    case 'dano_magico_recebido': n.dano_magico = Math.max(n.dano_magico ?? 0, r); break;
    case 'race_dmg': if (e.vs) n.race_dmg[e.vs] = (n.race_dmg[e.vs] ?? 0) + r; break;
    case 'size_dmg': if (e.vs) n.size_dmg[e.vs] = (n.size_dmg[e.vs] ?? 0) + r; break;
    case 'all_elem_dmg': n.all_elem_dmg = (n.all_elem_dmg ?? 0) + r; break;
    case 'elem_dmg_magico': n.elem_dmg_magico = (n.elem_dmg_magico ?? 0) + r; break;
    case 'combo_dmg': n.combo_dmg = (n.combo_dmg ?? 0) + r; break;
    case 'summon_dmg': n.summon_dmg = (n.summon_dmg ?? 0) + r; break;
    case 'dot_dmg': n.dot_dmg = (n.dot_dmg ?? 0) + r; break;
    case 'autocast_pct': t.autocast_pct = (t.autocast_pct ?? 0) + r; break;
    case 'heal_pct': t.hps = (t.hps ?? 0) + t.max_hp * r; break;
    case 'reflect_pct': t.reflect = (t.reflect ?? 0) + r; break;
    case 'reproduce_flag': n.all_elem_dmg = (n.all_elem_dmg ?? 0) + r; break;
    default: {
      const l = /^(neutral|fire|water|wind|earth|holy|shadow|poison|undead|ghost)_dmg$/.exec(e.stat);
      if (l) {
        const i = l[1].toUpperCase();
        n.element_dmg = n.element_dmg ?? {};
        n.element_dmg[i] = (n.element_dmg[i] ?? 0) + r;
      }
    }
  }
}

const isPriestLine = (e: Hero) => e.line === 'Acolyte' && /Priest|Bishop/i.test(e.job); // ur
/** U1: crítico conta inteiro (classes de crítico). */
const critFull = (e: Hero) => {
  const a = heroRamo(e);
  return a ? a === 'TAI' : codeSet('critFullJobs').has(e.job);
};

/** n9s: skill âncora, papel e aplicação de passivas. */
function anchor(e: Hero) {
  const base = gd().classes.lineSkillClass[e.line] ?? 'SWORD';
  const cores = equipped(e, 'core');
  const s = cores.find((c) => (coreSkill(c)?.base_mod_pct ?? 0) > 0) ?? cores[0] ?? null;
  let l = coreSkill(s) ?? coreSkill(gd().defaultCore[base]) ?? coreSkill(gd().defaultCore.SWORD)!;
  l = withSynergy(e, l);
  // y9s (build de 03/12/2026): a Core principal recebe o elemento escolhido (brisa dos Sete Ventos, talismã,
  // espírito do Ventus), como a lista de Cores já recebia (i2 = skillElement)
  {
    const el = skillElement(e, l.skill_id, l.element as string);
    if (el !== l.element) l = { ...l, element: el };
  }
  const coreLv = s ? skillLv(e, s) : 0;
  if (l.consumes_charges) l = { ...l, max_charges: chargeCap(e, cores, equipped(e, 'support')) };
  const role = /Crusader|Paladin|Royal ?Guard/i.test(`${e.line} ${e.job}`) ? 'TANK' : isPriestLine(e) ? 'SUPPORT' : 'DPS';
  const passives = equipped(e, 'passive').filter((c) => weaponReqOk(e, c));
  return {
    core: l, coreLv, coreNodeId: s, role,
    apply: (c: Gear, u: Spices) => {
      for (const y of passives) {
        const f = skillDef(y);
        const v = skillLv(e, y);
        if (f?.effects) for (const h of f.effects) if (h.stat !== 'max_hp_pct' && h.stat !== 'max_sp_pct') applyCombatEffect(h, v, c, u);
      }
      const d = homunAuraBuff(e);
      if (d) for (const y of d.effects) applyCombatEffect(y, d.lv, c, u);
    },
  };
}

export interface CombatSheet {
  id: string;
  core: Record<string, any>;
  skill_lv: number;
  rotation: { core: Record<string, any>; skill_lv: number; power: number; gear: Gear }[];
  stats: Record<string, number>;
  gear: Gear;
  spices: Spices;
  role: string;
  summons: Record<string, any>[];
  pet_vitals: ReturnType<typeof summonVitals>[];
  invuln_uptime: number;
  revive_hps: number;
  cura_item_hps: number;
  cargas?: { teto: number; suporte_por_s: number };
  inimigo_mod?: { def_red: number; atk_mais: number; uptime: number };
  party_size?: number;
  _aux: { skillAtk: (id: string) => number; pierce: number; fis: number; mag: number };
  /** valores BRUTOS antes dos tetos do jogo (só análise; o combate usa os efetivos) */
  raw?: {
    cdr: number; cdrCap: number; dmgRed: number; dmgRedCap: number; pierce: { skill: string; magic: boolean; raw: number; cap: number }[]; crit: number; critCap: number;
    /** quanto as gemas sobem cada teto (frações) e os tetos padrão do jogo */
    gemCaps: { cdr: number; pierce: number; pierceMag: number; reflect: number; crit: number };
    baseCaps: { cdr: number; dmgRed: number; pierce: number; crit: number; reflect: number };
  };
}

/** D0: monta a ficha de combate do herói (com buffs opcionais). */
export function combatSheet(e: Hero, buffs?: AppliedBuff[], opts?: { forceMagic?: boolean }): CombatSheet {
  const S = sc();
  const H = caps().HARD_CAPS;
  const n = anchor(e);
  let r = n.core;
  const role = n.role;
  let i = 0, p = 0;
  if (buffs) {
    for (const L of buffs) for (const w of L.effects) {
      if (w.stat === 'def_pierce_buff') i += w.per_lv * buffLevel(L);
      else if (w.stat === 'mdef_pierce_buff') p += w.per_lv * buffLevel(L);
    }
    const x = i + (r.dmg_type === 'MAGIC' ? p : 0);
    if (x > 0) r = { ...r, def_pierce: Math.min(S.pierceCap, (r.def_pierce ?? 0) + x) };
  }
  const magic = opts?.forceMagic ?? r.dmg_type === 'MAGIC';
  const m = baseGear(e.baseLevel, magic);
  // f1: as gemas sobem o teto de recarga, crítico, perfuração e reflexão (só a parte que vem delas)
  const c = gemCapExtra(e, critFull(e));
  if (c.cdr || c.crit) m.teto_gema = { ...(c.cdr ? { cdr: c.cdr } : {}), ...(c.crit ? { crit: c.crit } : {}) };
  const u = S.pierceCap + (r.dmg_type === 'MAGIC' ? c.pierceMag : c.pierce);
  const d = S.pierceGearCap + c.pierce * 100;
  const y = S.pierceGearCap + c.pierceMag * 100;
  const gs = gemScale(e);
  const f = computeSheet(e);
  m.max_hp = f.maxHp; m.max_sp = f.maxSp; m.hp_sem_buff = f.maxHp;
  const v: Spices = { race_dmg: {}, size_dmg: {}, boss_dmg: 0, vs_elem_dmg: {} };
  const h: Record<StatKey, number> = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
  const g = { pierce: 0, mpierce: 0, skillAtk: {} as Record<string, number>, mestria: {} as Record<string, number> };
  const A = { pierce: 0, skillAtk: {} as Record<string, number>, mestria: {} as Record<string, number> };
  const dupItem = dupTracker();
  const dupCard = dupTracker();
  const ramo = heroRamo(e);
  for (const slot of SLOTS()) {
    const L = e.equip[slot];
    if (!L) continue;
    const w = equipItem(L.aegis);
    if (w) {
      const F = (slot === 'rightHand' || slot === 'leftHand') && (w.atk || 0) + (w.matk || 0) > 0;
      const W = awakenMult(L.awaken, w.rarity, L.aegis, L.refine);
      if (F) {
        const l0 = Math.round(((w.atk || 0) + (w.matk || 0) + weaponRefineBonus(w, L.refine)) * W);
        if (magic) m.matk += l0; else m.weapon_atk += l0;
      } else {
        m.def += Math.round(((w.def || 0) + armorRefineBonus(w, L.refine)) * W);
        if (magic) m.matk += Math.round((w.matk || 0) * W); else m.equip_atk += Math.round((w.atk || 0) * W);
      }
      const Hd = dupItem(L.aegis);
      const I = stripNonStacking(L.aegis, scaleBonus(itemBaseFx(L.aegis, ramo), W), Hd);
      if (I) applyItemBonus(I, m, v, h, g);
      const Z = stripNonStacking(L.aegis, scaleBonus(itemRefineFx(L.aegis, L.refine, ramo), W), Hd);
      if (Z) applyItemBonus(Z, m, v, h, g);
      const M0 = traitsFx(L.awakenTraits, w.rarity);
      if (M0) applyItemBonus(M0, m, v, h, g);
      for (const l0 of L.cards ?? []) {
        const K0 = l0.replace(/\+[1-9]$/, '').replace(/_Selada$/, '');
        const O0 = stripNonStacking(K0, itemFx(l0), dupCard(K0));
        if (O0) applyItemBonus(O0, m, v, h, g);
      }
      for (const l0 of pieceGemBonuses(L, gs)) applyItemBonus(l0, m, v, h, g);
    }
    const procs = [itemProc(L.aegis), ...(L.cards ?? []).map((c) => itemProc(c))].filter(Boolean) as NonNullable<ReturnType<typeof itemProc>>[];
    for (const F of procs) {
      if (F.autocast)
        for (const W of F.autocast) {
          const Hs = gd().skills.autocastSkills[W.skill];
          if (Hs) {
            for (const I of Hs.effects) {
              const pl = I.porLv[Math.max(0, Math.min(I.porLv.length - 1, W.lv - 1))];
              if (I.stat === 'flat_atk') m.equip_atk += pl;
              else if (I.stat === 'crit') m.crit += pl;
            }
            continue;
          }
          if (!gd().autocastExcludedSet.has(W.skill) && !W.whenHit)
            m.autocast_pct = (m.autocast_pct ?? 0) + Math.max(0.02, W.rate / 1e3) * (0.4 + W.lv * 0.12);
        }
      if (F.leechHp) m.dmg_red += Math.min(0.2, (F.leechHp / 100) * 0.4);
      if (F.autobonus) {
        const W = F.autobonus;
        if (W.atk) m.equip_atk += W.atk;
        if (W.matk) m.matk += W.matk;
        for (const k of STATS6) if (W[k]) h[k] += W[k]!;
      }
    }
  }
  if (e.accFx) {
    applyItemBonus(e.accFx, m, v, h, A);
    g.pierce += A.pierce;
    for (const x in A.skillAtk) g.skillAtk[x] = (g.skillAtk[x] ?? 0) + A.skillAtk[x];
  }
  const pet = petBuffs(e.pet);
  if (pet.luk) h.luk += pet.luk; // SOR do pet (como no jogo, depois do acessório)
  {
    const x = g.pierce + (r.dmg_type === 'MAGIC' ? g.mpierce : 0);
    if (x > 0) r = { ...r, def_pierce: Math.min(u, (r.def_pierce ?? 0) + Math.min(r.dmg_type === 'MAGIC' ? y : d, x) / 100) };
  }
  {
    const x = legacyId(r.skill_id);
    let L = 0;
    for (const w in g.skillAtk) if (w === r.skill_id || w === x) L += g.skillAtk[w];
    if (L > 0) m.skill_dmg_pct = (m.skill_dmg_pct ?? 0) + L / 100;
  }
  const st = e.stats;
  m.crit += (st.luk + h.luk) * S.lukCritCoef;
  m.crit_dmg += (st.luk + h.luk) * S.lukCritDmgCoef;
  // bônus de combate do pet (só de quem carrega)
  m.crit += pet.crit;
  m.crit_dmg += pet.critDmg;
  if (pet.aspdPct) m.aspd_pct = (m.aspd_pct ?? 0) + pet.aspdPct;
  m.dmg_red += pet.dmgRed;
  m.crit_full = critFull(e);
  m.cdr += Math.min(S.intCdrCap, (st.int + h.int) * S.intCdrCoef);
  m.def += (st.vit + h.vit) * S.vitDefCoef;
  m.mdef += (st.int + h.int) * S.intMdefCoef;
  m.dmg_red += Math.min(S.vitRedCap, (st.vit + h.vit) * S.vitRedCoef);
  if (role === 'TANK') m.dmg_red += S.tankRedBonus;
  m.aspd += (st.agi + h.agi) * S.agiAspdCoef + (st.dex + h.dex) * S.dexAspdCoef;
  n.apply(m, v);
  let N = 1;
  if (buffs)
    for (const x of buffs)
      for (const L of x.effects) {
        applyCombatEffect(L, codeSet('magicReceivedStats').has(L.stat) ? x.lv : buffLevel(x), m, v);
        if (x.proprio && L.stat === 'max_hp_pct') N *= 1 + L.per_lv * buffLevel(x);
      }
  m.hp_dano = (m.hp_sem_buff ?? m.max_hp) * N;
  const supportsEq = equipped(e, 'support');
  const coresEq = equipped(e, 'core');
  {
    const w = supportsEq.reduce((H2, I) => H2 + ((skillDef(I)?.atk_pct_por_carga as number) ?? 0), 0);
    if (w > 0) m.atk_pct += (w * chargeCap(e, coresEq, supportsEq)) / 2;
    const W = Math.max(0, ...[...coresEq, ...supportsEq].map((H2) => (skillDef(H2)?.matk_pct_por_carga as number) ?? 0));
    if (W > 0) m.matk_pct += (W * chargeCap(e, coresEq, supportsEq)) / 2;
  }
  {
    const x = role === 'TANK' ? S.tankReflectBase + e.stats.vit * S.tankReflectVit : 0;
    m.reflect = Math.min(S.reflectCap + c.reflect, (m.reflect ?? 0) + gearStat(e, 'reflect') + x);
  }
  // valores BRUTOS antes dos tetos: só para análise/diagnóstico (o combate usa os efetivos abaixo)
  const rawCdr = m.cdr + (m.cdr_lost ?? 0), rawDmgRed = m.dmg_red + (m.dmg_red_lost ?? 0);
  m.dmg_red = Math.min(H.DMG_RED_MAX, m.dmg_red);
  m.cdr = Math.min(H.CDR_MAX + c.cdr, m.cdr);
  // pet com bônus de arquétipo: maestria em TODOS os arquétipos
  if (pet.archetype > 0) for (const k of Object.keys(gd().game.archetype.ref)) g.mestria[k] = (g.mestria[k] ?? 0) + pet.archetype;
  // ---- Arquétipos ---------------------------------------------------------
  {
    const ar = gd().game.archetype;
    const Qe = ar.ref;
    const x = (k: StatKey) => e.stats[k];
    const L = (k: StatKey) => x(k) * ar.statCoef;
    const F = coreList(e).filter((G) => !missingRequiredBuff(e, G.coreId)).map((G) => resolvedCore(e, G.coreId)).filter(Boolean) as Record<string, any>[];
    const W = new Map<string, number>();
    for (const G of F) if (G.element !== 'NEUTRAL') W.set(G.element, (W.get(G.element) ?? 0) + 1);
    const twoSame = [...W.values()].some((G) => G >= 2);
    const I = (G: string, S0: number) => {
      const Le = Qe[G] ?? 0;
      return Le > 0 ? ar.max * Math.min(1, (S0 * 100) / Le) : 0;
    };
    const Z = (key: string, nome: string, cond: string, condOk: boolean, attr: string, statKey: StatKey, ie: string): ArchetypeRow => {
      const b2 = x(statKey);
      const gearFrac = Qe[ie] > 0 ? Math.min(1, ((g.mestria[ie] ?? 0) * 100) / Qe[ie]) : 0;
      const h2 = Qe[ie] ?? 0;
      const asc = h2 > 0 ? ar.max * (((A.mestria[ie] ?? 0) * 100) / h2) : 0;
      const valor = L(statKey) + I(ie, g.mestria[ie] ?? 0) + asc;
      const attrMin = ar.minAttrBy[key] ?? ar.minAttr;
      return { key, nome, cond, condOk, attr, attrVal: b2, attrMin, gearFrac, asc, ok: condOk && b2 >= attrMin, valor, mult: (1 + valor) * (1 + valor) };
    };
    const dexCombo = codeSet('dexComboLines').has(e.line);
    const rows: ArchetypeRow[] = [
      Z('INVOCADOR', 'Invocador', 'âncora de invocação equipada', summons(e).length > 0, 'INT', 'int', 'pet'),
      Z('LETALIDADE', 'Letalidade', 'dano crítico ≥ 1,80×', m.crit_dmg >= ar.letalCritDmg, 'AGI', 'agi', 'letal'),
      Z('COMBO', 'Combo', 'construtor e finalizador equipados',
        F.some((G) => G.consumes_charges) && (F.some((G) => (G.max_charges ?? 0) > 0) || supportsEq.some((G) => skillDef(G)?.builds_charges)),
        dexCombo ? 'DEX' : 'STR', dexCombo ? 'dex' : 'str', 'combo'),
      Z('ELEMENTAL', 'Elemental', 'duas skills CORE do mesmo elemento', twoSame, 'INT', 'int', 'elem'),
      Z('GUARDIAO', 'Guardião', 'escudo equipado', itemCategory(e.equip.leftHand?.aegis ?? '') === 'shield', 'VIT', 'vit', 'guard'),
      Z('REGENCIA', 'Regência', 'buff de party equipado', supportBuffs(e).some((G) => buffScope(G.id) === 'party'), 'DEX', 'dex', 'regencia'),
    ];
    const valid = rows.filter((G) => G.ok);
    const locked = e.loadout?.arquetipo ? valid.find((G) => G.key === e.loadout.arquetipo) : undefined;
    const O0 = locked ? locked.valor : Math.max(0, ...valid.map((G) => G.valor));
    if (O0 > 0) v.mestria = (v.mestria ?? 0) + O0;
    v.arquetipo = (locked ?? valid.find((G) => G.valor === O0))?.key;
    v.arquetipos = rows;
  }
  m.aspd = Math.min(H.ASPD_CAP_3RD, m.aspd);
  m.attack_interval_s = f.interval / 1e3;
  m.flee = (m.flee ?? 0) + 100 + e.baseLevel + (st.agi + h.agi) + Math.floor((st.luk + h.luk) / 5);
  m.soft_def = f.softDef;
  m.soft_mdef = f.softMdef;
  m.hp_legado = f.hpLegado;
  const B = passiveStat(e, 'str_to_int');
  const Mx = passiveStat(e, 'int_to_str');
  const T = st.str + h.str;
  const Q = st.int + h.int;
  const X = { str: T + Q * Mx, agi: st.agi + h.agi, vit: st.vit + h.vit, int: Q + T * B, dex: st.dex + h.dex, luk: st.luk + h.luk, base_lv: e.baseLevel };
  const P = summons(e);
  const E = (id: string) => {
    const L = legacyId(id);
    let w = 0;
    for (const F2 in g.skillAtk) if (F2 === id || F2 === L) w += g.skillAtk[F2];
    return w > 0 ? w / 100 : 0;
  };
  const V = P.map((x) => ({ ...x.block, lv_mult: summonLvMult(e, x.skillId), skill_atk: E(x.skillId) }));
  const c0 = m.hp_legado ?? m.max_hp;
  const p0 = P.map((x) => summonVitals(e, x.skillId, c0));
  const e0 = coreList(e);
  const Y = rotationPowers(e0);
  const d0 = g.pierce > 0 ? Math.min(d, g.pierce) / 100 : 0;
  const u0 = g.pierce + g.mpierce > 0 ? Math.min(y, g.pierce + g.mpierce) / 100 : 0;
  let E0: Gear | null = null;
  const capW = chargeCap(e, e0.map((x) => x.coreId), supportsEq);
  const rawPierces: { skill: string; magic: boolean; raw: number; cap: number }[] = [];
  const rotation = e0.flatMap((x, idx) => {
    if (missingRequiredBuff(e, x.coreId)) return [];
    const w = resolvedCore(e, x.coreId);
    if (!w) return [];
    let F2 = m;
    if (!opts && (w.dmg_type === 'MAGIC') !== magic) {
      E0 ??= combatSheet(e, buffs, { forceMagic: w.dmg_type === 'MAGIC' }).gear;
      F2 = E0;
    }
    const rawPierce = (w.def_pierce ?? 0) + (w.dmg_type === 'MAGIC' ? u0 + p : d0) + i;
    const pCap = S.pierceCap + (w.dmg_type === 'MAGIC' ? c.pierceMag : c.pierce);
    rawPierces.push({ skill: x.coreId, magic: w.dmg_type === 'MAGIC', raw: rawPierce, cap: pCap });
    return [{
      core: {
        ...w,
        def_pierce: Math.min(pCap, rawPierce),
        ...(w.consumes_charges ? { max_charges: capW } : {}),
        ...(w.dobro_se_debuff && e0.some((H2) => H2.coreId === w.dobro_se_debuff) ? { dobro_ativo: true } : {}),
      },
      skill_lv: skillLv(e, x.coreId),
      power: Y[idx],
      gear: { ...F2, skill_dmg_pct: E(x.coreId) },
    }];
  });
  const L0: CombatSheet = {
    id: e.id, core: r, skill_lv: n.coreLv, rotation, stats: X, gear: m, spices: v, role, summons: V, pet_vitals: p0,
    invuln_uptime: invulnUptime(e), revive_hps: reviveHps(e), cura_item_hps: itemHealHps(e),
    _aux: { skillAtk: E, pierce: d0 + i + (magic ? p : 0), fis: d0 + i, mag: u0 + i + p },
    raw: { cdr: rawCdr, cdrCap: H.CDR_MAX + c.cdr, dmgRed: rawDmgRed, dmgRedCap: H.DMG_RED_MAX, pierce: rawPierces, crit: m.crit / (m.crit_full ? 1 : 2) / 100, critCap: S.critCap + c.crit, gemCaps: c, baseCaps: { cdr: H.CDR_MAX, dmgRed: H.DMG_RED_MAX, pierce: S.pierceCap, crit: S.critCap, reflect: S.reflectCap } },
  };
  {
    const x = supportBuffs(e);
    const Lc = chargeCap(e, e0.map((F2) => F2.coreId), x.map((F2) => F2.id));
    let w = 0;
    for (const F2 of x) {
      const W = skillDef(F2.id);
      if (!W) continue;
      const Hh = Math.max(1, F2.durationS, F2.cooldownS);
      if (W.builds_charges) w += ((W.charge_per_cast as number) ?? 1) / Hh;
      if (W.gasta_cargas) w -= (W.gasta_cargas as number) / Hh;
    }
    if (Lc > 0) L0.cargas = { teto: Lc, suporte_por_s: w };
  }
  {
    const x = supportBuffs(e).find((w) => skillDef(w.id)?.inimigo_def_red_per_lv);
    const L = x ? skillDef(x.id) : undefined;
    if (x && L && x.lv > 0)
      L0.inimigo_mod = {
        def_red: Math.min(S.enemyDefRedCap, ((L.inimigo_def_red_per_lv as number) ?? 0) * x.lv),
        atk_mais: Math.max(0, ((L.inimigo_atk_mais_base as number) ?? 0) + ((L.inimigo_atk_mais_per_lv as number) ?? 0) * x.lv),
        uptime: Math.min(1, x.durationS / Math.max(1, x.cooldownS)),
      };
  }
  return L0;
}

// =============================================================================
// Alvo
// =============================================================================
export interface EnemyView {
  id: string; name: string; lv: number; hp: number; def: number; mdef: number; atk: number; hits_per_s: number;
  element: string; race: string; size: string; is_boss: boolean; is_mvp: boolean; skill_danger: number; dex: number; matk: number; count?: number;
}
const norm = (e: string) => (e || '').toLowerCase().replace(/[^a-z]/g, '');
const ELEM: Record<string, string> = { neutral: 'NEUTRAL', fire: 'FIRE', water: 'WATER', wind: 'WIND', earth: 'EARTH', holy: 'HOLY', dark: 'SHADOW', shadow: 'SHADOW', poison: 'POISON', undead: 'UNDEAD', ghost: 'GHOST' };
const RACE: Record<string, string> = { formless: 'FORMLESS', undead: 'UNDEAD', brute: 'BRUTE', plant: 'PLANT', insect: 'INSECT', fish: 'FISH', demon: 'DEMON', demihuman: 'DEMIHUMAN', player: 'DEMIHUMAN', angel: 'ANGEL', dragon: 'DRAGON' };
const SIZE: Record<string, string> = { small: 'SMALL', medium: 'MEDIUM', large: 'LARGE' };

/** k8s: perigo das skills do monstro. */
function mobDanger(id: number | string, boss: boolean): number {
  const t = gd().game.mobSkills[String(id)];
  if (!t) return 1;
  let n = 1;
  if (t.nuke) n += (boss ? sc().mobNukeBoss : sc().mobNukeNormal) * t.nuke.rate * (1e3 / Math.max(3e3, t.nuke.cdMs));
  if (t.summon) n += 0.12;
  if (t.buffs?.atk) {
    const b = gd().game.mobBuffs.atk;
    n += (b.mult - 1) * Math.min(0.5, b.durMs / t.buffs.atk.cdMs);
  }
  return Math.min(2, n);
}

/** X0: converte o monstro para o formato do combate. */
export function enemyView(e: Mob, count?: number): EnemyView {
  const ha = gd().game.mobAtkMult;
  const boss = !!(e.boss || e.mvp);
  return {
    id: e.aegis || String(e.id), name: e.name, lv: e.level, hp: e.hp, def: e.def, mdef: e.mdef,
    atk: Math.round(e.atk * ha), hits_per_s: 1, element: ELEM[norm(e.element)] ?? 'NEUTRAL', race: RACE[norm(e.race)] ?? 'FORMLESS',
    size: SIZE[norm(e.size)] ?? 'MEDIUM', is_boss: boss, is_mvp: !!e.mvp, skill_danger: mobDanger(e.id, boss),
    dex: e.dex ?? Math.round(e.level * 0.9), matk: Math.round((e.atk2 && e.atk2 > 0 ? e.atk2 : e.atk) * ha),
    ...(count != null ? { count } : {}),
  };
}

/** Alvo neutro sem defesa (ul / j2o): régua para comparar skills. */
export const DUMMY_MOB: Mob = { id: 0, aegis: 'sim', name: '', level: 1, hp: 1e9, atk: 0, atk2: 0, def: 0, mdef: 0, element: 'Neutral', race: 'Formless', size: 'Medium', boss: false, mvp: false };

// =============================================================================
// Dano (Ve, H1, j6s, Ya)
// =============================================================================
const matkStat = (e: Record<string, number>) => e.base_lv / 4 + e.int + e.int / 2 + e.dex / 5 + e.luk / 3; // I6s
const mdefMit = (e: number) => (e > 0 ? (1e3 + e) / (1e3 + e * 10) : 1); // ma
const defMit = (e: number) => (e > 0 ? (4e3 + e) / (4e3 + e * 10) : 1); // qe
function atkStat(e: Record<string, number>, a = 'STR') { // O6s
  const t = e.base_lv / 4, n = e.luk / 3;
  return a === 'DEX' ? t + e.str / 5 + e.dex + n : a === 'AGI' ? t + e.str / 5 + e.agi + n : t + e.str + e.dex / 5 + n;
}
const skillMod = (e: Record<string, any>, lv: number) => (e.base_mod_pct + e.per_level_pct * lv) / 100; // G6s
function elementMod(atkEl: string, defEl: string) { // B6s
  const g = gd().game;
  const t = g.elementTable[atkEl] ?? g.elementTable.NEUTRAL;
  const n = g.elementOrder.indexOf(defEl);
  return n >= 0 ? t[n] : 1;
}
const hitChance = (hit: number, lv: number) => Math.min(1, Math.max(0.4, (hit - (lv * 1.4 + 20)) / 100 + 1)); // Z2
function aoeFalloff(n: number) { // zn
  const { PER_TARGET_DECAY: a, FLOOR: t } = caps().AOE_FALLOFF;
  let s = 0;
  for (let r = 0; r < n; r++) s += Math.max(t, 1 - a * r);
  return s;
}
const hitsAt = (e: Record<string, any>, lv: number) => { // Y2
  const t = e.hits_per_lv;
  return !t || !t.length ? e.hits : t[Math.max(0, Math.min(t.length - 1, Math.round(lv) - 1))];
};
function petUptime(e: { maxHp: number; dmgRed: number; aggro: number; respawnS: number }, atk: number, hps: number) { // Kn
  if (atk <= 0 || hps <= 0) return 1;
  const n = atk * (1 - e.dmgRed) * e.aggro;
  if (n <= 0) return 1;
  const r = e.maxHp / (n * hps);
  return Math.max(0.15, Math.min(1, r / (r + e.respawnS)));
}
function basicAttackCore(e: Record<string, any>) { // Jn
  return { ...e, skill_id: '__GOLPE_PADRAO__', name: 'Golpe padrao', archetype: 'WILDCARD', element: 'NEUTRAL', base_mod_pct: 100, per_level_pct: 0, hits: 1, hits_per_lv: undefined, proc_chance_pct: undefined, def_pierce: 0, hp_dmg: undefined, sp_dmg: undefined, dot_dmg_pct: undefined, dot_duration_s: undefined, dot_tick_s: undefined, dot_max_stacks: undefined, summon: undefined, dmg_per_charge_pct: undefined, max_charges: undefined, consumes_charges: false };
}
function summonProcCombo(e: Record<string, any>) { // Yn
  const a = 1 + (e.proc_pct ?? 0) * Math.max(0, (e.proc_mult ?? 1) - 1);
  const t = e.combo_cada ?? 0;
  const n = t > 1 ? (t - 1 + (e.combo_mult ?? 1)) / t : 1;
  return a * n;
}
function summonTargets(e: Record<string, any>, a: EnemyView) { // $6s
  const t = Math.max(1, Math.min(e.targets ?? 1, Math.max(1, a.count ?? 1)));
  return t <= 1 ? 1 : aoeFalloff(t);
}

type PartyMods = GameData_partyMods;
type GameData_partyMods = { cdr_bonus: number; aspd_bonus: number; atk_pct_bonus: number };

export interface DamageResult {
  dps: number; damage_per_cast: number; auto_hit: number; crit_factor: number; cast_dps: number; auto_dps: number;
  dot_dps: number; pet_dps: number; finisher_dps: number; autocast_mult: number; gate_mult: number; sp_supply: number;
  role_mult: number; interval_s: number; auto_interval_s: number; targets_hit: number; element_mod: number;
  sustain_gate: number; sp_starved: boolean;
}

/** Vn: fator de elemento/tipo/escala da invocação. */
function summonFactor(e: CombatSheet, a: EnemyView, t: PartyMods, n: boolean, r: Record<string, any>, s: number) {
  if ((!r.element && !r.dmg_type && !r.scaling) || s <= 0) return 1;
  const l = { ...e.core, element: r.element ?? e.core.element, dmg_type: r.dmg_type ?? e.core.dmg_type, scaling_stat: r.scaling ?? e.core.scaling_stat, summon: undefined, consumes_charges: false, dot_dmg_pct: undefined };
  return withRotation({ ...e, core: l, summons: [] }, a, t, n).damage_per_cast / s;
}

/** Ve: dano de uma skill. */
export function skillDamage(e: CombatSheet, a: Record<string, any>, t: number, n: EnemyView, r: PartyMods, s: boolean): DamageResult {
  const S = sc();
  const H = caps().HARD_CAPS;
  const div = gd().game.statDivisors;
  const { stats: l, gear: i, spices: p } = e;
  const magic = a.dmg_type === 'MAGIC';
  const m = Math.min(1, Math.max(0, a.def_pierce ?? 0));
  let c: number, u: number, d: number;
  if (magic) {
    const h = matkStat(l);
    c = (h + i.matk) * (1 + h / div.MAGIC_DIVISOR) * i.matk_pct;
    u = mdefMit(n.mdef * (1 - m));
    d = mdefMit(n.mdef);
  } else {
    const h = atkStat(l, a.scaling_stat);
    c = (h * 2 + i.weapon_atk + i.equip_atk) * (1 + h / div.PHYS_DIVISOR) * (i.atk_pct + r.atk_pct_bonus);
    c *= 1 + (a.scaling_stat === 'DEX' ? (i.long_atk_pct ?? 0) : (i.short_atk_pct ?? 0));
    u = defMit(n.def * (1 - m));
    d = defMit(n.def);
  }
  const yHp = a.hp_dmg_sem_buff ? (a.hp_dmg_conta_proprio ? (i.hp_dano ?? i.hp_sem_buff ?? i.max_hp) : (i.hp_sem_buff ?? i.max_hp)) : i.max_hp;
  const f = 1 + (i.hp_dmg_pct ?? 0);
  const v = yHp * (a.hp_dmg ?? 0) * f * f;
  let g = (c + v + (i.max_sp ?? 0) * (a.sp_dmg ?? 0)) * skillMod(a, t) * u;
  g *= 1 + (i.skill_dmg_pct ?? 0);
  const A = elementMod(a.element, n.element);
  g *= A;
  if (p.mestria) {
    const hh = 1 + p.mestria;
    g *= hh * hh;
  }
  g *= 1 + (p.element_dmg?.[a.element] ?? 0) + (p.all_elem_dmg ?? 0) + (magic ? (p.elem_dmg_magico ?? 0) : 0);
  g *= 1 + (p.vs_elem_dmg?.[n.element] ?? 0);
  g *= 1 + (p.race_dmg[n.race] ?? 0);
  g *= 1 + (p.size_dmg[n.size] ?? 0);
  if (s) g *= 1 + p.boss_dmg + (p.boss_dmg_por_membro ?? 0) * (e.party_size ?? 1);
  if (magic && (p.dano_magico || p.dano_magico_item)) g *= 1 + (p.dano_magico ?? 0) + (p.dano_magico_item ?? 0);
  if (a.hit_mod) {
    const hh = l.base_lv + l.dex + 80 + (i.hit_bonus ?? 0);
    const I = hitChance(hh, n.lv);
    g *= I > 0 ? hitChance(hh + a.hit_mod, n.lv) / I : 1;
  }
  if (a.bonus_vida_baixa) g *= 1 + a.bonus_vida_baixa * (1 - S.lowHpRef);
  if (a.dobro_ativo) g *= 2;
  if (!magic && (a.scaling_stat === 'DEX' || a.scaling_stat === 'AGI')) g *= S.rangedPenalty;
  const critCapMult = H.CRIT_EVENT_MULT_CAP ?? Infinity;
  const C = (() => {
    const hh = Math.min(S.critCap + (i.teto_gema?.crit ?? 0), i.crit / (i.crit_full ? 1 : 2) / 100);
    const I = Math.max(1, Math.min(critCapMult, i.crit_dmg + (p.crit_dmg_bonus ?? 0)));
    return 1 + hh * (I - 1);
  })();
  g *= C * C;
  if (a.archetype === 'PROC') g *= Math.min(1, ((a.proc_chance_pct ?? 20) + (p.proc_bonus ?? 0) + l.dex / 3) / 100);
  const R = Math.min(H.CDR_MAX + (i.teto_gema?.cdr ?? 0), i.cdr + r.cdr_bonus + (p.cdr_bonus ?? 0));
  let N = a.cd_fixo ? a.cooldown_s : a.cooldown_s * (1 - R);
  if (a.archetype === 'NUKER') N = Math.max(H.NUKER_CD_FLOOR_S, N);
  const k = 1 + Math.max(-0.9, i.aspd_pct ?? 0);
  const B = H.ATTACK_INTERVAL_FLOOR_S;
  const M = Math.max(N, Math.max(B, aspdInterval(i.aspd + r.aspd_bonus, l.base_lv >= 100) / k));
  const T = a.alvos_max ?? caps().TARGET_CAPS[a.archetype] ?? 1;
  const Q = s ? 1 : (n.count ?? 1);
  const X = Math.min(Q, T);
  const P = T > 1 ? aoeFalloff(X) : 1;
  const E = a.archetype === 'NUKER' && caps().NUKER_EXECUTE.MAX_HP_PCT > 0 ? n.hp * caps().NUKER_EXECUTE.MAX_HP_PCT * u : 0;
  const V = a.alvo_hp_pct_per_lv && !(a.sem_chefe && n.is_mvp) ? Math.min(n.hp * Math.min(0.5, a.alvo_hp_pct_per_lv * t) * u, S.hpPctExecuteCap * g * hitsAt(a, t)) : 0;
  const c0 = g * hitsAt(a, t) + E + V;
  const p0 = i.attack_interval_s ? Math.max(B, i.attack_interval_s) : Math.max(B, aspdInterval(i.aspd + r.aspd_bonus, l.base_lv >= 100) / k);
  const t0 = c * d * A * (1 + (p.vs_elem_dmg?.[n.element] ?? 0)) * (1 + (p.race_dmg[n.race] ?? 0)) * (1 + (p.size_dmg[n.size] ?? 0)) *
    (s ? 1 + p.boss_dmg + (p.boss_dmg_por_membro ?? 0) * (e.party_size ?? 1) : 1) * 0.55;
  const e0 = Math.max(0, M - p0) / M;
  const Y = (t0 / p0) * e0 * C;
  let d0 = 0, u0 = 0, E0 = 0;
  if (a.dot_dmg_pct) {
    const hh = a.dot_tick_s ?? 1, I = a.dot_duration_s ?? 6, Z = a.dot_max_stacks ?? 1;
    const M0 = c0 * (a.dot_dmg_pct / 100) * (1 + (p.dot_dmg ?? 0));
    d0 += (Math.min(Z, Math.max(1, I / M)) * M0) / hh;
  }
  const re = e.summons ?? (a.summon ? [a.summon] : []);
  for (let hh = 0; hh < re.length; hh++) {
    const I = re[hh];
    const Z = e.pet_vitals?.[hh];
    const M0 = Z ? petUptime(Z, n.atk, n.hits_per_s) : 0.85;
    const l0 = summonFactor(e, n, r, s, I, c0);
    const K0 = (() => {
      const S0 = skillDamage({ ...e, summons: [], gear: { ...e.gear, skill_dmg_pct: I.skill_atk ?? 0 } }, basicAttackCore(a), 1, n, r, s);
      return S0.damage_per_cast / S0.crit_factor;
    })();
    const O0 = I.count * (I.dmg_pct / 100) * K0 * l0 * (I.lv_mult ?? 1) * summonProcCombo(I) * summonTargets(I, n);
    const G = 1 + (p.summon_dmg ?? 0);
    u0 += (O0 / Math.max(0.5, I.attack_interval_s)) * M0 * G * G;
    if (I.dot_pct) {
      const S0 = Math.max(0.05, I.dot_tick_s ?? 1);
      const Le = Math.min(I.dot_max ?? 1, Math.max(1, (I.dot_dur_s ?? 6) / Math.max(0.5, I.attack_interval_s)));
      u0 += ((Le * O0 * (I.dot_pct / 100)) / S0) * M0 * G * G;
    }
  }
  if (a.consumes_charges) {
    const hh = a.cargas_medias ?? Math.max(1, a.cargas_por_uso ? Math.min(a.cargas_por_uso, a.max_charges ?? 0) : (a.max_charges ?? 0));
    const I = 1 + (p.combo_dmg ?? 0);
    const Z = (a.cargas_por_uso ? 1 + ((a.dmg_per_charge_pct ?? 20) / 100) * hh : ((a.dmg_per_charge_pct ?? 20) / 100) * hh) * I * I;
    E0 += ((c0 * P) / M) * (Z - 1);
    if (a.repete_sem_carga) E0 /= 1 + (i.autocast_pct ?? 0);
  }
  const L0 = (c0 * P) / M;
  const se = (L0 + Y + E0) * (1 + (i.autocast_pct ?? 0)) + d0 + u0;
  const oe = 1 / M;
  const U0 = (i.max_sp ?? 0) * S.spRegenCoef + S.spRegenFlat + ((i.max_sp ?? 0) * caps().SP_POCAO.CURA) / caps().SP_POCAO.CD_S;
  const f0 = a.sp_cost * oe;
  const le = f0 > 0 ? Math.min(1, U0 / f0) : 1;
  return {
    dps: se * le, damage_per_cast: c0, auto_hit: t0, crit_factor: C, cast_dps: L0, auto_dps: Y, dot_dps: d0, pet_dps: u0,
    finisher_dps: E0, autocast_mult: 1 + (i.autocast_pct ?? 0), gate_mult: le, sp_supply: U0, role_mult: 1, interval_s: M,
    auto_interval_s: p0, targets_hit: X, element_mod: A, sustain_gate: le, sp_starved: le < 0.95,
  };
}

/** H1: DPS da rotação inteira. */
function rotationDps(e: CombatSheet, a: DamageResult, t: EnemyView, n: PartyMods, r: boolean, s?: Map<number, { taxaMax: number; cargas: number; taxaMaxLivre: number }>, l?: number[]): number {
  let i = 1 / Math.max(caps().HARD_CAPS.ATTACK_INTERVAL_FLOOR_S, a.auto_interval_s);
  let p = 0, _ = 0, m = 0;
  const c = e.rotation.map((f, v) => ({ s: f, i: v })).sort((f, v) => (f.s.core.sp_cost ?? 0) - (v.s.core.sp_cost ?? 0));
  const u = new Map<number, number>();
  {
    let f = a.sp_supply;
    for (const { s: v, i: h } of c) {
      if (v.core.target === 'ally' && (e.party_size ?? 1) <= 1) { u.set(h, 0); continue; }
      const g = v.core.sp_cost ?? 0;
      if (g <= 0) { u.set(h, Infinity); continue; }
      const A = Math.max(0, f) / g;
      u.set(h, A);
      const C = Math.max(0.05, v.core.cooldown_s || 0.05);
      f -= Math.min(A, 1 / C) * g;
    }
  }
  for (let v = 0; v < e.rotation.length; v++) {
    const f = e.rotation[v];
    if (i <= 0 && !f.core.sempre_ativo) continue;
    const h = s?.get(v);
    const g = skillDamage({ ...e, gear: f.gear ?? e.gear, summons: [] }, h ? { ...f.core, cargas_medias: h.cargas } : f.core, f.skill_lv, t, n, r);
    if (f.core.target === 'ally' && (e.party_size ?? 1) <= 1) continue;
    const C = f.core.sempre_ativo
      ? 1 / Math.max(0.05, g.interval_s)
      : Math.min(1 / Math.max(0.05, g.interval_s), i, u.get(v) ?? Infinity, h?.taxaMax ?? Infinity);
    if (l) l[v] = Math.max(0, C);
    if (C <= 0) continue;
    const R = f.core.consumes_charges ? 1 : f.power;
    p += g.cast_dps * g.interval_s * R * C;
    if (g.finisher_dps > 0) m += g.finisher_dps * g.interval_s * C;
    if (f.core.dot_dmg_pct) {
      const N = Math.max(0.05, f.core.dot_tick_s ?? 1);
      const k = f.core.dot_duration_s ?? 6;
      const B = f.core.dot_max_stacks ?? 1;
      const M = Math.min(B, k * C);
      _ += ((M * g.damage_per_cast * (f.core.dot_dmg_pct / 100) * (1 + (e.spices.dot_dmg ?? 0))) / N) * R;
    }
    if (!f.core.sempre_ativo) i -= C;
  }
  const d = i * a.auto_hit * a.crit_factor;
  return ((p + m + d) * a.autocast_mult + _ + a.pet_dps) * a.role_mult;
}

/** j6s: rotação com economia de cargas (construtor/finalizador). */
function chargedRotationDps(e: CombatSheet, a: DamageResult, t: EnemyView, n: PartyMods, r: boolean): number {
  const s = e.cargas?.teto ?? 0;
  if (!e.rotation.some((m) => m.core.consumes_charges) || s <= 0 || !e.cargas) return rotationDps(e, a, t, n, r);
  const i = Math.max(1, Math.ceil(s * 0.6));
  let p: Map<number, { taxaMax: number; cargas: number; taxaMaxLivre: number }> | undefined;
  for (let it = 0; it < 3; it++) {
    const c: number[] = [];
    rotationDps(e, a, t, n, r, p, c);
    let u = Math.max(0, e.cargas.suporte_por_s);
    e.rotation.forEach((y, f) => {
      if (y.core.builds_charges) u += (y.core.charge_per_cast ?? 1) * (c[f] ?? 0);
    });
    const d = new Map<number, { taxaMax: number; cargas: number; taxaMaxLivre: number }>();
    e.rotation.forEach((y, f) => {
      if (!y.core.consumes_charges) return;
      const v = p?.get(f)?.taxaMaxLivre ?? c[f];
      if (!(v > 0)) { d.set(f, { taxaMax: 0, cargas: 0, taxaMaxLivre: 0 }); return; }
      const h = 1 / v;
      if (y.core.cargas_por_uso) {
        const A = Math.min(y.core.cargas_por_uso, s, u * h);
        d.set(f, { taxaMax: v, cargas: A, taxaMaxLivre: v });
        u -= A * v;
      } else if (u * h >= i) {
        const A = Math.min(s, u * h);
        d.set(f, { taxaMax: v, cargas: A, taxaMaxLivre: v });
        u -= A * v;
      } else if (u > 0) {
        d.set(f, { taxaMax: u / i, cargas: i, taxaMaxLivre: v });
        u = 0;
      } else d.set(f, { taxaMax: 0, cargas: 0, taxaMaxLivre: v });
    });
    p = d;
  }
  return rotationDps(e, a, t, n, r, p);
}

/** Ya: dano da âncora + rotação. */
function withRotation(e: CombatSheet, a: EnemyView, t: PartyMods, n: boolean): DamageResult {
  const r = skillDamage(e, e.core, e.skill_lv, a, t, n);
  return !e.rotation || (e.rotation.length < 2 && !e.rotation.some((s) => s.core.consumes_charges)) ? r : { ...r, dps: chargedRotationDps(e, r, a, t, n) };
}

/** k1: penalidade por diferença de nível herói x alvo. */
export const levelPenalty = (heroLv: number, mobLv: number) => {
  const t = mobLv - heroLv;
  return t <= 5 ? 1 : Math.max(0.02, Math.pow(0.85, t - 5));
};

/** ae: modificadores de party usados pelo simulador. */
const simMods = (): PartyMods => ({ ...gd().game.partyMods, cdr_bonus: 0 });

export interface CombatResult {
  perCast: number; targets: number; dps: number; perCastPreCrit: number; autoHit: number; critRate: number;
  critMult: number; pierce: number; semDefesa: boolean; sheet: CombatSheet; detail: DamageResult;
}

/** os: resultado de combate contra um monstro. */
export function combat(e: Hero, mob: Mob, boss: boolean, buffs?: AppliedBuff[], forSkill?: string): CombatResult {
  const l = combatSheet(e, buffs);
  const view = enemyView(mob);
  const i = withRotation(l, view, simMods(), boss);
  let p = i.damage_per_cast;
  let _ = Math.min(1, Math.max(0, l.core.def_pierce ?? 0));
  if (forSkill) {
    const d = l.rotation.find((y) => y.core.skill_id === forSkill);
    if (d) _ = Math.min(1, Math.max(0, d.core.def_pierce ?? 0));
    if (d && d.core.skill_id !== l.core.skill_id) p = skillDamage({ ...l, gear: d.gear ?? l.gear }, d.core, d.skill_lv, view, simMods(), boss).damage_per_cast;
  }
  const m = levelPenalty(e.baseLevel, mob.level);
  return {
    perCast: Math.max(1, Math.round(p * m)),
    targets: i.targets_hit,
    dps: i.dps * m,
    perCastPreCrit: Math.max(1, Math.round((p * m) / Math.max(1e-9, i.crit_factor))),
    autoHit: Math.max(1, Math.round(i.auto_hit * m)),
    critRate: Math.min(sc().critCap + (l.gear.teto_gema?.crit ?? 0), l.gear.crit / (l.gear.crit_full ? 1 : 2) / 100),
    critMult: Math.max(1, l.gear.crit_dmg + (l.spices.crit_dmg_bonus ?? 0)),
    pierce: _,
    semDefesa: false,
    sheet: l,
    detail: i,
  };
}

/** b2o: dano de uma skill CORE específica (tooltip / ranking de rotação). */
export function skillPreview(e: Hero, id: string, mob: Mob, boss: boolean, buffs?: AppliedBuff[]) {
  const s = coreSkill(id);
  const l = s ? withSynergy(e, s) : null;
  if (!l || l.base_mod_pct <= 0 || l.target === 'ally' || l.target === 'self') return null;
  const i = combatSheet(e, buffs);
  const p = enemyView(mob);
  const _ = Math.max(1, skillLv(e, id));
  const m = i.rotation.find((A) => A.core.skill_id === id);
  let c: Gear, u: Record<string, any>;
  if (m) { c = m.gear ?? i.gear; u = m.core; } else {
    const A = (l.dmg_type === 'MAGIC') !== (i.core.dmg_type === 'MAGIC') ? combatSheet(e, buffs, { forceMagic: l.dmg_type === 'MAGIC' }) : i;
    c = { ...A.gear, skill_dmg_pct: A._aux.skillAtk(id) };
    const R = gemCapExtra(e, false);
    u = { ...l, def_pierce: Math.min(sc().pierceCap + (l.dmg_type === 'MAGIC' ? R.pierceMag : R.pierce), (l.def_pierce ?? 0) + A._aux.pierce) };
  }
  const d = skillDamage({ ...i, gear: c }, u, _, p, simMods(), boss);
  const y = levelPenalty(e.baseLevel, mob.level);
  const f = Math.max(1, Math.round(d.damage_per_cast * y));
  const v = Math.max(0, d.cast_dps * y);
  let full: { perCast: number; porSegundo: number; cargas: number; combo: number } | undefined;
  if (l.consumes_charges) {
    const A = Math.max(1, m?.core.max_charges ?? Math.max(0, ...coreList(e).map((N) => (coreSkill(N.coreId)?.max_charges as number) ?? 0)));
    const C = 1 + (i.spices.combo_dmg ?? 0);
    const R = ((l.dmg_per_charge_pct ?? 20) / 100) * A * C * C;
    full = { perCast: Math.round(f * R), porSegundo: v * R, cargas: A, combo: C * C };
  }
  return { perCast: f, porSegundo: v, ...(full ? { golpeCheio: full } : {}) };
}

/** y4l: "melhor rotação" — testa permutações das skills aprendidas. */
export function bestRotation(e: Hero, mob: Mob, boss: boolean, buffs: AppliedBuff[] | undefined, slots: number) {
  if (slots <= 0) return null;
  const dmgSkill = (v: string) => {
    const h = coreSkill(v);
    return !!h && h.target !== 'ally' && h.target !== 'self' && (h.base_mod_pct > 0 || !!h.summon);
  };
  const keep = coreList(e, slots).map((v) => v.coreId).filter((v) => !dmgSkill(v));
  let r = slots - keep.length;
  const i = learnedOfKind(e, 'core').filter(dmgSkill);
  if (!i.length || r <= 0) return null;
  const score = (v: string) => skillPreview(e, v, mob, boss, buffs)?.porSegundo ?? 0;
  const ranked = i.map((v) => [v, score(v)] as const).sort((v, h) => h[1] - v[1]).map(([v]) => v);
  const chargers = i.filter((v) => {
    const h = coreSkill(v);
    return !!(h?.consumes_charges || (h?.max_charges ?? 0) > 0);
  });
  const c = [...new Set([...ranked.slice(0, 5), ...chargers])].slice(0, 7);
  const u = Math.min(r, c.length);
  let best: { cores: string[]; dps: number } | null = null;
  const tryIt = (v: string[]) => {
    const h = [...v, ...keep];
    const g: Hero = { ...e, id: `${e.id}~rot`, loadout: { ...(e.loadout ?? { branch: null, levels: {} }), cores: h } };
    const A = combat(g, mob, boss, buffs).dps;
    if (!best || A > best.dps) best = { cores: h, dps: A };
  };
  const rec2 = (v: string[]) => {
    if (v.length === u) { tryIt(v); return; }
    for (const h of c) if (!v.includes(h)) rec2([...v, h]);
  };
  rec2([]);
  r = 0;
  return best as { cores: string[]; dps: number } | null;
}

/** D4l: dano por segundo de cada core da rotação (régua neutra). */
export function rotationBreakdown(e: Hero): number[] {
  const t = coreList(e);
  const n = rotationPowers(t);
  const g = combatSheet(e).gear;
  const r = Math.min(caps().HARD_CAPS.CDR_MAX + (g.teto_gema?.cdr ?? 0), g.cdr);
  return t.map((s, l) => {
    if (s.target !== 'enemy' || missingRequiredBuff(e, s.coreId)) return 0;
    const c = coreSkill(s.coreId);
    const fixed = !!c?.consumes_charges && !c?.finalizador_com_cdr;
    return (combat(e, DUMMY_MOB, false, undefined, s.coreId).perCast * n[l]) / Math.max(0.1, s.cd * (fixed ? 1 : 1 - r));
  });
}

/** Rótulos da rotação (100% / 70% / 40%). */
export const rotationLabels = (cores: string[]) => rotationPowers(cores).map((a) => Math.round(a * 100) + '%');

/** m2o: tabela de arquétipos. */
export function archetypes(e: Hero, buffs?: AppliedBuff[]): ArchetypeRow[] {
  return combatSheet(e, buffs).spices.arquetipos ?? [];
}

// ---- Indicadores "No combate" (g4l, i4l, p4l, _4l, m4l, c4l, _2o, v4l, A4l) --
export function combatIndicators(e: Hero, buffs?: AppliedBuff[]) {
  const t = combatSheet(e, buffs);
  const S = sc();
  const g = t.gear;
  const H = caps().HARD_CAPS;
  const reflect = (() => {
    const base = passiveStat(e, 'reflect_pct') + gearStat(e, 'reflect');
    const tank = t.role === 'TANK' ? S.tankReflectBase + e.stats.vit * S.tankReflectVit : 0;
    let r = 0;
    if (buffs) for (const s of buffs) for (const l of s.effects) if (l.stat === 'reflect_pct') r += l.per_lv * buffLevel(s);
    return Math.min(S.reflectCap + gemCapExtra(e, false).reflect, base + tank + r);
  })();
  const hp = 1 + (g.hp_dmg_pct ?? 0);
  const sm = 1 + (t.spices.summon_dmg ?? 0);
  const cb = 1 + (t.spices.combo_dmg ?? 0);
  return {
    crit: Math.min(S.critCap + (g.teto_gema?.crit ?? 0), g.crit / (g.crit_full ? 1 : 2) / 100),
    critDmg: g.crit_dmg,
    hpDmg: hp * hp,
    summonDmg: sm * sm,
    comboDmg: cb * cb,
    cdr: Math.min(H.CDR_MAX + (g.teto_gema?.cdr ?? 0), g.cdr),
    red: defMit(g.def) * (1 - Math.min(0.6, g.dmg_red)),
    redMag: mdefMit(g.mdef) * (1 - Math.min(0.6, g.dmg_red)),
    reflexo: reflect,
  };
}

// ---- Reuso da ficha de combate (gerador): mesmas fórmulas, sem recalcular D0 --
/** DPS contra um monstro a partir de uma ficha já montada (equivale a os()). */
export function fightOnSheet(l: CombatSheet, heroLv: number, mob: Mob, boss: boolean, count?: number) {
  const r = withRotation(l, enemyView(mob, count), simMods(), boss);
  return { dps: r.dps * levelPenalty(heroLv, mob.level), sustain: r.sustain_gate, targets: r.targets_hit, interval: r.interval_s };
}

/** Indicadores de defesa a partir da ficha (v4l / A4l). */
export function defenseOnSheet(l: CombatSheet) {
  const g = l.gear;
  return {
    red: defMit(g.def) * (1 - Math.min(0.6, g.dmg_red)),
    redMag: mdefMit(g.mdef) * (1 - Math.min(0.6, g.dmg_red)),
    cdr: Math.min(caps().HARD_CAPS.CDR_MAX + (g.teto_gema?.cdr ?? 0), g.cdr),
    reflect: g.reflect ?? 0,
  };
}

// ---- Separação exata do DPS das autoconjurações -------------------------------
/**
 * DPS com e sem o multiplicador de autoconjuração (gear.autocast_pct), pelo próprio motor.
 * No motor o dano de cada Core é (golpes + automático) × (1 + autocast_pct) + DoT + invocação,
 * linear em autocast_pct; por isso total − semAuto é exatamente a parcela das autoconjurações
 * e ela se divide entre as fontes na proporção da contribuição de cada uma.
 */
export function autocastSplit(e: Hero, mob: Mob, boss: boolean, buffs?: AppliedBuff[]) {
  const l = combatSheet(e, buffs);
  const zero = <T extends { autocast_pct?: number }>(g: T): T => ({ ...g, autocast_pct: 0 });
  const semAuto: CombatSheet = { ...l, gear: zero(l.gear), rotation: l.rotation?.map((r) => ({ ...r, gear: r.gear ? zero(r.gear) : r.gear })) };
  const total = fightOnSheet(l, e.baseLevel, mob, boss).dps;
  const skills = fightOnSheet(semAuto, e.baseLevel, mob, boss).dps;
  return { total, skills, auto: total - skills, autocastPct: (l.gear.autocast_pct ?? 0) as number };
}
