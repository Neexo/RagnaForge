// Central de Novidades: Patch Notes do RagnaIdle e novidades do RagnaForge, em janelas no estilo clássico do Ragnarok.
//  - Popup: resumo da atualização mais recente DO JOGO (conteúdos novos em cartões, buffs e nerfs, mecânicas).
//  - Sino: não lidas, separadas por origem (RagnaIdle / RagnaForge).
//  - Página (?novidades): abas por origem, histórico por mês, pesquisa, filtros, endereço próprio por atualização e
//    por item (?novidades=<id>&item=<chave>), com a janela de detalhes do item.
// Tudo é desenhado a partir dos campos gerados das diferenças reais (conteudo, valores, explicacao): nenhum componente
// é específico de uma carta, habilidade ou atualização.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RARITY } from '../utils/format';
import {
  CATEGORIA_LABEL, dataBrasilia, fetchPeriodo, linkNovidade, marcarLidas, marcarNaoLida, MUDANCA_LABEL, naoLidas, nomePeriodo, norm,
  popupDesligado, popupMostrado, setPopupDesligado, SUPORTE_LABEL, type Indice, type IndiceEntrada, type NotaItem, type Novidade,
} from '../utils/novidades';
import { ItemIcon, SkillIcon, ThemeToggle } from './common';
import type { Valor } from '../types/novidades';

const BASE = import.meta.env.BASE_URL;
/** texto com `código` (valor sem descrição conhecida) */
function Txt({ t }: { t: string }) {
  const parts = t.split('`');
  return <>{parts.map((p, i) => (i % 2 ? <code key={i}>{p}</code> : <span key={i}>{p}</span>))}</>;
}

// ---------- classificação visual ----------
type Selo = 'novo' | 'buff' | 'nerf' | 'misto' | 'rework' | 'ajuste' | 'removido';
const SELO_TXT: Record<Selo, string> = { novo: 'NOVO', buff: 'BUFF', nerf: 'NERF', misto: 'MISTO', rework: 'REWORK', ajuste: 'AJUSTE', removido: 'REMOVIDO' };
/** selo de um item: conteúdo novo, direção da mudança, ou ajuste (regras e mecânicas) */
export function seloDe(it: NotaItem): Selo | null {
  if (it.area === 'aplicativo') return null;
  if (it.tipo === 'novo') return 'novo';
  if (it.tipo === 'removido') return 'removido';
  if (it.tipo === 'alterado') return it.mudanca ?? 'ajuste';
  return 'ajuste';
}
function Selo({ k }: { k: Selo }) {
  return <span className={`pn-selo selo-${k}`}>{SELO_TXT[k]}</span>;
}
/** seções de uma atualização do jogo */
function secoes(itens: NotaItem[]) {
  const s = { novos: [] as NotaItem[], balanco: [] as NotaItem[], mecanicas: [] as NotaItem[], removidos: [] as NotaItem[] };
  for (const it of itens) {
    const k = seloDe(it);
    if (k === 'novo') s.novos.push(it);
    else if (k === 'removido') s.removidos.push(it);
    else if (it.tipo === 'alterado' && k !== 'ajuste') s.balanco.push(it);
    else s.mecanicas.push(it);
  }
  return s;
}
const plural = (n: number, a: string, b: string) => `${n} ${n === 1 ? a : b}`;
/** contagens em linguagem de jogo (sem termos técnicos) */
function contagens(itens: NotaItem[]): string[] {
  const s = secoes(itens);
  const c = (k: Selo) => s.balanco.filter((i) => seloDe(i) === k).length;
  const nao = itens.filter((i) => i.suporte === 'nao-suportado').length;
  return [
    s.novos.length && plural(s.novos.length, 'conteúdo novo', 'conteúdos novos'),
    c('buff') && plural(c('buff'), 'buff', 'buffs'), c('nerf') && plural(c('nerf'), 'nerf', 'nerfs'),
    c('misto') && plural(c('misto'), 'alteração mista', 'alterações mistas'), c('rework') && plural(c('rework'), 'rework', 'reworks'),
    s.mecanicas.length && plural(s.mecanicas.length, 'ajuste de mecânica', 'ajustes de mecânica'),
    s.removidos.length && plural(s.removidos.length, 'remoção', 'remoções'),
    nao && plural(nao, 'ainda não calculado no RagnaForge', 'ainda não calculados no RagnaForge'),
  ].filter(Boolean) as string[];
}

