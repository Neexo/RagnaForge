#!/usr/bin/env node
// =============================================================================
// RagnaForge — extrator dos dados do simulador oficial do RagnaIdle
// -----------------------------------------------------------------------------
// Uso:
//   npm run extract                 baixa os bundles atuais e gera public/data
//   npm run extract -- --offline    usa os bundles já baixados em .cache/official
//   npm run extract -- --icons      também baixa os ícones (só use se tiver
//                                   permissão dos desenvolvedores do RagnaIdle)
//
// Segurança: o JavaScript oficial NUNCA é executado. Os bundles são lidos como
// texto, convertidos em AST (acorn) e só nós literais viram dados (ver
// scripts/lib/static-eval.mjs). As poucas etapas de montagem que o jogo faz ao
// carregar (mesclar tabelas de itens, nomes, refino por marcos...) estão
// reescritas aqui, à mão, a partir da leitura do código oficial.
//
// Os nomes minificados abaixo (NAMES) valem para o build analisado. Quando o
// site publica um build novo, os nomes mudam: o script tenta relocalizar cada
// tabela pela forma do dado e, se não conseguir, diz qual nome atualizar.
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeDataVersion } from './data-version.mjs';
import { writeAutocastNames } from './autocast-names.mjs';
import { writeGems, downloadGemIcons } from './gems.mjs';
import { writeEndgame } from './endgame-content.mjs';
import { parseBundle, createEvaluator, NotStatic } from './lib/static-eval.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://www.ragnaidle.com.br';
const CACHE = path.join(ROOT, '.cache', 'official');
const OUT = path.join(ROOT, 'public', 'data');
const args = new Set(process.argv.slice(2));
const UA = { 'User-Agent': 'RagnaForge-data-extractor (local, non-commercial)' };

// ---------------------------------------------------------------------------
// Nomes minificados do build analisado (gamedata-31piAdbb.js, 29/11/2026).
// ---------------------------------------------------------------------------
const NAMES = {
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
  // monstros e mapas
  mobs: 'js', mobHpFix: 'h3s', maps: 'R10', mapsRaw: 'T10', mapNames: 'MYr', mvpOverrides: 'E3s',
  starterMap: '_0', starterMobs: 'L3s', extraMapMobs: 'M3s', worldBosses: 'Ms',
  bossScale: 'G2o', bossHpMult: 'M2o', bossAtkMult: 'P2o', bossMapHpMult: 'E2o', bossMapDpsMult: 'L2o',
  eliteRegex: 'x2o',
  // sprites do personagem
  spriteJobs: 'bU5', spriteWeapons: 'uU5', spriteHats: '$I5', spriteTransAlias: 'T3s', spriteWeaponType: 'H3s',
  spriteMounts: 'W5', spriteJobAlias: 'Aa', spriteHairMax: 'pis', spriteHairDefault: 'fis', spriteHairColors: '_is',
};
const ASSET_CDN = 'https://arquivos.ragnaidle-cdn.com';

// Escalares (formula/regra). Saem em game.json com nome semântico.
const SCALARS = {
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

// ---------------------------------------------------------------------------
async function download(url, file) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ao baixar ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return buf;
}

async function getBundles() {
  fs.mkdirSync(CACHE, { recursive: true });
  const manifest = path.join(CACHE, 'manifest.json');
  if (args.has('--offline')) {
    if (!fs.existsSync(manifest)) throw new Error('Sem cache: rode sem --offline uma vez.');
    return JSON.parse(fs.readFileSync(manifest, 'utf8'));
  }
  console.log('• baixando o simulador oficial…');
  const html = (await download(`${ORIGIN}/wiki/builder`, path.join(CACHE, 'builder.html'))).toString('utf8');
  const entry = html.match(/src="\/assets\/(jogo-[\w-]+\.js)"/)?.[1];
  if (!entry) throw new Error('Não achei o script principal em /wiki/builder.');
  const jogo = (await download(`${ORIGIN}/assets/${entry}`, path.join(CACHE, entry))).toString('utf8');
  const gamedata = jogo.match(/gamedata-[\w-]+\.js/)?.[0];
  if (!gamedata) throw new Error('Não achei o chunk gamedata.');
  await download(`${ORIGIN}/assets/${gamedata}`, path.join(CACHE, gamedata));
  // tela do jogo (Guia das gemas: linhas por raridade da gema)
  const game = jogo.match(/Game-[w-]+.js/)?.[0] ?? null;
  if (game) await download(`${ORIGIN}/assets/${game}`, path.join(CACHE, game));
  const m = { gamedata, entry, game, downloadedAt: new Date().toISOString() };
  fs.writeFileSync(manifest, JSON.stringify(m, null, 2));
  return m;
}

