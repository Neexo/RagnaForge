// Central de Novidades: sino no topo (contagem de não lidas + painel com as últimas), popup automático (uma vez por
// novidade recente; fechar não marca como lida) e a página de atualizações (?novidades) com o histórico completo por
// mês, busca e filtros. Cada atualização tem endereço próprio (?novidades=<id>). Só o índice compacto é carregado ao
// abrir o app; os meses são baixados quando abertos.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal } from './common';
import {
  CATEGORIA_LABEL, dataBrasilia, fetchPeriodo, linkNovidade, marcarLidas, marcarNaoLida, MUDANCA_LABEL, naoLidas, nomePeriodo, norm,
  popupDesligado, popupMostrado, setPopupDesligado, SUPORTE_LABEL, type Indice, type IndiceEntrada, type NotaItem, type Novidade,
} from '../utils/novidades';

/** texto com `código` (nomes internos sem descrição amigável) */
function Txt({ t }: { t: string }) {
  const parts = t.split('`');
  return <>{parts.map((p, i) => (i % 2 ? <code key={i}>{p}</code> : <span key={i}>{p}</span>))}</>;
}

export function SupportBadge({ s }: { s: NotaItem['suporte'] }) {
  return <span className={`sup-badge sup-${s}`}>{SUPORTE_LABEL[s]}</span>;
}
const TAG: Record<string, string> = { buff: 'BUFF', nerf: 'NERF', misto: 'MISTO', rework: 'REWORK', ajuste: 'AJUSTE', novo: 'NOVO', removido: 'REMOVIDO' };
/** etiqueta da direção da mudança: (BUFF), (NERF), (MISTO), (REWORK) */
function ChangeTag({ it }: { it: NotaItem }) {
  const k = it.mudanca ?? (it.tipo === 'novo' || it.tipo === 'removido' ? it.tipo : null);
  if (!k || it.area === 'aplicativo') return null;
  return <span className={`chg-tag chg-${k}`}>({TAG[k]})</span>;
}

const TIPO_LABEL: Record<Novidade['tipo'], string> = { dados: 'Jogo e dados', aplicativo: 'Aplicativo' };
/** detalhes: todos, sem corte silencioso (listas longas abrem em "ver todas as N diferenças") */
const DET_VISIVEIS = 6;
function Detalhes({ d, todos }: { d: string[]; todos?: boolean }) {
  if (!d.length) return null;
  const first = !todos && d.length > DET_VISIVEIS ? d.slice(0, DET_VISIVEIS - 1) : d;
  return (
    <>
      <ul className="news-det">{first.map((x, i) => <li key={i}><Txt t={x} /></li>)}</ul>
      {d.length > first.length && (
        <details className="news-more">
          <summary>Ver todas as {d.length} diferenças</summary>
          <ul className="news-det">{d.slice(first.length).map((x, i) => <li key={i}><Txt t={x} /></li>)}</ul>
        </details>
      )}
    </>
  );
}
function Item({ it }: { it: NotaItem }) {
  return (
    <li className="news-item">
      <div className="news-item-h">
        <span className="news-item-t"><ChangeTag it={it} /> <b><Txt t={it.titulo} /></b></span>
        {it.area !== 'aplicativo' && <SupportBadge s={it.suporte} />}
      </div>
      <Detalhes d={it.detalhes} todos={it.area === 'aplicativo'} />
      {it.motivoSuporte && it.area !== 'aplicativo' && <div className="faint news-why"><Txt t={it.motivoSuporte} /></div>}
    </li>
  );
}
/** grupo de exibição: classe (habilidades e itens exclusivos) ou a categoria */
const grupo = (i: NotaItem) => (i.classe ? i.classe : i.area === 'aplicativo' ? '' : CATEGORIA_LABEL[i.area] ?? i.area);

