// Regras do herói: classes, níveis, pontos, árvore de habilidades, loadout,
// restrições de item, atributos, Ascensão e comidas.
// Cada função traz o nome da função original do jogo para conferência.
import { gd, equipItem, cardItem, itemRarity, onDataReset } from './data';
import type {
  AppliedBuff, Bonus, EquipPiece, EquipSlot, Gendered, Hero, Loadout, LoadoutKind, Phase, Ramo, Skill, Stats, StatKey,
} from '../types/game';

export const STAT_KEYS: StatKey[] = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
export const KIND_TO_SLOT: Record<LoadoutKind, Skill['slot']> = { core: 'CORE', support: 'ENGINE', passive: 'SPICE' };

/** Q0 / Ma: nome com variação por gênero. */
export const genderedName = (v: Gendered, g: 'm' | 'f'): string => (typeof v === 'string' ? v : v[g]);
const sameName = (v: Gendered, job: string) => (typeof v === 'string' ? v === job : v.m === job || v.f === job);

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------
export interface ClassEntry {
  chave: string;
  nome: string;
  line: string;
  branch: 'A' | 'B' | null;
  reborn: boolean;
  fase: Phase;
  ordem: number;
}

/** un: ramos (A/B) de uma linha. */
export function lineBranches(line: string): ('A' | 'B')[] {
  const a = gd().classes.lines[line];
  return a ? (a.B ? ['A', 'B'] : ['A']) : [];
}

/** Xs: lista de todas as classes jogáveis (mesma ordem do simulador). */
export function classList(gender: 'm' | 'f'): ClassEntry[] {
  const out: ClassEntry[] = [];
  const lines = gd().classes.lines;
  for (const line of Object.keys(lines)) {
    const r = lines[line];
    out.push({ chave: `${line}|first`, nome: r.first, line, branch: null, reborn: false, fase: 'first', ordem: 0 });
    out.push({ chave: `${line}|trans1`, nome: r.firstTrans, line, branch: null, reborn: true, fase: 'trans1', ordem: 2 });
    for (const b of lineBranches(line)) {
      const i = r[b]!;
      out.push({ chave: `${line}|${b}|second`, nome: genderedName(i.second, gender), line, branch: b, reborn: false, fase: 'second', ordem: 1 });
      out.push({ chave: `${line}|${b}|trans2`, nome: genderedName(i.trans2, gender), line, branch: b, reborn: true, fase: 'trans2', ordem: 3 });
      out.push({ chave: `${line}|${b}|third`, nome: genderedName(i.third, gender), line, branch: b, reborn: true, fase: 'third', ordem: 4 });
    }
  }
  return out;
}

export function findClass(chave: string, gender: 'm' | 'f'): ClassEntry | undefined {
  return classList(gender).find((c) => c.chave === chave);
}

/** Ke: ramo (A/B) do herói. */
export function heroBranch(e: Hero): 'A' | 'B' | null {
  if (e.classBranch) return e.classBranch;
  const a = gd().classes.lines[e.line];
  if (!a || e.job === a.first) return null;
  for (const t of lineBranches(e.line)) {
    const n = a[t]!;
    if (sameName(n.second, e.job) || sameName(n.trans2, e.job) || sameName(n.third, e.job)) return t;
  }
  return null;
}

/** j: fase da classe. */
export function heroPhase(e: Hero): Phase {
  const a = gd().classes.lines[e.line];
  if (!a) return 'first';
  if (e.job === a.firstTrans) return 'trans1';
  const t = heroBranch(e);
  const n = t ? a[t] : undefined;
  if (n) {
    if (sameName(n.third, e.job)) return 'third';
    const transEqualsSecond = JSON.stringify(n.trans2) === JSON.stringify(n.second);
    if (sameName(n.trans2, e.job) && (!transEqualsSecond || e.reborn)) return 'trans2';
    if (sameName(n.second, e.job)) return 'second';
  }
  return 'first';
}

