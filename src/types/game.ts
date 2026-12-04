// Tipos dos dados extraídos (public/data/*.json) e das estruturas do motor.
// Os nomes de campos seguem os do jogo para facilitar a conferência com o
// código oficial.

export type StatKey = 'str' | 'agi' | 'vit' | 'int' | 'dex' | 'luk';
export type Stats = Record<StatKey, number>;
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type EquipSlot =
  | 'headTop' | 'headMid' | 'headLow' | 'rightHand' | 'leftHand'
  | 'armor' | 'garment' | 'shoes' | 'acc1' | 'acc2';
export type Phase = 'first' | 'trans1' | 'second' | 'trans2' | 'third';
export type LoadoutKind = 'core' | 'support' | 'passive';
export type Ramo = 'TAI' | 'NIN';

/** Bônus de item/carta/marco no formato do jogo (camelCase). */
export interface Bonus {
  [k: string]: number | Record<string, number> | undefined;
}

export interface ItemProc {
  autocast?: { skill: string; lv: number; rate: number; whenHit?: boolean }[];
  autobonus?: Partial<Stats> & { atk?: number; matk?: number };
  leechHp?: number;
  leechSp?: number;
  healPower?: number;
}

export interface EquipItem {
  id: number;
  name: string;
  type: string;
  subType: string | null;
  atk: number;
  matk: number;
  def: number;
  slots: number;
  weaponLevel: number;
  reqLv: number;
  loc: string;
  rarity: Rarity;
  builderSlots: EquipSlot[];
  jobs: string[] | null;
  onlyClass?: string;
  onlyLine?: string;
  fx?: Bonus;
  fxNin?: Bonus;
  refine?: Bonus[];
  refineNin?: Bonus[];
  proc?: ItemProc;
  icon?: string;
  element?: string;
  /** id visual (chapéu/escudo/capa) usado pelos sprites */
  view?: number;
  desc?: string;
}

export interface CardItem {
  name: string;
  rarity: Rarity;
  cardSlot: string | null;
  fx?: Bonus;
  proc?: ItemProc;
  icon?: string;
}

export interface ItemsJson {
  equip: Record<string, EquipItem>;
  cards: Record<string, CardItem>;
  nonStacking: Record<string, string[]>;
  awakenMultOverride: Record<string, number>;
  mythicRefineFloor: Record<string, number>;
  itemHealProcs: Record<string, { id: string; skill: string; name: string; periodS: number; curaPct: number }>;
}

export interface SkillEffect {
  stat: string;
  per_lv: number;
  vs?: string;
}

export interface Skill {
  skill_id: string;
  name: string;
  slot: 'CORE' | 'ENGINE' | 'SPICE';
  base_class: string;
  branch?: string;
  tier: number | 'T';
  class3?: string;
  classT?: string;
  ramo?: Ramo;
  max_lv: number;
  cost_per_lv?: number[];
  requires?: [string, number][];
  archetype?: string;
  element?: string;
  dmg_type?: 'PHYS' | 'MAGIC';
  scaling_stat?: string;
  base_mod_pct?: number;
  per_level_pct?: number;
  cooldown_s?: number;
  cooldown_s_engine?: number;
  sp_cost?: number;
  hits?: number;
  hits_per_lv?: number[];
  effects?: SkillEffect[];
  duration_s?: number;
  duration_s_per_lv?: number;
  scope?: 'party' | 'self';
  target?: string;
  /** alcance próprio da habilidade (o jogo usa este valor no lugar da regra geral, quando existe) */
  alcance?: number;
  icon?: string;
  [k: string]: unknown;
}

export interface SkillsJson {
  skills: Skill[];
  /** ícone de cada skill (regra do jogo: id legado, alias, id) */
  iconFor: Record<string, string>;
  iconAlias: Record<string, string>;
  iconList: string[];
  legacyAlias: Record<string, string>;
  selfAliasIds: string[];
  autocastSkills: Record<string, { id: string; skill: string; name: string; durationS: number; effects: { stat: string; porLv: number[] }[] }>;
  autocastExcluded: string[];
}

