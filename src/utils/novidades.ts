// Central de Novidades: histórico completo gerado das diferenças reais dos dados, do código de cálculo do jogo e do
// CHANGELOG do aplicativo (scripts/sync/patch-notes.ts, scripts/novidades-app.mjs), dividido em:
//   data/novidades/indice.json   índice compacto (carregado ao abrir; sem os itens)
//   data/novidades/AAAA-MM.json  novidades completas de um mês (carregado sob demanda)
// Estado por navegador (localStorage, com try/catch: navegação privada não quebra nada):
//  - ids lidos e a data a partir da qual contam as não lidas;
//  - popup automático: uma vez por novidade, só para novidades recentes, e pode ser desligado.
import type { Suporte, NotaItem, Novidade } from '../types/novidades';
export type { Suporte, NotaItem, Novidade };

/** entrada do índice: resumo e facetas para filtros e busca (sem os itens) */
export interface IndiceEntrada {
  id: string; tipo: Novidade['tipo']; data: string; periodo: string; titulo: string; resumo: string;
  versaoApp?: string; dados?: string; revisao?: Novidade['revisao'];
  itens: number; suportes: Partial<Record<Suporte, number>>; categorias: string[]; mudancas: string[]; classes: string[]; termos: string;
}
export interface Indice { versao: number; total: number; periodos: { periodo: string; arquivo: string; total: number }[]; novidades: IndiceEntrada[] }

const LIDAS = 'ragnaforge.novidades.lidas.v1';
const DESDE = 'ragnaforge.novidades.desde.v1';
const POPUP_OFF = 'ragnaforge.novidades.semPopup.v1';
const POPUP_VISTO = 'ragnaforge.novidades.popupVisto.v1';
const NAO_LIDAS = 'ragnaforge.novidades.naoLidas.v1';
export const JANELA_RECENTE_MS = 14 * 24 * 3600 * 1000;

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* armazenamento indisponível */ } };
const baseUrl = () => `${import.meta.env?.BASE_URL ?? '/'}data/novidades/`;