/** ve: ramo do Ninja (Taijutsu/Ninjutsu). */
export function heroRamo(e: Hero): Ramo | null {
  return e.line === 'Ninja' ? (e.loadout?.ramo ?? 'TAI') : null;
}

export function slotCounts(e: Hero) {
  return gd().classes.loadoutSlots[heroPhase(e)];
}

/** Faixa de nível base permitida para a fase (derivada das regras de evolução do jogo). */
export function levelRange(fase: Phase): [number, number] {
  const c = gd().classes;
  const min = fase === 'second' ? c.secondJobMinBase : fase === 'third' ? c.baseCap.trans2 : 1;
  return [min, c.baseCap[fase]];
}

/** Ta: pontos de atributo ganhos ao chegar no nível `lv`. */
export const statPointsAtLevel = (lv: number) => Math.floor(lv / 5) + 3;

/** Total de pontos de atributo do herói (equivalente ao fluxo til/sil/oil do jogo). */
export function totalStatPoints(fase: Phase, reborn: boolean, baseLevel: number): number {
  let p = reborn ? 12 + gd().classes.rebirthBonusPoints : 12;
  for (let lv = 2; lv <= baseLevel; lv++) p += statPointsAtLevel(lv);
  if (!reborn && fase === 'second') p += 5;
  return p;
}

/** Pontos de habilidade que o herói teria no jogo (o simulador oficial deixa livres). */
export function totalSkillPoints(fase: Phase): number {
  const cap = gd().classes.jobCap;
  if (fase === 'first') return 1 + (cap.first - 1);
  if (fase === 'second') return 1 + (cap.first - 1) + 3 + (cap.second - 1);
  if (fase === 'trans1') return 1 + (cap.trans1 - 1);
  if (fase === 'trans2') return 1 + (cap.trans1 - 1) + 3 + (cap.trans2 - 1);
  return 1 + (cap.trans1 - 1) + 3 + (cap.trans2 - 1) + 3 + (cap.third - 1);
}

let heroSeq = 0;
/** Ys: cria o herói de uma classe. `baseLevel` opcional (padrão: teto da fase, como o simulador oficial). */
export function createHero(entry: ClassEntry, gender: 'm' | 'f', baseLevel?: number, id?: string): Hero {
  const c = gd().classes;
  const [min, max] = levelRange(entry.fase);
  const lv = Math.max(min, Math.min(max, Math.round(baseLevel ?? max)));
  return {
    id: id ?? `h${++heroSeq}`,
    name: 'Simulação',
    gender,
    job: entry.nome,
    line: entry.line,
    baseLevel: lv,
    jobLevel: c.jobCap[entry.fase],
    reborn: entry.reborn,
    classBranch: entry.branch,
    stats: { ...c.baseStats[entry.line] },
    statPoints: totalStatPoints(entry.fase, entry.reborn, lv),
    skillPoints: Number.MAX_SAFE_INTEGER,
    equip: {},
    loadout: { branch: null, levels: {} },
  };
}

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------
export const statCap = () => gd().game.scalars.statCap;
/** $n: custo do próximo ponto num atributo com valor `v`. */
export const statCost = (v: number) => Math.floor((v - 1) / 10) + 2;

/** eil: quantos passos cabem no orçamento. */
export function statSteps(from: number, budget: number, max = Infinity) {
  let steps = 0;
  let cost = 0;
  let v = from;
  const cap = statCap();
  while (steps < max && v < cap) {
    const l = statCost(v);
    if (cost + l > budget) break;
    cost += l;
    v++;
    steps++;
  }
  return { steps, cost };
}

/** Pontos gastos para levar os atributos de `base` até `stats`. */
export function statPointsSpent(base: Stats, stats: Stats): number {
  let s = 0;
  for (const k of STAT_KEYS) for (let v = base[k]; v < stats[k]; v++) s += statCost(v);
  return s;
}

