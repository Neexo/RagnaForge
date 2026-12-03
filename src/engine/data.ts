// Carregamento dos dados do jogo e índices derivados.
// O motor usa um único "GameData" ativo (setGameData). Na aplicação ele vem de
// fetch em public/data; nos testes, da leitura dos mesmos arquivos em disco.
import type {
  Bonus, CardItem, EquipItem, Homunculus, ItemProc, RawData, Skill, Target,
} from '../types/game';

export interface GameData extends RawData {
  skillById: Record<string, Skill>;
  skillsByBaseClass: Record<string, Skill[]>;
  /** Skill CORE padrão de cada classe-base (c5 no jogo). */
  defaultCore: Record<string, string>;
  /** Tabelas cumulativas de comida do homúnculo (Y5 no jogo). */
  homunFood: Record<string, Record<string, number[]>>;
  homunById: Record<string, Homunculus>;
  skillIconSet: Set<string>;
  selfAliasSet: Set<string>;
  autocastExcludedSet: Set<string>;
  /** identificador dos dados (hash do conteúdo, public/data/version.json), quando carregado pelo app */
  dataId?: string;
  /** public/data/version.json como veio do servidor (versão, origem, última atualização) */
  version?: DataVersionInfo;
}

export interface DataVersionInfo {
  ragnaforge?: string;
  dados: { fonte: string | null; bundle: string | null; extraidoEm: string | null; id: string };
  geradoEm?: string;
  /** última sincronização automática que ALTEROU os dados (ausente = nenhuma ainda) */
  sincronizacao?: { atualizadoEm: string; origem?: string; frequencia?: string; resumo?: string[] };
}

let G: GameData | null = null;
/** geração dos dados ativos: muda a cada setGameData (versão nova dos dados = caches antigos inválidos) */
let generation = 0;
const resetters: (() => void)[] = [];
export const dataGeneration = () => generation;
/**
 * Registra a limpeza de um cache de avaliação/otimização. Todo cache que guarda resultado calculado com os
 * dados do jogo se registra aqui: trocar os dados (setGameData) limpa todos de uma vez.
 */
export function onDataReset(fn: () => void): void {
  resetters.push(fn);
}

export function gd(): GameData {
  if (!G) throw new Error('GameData não carregado');
  return G;
}

export const DATA_FILES = ['items', 'skills', 'classes', 'game', 'ascension', 'foods', 'companions', 'targets', 'sprites', 'autocast', 'gems', 'endgame'] as const;

export function buildGameData(raw: RawData): GameData {
  // Chefes de Guilda (endgame.json) entram como alvos `gb-<id>` do tipo 'guilda', montados como o jogo
  // monta o monstro da arena (catálogo + status da arena). Os Chefes Mundiais já estão em targets.json (wb-*).
  const guildTargets: Target[] = (raw.endgame?.chefesGuilda ?? []).map((b) => ({
    id: `gb-${b.id}`, nome: `${b.nome} · Chefe de Guilda`, nivel: b.stats.level, chefe: true, tipo: 'guilda', mob: b.mob,
  }));
  if (guildTargets.length && !raw.targets.targets.some((t) => t.tipo === 'guilda')) raw = { ...raw, targets: { ...raw.targets, targets: [...raw.targets.targets, ...guildTargets] } };
  const skillById: Record<string, Skill> = {};
  const skillsByBaseClass: Record<string, Skill[]> = {};
  for (const s of raw.skills.skills) {
    skillById[s.skill_id] = s;
    (skillsByBaseClass[s.base_class] ??= []).push(s);
  }
  const defaultCore: Record<string, string> = {};
  for (const bc in skillsByBaseClass) {
    const list = skillsByBaseClass[bc];
    const a = list.find((t) => t.slot === 'CORE' && t.tier === 1 && t.branch === 'A') ?? list.find((t) => t.slot === 'CORE');
    if (a) defaultCore[bc] = a.skill_id;
  }
  const sc = raw.game.scalars;
  const s0 = sc.homunMinLv;
  const k0 = sc.homunMaxLv;
  const homunFood: Record<string, Record<string, number[]>> = {};
  const homunById: Record<string, Homunculus> = {};
  for (const h of raw.companions.homunculi) {
    homunById[h.id] = h;
    const tbl: Record<string, number[]> = {};
    for (const p of h.pratos) {
      const n = [0];
      let acc = 0;
      for (let lv = s0 + 1; lv <= k0; lv++) {
        acc += homunFoodNeed(p, lv, s0, k0, sc.homunFoodGrowth);
        n.push(acc);
      }
      tbl[p.aegis] = n;
    }
    homunFood[h.id] = tbl;
  }
  return {
    ...raw,
    skillById,
    skillsByBaseClass,
    defaultCore,
    homunFood,
    homunById,
    skillIconSet: new Set(raw.skills.iconList),
    selfAliasSet: new Set(raw.skills.selfAliasIds),
    autocastExcludedSet: new Set(raw.skills.autocastExcluded),
  };
}

