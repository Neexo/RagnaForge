// Nomes minificados das tabelas do bundle gamedata-*.js usados pelo extrator (extract-gamedata.mjs).
// Valem para o build de referência (ver data-sync/names.json). A cada build novo do jogo os nomes mudam:
// a sincronização remapeia pelo CONTEXTO (scripts/lib/remap.mjs) e passa o mapa novo ao extrator por
// RF_NAMES (arquivo JSON { chave: nome }); sem RF_NAMES, valem os nomes abaixo.
import fs from 'node:fs';

// ---------------------------------------------------------------------------
// Nomes minificados do build analisado (gamedata-31piAdbb.js, 29/11/2026).
// ---------------------------------------------------------------------------
export const NAMES = {
  // itens
  itemsBase: 'RY', itemFx: 'WIr', refineTrack: 'Djr', itemProc: 'N$1', itemReq: 'hH1',
  itemNamesPt: 'TD2', iconAlias: 'be', nameOverrides: 'Jzr', customItems: 'M5',
  specialItems: 'dn', refineMarkItems: 'cn', itemPierceCap: 'Sa', reqLv1Items: 'ris',
  addRetier: 'Ia', extraItems: 'Ie', extraItems2: 'H0', aliasRetier: 'Ga',
  miscItemMaps: ['C2', 'K1', 'z1', 'J1', 'qa', 'ia', 'Wa', 'Fa', 'E2', 'L2'],
  nonStacking: 'vn', awakenMultOverride: 'b4s', mythicRefineFloor: 'y4s',
  iconList: '$Z5', iconAliasExtra: 'x3s', iconAliasB: 'o2s', defaultCardIcon: 'W3s',
  hiddenItems: 'zgo', locToSlots: 'Wn', cardSlotMap: 'ais', itemHealProcs: 'L5o',
  builderVisibleJobs: 'Zgo', builderVisibleLocs: 'Jgo',
  // conjuntos fixos do código de cálculo (new Set([...])): game.json → conjuntos
  casterJobs: 'Ops', rangedWeapons: 'Gps', rangedJobs: 'Ips', rangedSkills: 'qps', critFullJobs: 'p3s', dexComboLines: 'k5', magicReceivedStats: 'N4s',
  // habilidades
  skillSources: 'T4s', baseClassAlias: 'w4s', skillIconAlias: 'sis', skillIconList: 'l2s',
  legacySkillAlias: 'g9s', gunslingerSkills: 'ar', autocastSkills: 'E5o', autocastExcluded: 't8s',
  // classes
  lines: 'R0', baseStats: 'c1', loadoutSlots: '$', jobCap: 'He', baseCap: 'w0',
  secondJobMinBase: 'ue', rebirthBonusPoints: 'je', lineSkillClass: '_r', lineNamesPt: 'm6s',
  hpTables: 'Lps', jobAlias: 'U2',
  // regras e constantes
  combatCaps: 'z', statDivisors: 'V2', elementTable: 'J2', elementOrder: 'D6s', allElements: 'Uho',
  equipSlots: 'r0', awakenTraits: 'U', awakenTraitsBySlot: 'et', awakenRarityMult: 'm5',
  maxAwaken: 'G0', awakenDefaultMult: 'Qn', traitScale: 'p4s', awakenMilestones: '_5', maxRefine: 'ya',
  refineSafe: 'v0', refineChanceLow: 'w9s', refineChanceHigh: 'T9s', refineCoef: 'Cr',
  archetypeRef: 'Qe', archetypeMax: 'St', archetypeStatCoef: 's2o', archetypeMinAttr: 'es',
  archetypeMinAttrBy: 'o2o', letalCritDmg: 'Dr', rotationPower: 'ot', tierWeight: 'B4s',
  baseCritDmg: 'Xps', partyMods: '$5', gemCaps: 't4s', castToCdr: 't2o', mobAtkMult: 'ha',
  ascension: 'ne', foods: 'bgo', maxFoods: 'ygo', homunculi: 'G4s', homunRoles: 'c8s',
  homunRoleDefault: 'd8s', petVitals: 'i8s', petVitalsDefault: 'p8s', turrets: 'm9s',
  elementals: 'p9s', mobSkills: 'b8s', mobBuffs: 'dt',
  // pets (mascotes que o herói carrega; NÃO são os companheiros de classe) e alcance por habilidade (os dois conjuntos
  // não existiam neste build: null = ausentes; o mapa da sincronização traz os nomes dos builds que os têm)
  petTable: 'd1', skillRangeLong: null, skillRangeBase: null,
  // monstros e mapas
  mobs: 'js', mobHpFix: 'h3s', maps: 'R10', mapsRaw: 'T10', mapNames: 'MYr', mvpOverrides: 'E3s',
  starterMap: '_0', starterMobs: 'L3s', extraMapMobs: 'M3s', worldBosses: 'Ms',
  bossScale: 'G2o', bossHpMult: 'M2o', bossAtkMult: 'P2o', bossMapHpMult: 'E2o', bossMapDpsMult: 'L2o',
  eliteRegex: 'x2o',
  // sprites do personagem
  spriteJobs: 'bU5', spriteWeapons: 'uU5', spriteHats: '$I5', spriteTransAlias: 'T3s', spriteWeaponType: 'H3s',
  spriteMounts: 'W5', spriteJobAlias: 'Aa', spriteHairMax: 'pis', spriteHairDefault: 'fis', spriteHairColors: '_is',
};