// ---------------------------------------------------------------------------
// Árvore de habilidades
// ---------------------------------------------------------------------------
export interface SkillNode {
  id: string;
  name: string;
  branch?: string;
  slot: Skill['slot'];
  archetype: string;
  maxLv: number;
  requires: [string, number][];
  tier: Skill['tier'];
}

/** J: nível aprendido de uma skill. */
export const skillLv = (e: Hero, id: string) => e.loadout?.levels?.[id] ?? 0;
export const skillDef = (id: string | null | undefined): Skill | undefined => (id ? gd().skillById[id] : undefined);

/** _3s: nome (UPPER_SNAKE) da transclasse do ramo. */
function trans2Key(e: Hero): string | null {
  const a = gd().classes.lines[e.line];
  const t = heroBranch(e);
  const n = a && t ? a[t] : undefined;
  return n ? genderedName(n.trans2, e.gender).toUpperCase().replace(/ /g, '_') : null;
}

const treeCache = new Map<string, SkillNode[]>();
onDataReset(() => treeCache.clear());
/** cr: skills disponíveis para o herói na fase atual (resultado depende só de classe/ramo/gênero; em cache). */
export function skillTree(e: Hero): SkillNode[] {
  const key = `${e.line}|${e.job}|${e.classBranch ?? ""}|${e.reborn}|${e.gender}|${heroRamo(e) ?? ""}`;
  const hit = treeCache.get(key);
  if (hit) return hit;
  const r = skillTreeRaw(e);
  treeCache.set(key, r);
  return r;
}
function skillTreeRaw(e: Hero): SkillNode[] {
  const base = gd().classes.lineSkillClass[e.line];
  if (!base) return [];
  const t = heroPhase(e);
  const slots = gd().classes.loadoutSlots[t];
  const has2 = slots.core >= 2;
  const has3 = slots.core >= 3;
  const isTrans = t === 'trans2' || t === 'third';
  const jobKey = e.job.toUpperCase().replace(/ /g, '_');
  const tk = trans2Key(e);
  const br = heroBranch(e);
  const ramo = heroRamo(e);
  const out: SkillNode[] = [];
  for (const c of gd().skillsByBaseClass[base] ?? []) {
    if (c.tier === 2 && (!has2 || (br && c.branch !== br))) continue;
    if (c.tier === 'T' && (!isTrans || (c.classT && c.classT !== tk))) continue;
    if (c.tier === 3 && (!has3 || (c.class3 && c.class3 !== jobKey))) continue;
    if (c.ramo && ramo && c.ramo !== ramo) continue;
    out.push({
      id: c.skill_id, name: c.name, branch: c.branch, slot: c.slot,
      archetype: c.slot === 'CORE' ? (c.archetype ?? '-') : '-', maxLv: c.max_lv,
      requires: (c.requires ?? []) as [string, number][], tier: c.tier,
    });
  }
  return out;
}

/** ca: skills aprendidas (nível > 0) de um tipo de slot. */
export function learnedOfKind(e: Hero, kind: LoadoutKind): string[] {
  const slot = KIND_TO_SLOT[kind];
  return skillTree(e).filter((n) => n.slot === slot && skillLv(e, n.id) > 0).map((n) => n.id);
}

const tierWeight = (t: Skill['tier'] | undefined) => gd().game.tierWeight[String(t)] ?? 1;

/** a9s: ordem automática (sem escolha à mão). */
function autoOrder(e: Hero, kind: LoadoutKind): string[] {
  const t = learnedOfKind(e, kind);
  if (kind === 'core') {
    const s = e.loadout?.activeCore;
    return t.sort((l, i) => (l === s ? -1 : i === s ? 1 : tierWeight(skillDef(i)?.tier ?? 1) - tierWeight(skillDef(l)?.tier ?? 1) || skillLv(e, i) - skillLv(e, l)));
  }
  const n = (s: string) => skillLv(e, s) / Math.max(1, skillDef(s)?.max_lv ?? 1);
  return t.sort((s, l) => n(l) - n(s) || skillLv(e, l) - skillLv(e, s));
}