export function NewsEntry({ n, itens, compact, unread, onToggleRead, onShare, shared, link }: {
  n: Novidade; itens?: NotaItem[]; compact?: boolean; unread?: boolean; onToggleRead?: () => void; onShare?: () => void; shared?: boolean; link?: string;
}) {
  const all = itens ?? n.itens;
  const list = compact ? all.slice(0, 4) : all;
  const groups: [string, NotaItem[]][] = [];
  for (const it of list) {
    const g = grupo(it);
    const cur = groups.find(([k]) => k === g);
    if (cur) cur[1].push(it); else groups.push([g, [it]]);
  }
  return (
    <article className={`news-entry${unread ? ' unread' : ''}`} aria-labelledby={`nv-${n.id}`} id={`novidade-${n.id}`}>
      <div className="news-head">
        <span className={`news-kind kind-${n.tipo}`}>{TIPO_LABEL[n.tipo]}</span>
        <time className="faint" dateTime={n.data}>{dataBrasilia(n.data)}</time>
        {unread && <span className="news-unread">Não lida</span>}
        {n.revisao === 'pendente' && <span className="sup-badge sup-em-revisao">Aguardando revisão</span>}
        {(onToggleRead || onShare) && (
          <span className="news-actions">
            {onToggleRead && <button className="linkish" onClick={onToggleRead}>{unread ? 'Marcar como lida' : 'Marcar como não lida'}</button>}
            {onShare && <button className="linkish" onClick={onShare}>{shared ? 'Link copiado' : 'Copiar link'}</button>}
          </span>
        )}
      </div>
      {link && <label className="news-link-box"><span className="field">Endereço desta atualização</span><input className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} /></label>}
      <h3 id={`nv-${n.id}`}>{n.titulo}</h3>
      <p className="faint" style={{ margin: 0 }}>{n.resumo}{n.dados ? ` · dados ${n.dados}` : ''}</p>
      {groups.map(([g, its]) => (
        <section key={g || 'geral'} className="news-group">
          {g && <h4 className="news-group-h">{g}</h4>}
          <ul className="news-items">{its.map((it, i) => <Item key={i} it={it} />)}</ul>
        </section>
      ))}
      {compact && all.length > list.length && <div className="faint">+ {all.length - list.length} item(ns) nos detalhes da atualização</div>}
    </article>
  );
}

function Bell() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
    </svg>
  );
}

/** sino com a contagem de não lidas e o painel das últimas novidades (só o índice: nada de histórico completo) */
export function NewsBell({ indice, version, onOpen, onRead }: { indice: Indice | null; version: number; onOpen: (id?: string) => void; onRead: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = indice?.novidades ?? [];
  const unread = naoLidas(list);
  void version; // muda quando algo é marcado como lido (recalcula a contagem)
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', f);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', k); };
  }, [open]);
  const unreadIds = new Set(unread.map((n) => n.id));
  // as não lidas primeiro (todas), depois as mais recentes até completar 5
  const shown = [...unread, ...list.filter((n) => !unreadIds.has(n.id))].slice(0, Math.max(5, unread.length));
  return (
    <div className="news-bell" ref={ref}>
      <button className={`btn icon-btn ${open ? 'on' : ''}`} onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={unread.length ? `Novidades: ${unread.length} não lida(s)` : 'Novidades'} title="Novidades">
        <Bell />
        {unread.length > 0 && <span className="news-count" aria-hidden="true">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <div className="news-pop frame" role="dialog" aria-label="Novidades">
          <div className="spread"><b>Novidades</b>{unread.length > 0 && <button className="linkish" onClick={() => { marcarLidas(list.map((n) => n.id)); onRead(); }}>marcar todas como lidas</button>}</div>
          {!list.length && <p className="faint" style={{ margin: 0 }}>Nenhuma novidade registrada ainda.</p>}
          <ul className="news-list">
            {shown.map((n) => (
              <li key={n.id} className={unreadIds.has(n.id) ? 'unread' : ''}>
                <button className="news-link" onClick={() => { setOpen(false); onOpen(n.id); }}>
                  <span className="news-kind-s">{TIPO_LABEL[n.tipo]} · {dataBrasilia(n.data, false)}</span>
                  <span className="news-t">{n.titulo}</span>
                  <span className="faint">{n.resumo}</span>
                </button>
                {unreadIds.has(n.id) && <button className="linkish news-mark" onClick={() => { marcarLidas([n.id]); onRead(); }}>marcar como lida</button>}
              </li>
            ))}
          </ul>
          <button className="btn sm block" onClick={() => { setOpen(false); onOpen(); }}>Ver todas as atualizações</button>
        </div>
      )}
    </div>
  );
}

