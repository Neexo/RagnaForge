// Editor de slot: escolher item, refino, despertar, marcos e cartas, com
// comparação contra a peça atual (build inteira, pelo motor) e alternativas.
import { useEffect, useMemo, useRef, useState } from 'react';
import { gd } from '../engine/data';
import { canEquip, cardFits, refineChance, traitOptions, traitScale } from '../engine/rules';
import { awakenMult } from '../engine/calculator';
import { agiOfBuild } from '../engine/agiRule';
import type { BuildPiece, BuildState, Evaluation } from '../engine/build';
import type { GenLocks } from '../engine/optimizer';
import {
  agiSwapNote, ALT_RARITY_LABEL, alternatives, cardAlternatives, partyImpact, relative, snapshot, swapCard, swapPiece, synergyNotes, topChanges, type Alternative, type AltRarity, type CompareCtx, type Snap,
} from '../engine/compare';
import { ItemIcon, ItemTip, Modal, Tip } from './common';
import { DeltaTable, GainsLosses, RelBadge } from './CompareParts';
import { GemSockets } from './Gems';
import { fmt1, mult, RARITY, SLOT_LABEL } from '../utils/format';
import type { EquipSlot } from '../types/game';

const RAR = ['mythic', 'legendary', 'epic', 'rare', 'uncommon', 'common'];
const RANK: Record<string, number> = Object.fromEntries(RAR.map((r, i) => [r, i]));
type Locks = Required<GenLocks>;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

interface Props {
  slot: EquipSlot;
  b: BuildState;
  ev: Evaluation;
  set: (fn: (b: BuildState) => BuildState) => void;
  locks: Locks;
  setLocks: (fn: (l: Locks) => Locks) => void;
  cmp: CompareCtx;
  onClose: () => void;
}