/** u5: tipo de slot de uma skill. */
export function kindOfSkill(id: string): LoadoutKind {
  const a = skillDef(id)?.slot;
  return a === 'CORE' ? 'core' : a === 'SPICE' ? 'passive' : 'support';
}

const isAcoPriest = (e: Hero) => e.line === 'Acolyte' && /Priest|Bishop/i.test(e.job);
const isAllyHeal = (id: string) => {
  const a = skillDef(id);
  return a?.slot === 'CORE' && a?.target === 'ally' && !a?.revive;
};
export const HOMUN_SKILL = 'GN_CALLHOMUN';
const PASSIVE_FROM_SUPPORT = [HOMUN_SKILL, 'SJ_UNIVERSESTANCE'];

/** K: skills efetivamente equipadas de um tipo (com as regras automáticas do jogo). */
export function equipped(e: Hero, kind: LoadoutKind, max?: number): string[] {
  const t = max ?? gd().classes.loadoutSlots[heroPhase(e)][kind];
  const learned = new Set(learnedOfKind(e, kind));
  const chosen = kind === 'core' ? e.loadout?.cores : kind === 'support' ? e.loadout?.supports : e.loadout?.passives;
  const auto = chosen === undefined;
  let l = !auto ? chosen!.filter((f) => learned.has(f)) : autoOrder(e, kind);
  if (auto && kind === 'core') {
    const cache: Partial<Record<LoadoutKind, Set<string>>> = {};
    l = l.filter((v) => {
      const h = skillDef(v)?.requer_buff as string | undefined;
      if (!h) return true;
      const g = kindOfSkill(h);
      return (cache[g] ??= new Set(learnedOfKind(e, g))).has(h);
    });
  }
  for (const f of PASSIVE_FROM_SUPPORT)
    if (kind === 'passive' && !auto && learned.has(f) && !l.includes(f) && (e.loadout?.supports ?? []).includes(f)) l.unshift(f);
  const i = l.slice(0, Math.max(0, t));
  if (auto && kind === 'passive' && t >= 2 && learned.has(HOMUN_SKILL) && e.loadout?.companion?.homun?.species && !i.includes(HOMUN_SKILL))
    i[i.length - 1] = HOMUN_SKILL;
  if (auto && kind === 'core' && t >= 2 && isAcoPriest(e) && !i.some(isAllyHeal)) {
    const f = l.find(isAllyHeal);
    if (f) i[i.length - 1] = f;
  }
  if (auto && (kind === 'support' || kind === 'passive') && t >= 1) {
    const f = [...new Set(
      equipped(e, 'core').map((h) => skillDef(h)?.requer_buff as string | undefined).filter((h): h is string => !!h && kindOfSkill(h) === kind && learned.has(h)),
    )];
    let v = i.length - 1;
    for (const h of f)
      if (!i.includes(h)) {
        while (v >= 0 && f.includes(i[v])) v--;
        if (v < 0) break;
        if (i.length < t) i.push(h);
        else i[v--] = h;
      }
  }
  return i;
}

/** dr: custo do próximo nível de uma skill. */
export function skillLevelCost(id: string, lv: number): number {
  const X4s = [1, 1, 2, 3, 4];
  return skillDef(id)?.cost_per_lv?.[lv] ?? X4s[lv] ?? 99;
}
/** qil: custo total até o nível `lv`. */
export function skillTotalCost(id: string, lv: number): number {
  let t = 0;
  for (let n = 0; n < lv; n++) t += skillLevelCost(id, n);
  return t;
}

