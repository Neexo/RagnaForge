// Importação/exportação de builds.
//
// Link: mesmo formato do simulador oficial (#z= deflate-raw + base64url, v3;
// também lê #p= v2 e #a=/#b= v1). Um link do RagnaForge abre no simulador
// oficial e vice-versa. Campos extras do RagnaForge (lv, alvo, gm = gemas) são
// ignorados pelo oficial (o simulador oficial não tem gemas).
import { gd, equipItem, cardItem } from '../engine/data';
import { canEquip, cardFits, classList, createHero, findClass, kindOfSkill, limitFoods, pruneSkillLevels, traitOptions } from '../engine/rules';
import { emptyBuild, type BuildState, type BuildPiece } from '../engine/build';
import type { EquipSlot, Gem, Stats } from '../types/game';
import { gemProblems, gemSockets, gemTypeOfItem } from '../engine/gems';

const STATS: (keyof Stats)[] = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
const SLOTS: EquipSlot[] = ['headTop', 'headMid', 'headLow', 'rightHand', 'leftHand', 'armor', 'garment', 'shoes', 'acc1', 'acc2'];

/** uo: build → objeto compacto (formato v1 do oficial). */
export function packBuild(a: BuildState): Record<string, unknown> {
  const e: Record<string, unknown> = { v: 1, c: a.chave, g: a.gender };
  if (a.stats) e.s = STATS.map((h) => a.stats![h]);
  const o = Object.entries(a.eq).filter(([, p]) => p);
  if (o.length)
    e.e = o.map(([h, f]) => {
      const v: unknown[] = [h, f!.aegis, f!.refino, f!.estrelas, f!.cards.filter(Boolean)];
      const ms = gd().game.awaken.milestones;
      const g = Array.from({ length: ms.length }, (_, N) => f!.marcos?.[N] ?? '');
      if (g.some(Boolean)) v.push(g);
      return v;
    });
  const r = Object.entries(a.skillLv).filter(([, h]) => h > 0);
  if (r.length) e.k = r;
  const lk = a.look;
  if (lk && (lk.hair !== 2 || lk.hairColor !== 0 || lk.mounted)) e.l = [lk.hair, lk.hairColor, lk.mounted ? 1 : 0, 0];
  if (a.arq) e.a = a.arq;
  if (a.ramo && a.ramo !== 'TAI') e.r = a.ramo;
  const i = Object.entries(a.asc ?? {}).filter(([, h]) => h > 0);
  if (i.length) e.x = i;
  const l = a.lo ?? {};
  if (l.cores || l.supports || l.passives) {
    const oo: Record<string, string[]> = {};
    if (l.cores) oo.c = l.cores;
    if (l.supports) oo.s = l.supports;
    if (l.passives) oo.p = l.passives;
    e.o = oo;
  }
  if (a.com?.length) e.f = a.com;
  const c = a.cia ?? {};
  if (c.homun || c.elem || c.turret) {
    const y: Record<string, unknown> = {};
    if (c.homun) y.h = [c.homun.species, c.homun.lv];
    if (c.elem) y.e = c.elem;
    if (c.turret) y.t = c.turret;
    e.y = y;
  }
  if (a.lv != null) e.lv = a.lv;
  if (a.alvo) e.alvo = a.alvo;
  if (a.pet) e.pt = a.pet; // pet (extensão do RagnaForge)
  // gemas (extensão do RagnaForge): { slot: [[raridade, [[status, valor], …]], …] }
  const gm: Record<string, [string, [string, number][]][]> = {};
  for (const [h, f] of o) if (f!.gemas?.length) gm[h] = f!.gemas.map((g) => [g.r, g.l.map((l) => [l.s, l.v] as [string, number])]);
  if (Object.keys(gm).length) e.gm = gm;
  return e;
}

/** a build tem gemas? (o simulador oficial não tem gemas: o link abre lá sem elas) */
export const hasGems = (b: BuildState) => Object.values(b.eq).some((p) => p?.gemas?.length);