export type Gendered = string | { m: string; f: string };
export interface LineDef {
  first: string;
  firstTrans: string;
  A?: { second: Gendered; trans2: Gendered; third: Gendered };
  B?: { second: Gendered; trans2: Gendered; third: Gendered };
}

export interface ClassesJson {
  lines: Record<string, LineDef>;
  baseStats: Record<string, Stats>;
  loadoutSlots: Record<Phase, Record<LoadoutKind, number>>;
  jobCap: Record<Phase, number>;
  baseCap: Record<Phase, number>;
  secondJobMinBase: number;
  rebirthBonusPoints: number;
  lineSkillClass: Record<string, string>;
  lineNamesPt: Record<string, string>;
  hpTables: Record<string, number[]>;
  jobAlias: Record<string, string>;
}

export interface AwakenTrait {
  key: string;
  label: string;
  desc: string;
  fx: Record<string, number>;
}

export interface GameJson {
  scalars: Record<string, number>;
  combatCaps: {
    AOE_FALLOFF: { PER_TARGET_DECAY: number; FLOOR: number };
    NUKER_EXECUTE: { MAX_HP_PCT: number };
    TARGET_CAPS: Record<string, number>;
    HARD_CAPS: {
      CDR_MAX: number; NUKER_CD_FLOOR_S: number; ASPD_CAP: number; ASPD_CAP_3RD: number;
      DMG_RED_MAX: number; ATTACK_INTERVAL_FLOOR_S: number; CRIT_EVENT_MULT_CAP: number | null;
    };
    SP_POCAO: { CURA: number; CD_S: number };
  };
  statDivisors: { PHYS_DIVISOR: number; MAGIC_DIVISOR: number };
  elementTable: Record<string, number[]>;
  elementOrder: string[];
  allElements: string[];
  equipSlots: EquipSlot[];
  awaken: {
    traits: Record<string, AwakenTrait>;
    traitsBySlot: Record<string, string[]>;
    rarityMult: Record<string, number>;
    max: number;
    defaultMult: number;
    traitScale: number;
    milestones: number[];
  };
  refine: { max: number; safe: number; chanceLow: Record<string, number>; chanceHigh: Record<string, number>; coef: number };
  archetype: { ref: Record<string, number>; max: number; statCoef: number; minAttr: number; minAttrBy: Record<string, number>; letalCritDmg: number };
  rotationPower: number[];
  tierWeight: Record<string, number>;
  baseCritDmg: number;
  partyMods: { cdr_bonus: number; cast_reduction: number; aspd_bonus: number; atk_pct_bonus: number; support_dps_penalty: number };
  gemCaps: Record<string, number>;
  castToCdr: number;
  mobAtkMult: number;
  mobSkills: Record<string, { nuke?: { element: string; rate: number; castMs: number; cdMs: number }; summon?: unknown; buffs?: { atk?: { cdMs: number } } }>;
  mobBuffs: Record<string, { mult: number; durMs: number }>;
  /** conjuntos fixos do código oficial (classes conjuradoras, armas/classes/habilidades à distância, crítico
   *  pleno, combo por DEX, status de dano mágico recebido), extraídos do bundle; ausente em dados antigos */
  conjuntos?: Record<string, string[]>;
}

export interface AscensionNode {
  id: string;
  name: string;
  kind: string;
  ch?: string;
  alvo?: string;
  grupo?: string;
  per: number;
  max: number;
  baseCost: number;
  step: number;
  icon: string;
  desc: string;
}

export interface Food {
  aegis: string;
  buffId: string;
  grupo?: string;
  effects: SkillEffect[];
  desc: string;
  icon?: string;
}

export interface Homunculus {
  id: string;
  nome: string;
  papel: string;
  raca: string;
  cresce: Record<string, number>;
  golpe: { pctLv100: number; pctLv230: number; intervalo: number };
  auraStat: string;
  auraRotulo: string;
  pratos: { aegis: string; base: number; desde: number }[];
  skills: { lv: number; canal: string; v: number; elem?: string; nome?: string }[];
}