/** Wil: dá para subir esta skill? */
export function canLearn(e: Hero, id: string): { ok: boolean; reason?: string } {
  const t = skillTree(e).find((s) => s.id === id);
  if (!t) return { ok: false, reason: 'skill indisponível' };
  const n = skillLv(e, id);
  if (n >= t.maxLv) return { ok: false, reason: 'no máximo' };
  for (const [s, l] of t.requires)
    if (skillLv(e, s) < l) return { ok: false, reason: `requer ${skillDef(s)?.name ?? s} Lv${l}` };
  const r = skillLevelCost(id, n);
  return e.skillPoints < r ? { ok: false, reason: `precisa ${r} ponto(s)` } : { ok: true };
}

/** to: reaplica níveis respeitando pré-requisitos (ao baixar uma skill). */
export function pruneSkillLevels(hero: Hero, wanted: Record<string, number>, ramo?: Ramo) {
  const r: Hero = { ...hero, loadout: { branch: null, levels: {}, ...(ramo ? { ramo } : {}) }, skillPoints: Number.MAX_SAFE_INTEGER };
  const n = Object.entries(wanted).filter(([, c]) => (Number(c) || 0) > 0);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [c, u] of n) {
      const h = r.loadout.levels[c] ?? 0;
      if (h >= u || !canLearn(r, c).ok) continue;
      r.skillPoints -= skillLevelCost(c, h);
      r.loadout.levels[c] = h + 1;
      changed = true;
    }
  }
  const cut = n.filter(([c, u]) => (r.loadout.levels[c] ?? 0) < u).map(([c]) => c);
  return { levels: r.loadout.levels, cut };
}

/** Sobe uma skill até `lv` aprendendo os pré-requisitos necessários (para o gerador). */
export function learnWithPrereqs(hero: Hero, id: string, lv: number, levels: Record<string, number>): Record<string, number> {
  const out = { ...levels };
  const tree = new Map(skillTree(hero).map((n) => [n.id, n]));
  const visit = (sid: string, target: number, depth: number) => {
    const node = tree.get(sid);
    if (!node || depth > 12) return;
    for (const [req, rl] of node.requires) visit(req, rl, depth + 1);
    out[sid] = Math.max(out[sid] ?? 0, Math.min(node.maxLv, target));
  };
  visit(id, lv, 0);
  return out;
}

// ---------------------------------------------------------------------------
// Loadout (qo + Zs/Pe do simulador)
// ---------------------------------------------------------------------------
export interface CompanionChoice {
  homun?: { species: string; lv: number };
  elem?: string;
  turret?: string;
}

/** W4s: comida acumulada para um nível de homúnculo. */
function homunMeals(species: string, lv: number): Record<string, number> {
  const h = gd().homunById[species];
  const sc = gd().game.scalars;
  const t: Record<string, number> = {};
  if (!h) return t;
  for (const p of h.pratos) {
    const tbl = gd().homunFood[h.id][p.aegis];
    t[p.aegis] = tbl ? (tbl[Math.max(0, Math.min(sc.homunMaxLv, Math.round(lv)) - sc.homunMinLv)] ?? 0) : 0;
  }
  return t;
}

export function makeLoadout(
  levels: Record<string, number>,
  arquetipo: string | null | undefined,
  chosen: { cores?: string[]; supports?: string[]; passives?: string[] },
  companion: CompanionChoice,
  ramo?: Ramo,
): Loadout {
  const comp: Loadout['companion'] = {};
  const sc = gd().game.scalars;
  if (companion.elem && gd().companions.elementals.some((l) => l.el === companion.elem)) comp.elem = companion.elem;
  if (companion.turret && gd().companions.turrets.some((l) => l.tipo === companion.turret)) comp.turret = companion.turret;
  if (companion.homun && gd().homunById[companion.homun.species]) {
    const lv = Math.max(sc.homunMinLv, Math.min(sc.homunMaxLv, Math.round(companion.homun.lv || sc.homunMinLv)));
    comp.homun = { species: companion.homun.species, pratos: { [companion.homun.species]: homunMeals(companion.homun.species, lv) } };
  }
  return {
    branch: null,
    levels: { ...levels },
    arquetipo: arquetipo ?? undefined,
    ...(ramo ? { ramo } : {}),
    ...(chosen.cores ? { cores: [...chosen.cores] } : {}),
    ...(chosen.supports ? { supports: [...chosen.supports] } : {}),
    ...(chosen.passives ? { passives: [...chosen.passives] } : {}),
    ...(Object.keys(comp).length ? { companion: comp } : {}),
  };
}