let indiceP: Promise<Indice | null> | null = null;
/** índice compacto do histórico (mais novo primeiro; uma requisição por sessão); null se indisponível */
export function fetchIndice(base = baseUrl()): Promise<Indice | null> {
  if (!indiceP) indiceP = baixarIndice(base).then((i) => { if (!i) indiceP = null; return i; });
  return indiceP;
}
async function baixarIndice(base: string): Promise<Indice | null> {
  try {
    const r = await fetch(`${base}indice.json`, { cache: 'no-cache' });
    if (!r.ok) return null;
    const j = (await r.json()) as Indice;
    if (!Array.isArray(j?.novidades)) return null;
    j.novidades = j.novidades.slice().sort((a, b) => Date.parse(b.data) - Date.parse(a.data));
    return j;
  } catch {
    return null;
  }
}
const periodos = new Map<string, Promise<Novidade[]>>();
/** novidades completas de um mês (baixado uma vez por sessão) */
export function fetchPeriodo(periodo: string, base = baseUrl()): Promise<Novidade[]> {
  let p = periodos.get(periodo);
  if (!p) {
    p = fetch(`${base}${periodo}.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : { novidades: [] }))
      .then((j) => (Array.isArray(j?.novidades) ? (j.novidades as Novidade[]) : []))
      .catch(() => { periodos.delete(periodo); return []; });
    periodos.set(periodo, p);
  }
  return p;
}
/** uma novidade completa pelo id (baixa só o mês dela) */
export async function fetchNovidade(idx: Indice, id: string): Promise<Novidade | null> {
  const e = idx.novidades.find((n) => n.id === id);
  if (!e) return null;
  return (await fetchPeriodo(e.periodo)).find((n) => n.id === id) ?? null;
}

/** quem já usava o RagnaForge neste navegador (tem algum dado salvo do app) */
function usuarioAntigo(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) ?? ''; if (k.startsWith('ragnaforge.') && !k.startsWith('ragnaforge.novidades.')) return true; }
  } catch { /* sem armazenamento */ }
  return false;
}
/** avaliado ao carregar o módulo, antes de o app gravar qualquer coisa (a última build é gravada logo ao abrir) */
const ANTIGO_NO_INICIO = usuarioAntigo();
type ComData = Pick<Novidade, 'id' | 'data'> & { tipo?: Novidade['tipo'] };
/**
 * A partir de quando contam as não lidas (fixado na 1ª vez com a Central de Novidades):
 *  - quem já usava o app: as dos últimos 14 dias;
 *  - visitante novo: só a atualização mais recente (nada do histórico anterior vira notificação); o popup mostra
 *    essa atualização uma única vez (se for recente).
 */
function desde(list: ComData[], now = Date.now()): number {
  const v = Number(get(DESDE));
  if (Number.isFinite(v) && v > 0) return v;
  if (!list.length) return now;
  // a mais recente de CADA origem (RagnaIdle e RagnaForge): nada do histórico anterior vira notificação
  const porOrigem = new Map<string, number>();
  for (const n of list) porOrigem.set(n.tipo ?? '', Math.max(porOrigem.get(n.tipo ?? '') ?? 0, Date.parse(n.data)));
  const ultima = Math.min(...porOrigem.values());
  const d = ANTIGO_NO_INICIO ? Math.min(now - JANELA_RECENTE_MS, ultima) : ultima;
  put(DESDE, String(d));
  return d;
}
export const lidas = (): Set<string> => ids(LIDAS);
const ids = (k: string): Set<string> => {
  try { const a = JSON.parse(get(k) ?? '[]'); return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []); } catch { return new Set(); }
};
/** marcadas como "não lida" pela pessoa: contam como não lidas mesmo se forem antigas */
const forcadas = () => ids(NAO_LIDAS);
export function marcarLidas(list: string[]) {
  const s = lidas(), f = forcadas();
  for (const i of list) { s.add(i); f.delete(i); }
  put(LIDAS, JSON.stringify([...s].slice(-2000)));
  put(NAO_LIDAS, JSON.stringify([...f]));
}
export function marcarNaoLida(id: string) {
  const s = lidas(), f = forcadas();
  s.delete(id); f.add(id);
  put(LIDAS, JSON.stringify([...s]));
  put(NAO_LIDAS, JSON.stringify([...f]));
}
export function naoLidas<T extends ComData>(list: T[], now = Date.now()): T[] {
  const l = lidas(), f = forcadas(), d = desde(list, now);
  return list.filter((n) => f.has(n.id) || (!l.has(n.id) && Date.parse(n.data) >= d));
}
export const isNaoLida = (list: ComData[], id: string) => naoLidas(list).some((n) => n.id === id);
export const popupDesligado = () => get(POPUP_OFF) === '1';
export const setPopupDesligado = (off: boolean) => put(POPUP_OFF, off ? '1' : '0');
/**
 * Novidade a mostrar no popup automático: a atualização DO JOGO mais recente não lida, dos últimos 14 dias, mais nova
 * que a última mostrada (as do RagnaForge ficam no sino e na aba própria).
 */
export function popupCandidata<T extends ComData>(list: T[], now = Date.now()): T | null {
  if (popupDesligado()) return null;
  const n = naoLidas(list, now).filter((x) => (x.tipo ?? 'dados') === 'dados')[0];
  if (!n || now - Date.parse(n.data) > JANELA_RECENTE_MS) return null;
  // depois de fechado, o popup só volta para uma novidade MAIS RECENTE que a já mostrada (as outras ficam no sino)
  const visto = Date.parse(get(POPUP_VISTO) ?? '');
  if (Number.isFinite(visto) && Date.parse(n.data) <= visto) return null;
  return n;
}
/** registra a data da novidade mostrada no popup (fechar NÃO marca como lida) */
export const popupMostrado = (n: Pick<Novidade, 'data'>) => put(POPUP_VISTO, n.data);

/** endereço próprio de uma atualização (sem o # da build: não interfere nos links de builds e parties) */
export function linkNovidade(id: string, item?: string | null, origin = typeof location !== 'undefined' ? location.origin : ''): string {
  return `${origin}${import.meta.env?.BASE_URL ?? '/'}?novidades=${encodeURIComponent(id)}${item ? `&item=${encodeURIComponent(item)}` : ''}`;
}
/** item pedido no endereço (?novidades=<id>&item=<chave>) */
export const itemDaUrl = (search = typeof location !== 'undefined' ? location.search : ''): string | null => new URLSearchParams(search).get('item');
/** id pedido no endereço (?novidades=<id>); '' = página de atualizações; null = fora dela */
export function novidadeDaUrl(search = typeof location !== 'undefined' ? location.search : ''): string | null {
  const p = new URLSearchParams(search);
  return p.has('novidades') ? p.get('novidades') ?? '' : null;
}

/** "03/12/2026 às 16h45" no fuso de Brasília */
export function dataBrasilia(iso?: string | null, comHora = true): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return comHora ? `${g('day')}/${g('month')}/${g('year')} às ${g('hour')}h${g('minute')}` : `${g('day')}/${g('month')}/${g('year')}`;
}
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "2026-12" → "Dezembro de 2026" */
export const nomePeriodo = (p: string) => { const [a, m] = p.split('-'); const n = MESES[Number(m) - 1] ?? m; return `${n.charAt(0).toUpperCase()}${n.slice(1)} de ${a}`; };
/** texto normalizado para busca (sem acentos, minúsculo) */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const SUPORTE_LABEL: Record<Suporte, string> = { suportado: 'Calculado', 'nao-suportado': 'Ainda não calculado', 'em-revisao': 'Em análise' };
/** rótulos do filtro "tipo de alteração" (mudanca dos itens alterados ou tipo dos demais) */
export const MUDANCA_LABEL: Record<string, string> = {
  novo: 'Novo', buff: 'Buff', nerf: 'Nerf', misto: 'Misto', rework: 'Rework', ajuste: 'Ajuste de valores', removido: 'Removido', regra: 'Ajuste de regra',
  mecanica: 'Ajuste de mecânica', melhoria: 'Melhoria', correcao: 'Correção', limitacao: 'Limitação', info: 'Informação',
};
/** rótulos das categorias (área do item) */
export const CATEGORIA_LABEL: Record<string, string> = {
  habilidades: 'Habilidades', equipamentos: 'Equipamentos', cartas: 'Cartas', gemas: 'Gemas', 'status de gema': 'Status de gema',
  consumíveis: 'Consumíveis', 'monstros e alvos': 'Monstros', 'chefes mundiais': 'Chefes mundiais', 'chefes de guilda': 'Chefes de guilda',
  classes: 'Classes', companheiros: 'Companheiros', ascensão: 'Ascensão', autoconjurações: 'Autoconjurações', 'habilidades de monstros': 'Habilidades de monstros',
  regras: 'Regras do jogo', mecânica: 'Mecânicas', aplicativo: 'Aplicativo',
};