/** or() no jogo: quanto de um prato o homúnculo pede para chegar ao nível lv. */
export function homunFoodNeed(p: { base: number; desde: number }, lv: number, s0: number, k0: number, growth: number): number {
  if (lv <= s0 || lv < p.desde || lv > k0) return 0;
  const t = (lv - p.desde) / Math.max(1, k0 - p.desde);
  return Math.max(1, Math.round(p.base * (1 + (growth - 1) * t)));
}

export function setGameData(data: GameData): void {
  G = data;
  generation++;
  for (const f of resetters) f();
}

export async function loadGameData(base = `${import.meta.env?.BASE_URL ?? '/'}data/`): Promise<GameData> {
  // a versão dos dados vem sempre do servidor (sem cache) e entra na URL dos arquivos: depois de uma
  // atualização dos dados o navegador não reaproveita JSON antigo do cache HTTP
  let dataId: string | undefined;
  let version: DataVersionInfo | undefined;
  try {
    const v = await fetch(`${base}version.json`, { cache: 'no-cache' });
    if (v.ok) { version = await v.json(); dataId = version?.dados?.id; }
  } catch {
    dataId = undefined;
  }
  const q = dataId ? `?v=${encodeURIComponent(dataId)}` : '';
  const entries = await Promise.all(
    DATA_FILES.map(async (f) => {
      const r = await fetch(`${base}${f}.json${q}`);
      if (!r.ok) throw new Error(`Falha ao carregar ${f}.json (${r.status}). Rode "npm run extract".`);
      return [f, await r.json()] as const;
    }),
  );
  const raw = Object.fromEntries(entries) as unknown as RawData;
  const data = buildGameData(raw);
  if (dataId) data.dataId = dataId;
  if (version) data.version = version;
  setGameData(data);
  return data;
}

// ---------------------------------------------------------------------------
// Acesso a itens (equivalentes a i0, s1, Q1, N5, D5, I5, r1 do jogo)
// ---------------------------------------------------------------------------
export type AnyItem = (EquipItem & { kind: 'equip' }) | (CardItem & { kind: 'card'; type: 'Card' });

export function equipItem(aegis: string): EquipItem | undefined {
  return gd().items.equip[aegis];
}
export function cardItem(aegis: string): CardItem | undefined {
  return gd().items.cards[aegis];
}
/** Raridade/registro básico de qualquer item (i0). */
export function itemRarity(aegis: string): string | undefined {
  return equipItem(aegis)?.rarity ?? cardItem(aegis)?.rarity;
}
/** Bônus base de item ou carta (s1 / F0). */
export function itemFx(aegis: string): Bonus | null {
  return equipItem(aegis)?.fx ?? cardItem(aegis)?.fx ?? null;
}
/** Efeitos de proc (autocast/autobonus/leech) de item ou carta (Q1 / $a). */
export function itemProc(aegis: string): ItemProc | undefined {
  return equipItem(aegis)?.proc ?? cardItem(aegis)?.proc;
}
/** N5: bônus base, versão Ninjutsu quando o ramo é NIN. */
export function itemBaseFx(aegis: string, ramo: string | null): Bonus | null {
  const it = equipItem(aegis);
  if (ramo === 'NIN' && it?.fxNin) return it.fxNin;
  return itemFx(aegis);
}
/** D5: bônus da trilha de refino no nível `refine`. */
export function itemRefineFx(aegis: string, refine: number, ramo: string | null): Bonus | null {
  const it = equipItem(aegis);
  const track = ramo === 'NIN' && it?.refineNin ? it.refineNin : it?.refine;
  if (!track || !refine) return null;
  return track[Math.max(0, Math.min(track.length - 1, refine))] ?? null;
}