// ---------------------------------------------------------------------------
// Relocalização: se o nome minificado não existe ou não tem a forma esperada,
// procura a ÚNICA declaração literal que satisfaça o predicado.
// ---------------------------------------------------------------------------
const SHAPES = {
  itemsBase: (v) => isObj(v) && Object.keys(v).length > 1500 && Object.values(v).slice(0, 50).every((x) => isObj(x) && 'aegis' in x && 'rarity' in x),
  itemFx: (v) => isObj(v) && Object.keys(v).length > 500,
  refineTrack: (v) => isObj(v) && Object.values(v).slice(0, 20).every(Array.isArray),
  lines: (v) => isObj(v) && v.Swordman?.first === 'Swordman' && v.Swordman?.A?.third,
  baseStats: (v) => isObj(v) && isObj(v.Swordman) && 'str' in v.Swordman && 'luk' in v.Swordman,
  combatCaps: (v) => isObj(v) && isObj(v.HARD_CAPS) && isObj(v.TARGET_CAPS),
  hpTables: (v) => isObj(v) && Array.isArray(v['High Swordman']),
  ascension: (v) => Array.isArray(v) && v.some((x) => x?.kind === 'combat' && 'baseCost' in x),
  foods: (v) => isObj(v) && Object.values(v).some((x) => x?.buffId && Array.isArray(x.effects)),
  mobs: (v) => Array.isArray(v) && v.length > 1000 && v[0]?.aegis && 'hp' in v[0] && 'mvp' in v[0],
  customItems: (v) => isObj(v) && isObj(v.items) && isObj(v.effects) && isObj(v.refineFx),
};
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function makeGetter(bundle, ev) {
  const cache = new Map();
  const report = [];
  function tryEval(name) {
    try {
      return { ok: true, v: ev.evalName(name) };
    } catch (e) {
      if (e instanceof NotStatic) return { ok: false };
      throw e;
    }
  }
  function get(key) {
    if (cache.has(key)) return cache.get(key);
    const name = NAMES[key] ?? SCALARS[key];
    const shape = SHAPES[key];
    let r = name ? tryEval(name) : { ok: false };
    if (r.ok && shape && !shape(r.v)) r = { ok: false };
    if (!r.ok) {
      if (!shape) throw new Error(`Tabela "${key}" (${name}) não encontrada neste build. Atualize NAMES em scripts/extract-gamedata.mjs.`);
      const found = [];
      for (const n of bundle.decls.keys()) {
        const t = tryEval(n);
        if (t.ok && shape(t.v)) found.push([n, t.v]);
      }
      if (found.length !== 1) throw new Error(`Não consegui relocalizar "${key}" (${found.length} candidatos). Atualize NAMES.`);
      report.push(`  ↪ ${key}: ${name} → ${found[0][0]}`);
      r = { ok: true, v: found[0][1] };
    }
    cache.set(key, r.v);
    return r.v;
  }
  /** Avalia `new Set([...])` estaticamente devolvendo o array. */
  function setArray(key) {
    const d = bundle.decls.get(NAMES[key]);
    const init = d?.init;
    if (!init || init.type !== 'NewExpression' || init.callee.name !== 'Set') throw new Error(`"${key}" não é new Set([...])`);
    return init.arguments.length ? ev.evalNode(init.arguments[0]) : [];
  }
  return { get, setArray, report, tryEval };
}