export interface CompanionsJson {
  homunculi: Homunculus[];
  roles: Record<string, { aggro: number; respawnS: number; couraca: number }>;
  roleDefault: { aggro: number; respawnS: number; couraca: number };
  petVitals: Record<string, { hpFrac: number; aggro: number; respawnS: number; dmgRed: number }>;
  petVitalsDefault: { hpFrac: number; aggro: number; respawnS: number; dmgRed: number };
  turrets: { tipo: string; nome: string; dmg_pct: number; dmg_pct_v2: number; attack_interval_s: number; dmg_type: string; scaling: string }[];
  elementals: { el: string; nome: string }[];
  /** pets (mascotes): bônus de quem carrega e do grupo, com a descrição oficial */
  pets?: Record<string, Pet>;
}
/** bônus de um pet (frações: 0.1 = 10%; luk/crit em pontos; regenHpS em HP/s; vigorS em segundos) */
export interface PetBuffs {
  regenHpS?: number; moveSpeed?: number; archetype?: number; crit?: number; critDmg?: number; buffPotency?: number; aspdPct?: number; luk?: number;
  dmgRed?: number; maxHpPct?: number; xp?: number; drop?: number; zeny?: number; mvpSpawn?: number; bpXp?: number; vigorS?: number;
}
export interface Pet { name: string; mobId: number; buffs: PetBuffs; desc: string[]; auraAegis?: string; sprite?: string }

export interface Mob {
  id: number;
  aegis: string;
  name: string;
  level: number;
  hp: number;
  atk: number;
  atk2: number;
  def: number;
  mdef: number;
  dex?: number;
  element: string;
  race: string;
  size: string;
  boss: boolean;
  mvp: boolean;
  aspd?: number;
}

export interface Target {
  id: string;
  nome: string;
  nivel: number;
  chefe: boolean;
  tipo: 'boneco' | 'chefe' | 'comum' | 'mundial' | 'guilda';
  mob: Mob;
}

export interface RawData {
  items: ItemsJson;
  skills: SkillsJson;
  classes: ClassesJson;
  game: GameJson;
  ascension: { nodes: AscensionNode[] };
  foods: { foods: Record<string, Food>; maxFoods: number };
  companions: CompanionsJson;
  targets: { targets: Target[] };
  sprites: SpritesJson;
  /** nomes das habilidades autoconjuradas (literais do bundle oficial; ver scripts/autocast-names.mjs) */
  autocast: { skills: Record<string, { nomePt?: string; nome?: string; tipo?: string | null; elemento?: string | null; categoria?: string }> };
  /** sistema de gemas (scripts/gems.mjs) */
  gems: GemsJson;
  /** conteúdos endgame: chefes mundiais e de guilda, arena e Torre (scripts/endgame-content.mjs) */
  endgame: EndgameJson;
}

// ---------------------------------------------------------------------------
// Conteúdos endgame (lidos do cliente do jogo; ver scripts/endgame-content.mjs)
// ---------------------------------------------------------------------------
export interface EndgameBoss {
  id: string;
  tipo: 'mundial' | 'guilda';
  nome: string;
  apelido: string | null;
  mobId: number;
  nomeCatalogo: string;
  sprite: string | null;
  elementoMob: string;
  elementoNivel: number | null;
  /** elemento da arena (Chefes de Guilda); o combate usa o elemento do monstro */
  elementoArena: string | null;
  raca: string;
  tamanho: string;
  hpCatalogo: number;
  stats: { level: number; atk: number; matk: number; def: number; mdef: number; aspd: number };
  kit: { key: string; elemento: string; conjuracaoMs: number; recargaMs: number }[];
  lacaios: { mobId: number; nome: string; sprite: string | null }[];
  /** monstro como o jogo monta na arena (catálogo + status da arena) */
  mob: Mob;
  retrato?: { arquivo: string; largura: number; altura: number };
}
export interface EndgameJson {
  chefesMundiais: EndgameBoss[];
  chefesGuilda: EndgameBoss[];
  arena: {
    duracaoS: number;
    marcos: { nome: string; danoMin: number }[];
    janelaRuina: { duracaoS: number; multDefChefe: number; marcoMinimo: string; recargaS: number };
    ruina: { restanteS: number[]; conjuracaoS: number };
  };
  torre: {
    tempoPadraoS: number; guardiaoACada: number; thanatosACada: number; vitoria: string;
    falhas: { quota: string; tempo: string; wipe: string };
    thanatos: string;
  };
}

