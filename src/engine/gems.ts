// =============================================================================
// Gemas — porte fiel do código oficial do RagnaIdle (bundle gamedata) + regras do
// "Guia das gemas" da tela do jogo. Nomes minificados originais entre parênteses.
//
// Estrutura do jogo: cada peça tem até N casas (por raridade da PEÇA); cada gema tem
// raridade r e linhas l = [{ s: status, v: valor }]. A gema só entra numa peça da mesma
// posição (arma, escudo, …). No herói:
//  - cada linha vira um bônus pelo campo `motor` (a4s), aplicado como as cartas (_e);
//  - o mesmo status somado em todas as gemas rende no máximo somaLinhas × topo da linha
//    Mítica; passou disso, cada linha daquele status rende proporcionalmente menos, e as
//    famílias (6 atributos; HP/HP%/VIT) têm teto próprio em "linhas Míticas cheias" (y1);
//  - recarga, perfuração, reflexão e crítico das gemas passam do teto normal do herói, até
//    tetoExtra pontos percentuais; só a parte que vem das gemas passa (f1).
// As probabilidades de sorteio não existem no cliente (o servidor sorteia).
// =============================================================================
import { gd, equipItem } from './data';
import type { Bonus, EquipPiece, Gem, GemRarity, GemStatus, GemType, Hero } from '../types/game';

const G = () => gd().gems;
let byS: Map<string, GemStatus> | null = null;
let byData: unknown = null;
/** _5: status por chave */
export function gemStatus(s: string): GemStatus | undefined {
  if (byData !== G()) { byS = new Map(G().status.map((x) => [x.s, x])); byData = G(); }
  return byS!.get(s);
}

export const GEM_RARITIES: GemRarity[] = ['epic', 'legendary', 'mythic'];
/** raridades que existem para obter no jogo (o Guia das gemas lista Épica, Lendária e Mítica) */
export const gemRarities = (): GemRarity[] => G().raridades.filter((r) => r.obtida).map((r) => r.id);
export const gemRarityInfo = (r: GemRarity) => G().raridades.find((x) => x.id === r);
/** linhas de status de uma gema dessa raridade (Oie, Guia das gemas) */
export const gemLineCount = (r: GemRarity) => gemRarityInfo(r)?.linhas ?? 0;
export const gemRarityRank = (r: GemRarity | string) => ['rare', 'epic', 'legendary', 'mythic'].indexOf(r);

/** p4s: posição de gema de uma peça (null = não recebe gema) */
export function gemTypeOfItem(aegis: string): GemType | null {
  const it = equipItem(aegis);
  if (!it || it.type === 'Card' || it.type === 'Ammo' || !it.loc) return null;
  return G().locParaTipo[it.loc] ?? null;
}
/** Til: quantas casas de gema a peça tem (pela raridade da peça) */
export function gemSockets(aegis: string): number {
  const it = equipItem(aegis);
  if (!it || !gemTypeOfItem(aegis)) return 0;
  return G().casasPorRaridadeDaPeca[it.rarity] ?? 0;
}
/** aegis do ícone/item da gema (Sil): Gema_<Tipo>_<Raridade> */
export function gemAegis(t: GemType, r: GemRarity): string {
  const c = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return `Gema_${c(t)}_${c(r)}`;
}
export const gemName = (t: GemType, r: GemRarity) => G().itens[gemAegis(t, r)]?.nome ?? gemAegis(t, r);

/** status que podem nascer numa gema dessa posição e raridade */
export function gemStatusFor(t: GemType, r: GemRarity): GemStatus[] {
  return G().status.filter((x) => x.tipos.includes(t) && x.faixa[r]);
}
/** valores possíveis de um status numa raridade (de passo em passo, mín. e máx. inclusos) */
export function gemValues(s: string, r: GemRarity): number[] {
  const st = gemStatus(s);
  const f = st?.faixa[r];
  if (!st || !f) return [];
  const step = st.passo || 1;
  const n = Math.round((f[1] - f[0]) / step);
  return Array.from({ length: n + 1 }, (_, i) => Math.round((f[0] + i * step) * 10) / 10);
}

export interface GemProblem { linha?: number; msg: string }
/**
 * Regras do jogo para uma gema numa casa da peça (Guia das gemas + tela de engastar):
 * raridade obtível; até `linhas` linhas; status compatível com a posição e que nasce nessa
 * raridade; valor dentro da faixa e no passo; status não se repete dentro da gema; status
 * `unico` (Velocidade no PvP) só uma vez por peça.
 */