// ---------------------------------------------------------------------------
function buildItemDb(g) {
  const S = g.get('itemsBase'); // mutado no lugar, como o jogo faz
  const F0 = g.get('itemFx');
  const Ae = g.get('refineTrack');
  const $a = g.get('itemProc');
  const A0 = g.get('itemReq');
  const n0 = g.get('itemNamesPt');
  const be = g.get('iconAlias');
  const za = {};
  const _a = {};
  const H5 = {};
  const Ia = g.get('addRetier');
  for (const e in Ia.add) S[e] || (S[e] = Ia.add[e]);
  for (const e in Ia.retier) S[e] && (S[e].rarity = Ia.retier[e]);
  const Ie = g.get('extraItems');
  for (const e in Ie) if (!S[e]) { const { jobs, ...t } = Ie[e]; S[e] = t; }
  const H0 = g.get('extraItems2');
  for (const e in H0) if (!S[e]) { const { jobs, icon, desc, ...r } = H0[e]; S[e] = r; }
  const Ga = g.get('aliasRetier');
  for (const e in Ga.retier) S[e] && (S[e].rarity = Ga.retier[e]);
  for (const key of NAMES.miscItemMaps) {
    const r = g.tryEval(key);
    if (!r.ok || !isObj(r.v)) { console.warn(`  ! mapa de itens ${key} não é literal — ignorado`); continue; }
    for (const e in r.v) S[e] || (S[e] = r.v[e]);
  }
  if (!S.EP18_Demi_Freyja_Card_Selada && S.EP18_Demi_Freyja_Card)
    S.EP18_Demi_Freyja_Card_Selada = { ...S.EP18_Demi_Freyja_Card, aegis: 'EP18_Demi_Freyja_Card_Selada', name: 'Carta da Deusa Freya (Selada)' };
  if (!S.Thanatos_Card_Selada && S.Thanatos_Card)
    S.Thanatos_Card_Selada = { ...S.Thanatos_Card, aegis: 'Thanatos_Card_Selada', name: 'Carta Memória de Thanatos (Selada)', rarity: 'mythic' };
  for (const e in Ie) A0[e] || (A0[e] = { reqLv: Ie[e].reqLv ?? 0, jobs: Ie[e].jobs ?? null });
  for (const e in H0) A0[e] || (A0[e] = { reqLv: H0[e].reqLv ?? 0, jobs: H0[e].jobs });
  for (const e in H0) be[e] ?? (be[e] = H0[e].icon);
  for (const e in H0) n0[e] ?? (n0[e] = { name: H0[e].name, desc: H0[e].desc });
  // conserto de nomes PT (mesma regra do jogo)
  {
    const garbled = (n) => /[¡-¿×÷]/.test(n);
    const okName = (n) => n.length >= 2 && n.length <= 48 && !garbled(n) && !/[.:]$/.test(n);
    const count = {};
    for (const n in n0) count[n0[n].name] = (count[n0[n].name] || 0) + 1;
    for (const n in n0) {
      const r = n0[n];
      const first = (r.desc || '').split('\n')[0].trim();
      if (garbled(r.name)) r.name = okName(first) ? first : (S[n]?.name ?? r.name);
      else if (count[r.name] > 1 && first && first !== r.name && okName(first)) r.name = first;
    }
    const a5 = g.get('nameOverrides');
    for (const n in a5) {
      if (n.startsWith('_')) continue;
      if (a5[n]) n0[n] = { name: a5[n], desc: n0[n]?.desc ?? '' };
    }
  }
  const dn = g.get('specialItems');
  for (const a in dn) { if (S[a]) S[a] = { ...S[a], rarity: dn[a].rarity }; F0[a] = dn[a].eff; delete Ae[a]; }
  const F3s = /_(?:Cobica|Virtude)$/;
  const e5 = (e) => e.replace(/\+[1-9]$/, '').replace(/_Selada$/, '').replace(F3s, '');
  const M5 = g.get('customItems');
  {
    const twoHanded = new Set(['Bow', 'Katar', '2hSword', '2hAxe', '2hSpear', '2hStaff', 'Revolver', 'Rifle', 'Shotgun', 'Gatling', 'Grenade', 'Caneleira', 'Kunai', 'Huuma']);
    for (const t in M5.items) {
      const n = M5.items[t];
      const r = S[t] ?? S[e5(t)];
      let loc = r?.loc ?? null;
      if (!n.isCard && n.sub && (r?.type ?? 'Weapon') === 'Weapon') loc = twoHanded.has(n.sub) ? 'Both_Hand' : loc === 'Both_Hand' ? 'Right_Hand' : loc;
      S[t] = {
        ...(r ?? {}), aegis: t, id: r?.id ?? 0, name: n.name ?? r?.name ?? t,
        type: n.isCard ? 'Card' : (r?.type ?? 'Weapon'), subType: n.sub ?? r?.subType ?? null,
        atk: n.atk ?? r?.atk ?? 0, matk: n.matk ?? r?.matk ?? 0, def: n.def ?? r?.def ?? 0,
        slots: n.slots ?? r?.slots ?? 0, weaponLevel: n.weaponLevel ?? r?.weaponLevel ?? 0,
        rarity: n.rarity ?? r?.rarity ?? 'common', reqLv: n.reqLv ?? r?.reqLv ?? 0, loc,
      };
      if (n.name) n0[t] = { name: n.name, desc: n0[t]?.desc ?? n0[e5(t)]?.desc ?? '' };
      if (n.onlyClass || n.onlyLine) za[t] = { onlyClass: n.onlyClass, onlyLine: n.onlyLine };
      if (n.reqLv != null) A0[t] = { ...(A0[t] ?? { jobs: null }), reqLv: n.reqLv };
      if (M5.effects[t]) F0[t] = M5.effects[t];
      if (M5.fx[t]) $a[t] = { ...$a[t], ...M5.fx[t] };
      if (M5.refineFx[t]) Ae[t] = M5.refineFx[t];
      if (M5.effectsNin?.[t]) _a[t] = M5.effectsNin[t];
      if (M5.refineFxNin?.[t]) H5[t] = M5.refineFxNin[t];
    }
  }
  const cn = g.get('refineMarkItems');
  for (const a in cn) {
    if (a.startsWith('_')) continue;
    const t = {};
    for (const n in cn[a]) if (!n.startsWith('_') && n !== 'refineMarks') t[n] = cn[a][n];
    F0[a] = { ...(F0[a] ?? {}), ...t };
  }
  for (const a in cn) {
    if (a.startsWith('_')) continue;
    const marks = cn[a].refineMarks;
    if (!marks) continue;
    const track = Array.from({ length: 21 }, () => ({}));
    const put = (lv, key, sub, val) => {
      if (!val) return;
      const o = track[lv];
      if (sub) (o[key] ?? (o[key] = {}))[sub] = val;
      else o[key] = val;
    };
    for (const key in marks) {
      const m = marks[key];
      const pairs = Array.isArray(m) ? [[null, m]] : Object.entries(m);
      for (const [sub, [v5, v10, v15, v20]] of pairs) {
        for (let y = 5; y < 10; y++) put(y, key, sub, v5);
        for (let y = 10; y < 15; y++) put(y, key, sub, v10);
        for (let y = 15; y < 20; y++) put(y, key, sub, v15);
        put(20, key, sub, v20);
      }
    }
    Ae[a] = track;
  }
  // teto de penetração POR ITEM (em %, Sa=30). Não confundir com o teto de COMBATE scalars.pierceCap (Fe=0.7):
  // antes as duas entradas usavam a mesma chave e o 30 ia parar nos escalares.
  const Sa = g.get('itemPierceCap');
  const cap = (a) => {
    if (a?.defPierce > Sa) a.defPierce = Sa;
    if (a?.mdefPierce > Sa) a.mdefPierce = Sa;
  };
  for (const a in F0) cap(F0[a]);
  for (const a in Ae) for (const t of Ae[a] ?? []) cap(t);
  for (const e of g.get('reqLv1Items')) {
    if (S[e] && (S[e].reqLv ?? 0) > 1) S[e] = { ...S[e], reqLv: 1 };
    if (A0[e] && (A0[e].reqLv ?? 0) > 1) A0[e] = { ...A0[e], reqLv: 1 };
  }
  return { S, F0, Ae, $a, A0, n0, be, za, _a, H5, M5, Ie, e5 };
}

