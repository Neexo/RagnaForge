import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { applyTheme, currentTheme, type Theme } from '../utils/theme';
import { gd } from '../engine/data';
import { bonusLines, RARITY, skillLines, skillRangeText, KIND_LABEL, ELEMENT, ARCHETYPE_LABEL } from '../utils/format';
import { autocastInfo, autocastPct, canEquip, traitScale } from '../engine/rules';
import type { Gem, Hero } from '../types/game';
import { gemAegis, gemLineText, gemTypeOfItem } from '../engine/gems';

// ---------------------------------------------------------------------------
// Ícones originais: só usam arquivo local se ele foi baixado (manifestos gerados
// por `npm run extract -- --icons/--sprites`). Sem arquivo, mostra as iniciais
// (o simulador oficial faz o mesmo quando o jogo não tem ícone).
// ---------------------------------------------------------------------------
export interface IconManifest { items: Set<string>; cards: Set<string>; skills: Set<string>; ui: Set<string>; sprites: boolean }
export const IconCtx = createContext<IconManifest>({ items: new Set(), cards: new Set(), skills: new Set(), ui: new Set(), sprites: false });
const BASE = import.meta.env.BASE_URL;

export const initials = (name: string) =>
  name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Ícone de interface em pixel art do próprio jogo (/icons/ui). */
export function UiIcon({ name, size, alt = '' }: { name: string; size?: number; alt?: string }) {
  const m = useContext(IconCtx);
  if (!m.ui.has(name)) return null;
  return <img src={`${BASE}assets/ui/${name}.png`} alt={alt} style={size ? { width: size, height: size } : undefined} draggable={false} />;
}

export function ItemIcon({ aegis, sm, refine, awaken, cards, gems }: { aegis?: string; sm?: boolean; refine?: number; awaken?: number; cards?: number; gems?: Gem[] }) {
  const m = useContext(IconCtx);
  if (!aegis) return <div className={`icon empty ${sm ? 'sm' : ''}`} />;
  const it = gd().items.equip[aegis];
  const card = gd().items.cards[aegis];
  const food = gd().foods.foods[aegis];
  const name = it?.name ?? card?.name ?? aegis;
  const icon = it?.icon ?? card?.icon ?? food?.icon;
  const dir = card ? 'cards' : 'items';
  const has = icon && (card ? m.cards : m.items).has(icon);
  return (
    <div className={`icon ${sm ? 'sm' : ''} r-${it?.rarity ?? card?.rarity ?? 'common'}`}>
      {has ? <img src={`${BASE}assets/${dir}/${icon}.png`} alt="" draggable={false} /> : initials(name)}
      {!!cards && <span className="b-card" title={`${cards} carta(s)`}>▣{cards}</span>}
      {!!refine && <span className="b-ref">+{refine}</span>}
      {!!awaken && <span className="b-star">★{awaken}</span>}
      {!!gems?.length && it && gemTypeOfItem(aegis) && (
        <span className="b-gems" aria-label={`${gems.length} gema(s)`}>
          {gems.map((g, i) => <span key={i} className={`gem-ico xs r-${g.r}`}><img src={`${BASE}assets/gems/${gemAegis(gemTypeOfItem(aegis)!, g.r)}.png`} alt="" draggable={false} /></span>)}
        </span>
      )}
    </div>
  );
}

/** Ícone de habilidade com a regra do jogo (id legado → alias → id). */
export function SkillIcon({ id, cls = 'sk-icon' }: { id: string; cls?: string }) {
  const m = useContext(IconCtx);
  const file = gd().skills.iconFor[id];
  const name = gd().skillById[id]?.name ?? id;
  return <div className={cls}>{file && m.skills.has(file) ? <img src={`${BASE}assets/skills/${file}.png`} alt="" draggable={false} /> : initials(name)}</div>;
}