// ---------------------------------------------------------------------------
// Itens: restrições, encaixe, marcos
// ---------------------------------------------------------------------------
/** m3s: jobs que o herói "é" (a linha de evolução até a classe atual). */
function jobChain(e: Hero): string[] {
  const a = gd().classes.lines[e.line];
  if (!a) return [e.job];
  const n = heroBranch(e);
  const r = heroPhase(e);
  const l = n ? a[n] : undefined;
  const order: Phase[] = ['first', 'second', 'trans1', 'trans2', 'third'];
  const p = order.indexOf(r);
  const s = [a.first];
  if (l && p >= order.indexOf('second')) s.push(genderedName(l.second, e.gender));
  if (e.reborn && p >= order.indexOf('trans1')) s.push(a.firstTrans);
  if (l && p >= order.indexOf('trans2')) s.push(genderedName(l.trans2, e.gender));
  if (l && p >= order.indexOf('third')) s.push(genderedName(l.third, e.gender));
  return [...new Set(s)];
}

const BARD_DANCER = new Set(['Bard', 'Dancer', 'Clown', 'Gypsy', 'Minstrel', 'Wanderer']);
/** Fn: nomes de job aceitos para checar a lista "jobs" do item. */
function jobNames(e: Hero): Set<string> {
  const a = new Set<string>();
  const alias = gd().classes.jobAlias;
  for (const t of jobChain(e)) {
    a.add(t);
    if (BARD_DANCER.has(t)) a.add('BardDancer');
    if (alias[t]) a.add(alias[t]);
  }
  return a;
}

/** c6s: o herói pode usar o item? */
export function canEquip(e: Hero, aegis: string): { ok: boolean; reason?: string } {
  const it = equipItem(aegis);
  if (!it) return { ok: false, reason: 'item desconhecido' };
  if (it.onlyClass && !it.onlyClass.split('/').includes(e.job)) return { ok: false, reason: `exclusivo de ${it.onlyClass}` };
  if (it.onlyLine && e.line !== it.onlyLine)
    return { ok: false, reason: `exclusivo da linha ${gd().classes.lineNamesPt[it.onlyLine] ?? it.onlyLine}` };
  if ((it.reqLv ?? 0) > e.baseLevel) return { ok: false, reason: `requer nível ${it.reqLv}` };
  if (!it.onlyClass && !it.onlyLine && it.jobs) {
    const s = jobNames(e);
    if (!it.jobs.some((l) => s.has(l))) return { ok: false, reason: 'classe não pode usar' };
  }
  return { ok: true };
}

/** le: arma de duas mãos. */
export const isTwoHanded = (aegis: string) => equipItem(aegis)?.loc === 'Both_Hand';

/** nis: categoria do item para encaixe de carta. */
export function itemCategory(aegis: string): string | null {
  const a = equipItem(aegis);
  if (!a) return null;
  if (a.type === 'Weapon') return 'weapon';
  if (a.type !== 'Armor') return null;
  const t = a.loc ?? '';
  if (t === 'Left_Hand') return 'shield';
  if (t === 'Garment') return 'garment';
  if (t === 'Shoes') return 'shoes';
  if (t.startsWith('Head_')) return 'headgear';
  if (t.includes('Accessory')) return 'accessory';
  if (t === 'Armor' || t === 'Body') return 'armor';
  return null;
}