// Pool de itens que o simulador oficial oferece (função Gs do jogo).
function builderPool(g, db) {
  const { S, A0, n0, be, za, M5, Ie, e5 } = db;
  const T2 = new Set(g.get('iconList'));
  const x3s = g.get('iconAliasExtra');
  const q3s = g.get('iconAliasB').alias;
  const W3s = g.get('defaultCardIcon');
  const icon = (e) => {
    if (be[e]) return be[e];
    const t = e5(e);
    const n = T2.has(t) ? t : (x3s[t] ?? q3s[t]);
    if (n && T2.has(n)) return n;
    return S[t]?.type === 'Card' ? W3s : null;
  };
  const visibleJobs = new Set(g.setArray('builderVisibleJobs'));
  const visibleLocs = new Set(g.setArray('builderVisibleLocs'));
  const dn = g.get('specialItems');
  const hidden = g.get('hiddenItems');
  const alias = g.get('aliasRetier').alias ?? {};
  const isIe = (s) => !!Ie[s] && !M5.items[s];
  const excluded = (s) => {
    if (isIe(s)) return true;
    const jobs = A0[s]?.jobs;
    return !!(jobs && jobs.length && !jobs.some((j) => visibleJobs.has(j)));
  };
  const pool = {};
  for (const s of Object.keys(S)) {
    const l = S[s];
    if (!l.loc || l.type === 'Card' || l.type === 'Ammo' || !visibleLocs.has(l.loc)) continue;
    if (excluded(s) || dn[s] || (s !== '_doc' && hidden[s]) || alias[s] || /^IDTest/i.test(s)) continue;
    if (/\[not f?or sale\]/i.test(`${n0[s]?.name ?? ''} ${l.name ?? ''}`)) continue;
    if (!icon(s) && l.rarity !== 'legendary' && l.rarity !== 'mythic') continue;
    (pool[l.rarity] ??= []).push(s);
  }
  for (const r of ['legendary', 'mythic']) pool[r] = (pool[r] ?? []).filter((s) => /_(?:Cobica|Virtude)$/.test(s));
  void za;
  return { set: new Set(Object.values(pool).flat()), icon };
}

function itemName(db, e) {
  return db.n0[e]?.name ?? db.S[e]?.name ?? e.replace(/_/g, ' ');
}

const clean = (o) => {
  if (!isObj(o)) return o;
  const r = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && !(isObj(v) && v.__fn)) r[k] = v;
  return r;
};