/** suporte em linguagem simples: só aparece quando o RagnaForge ainda não calcula (ou está em análise) */
function Suporte({ it, full }: { it: NotaItem; full?: boolean }) {
  if (it.area === 'aplicativo') return null;
  // passou a ser calculado depois do anúncio: aparece sempre (o anúncio original fica como estava)
  if (it.suporte === 'suportado' && it.suportadoDesde) return <p className="pn-sup ok"><span className="pn-sup-chip suportado">Agora calculado</span> Calculado pelo RagnaForge desde a v{it.suportadoDesde.versao}.</p>;
  if (it.suporte === 'suportado') return full ? <p className="pn-sup ok">Calculado pelo RagnaForge.</p> : null;
  const txt = it.suporte === 'em-revisao' ? 'Em análise: ainda não entra nos cálculos do RagnaForge.'
    : it.medida?.fora ? 'O RagnaForge ainda não simula este sistema: não entra nos cálculos.' : 'Ainda não entra nos cálculos do RagnaForge.';
  return <p className={`pn-sup ${it.suporte}`}><span className={`pn-sup-chip ${it.suporte}`}>{SUPORTE_LABEL[it.suporte]}</span> {txt}</p>;
}

/**
 * Imagem ORIGINAL do RagnaIdle pelo sistema de ícones do app (manifestos): cartas (com a imagem padrão de carta do
 * jogo), equipamentos e consumíveis (ItemIcon), habilidades (SkillIcon); sem recurso no jogo, as iniciais do nome,
 * como no resto do app. Nenhuma imagem é criada para a Central.
 */
function ArteOriginal({ it, sm }: { it: NotaItem; sm?: boolean }) {
  const id = it.ids?.[0];
  if (id && it.area === 'habilidades') return <SkillIcon id={id} cls={`sk-icon pn-sk${sm ? ' sm' : ''}`} />;
  if (id && (it.area === 'cartas' || it.area === 'equipamentos' || it.area === 'consumíveis')) return <ItemIcon aegis={id} sm={sm} />;
  if (it.conteudo?.imagem) return <img className="pn-img" src={`${BASE}${it.conteudo.imagem}`} alt="" width={sm ? 28 : 48} height={sm ? 28 : 48} />;
  return <ItemIcon aegis={id ?? it.nome ?? it.titulo} sm={sm} />;
}

// ---------- itens ----------
const TIPO_NOME: Record<string, string> = { carta: 'Carta', equipamento: 'Equipamento', habilidade: 'Habilidade', gema: 'Gema', consumível: 'Consumível', pet: 'Pet' };
/** cartão de um conteúdo novo (carta, equipamento, habilidade, gema...) */
function ConteudoCard({ it, compact, onOpen }: { it: NotaItem; compact?: boolean; onOpen?: () => void }) {
  const c = it.conteudo;
  const efeitos = c?.efeitos ?? it.detalhes;
  const mostrar = compact ? efeitos.slice(0, 6) : efeitos;
  const tipo = c ? TIPO_NOME[c.tipo] ?? c.tipo : CATEGORIA_LABEL[it.area] ?? it.area;
  return (
    <article className={`pn-card${c?.raridade ? ` r-${c.raridade}` : ''}`}>
      <div className="pn-art"><ArteOriginal it={it} /></div>
      <div className="pn-card-body">
        <div className="pn-card-top"><Selo k="novo" /><span className="pn-kind">{tipo}{it.classe ? ` · ${it.classe}` : ''}</span></div>
        <h4 className="pn-name">{it.nome ?? it.titulo}</h4>
        {(c?.raridade || c?.slot) && (
          <div className="pn-meta">
            {c?.raridade && <span className="rtext pn-rar">{RARITY[c.raridade] ?? c.raridade}</span>}
            {c?.raridade && c?.slot && <span aria-hidden="true"> · </span>}
            {c?.slot && <span>{c.tipo === 'carta' ? `Encaixe: ${c.slot}` : c.slot}</span>}
          </div>
        )}
        <ul className="pn-fx">{mostrar.map((e, i) => <li key={i}><Txt t={e} /></li>)}</ul>
        {compact && efeitos.length > mostrar.length && <div className="faint">+ {efeitos.length - mostrar.length} efeito(s)</div>}
        {c?.obtencao && <p className="pn-obt"><b>Como obter:</b> {c.obtencao}</p>}
        <Suporte it={it} />
        {onOpen && <button className="linkish pn-open" onClick={onOpen}>Ver detalhes</button>}
      </div>
    </article>
  );
}