/** popup automático da novidade mais recente (uma vez). Fechar = ler depois (continua não lida). */
export function NewsPopup({ n, onClose, onOpen, onRead }: { n: Novidade; onClose: () => void; onOpen: (id: string) => void; onRead: () => void }) {
  const [off, setOff] = useState(popupDesligado());
  const later = () => { popupMostrado(n); onClose(); };
  return (
    <Modal title="Novidades do RagnaForge" onClose={later}>
      <NewsEntry n={n} compact />
      <label className="check"><input type="checkbox" checked={off} onChange={(e) => { setOff(e.target.checked); setPopupDesligado(e.target.checked); }} /> não abrir automaticamente</label>
      <div className="row news-popup-actions">
        <button className="btn" onClick={() => { popupMostrado(n); marcarLidas([n.id]); onRead(); onClose(); }}>Marcar como lida</button>
        <button className="btn" onClick={later}>Ler depois</button>
        <button className="btn on" onClick={() => { popupMostrado(n); onClose(); onOpen(n.id); }}>Ver detalhes</button>
      </div>
    </Modal>
  );
}

type Filtros = { q: string; tipo: 'todas' | Novidade['tipo']; suporte: 'todos' | NotaItem['suporte']; periodo: string; classe: string; categoria: string; mudanca: string };
const SEM_FILTRO: Filtros = { q: '', tipo: 'todas', suporte: 'todos', periodo: '', classe: '', categoria: '', mudanca: '' };
const itemFiltrado = (f: Filtros) => !!(f.q || f.suporte !== 'todos' || f.classe || f.categoria || f.mudanca);
/** a entrada do índice pode ter algo que passa nos filtros? (facetas; o texto exato é conferido nos itens) */
function entradaPassa(e: IndiceEntrada, f: Filtros, q: string) {
  if (f.tipo !== 'todas' && e.tipo !== f.tipo) return false;
  if (f.periodo && !(e.periodo === f.periodo || e.periodo.startsWith(`${f.periodo}-`))) return false;
  if (f.classe && !e.classes.includes(f.classe)) return false;
  if (f.categoria && !e.categorias.includes(f.categoria)) return false;
  if (f.mudanca && !e.mudancas.includes(f.mudanca)) return false;
  if (f.suporte !== 'todos' && !e.suportes[f.suporte]) return false;
  if (q && !norm(`${e.titulo} ${e.resumo} ${e.termos} ${e.versaoApp ?? ''}`).includes(q)) return false;
  return true;
}
/** itens da novidade que passam nos filtros (busca no título da novidade mostra todos os itens dela) */
function itensFiltrados(n: Novidade, f: Filtros, q: string): NotaItem[] {
  const tituloBate = q && norm(`${n.titulo} ${n.versaoApp ?? ''}`).includes(q);
  return n.itens.filter((i) => (f.suporte === 'todos' || i.suporte === f.suporte)
    && (!f.classe || i.classe === f.classe) && (!f.categoria || i.area === f.categoria) && (!f.mudanca || (i.mudanca ?? i.tipo) === f.mudanca)
    && (!q || tituloBate || norm([i.titulo, i.nome, i.classe, ...i.detalhes].filter(Boolean).join(' ')).includes(q)));
}