// ---------------------------------------------------------------------------
function buildTargets(g) {
  const te = g.get('mobs');
  const fixHp = g.get('mobHpFix');
  for (const m of te) if (fixHp[m.id]) m.hp = fixHp[m.id];
  const byId = new Map(te.map((m) => [m.id, m]));
  const ee = g.get('maps');
  const raw = g.get('mapsRaw').maps;
  for (const [k, name] of Object.entries(g.get('mapNames'))) if (!k.startsWith('_') && ee[k]) ee[k].name = name;
  const stamp = (t, mobs) => {
    t.mobs = mobs;
    const lv = mobs.map((r) => r.level);
    t.minLv = Math.min(...lv);
    t.maxLv = Math.max(...lv);
  };
  for (const [k, a] of Object.entries(raw)) {
    const t = ee[k];
    if (!t) continue;
    stamp(t, a.mobs);
    t.band = a.band;
    t.mvpMap = a.mvp != null;
    if (a.mvp != null) t.mvpId = a.mvp;
  }
  for (const [k, v] of Object.entries(g.get('mvpOverrides'))) {
    const t = ee[k];
    if (!t) continue;
    if (v == null) { t.mvpMap = false; delete t.mvpId; } else { t.mvpMap = true; t.mvpId = v; }
  }
  const mini = (r, amount) => ({ id: r.id, name: r.name, level: r.level, amount });
  {
    const t = ee[g.get('starterMap')];
    if (t) {
      stamp(t, g.get('starterMobs').map((n) => (byId.get(n.id) ? mini(byId.get(n.id), n.amount) : null)).filter(Boolean));
      t.band = 0;
      t.mvpMap = false;
    }
  }
  for (const a of g.get('extraMapMobs')) {
    const t = ee[a.map];
    const n = byId.get(a.mob);
    if (!t || !n || t.mobs.some((s) => s.id === a.mob)) continue;
    stamp(t, [...t.mobs, mini(n, a.amount)]);
  }
  const ha = g.get('mobAtkMult');
  const elite = new RegExp(g.get('eliteRegex').__regex, g.get('eliteRegex').flags);
  const isElite = (m) => elite.test(m.name);
  const v1 = (m) => Math.round(m.atk * ha); // x0() = true no jogo atual
  const median = (l) => (l.length ? l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)] : 0);
  const bandStats = (band) => {
    const hp = [], atk = [];
    for (const k in raw) {
      if (raw[k].band !== band) continue;
      for (const p of raw[k].mobs) {
        const m = byId.get(p.id);
        if (!m || m.boss || m.mvp || isElite(m)) continue;
        hp.push(m.hp);
        atk.push(v1(m));
      }
    }
    return { hpMed: median(hp) || 1e3, atkMed: median(atk) || 50 };
  };
  const mapStats = (key) => {
    const all = (ee[key]?.mobs || []).map((p) => byId.get(p.id)).filter((p) => p && !p.boss && !p.mvp);
    const nonElite = all.filter((p) => !isElite(p));
    const r = nonElite.length ? nonElite : all;
    return {
      hpTop: all.length ? Math.max(...all.map((p) => p.hp)) : 0,
      dpsTop: all.length ? Math.max(...all.map((p) => v1(p) / ((p.aspd || 1e3) / 1e3))) : 0,
      lvTop: all.length ? Math.max(...all.map((p) => p.level)) : 0,
      defMed: median(r.map((p) => p.def)),
      mdefMed: median(r.map((p) => p.mdef)),
    };
  };
  const [M2o, P2o, E2o, L2o, G2o] = ['bossHpMult', 'bossAtkMult', 'bossMapHpMult', 'bossMapDpsMult', 'bossScale'].map((k) => g.get(k));
  const scaledBoss = (id, band, mapKey) => {
    const s = byId.get(id);
    if (!s) return null;
    const { hpMed, atkMed } = bandStats(band);
    let hp = Math.max(Math.round(hpMed * M2o), 5e3);
    let atk = Math.max(Math.round(atkMed * P2o), 30);
    let { def, mdef, level } = s;
    if (mapKey) {
      const f = mapStats(mapKey);
      hp = Math.max(hp, Math.round(f.hpTop * E2o));
      const v = f.dpsTop * L2o;
      if ((atk * ha) / ((s.aspd || 1e3) / 1e3) < v) atk = Math.round((v * ((s.aspd || 1e3) / 1e3)) / ha);
      def = Math.max(def, f.defMed);
      mdef = Math.max(mdef, f.mdefMed);
      level = Math.max(level, f.lvTop);
    }
    const d = G2o[band];
    if (d) { hp = Math.round(hp * d.hpMult); def = Math.max(def, d.def); mdef = Math.max(mdef, Math.round(d.def / 4)); }
    return { ...s, hp, atk, atk2: atk, def, mdef, level };
  };
  const slim = (m) => ({
    id: m.id, aegis: m.aegis, name: m.name, level: m.level, hp: m.hp, atk: m.atk, atk2: m.atk2 ?? m.atk,
    def: m.def, mdef: m.mdef, dex: m.dex, element: m.element, race: m.race, size: m.size,
    boss: !!m.boss, mvp: !!m.mvp, aspd: m.aspd,
  });
  const out = [];
  const poring = byId.get(1002);
  if (poring) out.push({ id: 'poring', nome: 'Poring (boneco de treino)', nivel: poring.level, chefe: false, tipo: 'boneco', mob: slim(poring) });
  const mvpMaps = Object.entries(ee)
    .filter(([, n]) => n.mvpMap && n.mvpId != null && n.band != null)
    .sort((a, b) => a[1].band - b[1].band || a[0].localeCompare(b[0]));
  const bosses = [];
  for (const [k, m] of mvpMaps) {
    const l = byId.get(m.mvpId);
    const c = l && scaledBoss(m.mvpId, m.band, k);
    if (c) bosses.push({ nome: l.name, band: m.band, mob: c });
  }
  bosses.sort((a, b) => a.band - b.band || a.mob.level - b.mob.level);
  for (const b of bosses) out.push({ id: 'mvp-' + b.mob.id, nome: `${b.nome} · chefe da faixa ${b.band}`, nivel: b.mob.level, chefe: true, tipo: 'chefe', mob: slim(b.mob) });
  for (const [k, m] of mvpMaps) {
    const l = m.mobs.map((mm) => ({ mm, md: byId.get(mm.id) })).filter((f) => f.md && !f.md.boss && !f.md.mvp);
    const c = l.filter((f) => !isElite(f.md));
    const h = [...(c.length ? c : l)].sort((f, v) => v.mm.amount - f.mm.amount || v.md.hp - f.md.hp)[0];
    if (h) out.push({ id: 'comum-' + k, nome: `${h.md.name} · comum de ${m.name} (faixa ${m.band})`, nivel: h.md.level, chefe: false, tipo: 'comum', mob: slim(h.md) });
  }
  const wb = g.get('worldBosses');
  for (const n of ['morocc', 'freyja']) {
    const i = wb[n];
    const l = i && byId.get(i.mobId);
    if (!l) continue;
    const c = { ...l, ...i.stats, atk2: i.stats.matk, name: i.nome };
    out.push({ id: 'wb-' + n, nome: `${c.name} · Chefe Mundial`, nivel: c.level, chefe: true, tipo: 'mundial', mob: slim(c) });
  }
  return out;
}