/** valores de uma alteração: nome · antes → depois (verde melhora, vermelho piora) */
function Valores({ it, max }: { it: NotaItem; max?: number }) {
  const vals: Valor[] = it.valores ?? it.detalhes.map((t) => ({ nome: t, texto: t, dir: 0 as const }));
  const lista = (vs: typeof vals) => (
    <ul className="pn-vals">
      {vs.map((v, i) => (
        <li key={i} className={v.dir > 0 ? 'up' : v.dir < 0 ? 'down' : ''}>
          {v.de !== undefined ? (
            <><span className="pn-vn"><Txt t={v.nome} /></span> <span className="pn-de">{v.de}</span> <span aria-hidden="true">→</span><span className="sr-only">para</span> <b className="pn-para">{v.para}</b>
              {v.dir !== 0 && <span className="pn-dir" aria-label={v.dir > 0 ? 'melhorou' : 'piorou'}>{v.dir > 0 ? '▲' : '▼'}</span>}</>
          ) : <Txt t={v.texto} />}
        </li>
      ))}
    </ul>
  );
  if (!max || vals.length <= max) return lista(vals);
  return <>{lista(vals.slice(0, max))}<details className="pn-more"><summary>Ver todas as {vals.length} mudanças</summary>{lista(vals.slice(max))}</details></>;
}
/** buff, nerf, misto ou rework */
function BalancoRow({ it, onOpen, max = 4 }: { it: NotaItem; onOpen?: () => void; max?: number }) {
  const k = seloDe(it)!;
  const valores = it.valores?.length ? it.valores : null;
  return (
    <li className={`pn-row pn-bal bal-${k}`}>
      <Selo k={k} />
      <div className="pn-row-body">
        <div className="pn-row-t">{(it.area === 'habilidades' || it.area === 'cartas' || it.area === 'equipamentos') && <span className="pn-row-ico"><ArteOriginal it={it} sm /></span>}{it.classe && <span className="pn-class">{it.classe}</span>}<b>{it.nome ?? it.titulo}</b>{onOpen && <button className="linkish pn-open" onClick={onOpen}>Ver detalhes</button>}</div>
        {k === 'rework' && valores && valores.length > 2
          ? <details className="pn-more"><summary>Mudanças na mecânica ({valores.length})</summary><Valores it={it} /></details>
          : valores ? <Valores it={it} max={max} /> : <p className="pn-expl"><Txt t={it.titulo} /></p>}
        <Suporte it={it} />
      </div>
    </li>
  );
}
/** ajuste de mecânica ou regra: bloco compacto */
function MecanicaRow({ it, onOpen }: { it: NotaItem; onOpen?: () => void }) {
  const k = seloDe(it)!;
  return (
    <li className={`pn-row pn-mec${it.suporte !== 'suportado' ? ` pn-${it.suporte}` : ''}`}>
      <Selo k={k} />
      <div className="pn-row-body">
        <div className="pn-row-t"><b>{(it.nome ?? it.titulo).replace(/^./, (c) => c.toUpperCase())}</b>{onOpen && <button className="linkish pn-open" onClick={onOpen}>Ver detalhes</button>}</div>
        <p className="pn-expl"><Txt t={it.explicacao ?? (it.valores?.map((v) => v.texto).join('; ') || it.titulo)} /></p>
        <Suporte it={it} />
      </div>
    </li>
  );
}