export interface UnpackReport {
  build: BuildState;
  perdidos: string[];
  vetados: { nome: string; motivo: string }[];
  aparadas: string[];
  desencaixadas: { nome: string; motivo: string }[];
}

const clampInt = (v: unknown, lo: number, hi: number, d: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || d)));
const itemName = (a: string) => equipItem(a)?.name ?? cardItem(a)?.name ?? a;

/** He: valida e reconstrói uma build vinda de link/JSON (mesmas regras do oficial). */
export function unpackBuild(a: any): UnpackReport | null {
  if (!a || a.v !== 1 || typeof a.c !== 'string') return null;
  const gender: 'm' | 'f' = a.g === 'f' ? 'f' : 'm';
  if (!findClass(a.c, gender)) return null;
  const perdidos: string[] = [];
  const vetados: { nome: string; motivo: string }[] = [];
  const desencaixadas: { nome: string; motivo: string }[] = [];
  const n = emptyBuild(a.c, gender);
  if (typeof a.lv === 'number') n.lv = Math.round(a.lv);
  if (typeof a.alvo === 'string' && gd().targets.targets.some((t) => t.id === a.alvo)) n.alvo = a.alvo;
  // pet: só os que existem nos dados atuais (um pet removido do jogo vira aviso, nunca outro pet)
  const petPerdido = typeof a.pt === 'string' && !gd().companions.pets?.[a.pt] ? a.pt : null;
  if (typeof a.pt === 'string' && gd().companions.pets?.[a.pt]) n.pet = a.pt;
  const entry = classList(gender).find((v) => v.chave === n.chave)!;
  const hero = createHero(entry, gender, n.lv);
  if (Array.isArray(a.s) && a.s.length === STATS.length) {
    const cap = gd().game.scalars.statCap;
    const v = {} as Stats;
    STATS.forEach((g, d) => (v[g] = clampInt(a.s[d], 1, cap, 1)));
    n.stats = v;
  }
  for (const v of Array.isArray(a.e) ? a.e : []) {
    const [g, d, N, C, b, A] = v as [EquipSlot, string, number, number, string[], string[]];
    if (!SLOTS.includes(g)) continue;
    if (!equipItem(d)) {
      perdidos.push(String(d));
      continue;
    }
    const ok = canEquip(hero, d);
    if (!ok.ok) {
      vetados.push({ nome: itemName(d), motivo: ok.reason ?? 'esta classe não pode usar' });
      continue;
    }
    const cards = (Array.isArray(b) ? b : []).filter((p) => {
      if (!p) return false;
      if (!cardItem(p)) {
        perdidos.push(p);
        return false;
      }
      if (!cardFits(p, d)) {
        desencaixadas.push({ nome: itemName(p), motivo: `não entra em ${itemName(d)}` });
        return false;
      }
      return true;
    });
    const opts = new Set(traitOptions(d));
    const ms = gd().game.awaken.milestones;
    const marcos = Array.isArray(A) ? A.slice(0, ms.length).map((p) => (typeof p === 'string' && opts.has(p) ? p : '')) : [];
    const piece: BuildPiece = {
      aegis: d,
      refino: clampInt(N, 0, gd().game.refine.max, 0),
      estrelas: clampInt(C, 0, gd().game.awaken.max, 0),
      cards,
      ...(marcos.some(Boolean) ? { marcos } : {}),
    };
    // gemas: só as que valem no jogo (posição da peça, casas, raridade, linhas e faixas)
    const gemRaw = a.gm && typeof a.gm === 'object' ? (a.gm as Record<string, unknown>)[g] : undefined;
    if (Array.isArray(gemRaw) && gemRaw.length) {
      const t = gemTypeOfItem(d);
      const n0 = gemSockets(d);
      const ok: Gem[] = [];
      gemRaw.forEach((x, k) => {
        const r = Array.isArray(x) ? x[0] : undefined;
        const lines = Array.isArray(x) && Array.isArray(x[1]) ? (x[1] as unknown[]).filter((l): l is [string, number] => Array.isArray(l) && typeof l[0] === 'string' && typeof l[1] === 'number').map(([sx, vx]) => ({ s: sx, v: vx })) : [];
        const gem = { r, l: lines } as Gem;
        const why = !t || !n0 ? 'a peça não tem casa de gema' : ok.length >= n0 ? `a peça tem só ${n0} casa(s)` : gemProblems(gem, t, ok).map((p) => p.msg).join('; ');
        if (why) desencaixadas.push({ nome: `gema ${k + 1} de ${itemName(d)}`, motivo: why });
        else ok.push(gem);
      });
      if (ok.length) piece.gemas = ok;
    }
    n.eq[g] = piece;
  }
  for (const [v, g] of Array.isArray(a.k) ? a.k : []) if (typeof v === 'string' && g > 0) n.skillLv[v] = clampInt(g, 0, 20, 0);
  let aparadas: string[] = [];
  if (Object.keys(n.skillLv).length) {
    const ramo = entry.line === 'Ninja' ? (a.r === 'NIN' ? 'NIN' : 'TAI') : undefined;
    const g = pruneSkillLevels(hero, n.skillLv, ramo);
    n.skillLv = g.levels;
    aparadas = g.cut;
  }
  n.com = limitFoods(Array.isArray(a.f) ? a.f : []);
  const u = a.y && typeof a.y === 'object' ? a.y : {};
  const comp = gd().companions;
  const sc = gd().game.scalars;
  if (Array.isArray(u.h) && typeof u.h[0] === 'string' && gd().homunById[u.h[0]])
    n.cia.homun = { species: u.h[0], lv: clampInt(u.h[1], sc.homunMinLv, sc.homunMaxLv, sc.homunMinLv) };
  if (typeof u.e === 'string' && comp.elementals.some((l) => l.el === u.e)) n.cia.elem = u.e;
  if (typeof u.t === 'string' && comp.turrets.some((l) => l.tipo === u.t)) n.cia.turret = u.t;
  if (Array.isArray(a.l) && a.l.length === 4) {
    const sp = gd().sprites;
    n.look = { hair: clampInt(a.l[0], 1, sp.hairMax, 2), hairColor: clampInt(a.l[1], 0, sp.hairColors - 1, 0), ...(a.l[2] ? { mounted: true } : {}) };
  }
  if (typeof a.a === 'string' && a.a) n.arq = a.a;
  if (a.r === 'TAI' || a.r === 'NIN') n.ramo = a.r;
  if (a.o && typeof a.o === 'object') {
    const max = gd().classes.loadoutSlots[entry.fase];
    const pick = (list: unknown, slot: 'core' | 'support' | 'passive', m: number) => {
      if (!Array.isArray(list)) return undefined;
      const seen = new Set<string>();
      return list.filter((x): x is string => typeof x === 'string' && !seen.has(x) && (seen.add(x), (n.skillLv[x] ?? 0) > 0 && kindOfSkill(x) === slot)).slice(0, m);
    };
    const d = pick(a.o.c, 'core', max.core);
    const N = pick(a.o.s, 'support', max.support);
    const C = pick(a.o.p, 'passive', max.passive);
    if (d) n.lo.cores = d;
    if (N) n.lo.supports = N;
    if (C) n.lo.passives = C;
  }
  for (const [v, g] of Array.isArray(a.x) ? a.x : []) {
    const d = typeof v === 'string' ? gd().ascension.nodes.find((x) => x.id === v) : undefined;
    if (!d || d.kind !== 'combat') continue;
    const N = clampInt(g, 0, d.max, 0);
    if (N > 0) n.asc[v] = N;
  }
  if (petPerdido) perdidos.push(`pet ${petPerdido}`);
  return { build: n, perdidos: [...new Set(perdidos)], vetados, aparadas, desencaixadas };
}