export function gemProblems(gem: Gem, t: GemType, others: Gem[] = []): GemProblem[] {
  const out: GemProblem[] = [];
  const info = gemRarityInfo(gem.r);
  if (!info?.obtida) out.push({ msg: `raridade ${gem.r} não existe para obter no jogo` });
  const max = gemLineCount(gem.r);
  if (gem.l.length > max) out.push({ msg: `uma gema ${info?.nome ?? gem.r} tem no máximo ${max} linhas` });
  const seen = new Set<string>();
  const otherUnique = new Set(others.flatMap((g) => g.l.map((x) => x.s)).filter((s) => gemStatus(s)?.unico));
  gem.l.forEach((ln, i) => {
    const st = gemStatus(ln.s);
    if (!st) { out.push({ linha: i, msg: `status desconhecido: ${ln.s}` }); return; }
    if (!st.tipos.includes(t)) out.push({ linha: i, msg: `${st.nome} não nasce em gema dessa posição` });
    const f = st.faixa[gem.r];
    if (!f) out.push({ linha: i, msg: `${st.nome} não nasce na raridade ${info?.nome ?? gem.r}` });
    else if (!(ln.v >= f[0] - 1e-9 && ln.v <= f[1] + 1e-9)) out.push({ linha: i, msg: `${st.nome}: valor ${ln.v} fora da faixa ${f[0]}–${f[1]}` });
    else if (Math.abs(Math.round((ln.v - f[0]) / st.passo) * st.passo - (ln.v - f[0])) > 1e-6) out.push({ linha: i, msg: `${st.nome}: o valor sobe de ${st.passo} em ${st.passo}` });
    if (seen.has(ln.s)) out.push({ linha: i, msg: `${st.nome} repetido na mesma gema (o jogo não repete status dentro de uma gema)` });
    seen.add(ln.s);
    if (st.unico && otherUnique.has(ln.s)) out.push({ linha: i, msg: `${st.nome}: uma linha por peça` });
  });
  return out;
}

/** o herói tem alguma gema? (caminho rápido: sem gemas, nada do sistema de gemas roda) */
export function heroHasGems(e: Hero): boolean {
  for (const p of Object.values(e.equip)) if (p?.gemas?.length) return true;
  return false;
}
const NO_CAPS: GemCapExtra = { cdr: 0, pierce: 0, pierceMag: 0, reflect: 0, crit: 0 };

/** os dados do jogo têm o teto da soma por status? (removido do jogo no build de 03/12/2026) */
export const gemHasSumCap = () => G().somaLinhas != null;

/** soma bruta de cada status em todas as gemas do herói */
export function gemSums(e: Hero): Record<string, number> {
  const t: Record<string, number> = {};
  for (const p of Object.values(e.equip)) for (const g of p?.gemas ?? []) for (const x of g.l ?? []) if (Number.isFinite(x.v) && x.v > 0) t[x.s] = (t[x.s] ?? 0) + x.v;
  return t;
}

/** y1: fator de rendimento por status quando a soma passa do teto (null = tudo rende 100%) */
export function gemScale(e: Hero): Record<string, number> | null {
  if (!heroHasGems(e)) return null;
  const t = G().somaLinhas;
  if (t == null) return null;
  const n = gemSums(e);
  const r: Record<string, number> = {};
  for (const [u, d] of Object.entries(n)) {
    const y = gemStatus(u)?.faixa.mythic?.[1];
    if (!y) continue;
    const f = t * y;
    if (d > f) r[u] = f / d;
  }
  for (const fam of G().familias) {
    let f = 0;
    for (const v of fam.membros) {
      const h = gemStatus(v)?.faixa.mythic?.[1];
      if (h && n[v]) f += (n[v] * (r[v] ?? 1)) / h;
    }
    if (f > fam.linhas) for (const v of fam.membros) if (n[v]) r[v] = (r[v] ?? 1) * (fam.linhas / f);
  }
  return Object.keys(r).length ? r : null;
}

/** a4s: bônus de uma gema (no formato dos bônus de item/carta) */
export function gemBonus(gem: Gem, scale: Record<string, number> | null = null): Bonus | null {
  if (!gem?.l?.length) return null;
  const t: Record<string, number | Record<string, number>> = {};
  for (const r of gem.l) {
    const s = gemStatus(r.s);
    if (!s?.motor || !Number.isFinite(r.v)) continue;
    const neg = s.motor.startsWith('-');
    const key = neg ? s.motor.slice(1) : s.motor;
    const p = r.v * (scale?.[r.s] ?? 1);
    const val = neg ? -p : p;
    const [m, c] = key.split('.');
    if (c) {
      const u = (t[m] as Record<string, number>) ?? {};
      u[c] = (u[c] ?? 0) + val;
      t[m] = u;
    } else t[m] = ((t[m] as number) ?? 0) + val;
  }
  return Object.keys(t).length ? (t as Bonus) : null;
}