/** Patch Notes de uma atualização do jogo (popup: resumo; página: completo) */
function PatchNote({ n, itens, modo, onOpenItem }: { n: Novidade; itens?: NotaItem[]; modo: 'popup' | 'pagina'; onOpenItem?: (it: NotaItem) => void }) {
  const lista = itens ?? n.itens;
  const s = secoes(lista);
  const popup = modo === 'popup';
  const abrir = (it: NotaItem) => (onOpenItem && it.chave ? () => onOpenItem(it) : undefined);
  const balanco = popup ? s.balanco.slice(0, 5) : s.balanco;
  const mecs = popup ? s.mecanicas.slice(0, 6) : s.mecanicas;
  return (
    <div className="pn">
      {s.novos.length > 0 && (
        <section className="pn-sec" aria-label="Conteúdos novos">
          <h4 className="pn-sec-h">Conteúdos novos</h4>
          <div className="pn-cards">{s.novos.map((it) => <ConteudoCard key={it.chave ?? it.titulo} it={it} compact={popup} onOpen={abrir(it)} />)}</div>
        </section>
      )}
      {s.balanco.length > 0 && (
        <section className="pn-sec" aria-label="Buffs e nerfs">
          <h4 className="pn-sec-h">Buffs e nerfs</h4>
          <ul className="pn-rows">{balanco.map((it) => <BalancoRow key={it.chave ?? it.titulo} it={it} onOpen={abrir(it)} max={popup ? 2 : 4} />)}</ul>
          {popup && s.balanco.length > balanco.length && <p className="faint pn-mais">+ {s.balanco.length - balanco.length} alteração(ões) nos detalhes</p>}
        </section>
      )}
      {s.mecanicas.length > 0 && (
        <section className="pn-sec" aria-label="Mecânicas e ajustes">
          <h4 className="pn-sec-h">Mecânicas e ajustes</h4>
          <ul className="pn-rows">{mecs.map((it) => <MecanicaRow key={it.chave ?? it.titulo} it={it} onOpen={abrir(it)} />)}</ul>
          {popup && s.mecanicas.length > mecs.length && <p className="faint pn-mais">+ {s.mecanicas.length - mecs.length} ajuste(s) nos detalhes</p>}
        </section>
      )}
      {s.removidos.length > 0 && (
        <section className="pn-sec" aria-label="Removidos do jogo">
          <h4 className="pn-sec-h">Removidos do jogo</h4>
          <ul className="pn-rows">{s.removidos.map((it) => <MecanicaRow key={it.chave ?? it.titulo} it={{ ...it, explicacao: 'Builds salvas com este conteúdo abrem sem ele, com aviso.' }} onOpen={abrir(it)} />)}</ul>
        </section>
      )}
    </div>
  );
}

/** novidades do aplicativo: novidades e correções em destaque; melhorias recolhidas */
function AppNotes({ n, itens }: { n: Novidade; itens?: NotaItem[] }) {
  const lista = itens ?? n.itens;
  return (
    <div className="pn">
      {lista.map((it) => {
        const lst = <ul className="pn-fx">{it.detalhes.map((d, i) => <li key={i}><Txt t={d} /></li>)}</ul>;
        return (
          <section key={it.chave ?? it.titulo} className="pn-sec">
            {it.tipo === 'melhoria' && it.detalhes.length > 3
              ? <details className="pn-more"><summary className="pn-sec-h">{it.titulo} ({it.detalhes.length})</summary>{lst}</details>
              : <><h4 className="pn-sec-h">{it.titulo}</h4>{lst}</>}
          </section>
        );
      })}
    </div>
  );
}

// ---------- janela no estilo do Ragnarok ----------
function RoJanela({ titulo, onClose, children, rodape, app, label }: { titulo: ReactNode; onClose?: () => void; children: ReactNode; rodape?: ReactNode; app?: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  const win = (
    <div className={`ro-win${app ? ' ro-app' : ''}${onClose ? ' ro-modal' : ''}`} role={onClose ? 'dialog' : undefined} aria-modal={onClose ? true : undefined} aria-label={label} ref={ref} tabIndex={onClose ? -1 : undefined}>
      <header className="ro-title">
        <span className="ro-title-t">{titulo}</span>
        {onClose && <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}><ThemeToggle /><button className="ro-x" onClick={onClose} aria-label="Fechar">✕</button></span>}
      </header>
      <div className="ro-body">{children}</div>
      {rodape && <footer className="ro-foot">{rodape}</footer>}
    </div>
  );
  if (!onClose) return win;
  return <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>{win}</div>;
}
/** cabeçalho de uma atualização: título, data e contagens */
function Cabecalho({ n, extra }: { n: Novidade; extra?: ReactNode }) {
  const chips = n.tipo === 'dados' ? contagens(n.itens) : [];
  return (
    <div className="pn-head">
      <div className="pn-head-t">
        <h3 id={`nv-${n.id}`}>{n.titulo}</h3>
        <time className="faint" dateTime={n.data}>{dataBrasilia(n.data)}</time>
        {n.revisao === 'pendente' && <span className="pn-sup-chip em-revisao">Em análise</span>}
      </div>
      {chips.length > 0 && <ul className="pn-chips">{chips.map((c) => <li key={c}>{c}</li>)}</ul>}
      {extra}
    </div>
  );
}