// ---------------------------------------------------------------------------
function buildSkills(bundle, ev, g) {
  // T4s = [...A.skills, ...B.skills, ...C.classes.flatMap(e=>e.skills), ...]
  const decl = bundle.decls.get(NAMES.skillSources);
  if (!decl || decl.init.type !== 'ArrayExpression') throw new Error('skillSources: forma inesperada, atualize NAMES.skillSources');
  const raw = [];
  for (const el of decl.init.elements) {
    if (el.type !== 'SpreadElement') throw new Error('skillSources: elemento não-spread');
    const a = el.argument;
    if (a.type === 'MemberExpression') raw.push(...ev.evalNode(a));
    else if (a.type === 'CallExpression' && a.callee.property?.name === 'flatMap' && a.arguments[0]?.body?.property?.name === 'skills') {
      raw.push(...ev.evalNode(a.callee.object).flatMap((c) => c.skills));
    } else throw new Error('skillSources: padrão de spread desconhecido');
  }
  const alias = g.get('baseClassAlias');
  const skills = raw.map((e) => {
    const s = { ...e };
    s.tier = e.tier ?? (s.requires && s.requires.length ? 2 : 1);
    s.base_class = alias[s.base_class] ?? s.base_class;
    if (s.slot === 'ENGINE') s.cooldown_s_engine = e.cooldown_s;
    delete s.note;
    return s;
  });
  // ícone de cada skill: mesma regra do jogo (pll) — id legado primeiro, depois o alias, depois o próprio id
  const iconList = new Set(g.get('skillIconList'));
  const legacy = g.get('legacySkillAlias');
  const selfIds = new Set(g.get('gunslingerSkills').skills.map((s) => s.skill_id));
  const iAlias = g.get('skillIconAlias');
  const iconFor = {};
  for (const sk of skills) {
    const id = sk.skill_id;
    const leg = legacy[id] ?? (selfIds.has(id) ? id : null);
    const pick = leg && iconList.has(leg) ? leg : iAlias[id] && iconList.has(iAlias[id]) ? iAlias[id] : iconList.has(id) ? id : null;
    if (pick) iconFor[id] = pick;
  }
  return {
    skills,
    iconFor,
    iconAlias: g.get('skillIconAlias'),
    iconList: g.get('skillIconList'),
    legacyAlias: g.get('legacySkillAlias'),
    selfAliasIds: g.get('gunslingerSkills').skills.map((s) => s.skill_id),
    autocastSkills: g.get('autocastSkills'),
    autocastExcluded: g.get('autocastExcluded').skills,
  };
}