/** z5: bônus das gemas de uma peça */
export function pieceGemBonuses(p: EquipPiece | undefined, scale: Record<string, number> | null): Bonus[] {
  const out: Bonus[] = [];
  for (const g of p?.gemas ?? []) {
    const b = gemBonus(g, scale);
    if (b) out.push(b);
  }
  return out;
}

export interface GemCapExtra { cdr: number; pierce: number; pierceMag: number; reflect: number; crit: number }
/** f1: quanto as gemas sobem os tetos do herói (frações; crítico ÷2 para quem não tem crítico cheio) */
export function gemCapExtra(e: Hero, critFull: boolean): GemCapExtra {
  if (!heroHasGems(e)) return NO_CAPS;
  const t = gemSums(e);
  const r = G().tetoExtra;
  const s = (l: number, i: number | undefined) => Math.min(l, i ?? 0) / 100;
  return {
    cdr: s(r.cdr, t.cdr),
    pierce: s(r.pierce, t.def_pierce),
    pierceMag: s(r.pierce, (t.def_pierce ?? 0) + (t.mdef_pierce ?? 0)),
    reflect: s(r.reflect, t.refletir),
    crit: s(r.crit, (t.crit ?? 0) / (critFull ? 1 : 2)),
  };
}

/** Ril: status cuja soma passou do teto no herói (quanto soma e quanto rende de fato) */
export function gemOverCap(e: Hero): { s: string; soma: number; rende: number }[] {
  const a = gemScale(e);
  if (!a) return [];
  const t = gemSums(e);
  return Object.entries(a).filter(([n, r]) => r < 1 && (t[n] ?? 0) > 0).map(([n, r]) => ({ s: n, soma: t[n], rende: t[n] * r }));
}

/** texto curto de uma linha ("STR +12", "Recarga +4%") */
export function gemLineText(x: { s: string; v: number }): string {
  const st = gemStatus(x.s);
  if (!st) return `${x.s} +${x.v}`;
  const v = Number.isInteger(x.v) ? String(x.v) : x.v.toFixed(1).replace('.', ',');
  return `${st.nome} +${v}${st.un}`;
}

/**
 * A linha muda algum número do motor de combate (PvE)? Não mudam: as de motor nulo (redução por raça,
 * resistências, acerto, regeneração, cura…), "dotDmg" (nenhuma parte do motor oficial lê essa chave;
 * a carta Poison Toad também não rende nada) e "pvpSpd" (só vale no PvP).
 */
export function gemHasEffect(s: string): boolean {
  const m = gemStatus(s)?.motor;
  return !!m && m !== 'dotDmg' && m !== 'pvpSpd';
}
/**
 * Valor ideal de uma linha nova do status `s` (raridade r) quando o herói já soma `sum` desse status nas
 * outras linhas: o máximo da faixa; se o máximo passaria do teto da soma (y1), o menor valor da faixa que
 * ainda chega ao teto (o excedente não rende: a linha fica mais fácil de conseguir e nada se perde).
 * Status que quebram o teto (f1) ficam sempre no máximo: o aumento de teto usa a soma bruta.
 */
export function gemIdealValue(s: string, r: GemRarity, sum = 0): number {
  const st = gemStatus(s);
  const f = st?.faixa[r];
  if (!st || !f) return NaN;
  const top = st.faixa.mythic?.[1];
  const t = G().somaLinhas;
  if (gemCapBreak(s) || t == null || !top) return f[1];
  const room = t * top - sum;
  if (room >= f[1]) return f[1];
  if (room <= f[0]) return f[0];
  const step = st.passo || 1;
  return Math.min(f[1], Math.round((f[0] + Math.ceil((room - f[0]) / step - 1e-9) * step) * 10) / 10);
}
/** soma bruta de um status em todas as gemas da build (formato BuildState/Hero: peças com `gemas`) */
export function gemStatusSum(eq: Record<string, { gemas?: Gem[] } | undefined>, s: string): number {
  let t = 0;
  for (const p of Object.values(eq)) for (const g of p?.gemas ?? []) for (const l of g.l) if (l.s === s && Number.isFinite(l.v)) t += l.v;
  return t;
}
/** status que passam do teto normal do herói com a parte das gemas (f1) e o tamanho do aumento */
export function gemCapBreak(s: string): { teto: 'cdr' | 'pierce' | 'reflect' | 'crit'; extra: number } | null {
  const t = G().tetoExtra;
  if (s === 'cdr') return { teto: 'cdr', extra: t.cdr };
  if (s === 'def_pierce' || s === 'mdef_pierce') return { teto: 'pierce', extra: t.pierce };
  if (s === 'refletir') return { teto: 'reflect', extra: t.reflect };
  if (s === 'crit') return { teto: 'crit', extra: t.crit };
  return null;
}