export function SlotEditor({ slot, b, ev, set, locks, setLocks, cmp, onClose }: Props) {
  const [q, setQ] = useState('');
  const [rar, setRar] = useState<string | null>(null);
  const [showBlocked, setShowBlocked] = useState(false);
  const [cand, setCand] = useState<string | null>(null);
  const [altOpen, setAltOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState<number | null>(null);
  const hero = ev.hero;
  const items = gd().items;
  const p = b.eq[slot];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = Object.entries(items.equip)
      .filter(([, it]) => it.builderSlots.includes(slot))
      .filter(([, it]) => !rar || it.rarity === rar)
      .filter(([a, it]) => !s || it.name.toLowerCase().includes(s) || a.toLowerCase().includes(s))
      .sort((x, y) => RANK[x[1].rarity] - RANK[y[1].rarity] || x[1].name.localeCompare(y[1].name, 'pt-BR'))
      .map(([a, it]) => ({ a, it, v: canEquip(hero, a) }));
    return { ok: all.filter((x) => x.v.ok), blocked: all.filter((x) => !x.v.ok) };
  }, [slot, q, rar, hero, items.equip]);

  // comparação: a build atual vira referência; candidatas calculadas sob demanda e guardadas
  const base = useMemo<Snap>(() => snapshot(b, cmp), [b, cmp]);
  // peças: no herói aberto de uma party, a nota é a da função dele na equipe (aliados e beneficiário reais)
  const pbase = useMemo<Snap>(() => (cmp.party ? snapshot(b, cmp, true) : base), [b, cmp, base]);
  const cache = useRef(new Map<string, { snap: Snap; notes: string[]; build: BuildState }>());
  useEffect(() => cache.current.clear(), [b, cmp]);
  const simulate = (aegis: string) => {
    let r = cache.current.get(aegis);
    if (!r) {
      const s = swapPiece(b, slot, aegis, cmp);
      const an = agiSwapNote(agiOfBuild(b).valid, agiOfBuild(s.build).valid);
      r = { snap: snapshot(s.build, cmp, true), notes: an ? [...s.notes, an] : s.notes, build: s.build };
      cache.current.set(aegis, r);
    }
    return r;
  };

  const equipBuild = (nb: BuildState) => {
    set(() => nb);
    setCand(null);
  };
  const remove = () => set((x) => { const eq = { ...x.eq }; delete eq[slot]; return { ...x, eq }; });
  const pick = (aegis: string) => {
    if (p && p.aegis !== aegis) setCand(aegis);
    else if (!p) equipBuild(swapPiece(b, slot, aegis, cmp).build);
  };
  const patch = (pp: Partial<BuildPiece>) => set((x) => (x.eq[slot] ? { ...x, eq: { ...x.eq, [slot]: { ...x.eq[slot]!, ...pp } } } : x));
  const it = p ? items.equip[p.aegis] : undefined;
  const ms = gd().game.awaken.milestones;
  const fits = p ? Object.entries(items.cards).filter(([c]) => cardFits(c, p.aegis)).sort((x, y) => RANK[x[1].rarity] - RANK[y[1].rarity]) : [];
  const candSim = cand ? simulate(cand) : null;

  return (
    <Modal title={SLOT_LABEL[slot]} onClose={onClose} wide>
      {p && it && (
        <div className="stack" style={{ gap: 8, borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <ItemIcon aegis={p.aegis} refine={p.refino} awaken={p.estrelas} />
            <div style={{ flex: 1 }}>
              <b className={`rtext r-${it.rarity}`}>{it.name}</b>
              <div className="faint">{RARITY[it.rarity]} · {it.subType ?? it.type} · Nv {it.reqLv}{it.slots ? ` · ${it.slots} encaixe(s)` : ''}</div>
            </div>
            <button className={`btn sm ${altOpen ? 'on' : ''}`} onClick={() => setAltOpen((v) => !v)}>Melhores alternativas</button>
            <label className="check"><input type="checkbox" checked={locks.slots.includes(slot)} onChange={() => setLocks((l) => ({ ...l, slots: toggle(l.slots, slot) }))} /> travar peça</label>
            <label className="check"><input type="checkbox" checked={locks.cards.includes(slot)} onChange={() => setLocks((l) => ({ ...l, cards: toggle(l.cards, slot) }))} disabled={!p.cards.length} /> travar cartas</label>
            <button className="btn sm" onClick={() => { remove(); onClose(); }}>Tirar</button>
          </div>
          <div className="ctrl">
            <span>Refino <b className="num">+{p.refino}</b></span>
            <input type="range" min={0} max={gd().game.refine.max} value={p.refino} onChange={(e) => patch({ refino: +e.target.value })} />
            <span className="faint num">{p.refino > 0 ? `${fmt1(refineChance(p.refino - 1) * 100)}% chance` : '-'}</span>
          </div>
          <div className="ctrl">
            <span>Despertar <b className="num">★{p.estrelas}</b></span>
            <input type="range" min={0} max={gd().game.awaken.max} value={p.estrelas} onChange={(e) => patch({ estrelas: +e.target.value })} />
            <span className="faint num">{mult(awakenMult(p.estrelas, it.rarity, p.aegis, p.refino))}</span>
          </div>
          <div className="grid2">
            {ms.map((star, i) => {
              const reached = p.estrelas >= star;
              const traits = gd().game.awaken.traits;
              const scale = traitScale(it.rarity);
              return (
                <label key={star} className="field">
                  Marco ★{star}
                  <select className="input" value={p.marcos?.[i] ?? ''} disabled={!reached}
                    onChange={(e) => { const m = Array.from({ length: ms.length }, (_, k) => p.marcos?.[k] ?? ''); m[i] = e.target.value; patch({ marcos: m }); }}>
                    <option value="">{reached ? 'nenhum efeito' : `desperte a ★${star}`}</option>
                    {traitOptions(p.aegis).map((k) => {
                      const t = traits[k];
                      const fx = Object.values(t.fx).map((v) => Math.round(v * scale * 10) / 10)[0];
                      return <option key={k} value={k}>{t.label}: {t.desc.replace(/[\d.,]+/, String(fx).replace('.', ','))}</option>;
                    })}
                  </select>
                </label>
              );
            })}
            {Array.from({ length: it.slots }, (_, i) => (
              <div key={'c' + i} className="field">
                <span className="spread">Carta {i + 1}<button className={`linkish ${cardOpen === i ? 'on' : ''}`} onClick={() => setCardOpen(cardOpen === i ? null : i)}>comparar cartas</button></span>
                <select className="input" value={p.cards[i] ?? ''} aria-label={`carta ${i + 1}`}
                  onChange={(e) => set((x) => swapCard(x, slot, i, e.target.value || null))}>
                  <option value="">vazio</option>
                  {fits.map(([c, card]) => <option key={c} value={c}>{card.name} ({RARITY[card.rarity]})</option>)}
                </select>
              </div>
            ))}
          </div>
          {cardOpen !== null && <CardCompare b={b} base={base} slot={slot} index={cardOpen} cmp={cmp} onEquip={(nb) => { set(() => nb); setCardOpen(null); }} />}
          <GemSockets slot={slot} b={b} set={set} locks={locks} setLocks={setLocks} cmp={cmp} hero={hero} base={base} />
        </div>
      )}

      {altOpen && p && <AltPanel b={b} base={pbase} slot={slot} cmp={cmp} onCompare={(a) => { setCand(a); setAltOpen(false); }} onEquip={(nb) => { equipBuild(nb); setAltOpen(false); }} />}

      {cand && candSim && p && (
        <div className="cmp-panel" role="region" aria-label="comparação">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <ItemIcon aegis={cand} sm />
            <div style={{ flex: 1 }}>
              <b className={`rtext r-${items.equip[cand].rarity}`}>{items.equip[cand].name}</b> <span className="faint">no lugar de</span> <b className={`rtext r-${it?.rarity}`}>{it?.name}</b>
              <div className="faint">mesmas condições: +{candSim.build.eq[slot]?.refino} ★{candSim.build.eq[slot]?.estrelas}, cartas e marcos compatíveis mantidos</div>
            </div>
            <RelBadge rel={relative(pbase.score, candSim.snap.score)} />
          </div>
          {candSim.notes.length > 0 && <ul className="cmp-notes">{candSim.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          {synergyNotes(pbase, candSim.snap, cand).map((n) => <div key={n} className="faint">✦ {n}</div>)}
          {cmp.party && <PartyImpactLine party={cmp.party} build={candSim.build} />}
          <DeltaTable a={pbase} b={candSim.snap} labels={['Atual', 'Com a nova']} />
          <div className="row">
            <button className="btn" onClick={() => equipBuild(candSim.build)}>Equipar esta peça</button>
            <button className="btn ghost" onClick={() => setCand(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <div className="row">
        <input className="input" style={{ flex: '1 1 200px' }} placeholder="Buscar item…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button className={`chip ${!rar ? 'on' : ''}`} onClick={() => setRar(null)}>todas</button>
        {RAR.map((r) => <button key={r} className={`chip ${rar === r ? 'on' : ''}`} onClick={() => setRar(r)}><span className={`rtext r-${r}`}>{RARITY[r]}</span></button>)}
      </div>
      {p && <p className="faint" style={{ margin: 0 }}>Clique numa peça para comparar com a atual; ela só é equipada quando você confirmar.</p>}
      <div className="picker-list">
        {list.ok.map(({ a, it: item }) => (
          <Tip key={a} content={() => (
            <>
              <ItemTip aegis={a} hero={hero} />
              {p && p.aegis !== a && <QuickCompare base={pbase} sim={simulate(a)} />}
            </>
          )}>
            <button className={`pick ${p?.aegis === a ? 'on' : ''} ${cand === a ? 'cand' : ''}`} onClick={() => pick(a)}>
              <ItemIcon aegis={a} sm />
              <span><span className={`rtext r-${item.rarity}`}>{item.name}</span><small>{RARITY[item.rarity]} · Nv {item.reqLv}{item.slots ? ` · [${item.slots}]` : ''}</small></span>
            </button>
          </Tip>
        ))}
        {!list.ok.length && <p className="muted">Nada deste tipo que {hero.job} possa usar com esse filtro.</p>}
      </div>
      {list.blocked.length > 0 && (
        <div>
          <button className="btn sm ghost" onClick={() => setShowBlocked((v) => !v)}>{showBlocked ? '▾' : '▸'} {list.blocked.length} peça(s) que esta classe não pode usar</button>
          {showBlocked && (
            <div className="picker-list">
              {list.blocked.map(({ a, it: item, v }) => (
                <div key={a} className="pick blocked" title={v.reason}><ItemIcon aegis={a} sm /><span>{item.name}<small>{v.reason}</small></span></div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Resumo curto no tooltip do item (calculado uma vez por peça). */
function QuickCompare({ base, sim }: { base: Snap; sim: { snap: Snap; notes: string[] } }) {
  const { gains, losses } = topChanges(base, sim.snap, 3);
  return (
    <div className="t-sec">
      <div className="spread"><b>Comparado à atual</b><RelBadge rel={relative(base.score, sim.snap.score)} /></div>
      <GainsLosses gains={gains} losses={losses} />
      {sim.notes.slice(0, 2).map((n) => <div key={n} className="faint">{n}</div>)}
    </div>
  );
}

const ALT_FILTERS: AltRarity[] = ['all', 'upToLegendary', 'mythic'];
const ROLE_PT: Record<string, string> = { dps: 'DPS', suporte: 'Suporte', cura: 'Cura', tanque: 'Tanque', hibrido: 'Híbrido' };
const pctSigned = (x: number) => `${x >= 0 ? '+' : '−'}${fmt1(Math.abs(x) * 100)}%`;

/** Impacto na party (DPS da equipe contra o chefe e sobrevivência), sem mudar os outros heróis. */
function PartyImpactLine({ party, build }: { party: NonNullable<CompareCtx['party']>; build: BuildState }) {
  const r = useMemo(() => partyImpact(party, build), [party, build]);
  return <div className="faint">Na party: DPS da equipe contra o chefe {pctSigned(r.teamDps)} · sobrevivência {pctSigned(r.survival)}</div>;
}

function AltPanel({ b, base, slot, cmp, onCompare, onEquip }: { b: BuildState; base: Snap; slot: EquipSlot; cmp: CompareCtx; onCompare: (a: string) => void; onEquip: (nb: BuildState) => void }) {
  // filtro SÓ da consulta: não muda a raridade máxima da geração (forja); padrão "Todas"
  const [filter, setFilter] = useState<AltRarity>('all');
  const [res, setRes] = useState<{ list: Alternative[] } | null>(null);
  const [shown, setShown] = useState(5);
  useEffect(() => {
    setShown(5);
    // calcula só quando pedido, fora do ciclo de pintura (a lista mostra "calculando" antes); a lista completa
    // fica em cache, então trocar o filtro só recorta
    setRes(null);
    const t = setTimeout(() => setRes(alternatives(b, slot, { ...cmp, altRarity: filter })), 30);
    return () => clearTimeout(t);
  }, [b, slot, cmp, filter]);
  const cur = b.eq[slot];
  return (
    <div className="cmp-panel">
      <div className="spread">
        <b>Melhores alternativas para {SLOT_LABEL[slot].toLowerCase()}</b>
        <span className="faint">referência: {cur ? gd().items.equip[cur.aegis]?.name : 'slot vazio'} = 100%</span>
      </div>
      <div className="seg three" role="radiogroup" aria-label="raridade das alternativas">
        {ALT_FILTERS.map((f) => (
          <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {ALT_RARITY_LABEL[f]}
          </button>
        ))}
      </div>
      <p className="faint" style={{ margin: 0 }}>
        {cmp.party
          ? <>Herói da party ({ROLE_PT[cmp.party.role] ?? cmp.party.role}): ordem pela nota da função na equipe, com os aliados e o DPS principal reais (como o gerador de party). Os outros heróis não mudam.</>
          : <>Ordenadas pelo benefício para o objetivo (a nota do gerador, não o DPS; passe o mouse no selo), sem preferência por raridade.</>}
        {' '}Mesmo refino e despertar da peça atual (dentro dos limites da forja) e só as cartas, gemas e marcos que a nova peça aceita.
        {cmp.eqMax === 'legendary' && ' A geração está em "Até lendários": este filtro vale só para esta consulta.'}
      </p>
      {!res && <div className="faint">Calculando…</div>}
      {res && !res.list.length && <div className="faint">Nenhuma alternativa com esse filtro.</div>}
      {res?.list.slice(0, shown).map((alt, i) => <AltRow key={alt.aegis} i={i} alt={alt} base={base} cmp={cmp} onCompare={onCompare} onEquip={onEquip} />)}
      {res && res.list.length > shown && <button className="btn sm ghost" onClick={() => setShown((n) => n + 5)}>mostrar mais 5 ({res.list.length - shown} restantes)</button>}
    </div>
  );
}

function AltRow({ i, alt, base, cmp, onCompare, onEquip }: { i: number; alt: Alternative; base: Snap; cmp: CompareCtx; onCompare: (a: string) => void; onEquip: (nb: BuildState) => void }) {
  const snap = useMemo(() => snapshot(alt.build, cmp, true), [alt.build, cmp]);
  const { gains, losses } = topChanges(base, snap, 2);
  const it = gd().items.equip[alt.aegis];
  const syn = synergyNotes(base, snap, alt.aegis);
  const worse = alt.rel < 0.9995;
  return (
    <div className="alt-row">
      <span className="alt-n">{i + 1}</span>
      <ItemIcon aegis={alt.aegis} sm />
      <div className="alt-main">
        <div className="spread">
          <span>
            <b className={`rtext r-${it.rarity}`}>{it.name}</b>{' '}
            <span className="faint">{RARITY[it.rarity]} · +{alt.refino} ★{alt.estrelas}{it.slots ? ` · [${it.slots}]` : ''}{alt.adjust ? ' · requer ajustes' : ''}</span>
          </span>
          <RelBadge rel={alt.rel} />
        </div>
        {worse && <div className="faint">Rende menos que a peça atual para este objetivo.</div>}
        <GainsLosses gains={gains} losses={losses} />
        {cmp.party && <PartyImpactLine party={cmp.party} build={alt.build} />}
        {[...alt.notes, ...syn].map((n) => <div key={n} className={n.startsWith('AGI válida cai') ? 'bad-t' : 'faint'}>{n}</div>)}
      </div>
      <div className="alt-act">
        <button className="btn sm" onClick={() => onCompare(alt.aegis)}>Comparar</button>
        <button className="btn sm" onClick={() => onEquip(alt.build)}>Equipar</button>
      </div>
    </div>
  );
}

function CardCompare({ b, base, slot, index, cmp, onEquip }: { b: BuildState; base: Snap; slot: EquipSlot; index: number; cmp: CompareCtx; onEquip: (nb: BuildState) => void }) {
  const [res, setRes] = useState<ReturnType<typeof cardAlternatives> | null>(null);
  useEffect(() => {
    setRes(null);
    const t = setTimeout(() => setRes(cardAlternatives(b, slot, index, cmp)), 30);
    return () => clearTimeout(t);
  }, [b, slot, index, cmp]);
  const cur = b.eq[slot]?.cards[index];
  return (
    <div className="cmp-panel">
      <div className="spread">
        <b>Cartas para o encaixe {index + 1}</b>
        <span className="faint">referência: {cur ? gd().items.cards[cur]?.name : 'encaixe vazio'} = 100%</span>
      </div>
      {cmp.cardMax === 'none' && <div className="notice warn">A forja está em "sem cartas"; a lista mostra as cartas mesmo assim, para comparar.</div>}
      {!res && <div className="faint">Calculando…</div>}
      {res?.list.slice(0, 5).map((c, i) => <CardRow key={c.card} i={i} c={c} base={base} cmp={cmp} onEquip={onEquip} />)}
      {res && !res.list.length && <div className="faint">Nenhuma outra carta encaixa aqui dentro do limite de raridade.</div>}
    </div>
  );
}

function CardRow({ i, c, base, cmp, onEquip }: { i: number; c: { card: string; rel: number; build: BuildState }; base: Snap; cmp: CompareCtx; onEquip: (nb: BuildState) => void }) {
  const snap = useMemo(() => snapshot(c.build, cmp), [c.build, cmp]);
  const { gains, losses } = topChanges(base, snap, 2);
  const card = gd().items.cards[c.card];
  return (
    <div className="alt-row">
      <span className="alt-n">{i + 1}</span>
      <ItemIcon aegis={c.card} sm />
      <div className="alt-main">
        <div className="spread"><span><b className={`rtext r-${card.rarity}`}>{card.name}</b> <span className="faint">{RARITY[card.rarity]}</span></span><RelBadge rel={c.rel} /></div>
        <GainsLosses gains={gains} losses={losses} />
      </div>
      <div className="alt-act"><button className="btn sm" onClick={() => onEquip(c.build)}>Equipar</button></div>
    </div>
  );
}