// ---------------------------------------------------------------------------
// Gemas (estrutura do jogo: equip[slot].gemas = [{ r, l: [{ s, v }] }])
// ---------------------------------------------------------------------------
export type GemRarity = 'rare' | 'epic' | 'legendary' | 'mythic';
/** posição da gema (= posição da peça): arma, escudo, armadura, capa, calcado, topo, meio, base, acessorio */
export type GemType = string;
export interface GemLine { s: string; v: number }
export interface Gem { r: GemRarity; l: GemLine[] }
export interface GemStatus {
  s: string; nome: string; un: string; grupo: string; tipos: GemType[];
  /** chave do motor (null = sem efeito no combate; "-x" = valor negativo em x) */
  motor: string | null;
  faixa: Partial<Record<GemRarity, [number, number]>>;
  passo: number; sensivel?: boolean; unico: boolean;
}
export interface GemsJson {
  fonte: { gamedata: string; jogo: string | null };
  tipos: { id: GemType; nome: string; de: string }[];
  locParaTipo: Record<string, GemType>;
  raridades: { id: GemRarity; nome: string; cor: string | null; linhas: number | null; rolagens: number | null; obtida: boolean }[];
  casasPorRaridadeDaPeca: Partial<Record<string, number>>;
  status: GemStatus[];
  /** teto da soma por status (× topo da linha Mítica); null = sem teto (o jogo removeu em 03/12/2026) */
  somaLinhas: number | null;
  familias: { id: string; membros: string[]; linhas: number }[];
  tetoExtra: { cdr: number; pierce: number; reflect: number; crit: number };
  itens: Record<string, { nome: string; tipo: GemType; raridade: GemRarity; icone: string }>;
  probabilidades: null;
}

export interface SpritesJson {
  bodies: Record<string, { alt: boolean }>;
  weapons: string[];
  hatViews: number[];
  transAlias: Record<string, string>;
  weaponType: Record<string, string>;
  mounts: Record<string, { sprite: string; label: string; scale: number }>;
  jobAlias: Record<string, string>;
  hairMax: number;
  hairDefault: number;
  hairColors: number;
}

// ---------------------------------------------------------------------------
// Estruturas do motor
// ---------------------------------------------------------------------------
export interface EquipPiece {
  aegis: string;
  refine: number;
  awaken: number;
  cards: string[];
  awakenTraits?: string[];
  /** gemas engastadas (ordem = casa 1, 2) */
  gemas?: Gem[];
}

export interface Companion {
  homun?: { species: string; pratos: Record<string, Record<string, number>> };
  elem?: string;
  turret?: string;
}

export interface Loadout {
  branch: null;
  levels: Record<string, number>;
  arquetipo?: string;
  ramo?: Ramo;
  cores?: string[];
  supports?: string[];
  passives?: string[];
  companion?: Companion;
  activeCore?: string;
}

export interface Hero {
  id: string;
  name: string;
  gender: 'm' | 'f';
  job: string;
  line: string;
  baseLevel: number;
  jobLevel: number;
  reborn: boolean;
  classBranch?: 'A' | 'B' | null;
  stats: Stats;
  statPoints: number;
  skillPoints: number;
  equip: Partial<Record<EquipSlot, EquipPiece>>;
  loadout: Loadout;
  accFx?: Bonus;
  /** pet carregado pelo herói (aegis da tabela companions.pets; um por herói). Não é companheiro de classe. */
  pet?: string | null;
}

/** Buff aplicado no motor (support próprio/de party ou comida). */
export interface AppliedBuff {
  effects: SkillEffect[];
  lv: number;
  pot?: number;
  proprio?: boolean;
}