// ---------------------------------------------------------------------------
async function main() {
  const manifest = await getBundles();
  const file = path.join(CACHE, manifest.gamedata);
  console.log(`• analisando ${manifest.gamedata} (estático, sem executar)…`);
  const bundle = parseBundle(fs.readFileSync(file, 'utf8'));
  const idioma = [...bundle.imports].filter(([, v]) => /idioma/.test(v.from) && (v.imported === 't' || v.imported === 'a')).map(([k]) => k);
  const ev = createEvaluator(bundle, { identityCalls: idioma });
  const g = makeGetter(bundle, ev);

  const db = buildItemDb(g);
  const pool = builderPool(g, db);
  const locToSlots = g.get('locToSlots');
  const cardSlotMap = g.get('cardSlotMap');
  const equip = {};
  for (const a of [...pool.set].sort()) {
    const s = db.S[a];
    const req = db.A0[a];
    equip[a] = clean({
      id: s.id, name: itemName(db, a), type: s.type, subType: s.subType ?? null,
      atk: s.atk || 0, matk: s.matk || 0, def: s.def || 0, slots: s.slots || 0,
      weaponLevel: s.weaponLevel || 0, reqLv: req?.reqLv ?? s.reqLv ?? 0, loc: s.loc,
      rarity: s.rarity ?? 'common', builderSlots: locToSlots[s.loc] ?? [], jobs: req?.jobs ?? null,
      onlyClass: db.za[a]?.onlyClass, onlyLine: db.za[a]?.onlyLine,
      fx: db.F0[a] ? clean(db.F0[a]) : undefined, fxNin: db._a[a], refine: db.Ae[a], refineNin: db.H5[a],
      proc: db.$a[a], icon: pool.icon(a) ?? undefined, element: s.element, view: req?.view ?? undefined,
      desc: db.n0[a]?.desc && !/[¡-¿×÷]/.test(db.n0[a].desc) ? db.n0[a].desc : undefined,
    });
  }
  const cards = {};
  for (const a of Object.keys(db.M5.items).sort()) {
    const m = db.M5.items[a];
    if (!m.isCard) continue;
    const s = db.S[a];
    if (!s) continue;
    cards[a] = clean({
      name: itemName(db, a), rarity: s.rarity ?? 'common', cardSlot: m.slot ? (cardSlotMap[m.slot] ?? null) : null,
      fx: db.F0[a] ? clean(db.F0[a]) : undefined, proc: db.$a[a], icon: pool.icon(a) ?? undefined,
    });
  }
  // efeitos de cartas "Selada" sem F0 próprio ficam como no jogo (sem efeito).
  const meta = { fonte: `${ORIGIN}/wiki/builder`, bundle: manifest.gamedata, extraidoEm: new Date().toISOString() };
  const write = (name, data) => {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, name), JSON.stringify({ _meta: meta, ...data }));
    console.log(`  ✓ ${name}  (${(fs.statSync(path.join(OUT, name)).size / 1024).toFixed(0)} KB)`);
  };

  console.log('• gravando public/data…');
  write('items.json', {
    equip, cards,
    nonStacking: g.get('nonStacking'), awakenMultOverride: g.get('awakenMultOverride'),
    mythicRefineFloor: g.get('mythicRefineFloor'), itemHealProcs: g.get('itemHealProcs'),
  });
  write('skills.json', buildSkills(bundle, ev, g));
  write('classes.json', {
    lines: g.get('lines'), baseStats: g.get('baseStats'), loadoutSlots: g.get('loadoutSlots'),
    jobCap: g.get('jobCap'), baseCap: g.get('baseCap'), secondJobMinBase: g.get('secondJobMinBase'),
    rebirthBonusPoints: g.get('rebirthBonusPoints'), lineSkillClass: g.get('lineSkillClass'),
    lineNamesPt: g.get('lineNamesPt'), hpTables: g.get('hpTables'), jobAlias: g.get('jobAlias'),
  });
  const scalars = {};
  for (const [k, n] of Object.entries(SCALARS)) if (n) scalars[k] = g.get(k);
  write('game.json', {
    scalars,
    combatCaps: g.get('combatCaps'), statDivisors: g.get('statDivisors'), elementTable: g.get('elementTable'),
    elementOrder: g.get('elementOrder'), allElements: g.get('allElements'), equipSlots: g.get('equipSlots'),
    awaken: {
      traits: g.get('awakenTraits'),
      traitsBySlot: Object.fromEntries(Object.entries(g.get('awakenTraitsBySlot')).map(([k, l]) => [k, l.map((t) => t.key)])),
      rarityMult: g.get('awakenRarityMult'), max: g.get('maxAwaken'), defaultMult: g.get('awakenDefaultMult'),
      traitScale: g.get('traitScale'), milestones: g.get('awakenMilestones'),
    },
    refine: { max: g.get('maxRefine'), safe: g.get('refineSafe'), chanceLow: g.get('refineChanceLow'), chanceHigh: g.get('refineChanceHigh'), coef: g.get('refineCoef') },
    archetype: { ref: g.get('archetypeRef'), max: g.get('archetypeMax'), statCoef: g.get('archetypeStatCoef'), minAttr: g.get('archetypeMinAttr'), minAttrBy: g.get('archetypeMinAttrBy'), letalCritDmg: g.get('letalCritDmg') },
    rotationPower: g.get('rotationPower'), tierWeight: g.get('tierWeight'), baseCritDmg: g.get('baseCritDmg'),
    partyMods: g.get('partyMods'), gemCaps: g.get('gemCaps'), castToCdr: g.get('castToCdr'), mobAtkMult: g.get('mobAtkMult'),
    mobSkills: g.get('mobSkills'), mobBuffs: g.get('mobBuffs'),
  });
  write('ascension.json', { nodes: g.get('ascension').map(clean) });
  const foods = g.get('foods');
  for (const k in foods) { const ic = pool.icon(k); if (ic) foods[k].icon = ic; }
  write('foods.json', { foods, maxFoods: g.get('maxFoods') });
  const hatViews = new Set(Object.keys(g.get('spriteHats')));
  const poolHatViews = [...new Set(Object.values(equip).filter((it) => it.loc?.startsWith('Head_') && it.view && hatViews.has(String(it.view))).map((it) => it.view))].sort((a, b) => a - b);
  const sjobs = g.get('spriteJobs').jobs;
  write('sprites.json', {
    bodies: Object.fromEntries(Object.entries(sjobs).map(([k, v]) => [k, { alt: !!v.alt }])),
    weapons: Object.keys(g.get('spriteWeapons')),
    hatViews: poolHatViews,
    transAlias: g.get('spriteTransAlias'), weaponType: g.get('spriteWeaponType'), mounts: g.get('spriteMounts'),
    jobAlias: g.get('spriteJobAlias'), hairMax: g.get('spriteHairMax'), hairDefault: g.get('spriteHairDefault'), hairColors: g.get('spriteHairColors'),
  });
  write('companions.json', {
    homunculi: g.get('homunculi'), roles: g.get('homunRoles'), roleDefault: g.get('homunRoleDefault'),
    petVitals: g.get('petVitals'), petVitalsDefault: g.get('petVitalsDefault'), turrets: g.get('turrets'), elementals: g.get('elementals'),
  });
  write('targets.json', { targets: buildTargets(g) });

  if (g.report.length) console.log('• tabelas relocalizadas (atualize NAMES):\n' + g.report.join('\n'));
  console.log(`• ${Object.keys(equip).length} equipamentos, ${Object.keys(cards).length} cartas.`);
  const gameChunk = manifest.game ?? fs.readdirSync(CACHE).find((x) => /^Game-[w-]+.js$/.test(x));
  const gems = writeGems({ gamedataFile: file, gameChunkFile: gameChunk ? path.join(CACHE, gameChunk) : null, outDir: OUT, meta });
  console.log(`• gemas: ${gems.status.length} status, ${Object.keys(gems.itens).length} gemas (public/data/gems.json)`);
  const eg = await writeEndgame({ sprites: args.has('--icons') });
  console.log(`• endgame: ${eg.chefesMundiais.length} chefes mundiais, ${eg.chefesGuilda.length} de guilda (public/data/endgame.json)`);
  const ac = writeAutocastNames();
  console.log(`• autoconjurações: ${ac.named} de ${ac.total} com nome (public/data/autocast.json)`);
  const ver = writeDataVersion();
  console.log(`• versão dos dados: ${ver.dados.id} (public/data/version.json)`);

  if (args.has('--icons')) {
    await downloadIcons(equip, cards);
    const gi = await downloadGemIcons({ origin: ORIGIN, data: gems, destDir: path.join(ROOT, 'public', 'assets', 'gems'), download });
    console.log(`  ✓ ${gi.ok} ícones de gemas em public/assets/gems${gi.falhas.length ? ' · faltando: ' + gi.falhas.join(', ') : ''}`);
  }
  if (args.has('--sprites')) await downloadSprites();
}

