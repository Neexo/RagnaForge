// Central de Novidades: sino no topo (contagem de não lidas + painel com as últimas), popup automático (uma vez
// por novidade recente) e a página de atualizações (?novidades) com o histórico completo e filtros.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal } from './common';
import {
  dataBrasilia, marcarLidas, naoLidas, popupMostrado, popupDesligado, setPopupDesligado, SUPORTE_LABEL,
  type NotaItem, type Novidade,
} from '../utils/novidades';

/** texto com `código` (nomes de campos do jogo) */
function Txt({ t }: { t: string }) {
  const parts = t.split('`');
  return <>{parts.map((p, i) => (i % 2 ? <code key={i}>{p}</code> : <span key={i}>{p}</span>))}</>;
}

export function SupportBadge({ s }: { s: NotaItem['suporte'] }) {
  return <span className={`sup-badge sup-${s}`}>{SUPORTE_LABEL[s]}</span>;
}

const TIPO_LABEL: Record<Novidade['tipo'], string> = { dados: 'Jogo e dados', aplicativo: 'Aplicativo' };

function Item({ it }: { it: NotaItem }) {
  return (
    <li className="news-item">
      <div className="spread" style={{ alignItems: 'start', gap: 8 }}>
        <b><Txt t={it.titulo} /></b>
        <SupportBadge s={it.suporte} />
      </div>
      {it.detalhes.length > 0 && <ul className="news-det">{it.detalhes.map((d, i) => <li key={i}><Txt t={d} /></li>)}</ul>}
      {it.motivoSuporte && <div className="faint"><Txt t={it.motivoSuporte} /></div>}
    </li>
  );
}

export function NewsEntry({ n, compact }: { n: Novidade; compact?: boolean }) {
  const itens = compact ? n.itens.slice(0, 4) : n.itens;
  return (
    <article className="news-entry" aria-labelledby={`nv-${n.id}`}>
      <div className="news-head">
        <span className={`news-kind kind-${n.tipo}`}>{TIPO_LABEL[n.tipo]}</span>
        <time className="faint" dateTime={n.data}>{dataBrasilia(n.data)}</time>
      </div>
      <h3 id={`nv-${n.id}`}>{n.titulo}</h3>
      <p className="faint" style={{ margin: 0 }}>{n.resumo}{n.dados ? ` · dados ${n.dados}` : ''}</p>
      <ul className="news-items">{itens.map((it, i) => <Item key={i} it={it} />)}</ul>
      {compact && n.itens.length > itens.length && <div className="faint">+ {n.itens.length - itens.length} item(ns) na página de atualizações</div>}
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

/** sino com a contagem de não lidas e o painel das últimas novidades */
export function NewsBell({ list, version, onOpenPage, onRead }: { list: Novidade[]; version: number; onOpenPage: () => void; onRead: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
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
            {list.slice(0, 5).map((n) => (
              <li key={n.id} className={unreadIds.has(n.id) ? 'unread' : ''}>
                <button className="news-link" onClick={() => { marcarLidas([n.id]); onRead(); setOpen(false); onOpenPage(); }}>
                  <span className="news-kind-s">{TIPO_LABEL[n.tipo]} · {dataBrasilia(n.data, false)}</span>
                  <span className="news-t">{n.titulo}</span>
                  <span className="faint">{n.resumo}</span>
                </button>
              </li>
            ))}
          </ul>
          <button className="btn sm block" onClick={() => { setOpen(false); onOpenPage(); }}>Ver todas as atualizações</button>
        </div>
      )}
    </div>
  );
}

/** popup automático da novidade mais recente (uma vez) */
export function NewsPopup({ n, onClose, onOpenPage }: { n: Novidade; onClose: () => void; onOpenPage: () => void }) {
  const [off, setOff] = useState(popupDesligado());
  const close = () => { popupMostrado(n); marcarLidas([n.id]); setPopupDesligado(off); onClose(); };
  return (
    <Modal title="Novidades do RagnaForge" onClose={close}>
      <NewsEntry n={n} compact />
      <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
        <label className="check"><input type="checkbox" checked={off} onChange={(e) => setOff(e.target.checked)} /> não abrir automaticamente</label>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn" onClick={() => { close(); onOpenPage(); }}>Ver todas as atualizações</button>
          <button className="btn" onClick={close}>Fechar</button>
        </span>
      </div>
    </Modal>
  );
}

/** página de atualizações (?novidades): histórico completo com filtros */
export function NewsPage({ list, onBack, header }: { list: Novidade[]; onBack: () => void; header: ReactNode }) {
  const [f, setF] = useState<'todas' | Novidade['tipo']>('todas');
  const [s, setS] = useState<'todos' | NotaItem['suporte']>('todos');
  useEffect(() => { marcarLidas(list.map((n) => n.id)); }, [list]);
  const shown = list
    .filter((n) => f === 'todas' || n.tipo === f)
    .map((n) => (s === 'todos' ? n : { ...n, itens: n.itens.filter((i) => i.suporte === s) }))
    .filter((n) => n.itens.length > 0 || s === 'todos');
  const cnt = (k: NotaItem['suporte']) => list.reduce((a, n) => a + n.itens.filter((i) => i.suporte === k).length, 0);
  return (
    <div className="news-page">
      {header}
      <main className="news-main">
        <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 style={{ margin: 0 }}>Atualizações</h2>
            <p className="faint" style={{ margin: '2px 0 0' }}>Histórico completo do RagnaForge e dos dados do RagnaIdle. As notas dos dados e das mecânicas são geradas das diferenças reais entre versões; as do aplicativo, do changelog.</p>
          </div>
          <button className="btn" onClick={onBack}>Voltar ao simulador</button>
        </div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="seg three" role="radiogroup" aria-label="tipo de novidade" style={{ minWidth: 300 }}>
            {(['todas', 'dados', 'aplicativo'] as const).map((k) => (
              <button key={k} role="radio" aria-checked={f === k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{k === 'todas' ? 'Todas' : TIPO_LABEL[k]}</button>
            ))}
          </div>
          <div className="seg four" role="radiogroup" aria-label="suporte no RagnaForge" style={{ minWidth: 420 }}>
            {(['todos', 'suportado', 'nao-suportado', 'em-revisao'] as const).map((k) => (
              <button key={k} role="radio" aria-checked={s === k} className={s === k ? 'on' : ''} onClick={() => setS(k)}>{k === 'todos' ? 'Todos' : `${SUPORTE_LABEL[k]} (${cnt(k)})`}</button>
            ))}
          </div>
        </div>
        {!shown.length && <p className="faint">Nada com esses filtros.</p>}
        {shown.map((n) => <NewsEntry key={n.id} n={n} />)}
      </main>
    </div>
  );
}
