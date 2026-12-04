// Central de Novidades: histórico completo (public/data/novidades.json), gerado das diferenças reais dos dados,
// do código de cálculo do jogo e do CHANGELOG do aplicativo (scripts/sync/patch-notes.ts, scripts/novidades-app.mjs).
// Estado por navegador (localStorage, com try/catch: navegação privada não quebra nada):
//  - ids lidos; na primeira visita, só o que é dos últimos 14 dias conta como "não lido";
//  - popup automático: uma vez por novidade, só para novidades recentes, e pode ser desligado.

export type Suporte = 'suportado' | 'nao-suportado' | 'em-revisao';
export interface NotaItem { area: string; tipo: 'novo' | 'rebalanceado' | 'removido' | 'regra' | 'mecanica'; titulo: string; detalhes: string[]; suporte: Suporte; motivoSuporte?: string; ids?: string[] }
export interface Novidade { id: string; tipo: 'dados' | 'aplicativo'; data: string; titulo: string; resumo: string; itens: NotaItem[]; versaoApp?: string; dados?: string; dadosAnteriores?: string | null; bundle?: string | null; origem: string }

const LIDAS = 'ragnaforge.novidades.lidas.v1';
const DESDE = 'ragnaforge.novidades.desde.v1';
const POPUP_OFF = 'ragnaforge.novidades.semPopup.v1';
const POPUP_VISTO = 'ragnaforge.novidades.popupVisto.v1';
export const JANELA_RECENTE_MS = 14 * 24 * 3600 * 1000;

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* armazenamento indisponível */ } };

export async function fetchNovidades(base = `${import.meta.env?.BASE_URL ?? '/'}data/`): Promise<Novidade[]> {
  try {
    const r = await fetch(`${base}novidades.json`, { cache: 'no-cache' });
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j?.novidades) ? (j.novidades as Novidade[]).slice().sort((a, b) => b.data.localeCompare(a.data)) : [];
  } catch {
    return [];
  }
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
/**
 * A partir de quando contam as não lidas. Na 1ª vez com a Central de Novidades: quem já usava o app vê as dos
 * últimos 14 dias; quem chega agora começa sem pendências (não precisa de "o que há de novo").
 */
function desde(now = Date.now()): number {
  const v = Number(get(DESDE));
  if (Number.isFinite(v) && v > 0) return v;
  const d = ANTIGO_NO_INICIO ? now - JANELA_RECENTE_MS : now;
  put(DESDE, String(d));
  return d;
}
export function lidas(): Set<string> {
  try { const a = JSON.parse(get(LIDAS) ?? '[]'); return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []); } catch { return new Set(); }
}
export function marcarLidas(ids: string[]) {
  const s = lidas();
  for (const i of ids) s.add(i);
  put(LIDAS, JSON.stringify([...s].slice(-300)));
}
export function naoLidas(list: Novidade[], now = Date.now()): Novidade[] {
  const l = lidas(), d = desde(now);
  return list.filter((n) => !l.has(n.id) && Date.parse(n.data) >= d);
}
export const popupDesligado = () => get(POPUP_OFF) === '1';
export const setPopupDesligado = (off: boolean) => put(POPUP_OFF, off ? '1' : '0');
/** novidade a mostrar no popup automático (a mais recente não lida, dos últimos 14 dias, mais nova que a última mostrada) */
export function popupCandidata(list: Novidade[], now = Date.now()): Novidade | null {
  if (popupDesligado()) return null;
  const n = naoLidas(list, now)[0];
  if (!n || now - Date.parse(n.data) > JANELA_RECENTE_MS) return null;
  // depois de fechado, o popup só volta para uma novidade MAIS RECENTE que a já mostrada (as outras ficam no sino)
  const visto = Date.parse(get(POPUP_VISTO) ?? '');
  if (Number.isFinite(visto) && Date.parse(n.data) <= visto) return null;
  return n;
}
/** registra a data da novidade mostrada no popup */
export const popupMostrado = (n: Pick<Novidade, 'data'>) => put(POPUP_VISTO, n.data);

/** "03/12/2026 às 16h45" no fuso de Brasília */
export function dataBrasilia(iso?: string | null, comHora = true): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return comHora ? `${g('day')}/${g('month')}/${g('year')} às ${g('hour')}h${g('minute')}` : `${g('day')}/${g('month')}/${g('year')}`;
}

export const SUPORTE_LABEL: Record<Suporte, string> = { suportado: 'Suportado', 'nao-suportado': 'Ainda não suportado', 'em-revisao': 'Em revisão' };