// ---------- sino ----------
function Bell() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
    </svg>
  );
}
const ORIGEM: Record<Novidade['tipo'], string> = { dados: 'RagnaIdle', aplicativo: 'RagnaForge' };
/** sino com a contagem de não lidas e o painel por origem (só o índice: nada de histórico completo) */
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
  const grupo = (t: Novidade['tipo']) => {
    const doTipo = list.filter((n) => n.tipo === t);
    const nl = doTipo.filter((n) => unreadIds.has(n.id));
    return [...nl, ...doTipo.filter((n) => !unreadIds.has(n.id))].slice(0, Math.max(3, nl.length));
  };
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
          {(['dados', 'aplicativo'] as const).map((t) => {
            const g = grupo(t);
            if (!g.length) return null;
            return (
              <section key={t} className="news-pop-sec" aria-label={ORIGEM[t]}>
                <h4 className={`news-pop-h o-${t}`}>{ORIGEM[t]}</h4>
                <ul className="news-list">
                  {g.map((n) => (
                    <li key={n.id} className={unreadIds.has(n.id) ? 'unread' : ''}>
                      <button className="news-link" onClick={() => { setOpen(false); onOpen(n.id); }}>
                        <span className="news-kind-s">{dataBrasilia(n.data, false)}</span>
                        <span className="news-t">{n.titulo}</span>
                      </button>
                      {unreadIds.has(n.id) && <button className="linkish news-mark" onClick={() => { marcarLidas([n.id]); onRead(); }}>marcar como lida</button>}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <button className="btn sm block" onClick={() => { setOpen(false); onOpen(); }}>Ver todas as atualizações</button>
        </div>
      )}
    </div>
  );
}

// ---------- popup ----------
/** aberturas já registradas nesta sessão (o React monta duas vezes em desenvolvimento) */
const registradas = new Set<string>();
/** popup automático da atualização mais recente do jogo (uma vez). Fechar = ler depois (continua não lida). */
export function NewsPopup({ n, onClose, onOpen, onRead }: { n: Novidade; onClose: () => void; onOpen: (id: string, item?: string) => void; onRead: () => void }) {
  const [off, setOff] = useState(popupDesligado());
  // a abertura conta quando o popup APARECE (recarregar sem fechar não reabre além da regra); uma vez por sessão
  useEffect(() => { if (!registradas.has(n.id)) { registradas.add(n.id); popupMostrado(n); } }, [n]);
  const later = () => onClose();
  return (
    <RoJanela label="Novidades do RagnaIdle" titulo="Novidades do RagnaIdle" onClose={later} rodape={(
      <>
        <label className="check"><input type="checkbox" checked={off} onChange={(e) => { setOff(e.target.checked); setPopupDesligado(e.target.checked); }} /> não abrir automaticamente</label>
        <span className="row news-popup-actions">
          <button className="btn" onClick={() => { marcarLidas([n.id]); onRead(); onClose(); }}>Marcar como lida</button>
          <button className="btn" onClick={later}>Ler depois</button>
          <button className="btn on" onClick={() => { onClose(); onOpen(n.id); }}>Ver todos os detalhes</button>
        </span>
      </>
    )}>
      <Cabecalho n={n} />
      <PatchNote n={n} modo="popup" onOpenItem={(it) => { onClose(); onOpen(n.id, it.chave); }} />
    </RoJanela>
  );
}

// ---------- detalhe de um item ----------
function ItemDetalhe({ n, it, onClose }: { n: Novidade; it: NotaItem; onClose: () => void }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const k = seloDe(it);
  const copiar = async () => {
    const url = linkNovidade(n.id, it.chave);
    try { await navigator.clipboard.writeText(url); setCopiado('ok'); } catch { setCopiado(url); }
  };
  return (
    <RoJanela label={it.nome ?? it.titulo} titulo={<>{k && <Selo k={k} />} {it.nome ?? it.titulo}</>} onClose={onClose} app={n.tipo === 'aplicativo'} rodape={(
      <>
        <span className="faint">{n.titulo}</span>
        <span className="row news-popup-actions">
          <button className="btn" onClick={copiar}>{copiado === 'ok' ? 'Link copiado' : 'Copiar link do item'}</button>
          <button className="btn" onClick={onClose}>Fechar</button>
        </span>
      </>
    )}>
      {copiado && copiado !== 'ok' && <label className="news-link-box"><span className="field">Endereço deste item</span><input className="input" readOnly value={copiado} onFocus={(e) => e.currentTarget.select()} /></label>}
      {k === 'novo' ? <ConteudoCard it={it} /> : it.tipo === 'alterado' && k !== 'ajuste' ? (
        <ul className="pn-rows"><BalancoRow it={it} max={99} /></ul>
      ) : <ul className="pn-rows"><MecanicaRow it={it} /></ul>}
      {it.conteudo?.calculo && (
        <section className="pn-sec"><h4 className="pn-sec-h">No simulador</h4><ul className="pn-fx">{it.conteudo.calculo.map((c, i) => <li key={i}>{c}</li>)}</ul></section>
      )}
      {it.tipo === 'mecanica' && it.detalhes.length > 0 && (
        <section className="pn-sec"><h4 className="pn-sec-h">O que mudou no cálculo do jogo</h4><ul className="pn-fx">{it.detalhes.map((d, i) => <li key={i}><Txt t={d} /></li>)}</ul></section>
      )}
      <Suporte it={it} full />
    </RoJanela>
  );
}

// ---------- página ----------
type Filtros = { q: string; suporte: 'todos' | NotaItem['suporte']; periodo: string; classe: string; categoria: string; mudanca: string };
const SEM_FILTRO: Filtros = { q: '', suporte: 'todos', periodo: '', classe: '', categoria: '', mudanca: '' };
const itemFiltrado = (f: Filtros) => !!(f.q || f.suporte !== 'todos' || f.classe || f.categoria || f.mudanca);
function entradaPassa(e: IndiceEntrada, f: Filtros, q: string) {
  if (f.periodo && !(e.periodo === f.periodo || e.periodo.startsWith(`${f.periodo}-`))) return false;
  if (f.classe && !e.classes.includes(f.classe)) return false;
  if (f.categoria && !e.categorias.includes(f.categoria)) return false;
  if (f.mudanca && !e.mudancas.includes(f.mudanca)) return false;
  if (f.suporte !== 'todos' && !e.suportes[f.suporte]) return false;
  if (q && !norm(`${e.titulo} ${e.resumo} ${e.termos} ${e.versaoApp ?? ''}`).includes(q)) return false;
  return true;
}
const textoItem = (i: NotaItem) => [i.titulo, i.nome, i.classe, i.explicacao, ...i.detalhes, ...(i.conteudo?.efeitos ?? []), i.conteudo?.obtencao, ...(i.valores ?? []).map((v) => v.texto)].filter(Boolean).join(' ');
function itensFiltrados(n: Novidade, f: Filtros, q: string): NotaItem[] {
  const tituloBate = q && norm(`${n.titulo} ${n.versaoApp ?? ''}`).includes(q);
  return n.itens.filter((i) => (f.suporte === 'todos' || i.suporte === f.suporte)
    && (!f.classe || i.classe === f.classe) && (!f.categoria || i.area === f.categoria) && (!f.mudanca || (i.mudanca ?? i.tipo) === f.mudanca)
    && (!q || tituloBate || norm(textoItem(i)).includes(q)));
}

/** página de atualizações (?novidades[=id][&item=chave]): abas RagnaIdle / RagnaForge */
export function NewsPage({ indice, focusId, focusItem, onBack, onFocus, onRead, version, header }: {
  indice: Indice | null; focusId: string; focusItem?: string | null; onBack: () => void; onFocus: (id: string | null, item?: string | null) => void; onRead: () => void; version: number; header: ReactNode;
}) {
  const entradas = indice?.novidades ?? [];
  const focus = focusId ? entradas.find((e) => e.id === focusId) ?? null : null;
  const [aba, setAba] = useState<Novidade['tipo']>(focus?.tipo ?? 'dados');
  const [f, setF] = useState<Filtros>(SEM_FILTRO);
  const [loaded, setLoaded] = useState<Record<string, Novidade[]>>({});
  const [loading, setLoading] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState('');
  const [linkVisivel, setLinkVisivel] = useState<{ id: string; url: string } | null>(null);
  void version;
  const q = norm(f.q.trim());
  const load = (p: string) => {
    if (loaded[p] || loading.has(p)) return;
    setLoading((s) => new Set(s).add(p));
    fetchPeriodo(p).then((list) => { setLoaded((l) => ({ ...l, [p]: list })); setLoading((s) => { const n = new Set(s); n.delete(p); return n; }); });
  };
  const daAba = entradas.filter((e) => e.tipo === aba);
  useEffect(() => { if (focus) setAba(focus.tipo); }, [focus?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // ao abrir: o mês mais recente da aba; com endereço próprio, o mês da atualização (e ela conta como lida)
  useEffect(() => {
    if (!indice) return;
    if (focus) { load(focus.periodo); marcarLidas([focus.id]); onRead(); if (!focusItem) window.scrollTo(0, 0); } else if (daAba[0]) load(daAba[0].periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indice, focusId, aba]);
  const visiveis = focus ? [focus] : daAba.filter((e) => entradaPassa(e, f, q));
  const algumFiltro = JSON.stringify(f) !== JSON.stringify(SEM_FILTRO);
  const precisa = useMemo(() => (algumFiltro && !focus ? [...new Set(visiveis.map((e) => e.periodo))] : []), [f, indice, aba]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { for (const p of precisa) load(p); }, [precisa]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = useMemo(() => {
    const u = (k: 'classes' | 'categorias' | 'mudancas') => [...new Set(daAba.flatMap((e) => e[k]))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const per = [...new Set(daAba.map((e) => e.periodo))].sort().reverse();
    return { classes: u('classes'), categorias: u('categorias'), mudancas: u('mudancas'), anos: [...new Set(per.map((p) => p.slice(0, 4)))], periodos: per };
  }, [indice, aba]); // eslint-disable-line react-hooks/exhaustive-deps
  const unread = new Set(naoLidas(entradas).map((n) => n.id));
  const cnt = (k: NotaItem['suporte']) => daAba.reduce((a, n) => a + (n.suportes[k] ?? 0), 0);
  const share = async (id: string) => {
    const url = linkNovidade(id);
    // sem acesso à área de transferência, o endereço aparece num campo para copiar (sem diálogo do navegador)
    try { await navigator.clipboard.writeText(url); setCopied(id); } catch { setLinkVisivel({ id, url }); return; }
    setTimeout(() => setCopied((c) => (c === id ? '' : c)), 2500);
  };
  const toggle = (id: string) => { if (unread.has(id)) marcarLidas([id]); else marcarNaoLida(id); onRead(); };
  const set = (p: Partial<Filtros>) => setF((x) => ({ ...x, ...p }));
  const trocaAba = (t: Novidade['tipo']) => { setAba(t); setF(SEM_FILTRO); if (focus) onFocus(null); };
  // item aberto (?item=chave)
  const itemAberto = useMemo(() => {
    if (!focus || !focusItem) return null;
    const n = loaded[focus.periodo]?.find((x) => x.id === focus.id);
    const it = n?.itens.find((i) => i.chave === focusItem);
    return n && it ? { n, it } : null;
  }, [focus, focusItem, loaded]);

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
            <span className="news-kind-s">{dataBrasilia(e.data, false)}</span>
            <button className="news-row-t linkish" onClick={() => onFocus(e.id)}>{e.titulo}</button>
          </li>
        );
      }
      const its = focus ? n.itens : itensFiltrados(n, f, q);
      if (!its.length && itemFiltrado(f)) return null;
      mostradas++;
      const acoes = (
        <div className="pn-actions">
          {unread.has(n.id) && <span className="news-unread">Não lida</span>}
          <button className="linkish" onClick={() => toggle(n.id)}>{unread.has(n.id) ? 'Marcar como lida' : 'Marcar como não lida'}</button>
          <button className="linkish" onClick={() => share(n.id)}>{copied === n.id ? 'Link copiado' : 'Copiar link'}</button>
        </div>
      );
      return (
        <li key={e.id} className="news-li">
          <RoJanela label={n.titulo} titulo={n.tipo === 'dados' ? 'Patch Notes · RagnaIdle' : 'Novidades · RagnaForge'} app={n.tipo === 'aplicativo'}>
            <article className={`news-entry${unread.has(n.id) ? ' unread' : ''}`} aria-labelledby={`nv-${n.id}`} id={`novidade-${n.id}`}>
              <Cabecalho n={n} extra={acoes} />
              {linkVisivel?.id === n.id && <label className="news-link-box"><span className="field">Endereço desta atualização</span><input className="input" readOnly value={linkVisivel.url} onFocus={(ev) => ev.currentTarget.select()} /></label>}
              {n.tipo === 'dados' ? <PatchNote n={n} itens={its} modo="pagina" onOpenItem={(it) => onFocus(n.id, it.chave)} /> : <AppNotes n={n} itens={its} />}
            </article>
          </RoJanela>
        </li>
      );
    }).filter(Boolean);
    if (!rows.length) return null;
    return (
      <section key={p} className="news-month" aria-labelledby={`mes-${p}`}>
        <div className="news-month-h">
          <h3 id={`mes-${p}`}>{nomePeriodo(p)}</h3>
          <span className="faint">{plural(es.length, 'atualização', 'atualizações')}</span>
          {!full && <button className="btn sm" onClick={() => load(p)} disabled={loading.has(p)}>{loading.has(p) ? 'Carregando…' : 'Carregar detalhes do mês'}</button>}
        </div>
        <ul className="news-month-list">{rows}</ul>
      </section>
    );
  }).filter(Boolean);

  const nUnread = (t: Novidade['tipo']) => entradas.filter((e) => e.tipo === t && unread.has(e.id)).length;
  return (
    <div className="news-page">
      {header}
      <main className="news-main">
        <div className="news-top">
          <div>
            <h2 style={{ margin: 0 }}>Novidades</h2>
            <p className="faint" style={{ margin: '2px 0 0' }}>Patch Notes do RagnaIdle e novidades do RagnaForge, geradas automaticamente das mudanças reais.</p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {unread.size > 0 && <button className="btn" onClick={() => { marcarLidas(entradas.map((e) => e.id)); onRead(); }}>Marcar todas como lidas</button>}
            <button className="btn" onClick={onBack}>Voltar ao simulador</button>
          </div>
        </div>
        <div className="news-tabs" role="tablist" aria-label="Origem das novidades">
          {(['dados', 'aplicativo'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={aba === t} className={`news-tab o-${t}${aba === t ? ' on' : ''}`} onClick={() => trocaAba(t)}>
              {ORIGEM[t]}<span className="faint">{t === 'dados' ? 'o jogo' : 'o simulador'}</span>{nUnread(t) > 0 && <span className="news-tab-n">{nUnread(t)}</span>}
            </button>
          ))}
        </div>
        {focus ? (
          <div className="notice news-focus">
            <span>Mostrando uma atualização (endereço próprio).</span>
            <button className="btn sm" onClick={() => onFocus(null)}>Ver todas as atualizações</button>
          </div>
        ) : (
          <div className={`news-filters${aba === 'aplicativo' ? ' app' : ''}`} role="search">
            <label className="news-f news-q"><span className="field">Pesquisar</span>
              <input className="input" type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={aba === 'dados' ? 'Classe, habilidade, item, carta ou gema' : 'Funcionalidade ou correção'} aria-label="Pesquisar nas atualizações" />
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
            {aba === 'dados' && <>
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
            </>}
            <label className="news-f"><span className="field">Tipo de alteração</span>
              <select className="input" value={f.mudanca} onChange={(e) => set({ mudanca: e.target.value })} aria-label="Filtrar por tipo de alteração">
                <option value="">Todos</option>
                {opts.mudancas.map((c) => <option key={c} value={c}>{MUDANCA_LABEL[c] ?? c}</option>)}
              </select>
            </label>
            {aba === 'dados' && (
              <div className="news-f news-sup"><span className="field">No RagnaForge</span>
                <div className="seg four" role="radiogroup" aria-label="suporte no RagnaForge">
                  {(['todos', 'suportado', 'nao-suportado', 'em-revisao'] as const).map((k) => (
                    <button key={k} role="radio" aria-checked={f.suporte === k} className={f.suporte === k ? 'on' : ''} onClick={() => set({ suporte: k })}>{k === 'todos' ? 'Todos' : `${SUPORTE_LABEL[k]} (${cnt(k)})`}</button>
                  ))}
                </div>
              </div>
            )}
            {algumFiltro && <button className="btn sm news-clear" onClick={() => setF(SEM_FILTRO)}>Limpar filtros</button>}
          </div>
        )}
        {!indice && <p className="faint">Não foi possível carregar o histórico de atualizações.</p>}
        {indice && focusId && !focus && <p className="faint">Atualização não encontrada. <button className="linkish" onClick={() => onFocus(null)}>Ver todas</button></p>}
        {indice && !blocos.length && !(focusId && !focus) && (precisa.some((p) => !loaded[p]) ? <p className="faint">Carregando…</p> : <p className="faint">Nada com esses filtros.</p>)}
        {blocos}
        <span className="sr-only" aria-live="polite">{indice ? `${mostradas} atualização(ões) mostradas` : ''}</span>
      </main>
      {itemAberto && <ItemDetalhe n={itemAberto.n} it={itemAberto.it} onClose={() => onFocus(focus!.id)} />}
    </div>
  );
}