// ---------------------------------------------------------------------------
const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (let o = 0; o < bytes.length; o += 8192) s += String.fromCharCode(...bytes.subarray(o, o + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (a: string) => {
  const e = a.replace(/-/g, '+').replace(/_/g, '/');
  const o = atob(e + '='.repeat((4 - (e.length % 4)) % 4));
  const r = new Uint8Array(o.length);
  for (let i = 0; i < o.length; i++) r[i] = o.charCodeAt(i);
  return r;
};
const textB64 = (s: string) => b64url(new TextEncoder().encode(s));
const textFromB64 = (s: string) => new TextDecoder().decode(fromB64url(s));

async function streamBytes(stream: TransformStream<Uint8Array, Uint8Array>, input: Uint8Array): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  const [out] = await Promise.all([new Response(stream.readable).arrayBuffer(), w.write(input).then(() => w.close())]);
  return new Uint8Array(out);
}

/** Xo: hash compartilhável (#z=, igual ao oficial). Várias builds = a "mesa" do oficial (party). */
export async function encodeHashMany(bs: BuildState[], grupo = 1): Promise<string> {
  // g = tamanho do grupo no simulador oficial (1 = sozinho; party: modo GRUPO com todos os heróis, até 4)
  const payload = { b: bs.map(packBuild), g: Math.max(1, Math.min(4, grupo)), c: null };
  if (typeof CompressionStream !== 'function') return '#p=' + textB64(JSON.stringify({ v: 2, b: payload.b.map((o) => textB64(JSON.stringify(o))), g: 1, c: null }));
  const z = await streamBytes(new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>, new TextEncoder().encode(JSON.stringify({ v: 3, ...payload })));
  return '#z=' + b64url(z);
}
export const encodeHash = (b: BuildState) => encodeHashMany([b]);

/** an: extrai o hash de um link colado. */
export function hashFromText(text: string): string | null {
  const e = text.trim();
  if (!e) return null;
  const o = e.indexOf('#');
  const r = o >= 0 ? e.slice(o) : /^[abpz]=/.test(e) ? '#' + e : null;
  return r && r.length > 3 ? r : null;
}

/** Zo: lê um hash (#z=, #p=, #a=/#b=). Devolve todas as builds da "mesa". */
export async function decodeHashAll(hash: string): Promise<UnpackReport[]> {
  const e = new URLSearchParams(hash.replace(/^#/, ''));
  const z = e.get('z');
  const all = (list: unknown[]) => list.slice(0, 8).map((x) => unpackBuild(x)).filter((x): x is UnpackReport => !!x);
  try {
    if (z) {
      if (typeof DecompressionStream !== 'function') return [];
      const txt = new TextDecoder().decode(await streamBytes(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>, fromB64url(z)));
      if (txt.length > 1 << 20) return [];
      const h = JSON.parse(txt);
      return h?.v === 3 && Array.isArray(h.b) ? all(h.b) : [];
    }
    const p = e.get('p');
    if (p) {
      const h = JSON.parse(textFromB64(p));
      return h?.v === 2 && Array.isArray(h.b) ? all(h.b.map((x: string) => JSON.parse(textFromB64(x)))) : [];
    }
    const one = e.get('a') ?? e.get('b');
    return one ? all([JSON.parse(textFromB64(one))]) : [];
  } catch {
    return [];
  }
}
/** Primeira build da "mesa". */
export async function decodeHash(hash: string): Promise<UnpackReport | null> {
  return (await decodeHashAll(hash))[0] ?? null;
}

// ---------------------------------------------------------------------------
// JSON e LocalStorage
// ---------------------------------------------------------------------------
export function exportJson(b: BuildState, nome?: string): string {
  return JSON.stringify({ ragnaforge: 1, nome: nome ?? undefined, build: packBuild(b) }, null, 2);
}

export function importJson(text: string): UnpackReport | null {
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  return unpackBuild(j?.build ?? j);
}

const KEY = 'ragnaforge.builds.v1';
export interface SavedBuild {
  nome: string;
  salvoEm: string;
  build: Record<string, unknown>;
  /** identificador dos dados do RagnaIdle quando a build foi salva (builds antigas não têm) */
  dados?: string;
}

export function listSaved(): SavedBuild[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveBuild(nome: string, b: BuildState, dados?: string): SavedBuild[] {
  const list = listSaved().filter((s) => s.nome !== nome);
  list.unshift({ nome, salvoEm: new Date().toISOString(), build: packBuild(b), ...(dados ? { dados } : {}) });
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* armazenamento indisponível */
  }
  return list;
}

export function deleteSaved(nome: string): SavedBuild[] {
  const list = listSaved().filter((s) => s.nome !== nome);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}

// ---------------------------------------------------------------------------
// Party: JSON, link (a "mesa" do oficial com várias builds) e LocalStorage
// ---------------------------------------------------------------------------
export type PartyRole = 'dps' | 'suporte' | 'cura' | 'tanque' | 'hibrido';
/** A party sempre busca DPS (parties antigas com outro objetivo abrem como DPS). */
export type PartyObjective = 'dps';
/** Extensão do RagnaForge: como a party foi gerada pelo Gerador Inteligente (o link oficial não leva isso). */
export interface PartyAutoMeta {
  objetivo: 'dpsPrincipal' | 'dpsParty' | 'torre' | 'worldBoss' | 'guildBoss';
  chefe?: string;
  foco?: 'principal' | 'party';
  alvo?: string;
  minAgi?: number;
  tamanho: number;
  profundidade: 'rapido' | 'completo';
  limites?: { eqMax: string; cardMax: string; gemMax?: string; maxRefine: number; maxAwaken: number };
  /** composição escolhida: 0 = melhor encontrada, 1..3 = alternativas */
  escolha?: number;
  geradoEm?: string;
}
const AUTO_GOALS = new Set(['dpsPrincipal', 'dpsParty', 'torre', 'worldBoss', 'guildBoss']);
/** valida os metadados da geração automática; o que não reconhece vira aviso (nunca some em silêncio) */
export function readAutoMeta(a: any, avisos: string[]): PartyAutoMeta | undefined {
  if (a == null) return undefined;
  if (typeof a !== 'object' || !AUTO_GOALS.has(a.objetivo)) {
    avisos.push(`A configuração do Gerador Inteligente no arquivo não foi reconhecida (objetivo "${String(a?.objetivo ?? '?')}"): a party abriu sem ela.`);
    return undefined;
  }
  const m: PartyAutoMeta = {
    objetivo: a.objetivo,
    tamanho: Number.isInteger(a.tamanho) && a.tamanho >= 1 && a.tamanho <= 4 ? a.tamanho : 4,
    profundidade: a.profundidade === 'completo' ? 'completo' : 'rapido',
  };
  if (typeof a.chefe === 'string') m.chefe = a.chefe;
  if (a.foco === 'principal' || a.foco === 'party') m.foco = a.foco;
  if (typeof a.alvo === 'string') m.alvo = a.alvo;
  if (Number.isFinite(a.minAgi)) m.minAgi = a.minAgi;
  if (a.limites && typeof a.limites === 'object') m.limites = a.limites;
  if (Number.isInteger(a.escolha)) m.escolha = a.escolha;
  if (typeof a.geradoEm === 'string') m.geradoEm = a.geradoEm;
  return m;
}
export interface PartySet {
  objective: PartyObjective;
  members: { role: PartyRole; build: BuildState }[];
  /** DPS principal escolhido (índice); ausente = automático (o de maior DPS) */
  main?: number;
  /** gerada pelo Gerador Inteligente de Composições (extensão; o link oficial não leva) */
  auto?: PartyAutoMeta;
  /** avisos da importação (não gravados): heróis a mais, classes repetidas */
  avisos?: string[];
}
/** problemas de uma party contra as regras do RagnaIdle (até 4 heróis, sem repetir classe) */
export function partyRuleProblems(p: PartySet): string[] {
  const out: string[] = [];
  const seen = new Map<string, number>();
  for (const m of p.members) seen.set(m.build.chave, (seen.get(m.build.chave) ?? 0) + 1);
  const rep = [...seen].filter(([, n]) => n > 1).map(([c]) => classList(p.members[0]?.build.gender ?? 'm').find((x) => x.chave === c)?.nome ?? c);
  if (rep.length) out.push(`Classe repetida: ${rep.join(', ')}. O RagnaIdle não deixa repetir classe na party.`);
  if (p.members.length > 4) out.push(`${p.members.length} heróis: a party vai até 4.`);
  return out;
}
const ROLES_OK = new Set(['dps', 'suporte', 'cura', 'tanque', 'hibrido']);

export function exportPartyJson(p: PartySet, nome?: string): string {
  return JSON.stringify({ ragnaforge: 1, nome: nome ?? undefined, party: { objetivo: p.objective, ...(p.main != null ? { principal: p.main } : {}), ...(p.auto ? { automatica: p.auto } : {}), membros: p.members.map((m) => ({ funcao: m.role, build: packBuild(m.build) })) } }, null, 2);
}

function partyFromJson(j: any): PartySet | null {
  const p = j?.party;
  if (!p || !Array.isArray(p.membros) || !p.membros.length) return null;
  const avisos: string[] = [];
  if (p.membros.length > 4) avisos.push(`O arquivo tem ${p.membros.length} heróis; a party vai até 4, então só os 4 primeiros foram abertos.`);
  const members = p.membros.slice(0, 4).map((m: any) => {
    const r = unpackBuild(m?.build);
    return r ? { role: (ROLES_OK.has(m?.funcao) ? m.funcao : 'dps') as PartyRole, build: r.build } : null;
  }).filter(Boolean) as PartySet['members'];
  if (!members.length) return null;
  const main = Number.isInteger(p.principal) && p.principal >= 0 && p.principal < members.length ? p.principal : undefined;
  const auto = readAutoMeta(p.automatica, avisos);
  return { objective: 'dps', members, ...(main != null ? { main } : {}), ...(auto ? { auto } : {}), ...(avisos.length ? { avisos } : {}) };
}

/** Lê uma party de JSON exportado ou de um link com várias builds (funções viram DPS). */
export async function importPartyText(text: string): Promise<PartySet | null> {
  const s = text.trim();
  if (!s) return null;
  if (s.startsWith('{')) {
    try {
      return partyFromJson(JSON.parse(s));
    } catch {
      return null;
    }
  }
  const hash = hashFromText(s);
  if (!hash) return null;
  const all = await decodeHashAll(hash);
  if (!all.length) return null;
  const avisos = all.length > 4 ? [`O link tem ${all.length} builds; a party vai até 4, então só as 4 primeiras foram abertas.`] : [];
  return { objective: 'dps', members: all.slice(0, 4).map((r) => ({ role: 'dps' as PartyRole, build: r.build })), ...(avisos.length ? { avisos } : {}) };
}

export const encodePartyHash = (p: PartySet) => encodeHashMany(p.members.map((m) => m.build), p.members.length);

const PKEY = 'ragnaforge.parties.v1';
export interface SavedParty { nome: string; salvoEm: string; json: string }
export function listSavedParties(): SavedParty[] {
  try {
    const raw = localStorage.getItem(PKEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export function saveParty(nome: string, p: PartySet): SavedParty[] {
  const list = listSavedParties().filter((s) => s.nome !== nome);
  list.unshift({ nome, salvoEm: new Date().toISOString(), json: exportPartyJson(p, nome) });
  try {
    localStorage.setItem(PKEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    /* armazenamento indisponível */
  }
  return list;
}
export function deleteSavedParty(nome: string): SavedParty[] {
  const list = listSavedParties().filter((s) => s.nome !== nome);
  try {
    localStorage.setItem(PKEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}