/** Cadeado: preserva o elemento ao gerar/otimizar de novo. */
export function LockBtn({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <span
      role="button"
      tabIndex={0}
      className={`lock ${on ? 'on' : ''}`}
      title={on ? `${label}: travado (o gerador mantém). Clique para soltar` : `${label}: clique para travar no gerador`}
      aria-pressed={on}
      aria-label={`${on ? 'destravar' : 'travar'} ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        }
      }}
    >
      <UiIcon name={on ? 'cadeado' : 'cadeado-aberto'} />
      {!on && <LockFallback />}
    </span>
  );
}
function LockFallback() {
  const m = useContext(IconCtx);
  return m.ui.has('cadeado-aberto') ? null : <span style={{ fontSize: 10 }}>🔓</span>;
}

// ---------------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------------
export function Tip({ content, children }: { content: () => ReactNode; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const place = (x: number, y: number) => {
    const w = 350;
    setPos({ x: x + 14 + w > window.innerWidth ? Math.max(8, x - w - 14) : x + 14, y: Math.min(y + 14, window.innerHeight - 60) });
  };
  return (
    <span style={{ display: 'contents' }} onMouseMove={(e) => place(e.clientX, e.clientY)} onMouseLeave={() => setPos(null)}>
      {children}
      {pos && (
        <div className="tip" style={{ left: pos.x, top: pos.y, maxHeight: window.innerHeight - pos.y - 8, overflow: 'hidden' }}>
          {content()}
        </div>
      )}
    </span>
  );
}

export function ItemTip({ aegis, hero, refine, awaken, cards, gems }: { aegis: string; hero?: Hero; refine?: number; awaken?: number; cards?: string[]; gems?: Gem[] }) {
  const it = gd().items.equip[aegis];
  const card = gd().items.cards[aegis];
  if (card) {
    return (
      <>
        <div className="t-title"><span className={`rtext r-${card.rarity}`}>{card.name}</span></div>
        <div className="t-sub">Carta {RARITY[card.rarity]} · encaixa em {CARD_SLOT[card.cardSlot ?? ''] ?? '-'}</div>
        <ul>{bonusLines(card.fx).map((l) => <li key={l}>{l}</li>)}</ul>
        {card.proc?.autocast?.map((a) => <AutocastLine key={a.skill} a={a} />)}
      </>
    );
  }
  if (!it) return <div>{aegis}</div>;
  const v = hero ? canEquip(hero, aegis) : { ok: true };
  const refTrack = it.refine?.map((b, i) => [i, b] as const).filter(([, b]) => b && Object.keys(b).length) ?? [];
  const marks = refTrack.filter(([i], k) => k === 0 || JSON.stringify(refTrack[k - 1][1]) !== JSON.stringify(it.refine![i]));
  return (
    <>
      <div className="t-title"><span className={`rtext r-${it.rarity}`}>{it.name}</span>{refine ? ` +${refine}` : ''}{awaken ? ` ★${awaken}` : ''}</div>
      <div className="t-sub">
        {RARITY[it.rarity]} · {it.subType ?? it.type} · Nv {it.reqLv}{it.slots ? ` · [${it.slots}]` : ''}
        {it.onlyClass ? ` · só ${it.onlyClass}` : it.onlyLine ? ` · só linha ${gd().classes.lineNamesPt[it.onlyLine] ?? it.onlyLine}` : ''}
      </div>
      <div className="num">
        {it.atk ? <span>ATK {it.atk} </span> : null}
        {it.matk ? <span>MATK {it.matk} </span> : null}
        {it.def ? <span>DEF {it.def}</span> : null}
      </div>
      {(it.fx || it.fxNin) && (
        <div className="t-sec">
          {it.fxNin && <div className="faint">Taijutsu</div>}
          <ul>{bonusLines(it.fx).map((l) => <li key={l}>{l}</li>)}</ul>
          {it.fxNin && (
            <>
              <div className="faint">Ninjutsu</div>
              <ul>{bonusLines(it.fxNin).map((l) => <li key={l}>{l}</li>)}</ul>
            </>
          )}
        </div>
      )}
      {marks.length > 0 && <div className="t-sec">{marks.slice(0, 5).map(([i, b]) => <div key={i}>✦ No +{i}: {bonusLines(b).join(' · ')}</div>)}</div>}
      {cards && cards.length > 0 && <div className="t-sec">Cartas: {cards.map((c) => gd().items.cards[c]?.name ?? c).join(', ')}</div>}
      {gems && gems.length > 0 && (
        <div className="t-sec">
          {gems.map((g, i) => (
            <div key={i}><span className={`rtext r-${g.r}`}>◆ Gema {i + 1} ({RARITY[g.r]})</span>: {g.l.map(gemLineText).join(' · ')}</div>
          ))}
        </div>
      )}
      {it.proc?.autocast?.map((a) => <AutocastLine key={a.skill} a={a} />)}
      <div className="t-sec faint">
        Marcos do despertar ★3/★6/★9 · escala ×{traitScale(it.rarity).toFixed(2)}
        {it.jobs && !it.onlyClass && !it.onlyLine ? <div>Classes: {it.jobs.slice(0, 12).join(', ')}{it.jobs.length > 12 ? '…' : ''}</div> : null}
      </div>
      {noVisual(it) && <div className="faint">Não aparece no personagem: o jogo não tem sprite para esta peça.</div>}
      {!v.ok && <div className="t-sec bad-t">{v.reason}</div>}
    </>
  );
}
/** Peça de cabeça/capa sem sprite no jogo (o personagem não muda ao equipá-la). */
function noVisual(it: { loc: string; view?: number }) {
  if (it.loc === 'Garment') return true;
  if (!it.loc.startsWith('Head_')) return false;
  return !(it.view != null && gd().sprites.hatViews.includes(it.view));
}
const CARD_SLOT: Record<string, string> = { weapon: 'arma', armor: 'armadura', shield: 'escudo', garment: 'capa', shoes: 'botas', headgear: 'cabeça', accessory: 'acessório' };

export function SkillTip({ id, lv, extra }: { id: string; lv: number; extra?: ReactNode }) {
  const s = gd().skillById[id];
  if (!s) return <div>{id}</div>;
  return (
    <>
      <div className="t-title">{s.name}</div>
      <div className="t-sub">
        {KIND_LABEL[s.slot]}
        {s.slot === 'CORE' && s.archetype ? ` · ${ARCHETYPE_LABEL[s.archetype] ?? s.archetype}` : ''}
        {s.slot === 'CORE' && s.element ? ` · ${ELEMENT[s.element] ?? s.element}` : ''}
        {s.slot === 'CORE' && s.dmg_type ? ` · ${s.dmg_type === 'MAGIC' ? 'mágico' : 'físico'}` : ''}
        {` · Nv ${lv}/${s.max_lv}`}
      </div>
      <ul>{skillLines(s, lv).map((l) => <li key={l}>{l}</li>)}</ul>
      {skillRangeText(id) && <div className="t-sec faint">{skillRangeText(id)}</div>}
      {s.requires?.length ? <div className="t-sec faint">Requer: {s.requires.map(([r, l]) => `${gd().skillById[r]?.name ?? r} Nv ${l}`).join(', ')}</div> : null}
      {extra}
    </>
  );
}

/** Sol/lua: alterna o tema na hora (só o atributo do <html>; a build e os modais continuam como estão). */
export function ThemeToggle() {
  const icons = useContext(IconCtx);
  const [t, setT] = useState<Theme>(currentTheme);
  // vários botões (cabeçalho e janelas) ficam em sintonia
  useEffect(() => { const f = () => setT(currentTheme()); window.addEventListener('rf-theme', f); return () => window.removeEventListener('rf-theme', f); }, []);
  const next: Theme = t === 'dark' ? 'light' : 'dark';
  return (
    <button className="btn icon-btn theme-btn" onClick={() => { applyTheme(next); setT(next); }}
      title={next === 'dark' ? 'Tema escuro' : 'Tema claro'} aria-label={next === 'dark' ? 'Usar o tema escuro' : 'Usar o tema claro'} aria-pressed={t === 'dark'}>
      {icons.ui.has(t === 'dark' ? 'sol' : 'lua') ? <UiIcon name={t === 'dark' ? 'sol' : 'lua'} /> : t === 'dark' ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z" /></svg>
      )}
    </button>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal frame ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
            <ThemeToggle />
            <button className="btn sm" onClick={onClose} aria-label="Fechar">✕</button>
          </span>
        </header>
        <div className="stack">{children}</div>
      </div>
    </div>
  );
}

/** Linha de autoconjuração com nome confiável (ou descrição neutra), chance e condição. */
export function autocastLabel(id: string): string {
  const i = autocastInfo(id);
  if (i.nome) return i.nome;
  return `habilidade sem nome nos dados (${id}${i.categoria ? ` · ${i.categoria}` : ''})`;
}
export function AutocastLine({ a }: { a: { skill: string; rate: number; lv: number; whenHit?: boolean } }) {
  const pct = autocastPct(a);
  return (
    <div className="faint">
      Autoconjura {autocastLabel(a.skill)} Nv {a.lv} · {a.rate / 10}% {a.whenHit ? 'ao ser atingido' : 'ao atacar'}
      {pct > 0 ? ` · +${(pct * 100).toFixed(1).replace('.', ',')}% no DPS (motor)` : ' · não entra no DPS'}
    </div>
  );
}
