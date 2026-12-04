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
/** registro antigo (só a data da última mostrada): escondia a atualização do jogo atrás da do aplicativo; descartado */
const POPUP_VISTO_ANTIGO = 'ragnaforge.novidades.popupVisto.v1';
const POPUP_ABERTURAS = 'ragnaforge.novidades.popup.v2';
try { localStorage.removeItem(POPUP_VISTO_ANTIGO); } catch { /* sem armazenamento */ }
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
  if (!ANTIGO_NO_INICIO) {
    // visitante novo: só a mais recente DE CADA origem fica pendente; as outras a partir da data de início já contam
    // como lidas (ex.: duas notas do RagnaForge depois da última atualização do jogo)
    const recentes = new Set([...porOrigem.keys()].map((o) => list.filter((n) => (n.tipo ?? '') === o).sort((a, b) => Date.parse(b.data) - Date.parse(a.data))[0]?.id));
    const antigas = list.filter((n) => Date.parse(n.data) >= d && !recentes.has(n.id)).map((n) => n.id);
    if (antigas.length) { const l = ids(LIDAS); for (const i of antigas) l.add(i); put(LIDAS, JSON.stringify([...l])); }
  }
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
  const d = desde(list, now); // antes: a primeira visita pode gravar lidas
  const l = lidas(), f = forcadas();
  return list.filter((n) => f.has(n.id) || (!l.has(n.id) && Date.parse(n.data) >= d));
}
export const isNaoLida = (list: ComData[], id: string) => naoLidas(list).some((n) => n.id === id);
export const popupDesligado = () => get(POPUP_OFF) === '1';
export const setPopupDesligado = (off: boolean) => put(POPUP_OFF, off ? '1' : '0');
/** quantas vezes cada atualização já abriu sozinha neste navegador, e quando foi a última */
type Aberturas = Record<string, { n: number; t: number }>;
const aberturas = (): Aberturas => { try { const o = JSON.parse(get(POPUP_ABERTURAS) ?? '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
/** um lembrete: se a atualização continuar não lida, ela abre de novo uma única vez, depois deste intervalo */
export const LEMBRETE_MS = 24 * 3600 * 1000;
/**
 * Atualização a abrir sozinha no popup: a atualização DO JOGO mais recente (as do RagnaForge ficam no sino e na aba
 * própria), se ainda não lida. Abre na primeira visita; se continuar não lida, abre mais uma vez depois de 1 dia;
 * depois disso fica só no sino e na página. Uma atualização nova do jogo abre na hora. Respeita "não abrir
 * automaticamente". Visitante novo recebe só a mais recente (nenhum anúncio antigo).
 */
export function popupCandidata<T extends ComData>(list: T[], now = Date.now()): T | null {
  if (popupDesligado()) return null;
  const jogo = list.filter((x) => (x.tipo ?? 'dados') === 'dados').sort((a, b) => Date.parse(b.data) - Date.parse(a.data))[0];
  if (!jogo || !naoLidas(list, now).some((x) => x.id === jogo.id)) return null;
  const r = aberturas()[jogo.id];
  if (!r) return jogo;
  return r.n === 1 && now - r.t >= LEMBRETE_MS ? jogo : null;
}
/** registra que a atualização abriu sozinha (fechar NÃO marca como lida) */
export function popupMostrado(n: Pick<Novidade, 'id'>, now = Date.now()) {
  const a = aberturas();
  a[n.id] = { n: (a[n.id]?.n ?? 0) + 1, t: now };
  put(POPUP_ABERTURAS, JSON.stringify(a));
}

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
  regras: 'Regras do jogo', mecânica: 'Mecânicas', aplicativo: 'Aplicativo', pets: 'Pets',
};