/** ao: a carta encaixa nesta peça? */
export function cardFits(card: string, aegis: string): boolean {
  const base = card.replace(/\+[1-9]$/, '');
  const o = cardItem(base)?.cardSlot;
  return !!o && o === itemCategory(aegis);
}

/** u4s/f4s: opções de marco de despertar da peça. */
export function traitOptions(aegis: string): string[] {
  const it = equipItem(aegis);
  const by = gd().game.awaken.traitsBySlot;
  let k = 'armor';
  if (it) {
    if (it.type === 'Weapon' || ((it.atk || 0) > 0 && (it.weaponLevel || 0) > 0)) k = 'weapon';
    else {
      const a = it.loc;
      k = a === 'Head_Top' || a === 'Head_Mid' || a === 'Head_Low' ? 'headgear'
        : a === 'Armor' || a === 'Body' ? 'armor'
          : a === 'Garment' ? 'garment'
            : a === 'Shoes' ? 'shoes'
              : a === 'Left_Hand' ? 'shield' : 'accessory';
    }
  }
  return by[k] ?? by.armor;
}

/** er: escala do marco por raridade. */
export function traitScale(rarity: string | undefined): number {
  const aw = gd().game.awaken;
  return (aw.rarityMult[rarity ?? ''] ?? aw.defaultMult) / aw.traitScale;
}

/** z5: bônus dos marcos escolhidos. */
export function traitsFx(traits: string[] | undefined, rarity: string | undefined): Bonus | null {
  if (!traits?.length) return null;
  const t = traitScale(rarity);
  const n: Record<string, number> = {};
  const all = gd().game.awaken.traits;
  for (const r of traits) {
    const s = all[r];
    if (s) for (const [l, i] of Object.entries(s.fx)) n[l] = (n[l] ?? 0) + Math.round(i * t * 10) / 10;
  }
  return Object.keys(n).length ? n : null;
}

/** fe (Builder): marcos válidos para as estrelas atuais. */
export function activeTraits(p: EquipPiece & { marcos?: string[] }): string[] {
  const ms = gd().game.awaken.milestones;
  const n = ms.filter((t) => p.awaken >= t).length;
  return (p.awakenTraits ?? []).slice(0, n).filter(Boolean);
}

/** Bo: equipa uma peça (respeita duas mãos x escudo). */
export function equipPiece(hero: Hero, slot: EquipSlot, piece: EquipPiece | null): Hero {
  const equip = { ...hero.equip };
  if (!piece) delete equip[slot];
  else {
    equip[slot] = { ...piece, cards: piece.cards.filter(Boolean), awakenTraits: piece.awakenTraits?.filter(Boolean) };
    if (slot === 'rightHand' && isTwoHanded(piece.aegis)) delete equip.leftHand;
    if (slot === 'leftHand' && equip.rightHand && isTwoHanded(equip.rightHand.aegis)) delete equip.rightHand;
  }
  return { ...hero, equip };
}

export function refineChance(fromLv: number): number {
  const r = gd().game.refine;
  return fromLv < r.safe ? (r.chanceLow[fromLv] ?? 0.65) : (r.chanceHigh[fromLv] ?? 0.1);
}

export function rarityOf(aegis: string) {
  return itemRarity(aegis);
}

// ---------------------------------------------------------------------------
// Ascensão e comidas
// ---------------------------------------------------------------------------
/** k9l: bônus de combate da Ascensão (vira hero.accFx). */
export function ascensionFx(asc: Record<string, number> | undefined): Bonus | null {
  if (!asc) return null;
  const a: Record<string, number | Record<string, number>> = {};
  let any = false;
  for (const r of gd().ascension.nodes) {
    if (r.kind !== 'combat' || !r.ch) continue;
    const s = Math.max(0, Math.min(r.max, asc[r.id] ?? 0));
    if (!s) continue;
    const l = Math.round(r.per * s * 10) / 10;
    any = true;
    if (r.ch === 'vsEleAll') {
      const i = (a.vsEle ??= {}) as Record<string, number>;
      for (const p of gd().game.allElements) i[p] = (i[p] ?? 0) + l;
    } else if ((r.ch === 'size' || r.ch === 'race') && r.alvo) {
      const i = (a[r.ch] ??= {}) as Record<string, number>;
      i[r.alvo] = (i[r.alvo] ?? 0) + l;
    } else a[r.ch] = ((a[r.ch] as number) ?? 0) + l;
  }
  return any ? (a as Bonus) : null;
}