async function downloadIcons(equip, cards) {
  console.log('• baixando ícones (use apenas com permissão dos desenvolvedores)…');
  const skills = JSON.parse(fs.readFileSync(path.join(OUT, 'skills.json'), 'utf8'));
  const jobs = [];
  for (const [a, it] of Object.entries(equip)) if (it.icon) jobs.push([`/item-icons/${encodeURIComponent(it.icon)}.png`, `items/${it.icon}.png`]);
  for (const [a, c] of Object.entries(cards)) if (c.icon) jobs.push([`/item-icons/${encodeURIComponent(c.icon)}.png`, `cards/${c.icon}.png`]);
  for (const id of new Set(Object.values(skills.iconFor))) jobs.push([`/skill-icons/${encodeURIComponent(id)}.png`, `skills/${id}.png`]);
  const foods = JSON.parse(fs.readFileSync(path.join(OUT, 'foods.json'), 'utf8')).foods;
  for (const fd of Object.values(foods)) if (fd.icon) jobs.push([`/item-icons/${encodeURIComponent(fd.icon)}.png`, `items/${fd.icon}.png`]);
  // ícones de interface em pixel art do próprio jogo (/icons/ui/<nome>.png no domínio principal)
  for (const n of UI_ICONS) jobs.push([`/icons/ui/${n}.png`, `ui/${n}.png`]);
  let ok = 0;
  const seen = new Set();
  for (const [url, rel] of jobs) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    const dest = path.join(ROOT, 'public', 'assets', rel);
    if (fs.existsSync(dest)) { ok++; continue; }
    try { await download(ORIGIN + url, dest); ok++; } catch (e) { console.warn('  ! ' + url + ': ' + e.message); }
  }
  const listDir = (d) => { try { return fs.readdirSync(path.join(ROOT, 'public', 'assets', d)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)); } catch { return []; } };
  fs.writeFileSync(path.join(ROOT, 'public', 'assets', 'manifest.json'), JSON.stringify({ items: listDir('items'), cards: listDir('cards'), skills: listDir('skills'), ui: listDir('ui') }));
  console.log(`  ✓ ${ok} ícones em public/assets (manifest.json atualizado)`);
}

// Nomes usados pelo componente de ícones do jogo (fi) e pelo mapa emoji→ícone.
const UI_ICONS = ['alerta', 'alfinete', 'alquimia', 'alvo', 'ampulheta', 'ancora', 'arvore', 'atordoado', 'balde', 'bandeira', 'bandeira-chegada', 'bilhete', 'bloqueado', 'bolsa-de-zeny', 'borracha', 'brilho', 'bussola', 'cadeado', 'cadeado-aberto', 'caixa', 'carta', 'carta-correio', 'castelo', 'caveira', 'cofre', 'cometa', 'comida', 'coracao', 'coroa', 'cronometro', 'dado', 'demonio', 'dragao', 'emote', 'engrenagem', 'erva', 'escudo', 'espadas-cruzadas', 'estrela', 'explosao', 'festa', 'fichario', 'fogo', 'gelo', 'grafico-alta', 'grifo', 'grupo', 'interrogacao', 'lampada', 'legendary', 'livro', 'loja', 'loteria', 'lua', 'lupa', 'mado', 'mao', 'mapa-pin', 'maquina-de-premios', 'martelo', 'martelo-e-picareta', 'medalha', 'medalha-bronze', 'medalha-ouro', 'medalha-prata', 'megafone', 'moer', 'moldura', 'monstro', 'muralha', 'nota', 'nuvem', 'orbe', 'parar', 'pausa', 'pergaminho', 'picareta', 'pocao', 'presente', 'quantidade', 'raio', 'refugio', 'relicario', 'repasse', 'selo', 'sofa', 'sol', 'subida', 'teia', 'torre', 'trevo', 'trofeu', 'vassoura', 'vela', 'voto'];

/** Sprites do personagem (PNG + JSON de quadros), do CDN de arquivos do jogo. Só baixa o que falta. */
async function downloadSprites() {
  console.log('• baixando sprites do personagem (use apenas com permissão dos desenvolvedores)…');
  const sp = JSON.parse(fs.readFileSync(path.join(OUT, 'sprites.json'), 'utf8'));
  const jobs = [];
  for (const b of Object.keys(sp.bodies)) jobs.push(['job', b]);
  for (const g of ['m', 'f']) {
    for (let h = 1; h <= sp.hairMax; h++) jobs.push(['job', `head_${h}_${g}_c0`]);
    for (const h of [1, 2, 3, 4, 5, 6]) for (let c = 1; c < sp.hairColors; c++) jobs.push(['job', `head_${h}_${g}_c${c}`]);
    for (const v of sp.hatViews) jobs.push(['acc', `${v}_${g}`]);
  }
  for (const w of sp.weapons) jobs.push(['weapon', w]);
  let done = 0, fail = 0;
  const queue = [...jobs];
  const worker = async () => {
    while (queue.length) {
      const [dir, name] = queue.shift();
      done++;
      for (const ext of ['json', 'png']) {
        const dest = path.join(ROOT, 'public', 'assets', 'sprites', dir, `${name}.${ext}`);
        if (fs.existsSync(dest)) continue;
        try { await download(`${ASSET_CDN}/sprites/${dir}/${name}.${ext}`, dest); } catch { fail++; break; }
      }
      if (done % 100 === 0) console.log(`  … ${done}/${jobs.length}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const list = (d) => {
    try {
      const dir = path.join(ROOT, 'public', 'assets', 'sprites', d);
      return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((n) => fs.existsSync(path.join(dir, n + '.png')));
    } catch { return []; }
  };
  fs.writeFileSync(path.join(ROOT, 'public', 'assets', 'sprites', 'manifest.json'), JSON.stringify({ job: list('job'), acc: list('acc'), weapon: list('weapon') }));
  console.log(`  ✓ sprites: ${jobs.length - fail} ok, ${fail} indisponíveis (manifest em public/assets/sprites)`);
}

main().catch((e) => {
  console.error('✗ ' + e.message);
  process.exit(1);
});