// Escalares (formula/regra). Saem em game.json com nome semântico.
export const SCALARS = {
  maxLevelClamp: 'ct', maxStatClamp: 'pe', vitHpCoef: 'Hps', intMdefCoef: 'Tr', agiAspdCoef: 'Pr',
  dexAspdCoef: 'wr', aspdPctFloor: 'Nr', buffAspdFloor: 'Yps', buffAspdFlatCoef: 'Jps',
  pierceCap: 'Fe', pierceGearCap: 'Ct', lukCritCoef: 'Q5o', lukCritDmgCoef: 'X5o', intCdrCap: 'a2o',
  intCdrCoef: 'e2o', vitDefCoef: 'n2o', vitRedCap: 'i2o', vitRedCoef: 'r2o', tankRedBonus: 'p2o',
  tankReflectBase: 'as', tankReflectVit: 'ts', reflectCap: 'ns', lowHpRef: 'K6s', rangedPenalty: 'N6s',
  critCap: 'j5', hpPctExecuteCap: 'U6s', spRegenCoef: 'W6s', spRegenFlat: 'F6s', reviveDefault: 'pt',
  homunMaxLv: 'k0', homunMinLv: 's0', homunFedRef: 'j4s', homunFoodGrowth: 'I4s', homunHpBase: '_8s',
  homunHpDiv: 'm8s', enemyDefRedCap: 'D4s', statCap: 'h6s', mobNukeBoss: 'Gr', mobNukeNormal: 'Ir',
  secondJobBonusPoints: null, // regra fixa (+5) no código, não há constante
};

/** aplica o mapa de RF_NAMES (gerado pela sincronização), se houver */
export function applyNameOverrides(file = process.env.RF_NAMES) {
  if (!file) return null;
  return applyNameMap(JSON.parse(fs.readFileSync(file, 'utf8')));
}

/** aplica um mapa { chave: nome } (formato de data-sync/names.json → nomes) */
export function applyNameMap(m) {
  for (const [k, v] of Object.entries(m)) {
    if (k.startsWith('miscItemMaps.')) NAMES.miscItemMaps[Number(k.split('.')[1])] = v;
    else if (k in NAMES) NAMES[k] = v;
    else if (k in SCALARS) SCALARS[k] = v;
  }
  return m;
}

/** todas as chaves → nome (com miscItemMaps.N), no formato de data-sync/names.json */
export function flatNames() {
  const out = {};
  for (const [k, v] of Object.entries(NAMES)) {
    if (Array.isArray(v)) v.forEach((n, i) => (out[`${k}.${i}`] = n));
    else out[k] = v;
  }
  for (const [k, v] of Object.entries(SCALARS)) if (v) out[k] = v;
  return out;
}