export const ascensionNodes = () => gd().ascension.nodes.filter((e) => e.kind === 'combat');
/** g9l: custo do próximo nível de um nó. */
export const ascensionCost = (node: { baseCost: number; step: number }, lv: number) => node.baseCost + node.step * lv;

/** Fe: aplica o limite de comidas (até N comidas, 1 conversor, pergaminhos livres). */
export function limitFoods(list: string[]): string[] {
  const foods = gd().foods;
  const out: string[] = [];
  let normal = 0;
  let conv = 0;
  for (const n of list) {
    if (typeof n !== 'string' || out.includes(n)) continue;
    const i = foods.foods[n];
    if (!i) continue;
    if (i.grupo === 'conversor') {
      if (conv >= 1) continue;
      conv++;
    } else if (!i.grupo) {
      if (normal >= foods.maxFoods) continue;
      normal++;
    }
    out.push(n);
  }
  return out;
}

/** Ho: comidas viram buffs do motor. */
export function foodBuffs(list: string[]): AppliedBuff[] {
  return limitFoods(list).map((e) => ({ effects: gd().foods.foods[e].effects, lv: 1, pot: 1 }));
}

/**
 * Nome de uma habilidade autoconjurada, só de fontes confiáveis dos dados do jogo, nesta ordem:
 * árvore do RagnaIdle (skills.json), id legado (skills.legacyAlias lido ao contrário),
 * buffs de autoconjuração (skills.autocastSkills), o mapa de nomes em português do bundle do RagnaIdle
 * (autocast.json, nomePt) e a tabela clássica do bundle oficial (autocast.json, nome).
 * Sem associação confiável: nome = null (a tela mostra uma descrição neutra).
 */
let legacyReverse: Record<string, string> | null = null;
export function autocastInfo(id: string): { nome: string | null; skillId: string | null; tipo: string | null; elemento: string | null; categoria: string | null } {
  const g = gd();
  if (!legacyReverse) {
    legacyReverse = {};
    for (const [k, v] of Object.entries(g.skills.legacyAlias ?? {})) legacyReverse[v as string] = k;
  }
  const extra = g.autocast?.skills?.[id];
  const direct = g.skillById[id];
  const viaLegacy = legacyReverse[id] ? g.skillById[legacyReverse[id]] : undefined;
  const own = direct ?? viaLegacy;
  const nome = own?.name ?? g.skills.autocastSkills?.[id]?.name ?? extra?.nomePt ?? extra?.nome ?? null;
  return {
    nome, skillId: own?.skill_id ?? null,
    tipo: extra?.tipo ?? (own?.dmg_type === 'MAGIC' ? 'Magic' : own?.dmg_type ? 'Weapon' : null),
    elemento: extra?.elemento ?? (own?.element as string | undefined) ?? null, categoria: extra?.categoria ?? null,
  };
}
/** Mesma conta do motor (D0): quanto uma autoconjuração soma ao multiplicador de DPS. 0 = não entra no DPS. */
export function autocastPct(a: { skill: string; rate: number; lv: number; whenHit?: boolean }): number {
  const g = gd();
  if (g.skills.autocastSkills?.[a.skill] || g.autocastExcludedSet.has(a.skill) || a.whenHit) return 0;
  return Math.max(0.02, a.rate / 1e3) * (0.4 + a.lv * 0.12);
}