/** página de atualizações (?novidades[=id]): histórico completo por mês, busca, filtros e endereço por atualização */
export function NewsPage({ indice, focusId, onBack, onFocus, onRead, version, header }: {
  indice: Indice | null; focusId: string; onBack: () => void; onFocus: (id: string | null) => void; onRead: () => void; version: number; header: ReactNode;
}) {
  const [f, setF] = useState<Filtros>(SEM_FILTRO);
  const [loaded, setLoaded] = useState<Record<string, Novidade[]>>({});
  const [loading, setLoading] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState('');
  const [linkVisivel, setLinkVisivel] = useState<{ id: string; url: string } | null>(null);
  void version;
  const entradas = indice?.novidades ?? [];
  const q = norm(f.q.trim());
  const load = (p: string) => {
    if (loaded[p] || loading.has(p)) return;
    setLoading((s) => new Set(s).add(p));
    fetchPeriodo(p).then((list) => { setLoaded((l) => ({ ...l, [p]: list })); setLoading((s) => { const n = new Set(s); n.delete(p); return n; }); });
  };
  const focus = focusId ? entradas.find((e) => e.id === focusId) ?? null : null;
  // ao abrir: o mês mais recente; com link próprio, o mês da atualização (e ela conta como lida)
  useEffect(() => {
    if (!indice) return;
    if (focus) { load(focus.periodo); marcarLidas([focus.id]); onRead(); window.scrollTo(0, 0); } else if (indice.periodos[0]) load(indice.periodos[0].periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indice, focusId]);
  const visiveis = focus ? [focus] : entradas.filter((e) => entradaPassa(e, f, q));
  // com algum filtro ativo, os meses das novidades que podem bater são carregados (só na página, nunca ao abrir o app)
  const algumFiltro = JSON.stringify(f) !== JSON.stringify(SEM_FILTRO);
  const precisa = useMemo(() => (algumFiltro && !focus ? [...new Set(visiveis.map((e) => e.periodo))] : []), [f, indice]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { for (const p of precisa) load(p); }, [precisa]); // eslint-disable-line react-hooks/exhaustive-deps

  const opts = useMemo(() => {
    const u = (k: 'classes' | 'categorias' | 'mudancas') => [...new Set(entradas.flatMap((e) => e[k]))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const anos = [...new Set(entradas.map((e) => e.periodo.slice(0, 4)))].sort().reverse();
    return { classes: u('classes'), categorias: u('categorias'), mudancas: u('mudancas'), anos, periodos: indice?.periodos.map((p) => p.periodo) ?? [] };
  }, [indice]); // eslint-disable-line react-hooks/exhaustive-deps
  const unread = new Set(naoLidas(entradas).map((n) => n.id));
  const cnt = (k: NotaItem['suporte']) => entradas.reduce((a, n) => a + (n.suportes[k] ?? 0), 0);
  const share = async (id: string) => {
    const url = linkNovidade(id);
    // sem acesso à área de transferência, o endereço aparece num campo para copiar (sem diálogo do navegador)
    try { await navigator.clipboard.writeText(url); setCopied(id); } catch { setLinkVisivel({ id, url }); return; }
    setTimeout(() => setCopied((c) => (c === id ? '' : c)), 2500);
  };
  const toggle = (id: string) => { if (unread.has(id)) marcarLidas([id]); else marcarNaoLida(id); onRead(); };
  const set = (p: Partial<Filtros>) => setF((x) => ({ ...x, ...p }));

  // agrupado por mês (mais recente primeiro)
  const porMes: [string, IndiceEntrada[]][] = [];
  for (const e of visiveis) { const g = porMes.find(([p]) => p === e.periodo); if (g) g[1].push(e); else porMes.push([e.periodo, [e]]); }
  let mostradas = 0;
  const blocos = porMes.map(([p, es]) => {
    const full = loaded[p];
    const rows = es.map((e) => {
      const n = full?.find((x) => x.id === e.id);
      if (!n) {
        mostradas++;
        return (
          <li key={e.id} className={`news-row${unread.has(e.id) ? ' unread' : ''}`}>
            <span className="news-kind-s">{TIPO_LABEL[e.tipo]} · {dataBrasilia(e.data, false)}</span>
            <button className="news-row-t linkish" onClick={() => onFocus(e.id)}>{e.titulo}</button>
            <span className="faint">{e.resumo}</span>
          </li>
        );
      }
      const its = focus ? n.itens : itensFiltrados(n, f, q);
      if (!its.length && itemFiltrado(f)) return null;
      mostradas++;
      return <li key={e.id} className="news-li"><NewsEntry n={n} itens={its} unread={unread.has(n.id)} onToggleRead={() => toggle(n.id)} onShare={() => share(n.id)} shared={copied === n.id} link={linkVisivel?.id === n.id ? linkVisivel.url : undefined} /></li>;
    }).filter(Boolean);
    if (!rows.length) return null;
    return (
      <section key={p} className="news-month" aria-labelledby={`mes-${p}`}>
        <div className="news-month-h">
          <h3 id={`mes-${p}`}>{nomePeriodo(p)}</h3>
          <span className="faint">{es.length} atualização(ões)</span>
          {!full && <button className="btn sm" onClick={() => load(p)} disabled={loading.has(p)}>{loading.has(p) ? 'Carregando…' : 'Carregar detalhes do mês'}</button>}
        </div>
        <ul className="news-month-list">{rows}</ul>
      </section>
    );
  }).filter(Boolean);

  return (
    <div className="news-page">
      {header}
      <main className="news-main">
        <div className="news-top">
          <div>
            <h2 style={{ margin: 0 }}>Atualizações</h2>
            <p className="faint" style={{ margin: '2px 0 0' }}>Histórico completo do RagnaForge e dos dados do RagnaIdle. As notas dos dados e das mecânicas são geradas das diferenças reais entre versões; as do aplicativo, do changelog.</p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {unread.size > 0 && <button className="btn" onClick={() => { marcarLidas(entradas.map((e) => e.id)); onRead(); }}>Marcar todas como lidas</button>}
            <button className="btn" onClick={onBack}>Voltar ao simulador</button>
          </div>
        </div>
        {focus ? (
          <div className="notice news-focus">
            <span>Mostrando uma atualização (endereço próprio).</span>
            <button className="btn sm" onClick={() => onFocus(null)}>Ver todas as atualizações</button>
          </div>
        ) : (
          <div className="news-filters" role="search">
            <label className="news-f news-q"><span className="field">Pesquisar</span>
              <input className="input" type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Classe, habilidade, item, carta ou gema" aria-label="Pesquisar nas atualizações" />
            </label>
            <label className="news-f"><span className="field">Data</span>
              <select className="input" value={f.periodo} onChange={(e) => set({ periodo: e.target.value })} aria-label="Filtrar por data">
                <option value="">Todo o período</option>
                {opts.anos.map((a) => (
                  <optgroup key={a} label={a}>
                    <option value={a}>Ano de {a}</option>
                    {opts.periodos.filter((p) => p.startsWith(a)).map((p) => <option key={p} value={p}>{nomePeriodo(p)}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="news-f"><span className="field">Classe</span>
              <select className="input" value={f.classe} onChange={(e) => set({ classe: e.target.value })} aria-label="Filtrar por classe">
                <option value="">Todas</option>
                {opts.classes.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="news-f"><span className="field">Categoria</span>
              <select className="input" value={f.categoria} onChange={(e) => set({ categoria: e.target.value })} aria-label="Filtrar por categoria">
                <option value="">Todas</option>
                {opts.categorias.map((c) => <option key={c} value={c}>{CATEGORIA_LABEL[c] ?? c}</option>)}
              </select>
            </label>
            <label className="news-f"><span className="field">Tipo de alteração</span>
              <select className="input" value={f.mudanca} onChange={(e) => set({ mudanca: e.target.value })} aria-label="Filtrar por tipo de alteração">
                <option value="">Todos</option>
                {opts.mudancas.map((c) => <option key={c} value={c}>{MUDANCA_LABEL[c] ?? c}</option>)}
              </select>
            </label>
            <div className="news-f"><span className="field">Origem</span>
              <div className="seg three" role="radiogroup" aria-label="tipo de novidade">
                {(['todas', 'dados', 'aplicativo'] as const).map((k) => (
                  <button key={k} role="radio" aria-checked={f.tipo === k} className={f.tipo === k ? 'on' : ''} onClick={() => set({ tipo: k })}>{k === 'todas' ? 'Todas' : TIPO_LABEL[k]}</button>
                ))}
              </div>
            </div>
            <div className="news-f news-sup"><span className="field">Suporte no RagnaForge</span>
              <div className="seg four" role="radiogroup" aria-label="suporte no RagnaForge">
                {(['todos', 'suportado', 'nao-suportado', 'em-revisao'] as const).map((k) => (
                  <button key={k} role="radio" aria-checked={f.suporte === k} className={f.suporte === k ? 'on' : ''} onClick={() => set({ suporte: k })}>{k === 'todos' ? 'Todos' : `${SUPORTE_LABEL[k]} (${cnt(k)})`}</button>
                ))}
              </div>
            </div>
            {algumFiltro && <button className="btn sm news-clear" onClick={() => setF(SEM_FILTRO)}>Limpar filtros</button>}
          </div>
        )}
        {!indice && <p className="faint">Não foi possível carregar o histórico de atualizações.</p>}
        {indice && focusId && !focus && <p className="faint">Atualização não encontrada. <button className="linkish" onClick={() => onFocus(null)}>Ver todas</button></p>}
        {indice && !blocos.length && !(focusId && !focus) && (precisa.some((p) => !loaded[p]) ? <p className="faint">Carregando…</p> : <p className="faint">Nada com esses filtros.</p>)}
        {blocos}
        <span className="sr-only" aria-live="polite">{indice ? `${mostradas} atualização(ões) mostradas` : ''}</span>
      </main>
    </div>
  );
}

