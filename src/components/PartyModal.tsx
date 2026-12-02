// Composição e otimização de party (de 1 a 4 heróis, sem repetir classe). Janela própria, sem mexer
// na tela do simulador individual; abrir um herói no simulador pede confirmação.
import { Fragment, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { gd } from '../engine/data';
import { classOf, evaluate, type BuildState } from '../engine/build';
import { classList, equipped, levelRange, skillTree, STAT_KEYS } from '../engine/rules';
import {
  evalParty, generateParty, mainDpsIndex, partyLimits, partySynergies, soloDpsBoss, PARTY_DEFAULT, PARTY_MAX, PARTY_MIN, ROLES,
  type FixedRole, type MemberCfg, type PartyEval, type PartyLimits, type Role, type TeamObjective,
} from '../engine/party';
import { createGenPool, type GenPool } from '../engine/pool';
import { spriteSet, DEFAULT_LOOK } from '../engine/sprites';
import {
  deleteSavedParty, encodePartyHash, exportPartyJson, hasGems, importPartyText, listSavedParties, partyRuleProblems, saveParty, type PartySet, type SavedParty,
} from '../utils/share';
import { downloadCanvas, renderPartyImage } from '../utils/exportImage';
import { compact, fmt1, mult, SLOT_LABEL, STAT_LABEL } from '../utils/format';
import { Character } from './Character';
import { PartySimPanel } from './PartySimPanel';
import { DiagList } from './DiagnoseModal';
import { diagnoseParty } from '../engine/partySim';
import type { SimToggles } from '../engine/partySim';
import { IconCtx, ItemIcon, Modal, SkillIcon } from './common';
import { GemStrip } from './Gems';
// o modo automático (gerador inteligente) carrega sob demanda: não pesa na abertura do app
const SmartPartyPanel = lazy(() => import('./SmartPartyPanel').then((m) => ({ default: m.SmartPartyPanel })));
import { goalDef, bossList } from '../engine/endgame';
import { gemRarities } from '../engine/gems';
import type { EquipSlot } from '../types/game';

const ROLE_NAME: Record<string, string> = Object.fromEntries(ROLES.map((r) => [r.key, r.nome]));
const MODE_KEY = 'ragnaforge.party.mode.v1';
const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'headTop', 'headMid', 'headLow', 'armor', 'garment', 'shoes', 'acc1', 'acc2'];

export interface SlotCfg {
  chave: string | 'auto';
  role: Role;
  lv: string;
  core: string;
  /** só no 1º: usar a build atual */
  useCurrent: 'nao' | 'manter' | 'otimizar';
  locked: boolean;
}
const emptySlot = (): SlotCfg => ({ chave: 'auto', role: 'auto', lv: '', core: '', useCurrent: 'nao', locked: false });
/** Vagas padrão (3, como antes): o 1º herói é a build atual (mantida). */
export const defaultSlots = (current: BuildState): SlotCfg[] => [{ ...emptySlot(), chave: current.chave, useCurrent: 'manter' }, ...Array.from({ length: PARTY_DEFAULT - 1 }, emptySlot)];
export const noToggles = (): SimToggles => ({ providersOff: new Set(), buffsOff: new Set() });
/** Tudo o que o desfazer/refazer da party guarda (adicionar/remover herói entra no histórico). */
export interface PartyUi { party: PartySet | null; slots: SlotCfg[]; toggles: SimToggles; /** DPS principal escolhido (índice) ou null = automático */ main?: number | null }
/** vagas a partir de uma party carregada (mesma quantidade de heróis) */
export const slotsFromParty = (p: PartySet): SlotCfg[] => p.members.map((m) => ({ ...emptySlot(), chave: m.build.chave, role: m.role }));
/** tira o herói i: a party, os interruptores e o principal acompanham (índices dos de trás caem 1) */
export function removeMember(u: PartyUi, i: number): PartyUi {
  if (u.slots.length <= PARTY_MIN) return u;
  const shift = (k: number) => (k > i ? k - 1 : k);
  const providersOff = new Set([...u.toggles.providersOff].filter((k) => k !== i).map(shift));
  const buffsOff = new Set([...u.toggles.buffsOff].flatMap((key) => {
    const [c, ...rest] = key.split(':');
    const n = +c;
    return n === i ? [] : [`${shift(n)}:${rest.join(':')}`];
  }));
  const main = u.main == null || u.main === i ? null : shift(u.main);
  const party = u.party && u.party.members[i] ? { ...u.party, members: u.party.members.filter((_, k) => k !== i), main: u.party.main == null || u.party.main === i ? undefined : shift(u.party.main) } : u.party;
  const slots = u.slots.filter((_, k) => k !== i).map((x, k) => (k === 0 || x.useCurrent === 'nao' ? x : { ...x, useCurrent: 'nao' as const }));
  return { ...u, slots, party: party && party.members.length ? party : null, toggles: { providersOff, buffsOff }, main };
}

interface Props {
  current: BuildState;
  ui: PartyUi;
  setUi: (fn: (u: PartyUi) => PartyUi) => void;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  /** abre o herói no simulador vinculado à party (editar atualiza a party) */
  onOpenMember: (b: BuildState, index: number) => void;
  flash: (t: string) => void;
  onClose: () => void;
}

export function PartyModal({ current, ui, setUi, history, onOpenMember, flash, onClose }: Props) {
  const icons = useContext(IconCtx);
  const objective: TeamObjective = 'dps';
  const { party, slots, toggles } = ui;
  const n = slots.length;
  const setSlots = (fn: (s: SlotCfg[]) => SlotCfg[]) => setUi((u) => ({ ...u, slots: fn(u.slots) }));
  /** nova composição: os interruptores de buff deixam de valer (os heróis mudaram) */
  const setParty = (p: PartySet | null) => setUi((u) => ({ ...u, party: p, toggles: noToggles() }));
  const [confirmClear, setConfirmClear] = useState(false);
  const [limits, setLimits] = useState<PartyLimits>({ eqMax: 'mythic', cardMax: 'mythic', gemMax: 'none', maxRefine: 20, maxAwaken: 10 });
  const [busy, setBusy] = useState<{ stage: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runnersUp, setRunnersUp] = useState<{ chaves: string[]; roles: FixedRole[]; rel: number }[]>([]);
  const [detail, setDetail] = useState(0);
  const [io, setIo] = useState<null | 'import' | 'export' | 'saved'>(null);
  const [confirmOpen, setConfirmOpen] = useState<number | null>(null);
  const [view, setView] = useState<'resumo' | 'sim' | 'analise'>('resumo');
  const pool = useRef<GenPool | null>(null);
  const cancelled = useRef(false);
  useEffect(() => () => pool.current?.cancel(), []);
  // Manual (como sempre foi) ou Automática (Gerador Inteligente de Composições endgame)
  const [mode, setModeState] = useState<'manual' | 'auto'>(() => { try { return localStorage.getItem(MODE_KEY) === 'auto' ? 'auto' : 'manual'; } catch { return 'manual'; } });
  const setMode = (m: 'manual' | 'auto') => { setModeState(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* sem armazenamento */ } };
  const [smartBusy, setSmartBusy] = useState(false);

  const classes = useMemo(() => classList(current.gender), [current.gender]);
  const mainPhase = classOf(current).fase;
  const phaseClasses = classes.filter((c) => c.fase === mainPhase);
  const [lo, hi] = levelRange(mainPhase);
  const evalRes = useMemo<PartyEval | null>(() => (party ? evalParty(party.members.map((m) => m.build), party.objective) : null), [party]);
  const solo = useMemo(() => party?.members.map((m) => soloDpsBoss(m.build)) ?? [], [party]);
  const setSlot = (i: number, p: Partial<SlotCfg>) => setSlots((s) => s.map((x, k) => (k === i ? { ...x, ...p } : x)));
  /** classe efetiva de cada vaga (para não repetir classe) */
  const slotClass = (x: SlotCfg, k: number) => (k === 0 && x.useCurrent !== 'nao' ? current.chave : x.locked && party?.members[k] ? party.members[k].build.chave : x.chave);
  const addMember = () => setUi((u) => (u.slots.length >= PARTY_MAX ? u : { ...u, slots: [...u.slots, emptySlot()] }));
  const delMember = (i: number) => setUi((u) => removeMember(u, i));
  // DPS principal efetivo: o escolhido ou o de maior DPS
  const effMain = party && evalRes ? (party.main != null && party.main < party.members.length ? party.main : mainDpsIndex(party.members.map((m) => m.role), evalRes)) : 0;
  const pending = party ? Math.max(0, n - party.members.length) : 0;

  const run = async () => {
    pool.current?.cancel();
    const p = createGenPool();
    pool.current = p;
    cancelled.current = false;
    setError(null);
    setBusy({ stage: 'Preparando', pct: 0 });
    const used = slots.map(slotClass).filter((c) => c !== 'auto');
    const dupe = used.find((c, k) => used.indexOf(c) !== k);
    if (dupe) {
      setBusy(null);
      setError(`${classes.find((c) => c.chave === dupe)?.nome ?? dupe} está em duas vagas: o RagnaIdle não deixa repetir classe na party.`);
      return;
    }
    const members: MemberCfg[] = slots.map((s, i) => {
      const prev = party?.members[i];
      if (s.locked && prev) return { chave: prev.build.chave, role: prev.role, keep: prev.build };
      if (i === 0 && s.useCurrent === 'manter') return { chave: current.chave, role: s.role, keep: current };
      if (i === 0 && s.useCurrent === 'otimizar') return { chave: current.chave, role: s.role, base: current, cores: equipped(evaluate(current).hero, 'core') };
      return { chave: s.chave, role: s.role, lv: s.lv ? Math.max(lo, Math.min(hi, +s.lv)) : undefined, cores: s.core ? [s.core] : undefined };
    });
    try {
      const res = await generateParty(
        { objective, gender: current.gender, lv: current.lv, members, limits, main: ui.main ?? undefined },
        { generate: p.generate, progress: (stage, pct) => setBusy({ stage, pct }), cancelled: () => cancelled.current },
      );
      if (res && !cancelled.current) {
        setParty({ objective, members: res.members.map((m) => ({ role: m.role, build: m.build })), ...(ui.main != null ? { main: ui.main } : {}) });
        setRunnersUp(res.runnersUp);
        setDetail(0);
        flash(`Party gerada (${res.seconds.toFixed(0)} s)`);
      }
    } catch (e) {
      if (!cancelled.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      p.cancel();
      setBusy(null);
    }
  };
  const cancel = () => {
    cancelled.current = true;
    pool.current?.cancel();
    setBusy(null);
  };

  return (
    <Modal title="Party" onClose={onClose} wide>
      <div className="seg party-mode" role="tablist" aria-label="modo de composição">
        <button role="tab" aria-selected={mode === 'manual'} className={mode === 'manual' ? 'on' : ''} disabled={!!busy || smartBusy} onClick={() => setMode('manual')}>Manual</button>
        <button role="tab" aria-selected={mode === 'auto'} className={mode === 'auto' ? 'on' : ''} disabled={!!busy || smartBusy} onClick={() => setMode('auto')} title="Gerador Inteligente de Composições (conteúdos endgame, só classes da última evolução)">Automática</button>
      </div>
      {mode === 'auto' && (
        <Suspense fallback={<p className="faint">Carregando o gerador inteligente…</p>}>
        <SmartPartyPanel current={current} party={party} flash={flash} onBusy={setSmartBusy}
          onApply={(p) => {
            setUi((u) => ({ ...u, party: p, slots: slotsFromParty(p), toggles: noToggles(), main: p.main ?? null }));
            setRunnersUp([]);
            setDetail(0);
            setView('resumo');
            setMode('manual');
            flash('Composição aplicada ao simulador de party (Ctrl+Z desfaz)');
          }} />
        </Suspense>
      )}
      {mode === 'manual' && (<>
      <div className="party-cfg">
        <div className="spread">
          <span className="party-count" aria-live="polite"><b className="num">{n}/{PARTY_MAX}</b> personagens · sem repetir classe</span>
          <button className="btn sm" onClick={addMember} disabled={n >= PARTY_MAX || !!busy} title={n >= PARTY_MAX ? 'A party vai até 4 personagens' : 'Adicionar mais um personagem'}>+ Adicionar personagem</button>
        </div>
        <div className="party-slots" style={{ '--cols': n } as React.CSSProperties}>
          {slots.map((s, i) => (
            <SlotCard key={i} i={i} s={s} set={(p) => setSlot(i, p)} classes={phaseClasses} current={current} hasResult={!!party?.members[i]} range={[lo, hi]}
              taken={new Set(slots.map(slotClass).filter((c, k) => k !== i && c !== 'auto'))}
              canRemove={n > PARTY_MIN && !busy} onRemove={() => delMember(i)}
              main={ui.main === i} onMain={() => setUi((u) => ({ ...u, main: u.main === i ? null : i, party: u.party ? { ...u.party, main: u.main === i ? undefined : i } : u.party }))} />
          ))}
        </div>
        {pending > 0 && <p className="notice warn" style={{ margin: 0 }}>{pending === 1 ? 'O novo personagem entra' : `Os ${pending} novos personagens entram`} quando você gerar a party de novo (trave os que quiser manter).</p>}
        <div className="grid2">
          <div className="field">
            Equipamentos (raridade máxima)
            <div className="seg" role="radiogroup">
              {([['legendary', 'Até lendários'], ['mythic', 'Até míticos']] as const).map(([k, l]) => (
                <button key={k} role="radio" aria-checked={limits.eqMax === k} className={limits.eqMax === k ? 'on' : ''} onClick={() => setLimits((x) => ({ ...x, eqMax: k }))}>{l}</button>
              ))}
            </div>
          </div>
          <div className="field">
            Cartas (raridade máxima)
            <div className="seg four" role="radiogroup">
              {([['none', 'Sem'], ['epic', 'Épicas'], ['legendary', 'Lendárias'], ['mythic', 'Míticas']] as const).map(([k, l]) => (
                <button key={k} role="radio" aria-checked={limits.cardMax === k} className={limits.cardMax === k ? 'on' : ''} onClick={() => setLimits((x) => ({ ...x, cardMax: k }))}>{l}</button>
              ))}
            </div>
          </div>
          <div className="field">
            Gemas (raridade máxima)
            <div className="seg four" role="radiogroup" aria-label="raridade máxima das gemas da party">
              {([['none', 'Sem'], ...gemRarities().map((r) => [r, { epic: 'Épicas', legendary: 'Lendárias', mythic: 'Míticas', rare: 'Raras' }[r]])] as [NonNullable<PartyLimits['gemMax']>, string][]).map(([k, l]) => (
                <button key={k} role="radio" aria-checked={limits.gemMax === k} className={limits.gemMax === k ? 'on' : ''} onClick={() => setLimits((x) => ({ ...x, gemMax: k }))}>{l}</button>
              ))}
            </div>
          </div>
          <label className="field">Refino máximo
            <select className="input" value={limits.maxRefine} onChange={(e) => setLimits((x) => ({ ...x, maxRefine: +e.target.value }))}>
              {Array.from({ length: gd().game.refine.max + 1 }, (_, k) => <option key={k} value={k}>+{k}</option>)}
            </select>
          </label>
          <label className="field">Despertar máximo
            <select className="input" value={limits.maxAwaken} onChange={(e) => setLimits((x) => ({ ...x, maxAwaken: +e.target.value }))}>
              {Array.from({ length: gd().game.awaken.max + 1 }, (_, k) => <option key={k} value={k}>★{k}</option>)}
            </select>
          </label>
        </div>
        {busy ? (
          <div className="stack" style={{ gap: 6 }}>
            <div className="spread"><span className="faint">{busy.stage}…</span><span className="faint num">{busy.pct}%</span></div>
            <div className="progress" role="progressbar" aria-valuenow={busy.pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${busy.pct}%` }} /></div>
            <button className="btn" onClick={cancel}>Cancelar</button>
          </div>
        ) : (
          <div className="row">
            <button className="btn-forge" style={{ flex: 1 }} onClick={run}>Gerar party</button>
            <button className="btn" onClick={() => setIo('import')}>Importar</button>
            <button className="btn" disabled={!party} onClick={() => setIo('export')}>Exportar</button>
            <button className="btn" onClick={() => setIo('saved')}>Salvar / Carregar</button>
            <span className="undo-group">
              <button className="btn icon-btn" onClick={history.undo} disabled={!history.canUndo} title="Desfazer na party (Ctrl+Z)" aria-label="Desfazer na party">↶</button>
              <button className="btn icon-btn" onClick={history.redo} disabled={!history.canRedo} title="Refazer na party (Ctrl+Y)" aria-label="Refazer na party">↷</button>
            </span>
            <button className={`btn ${confirmClear ? 'on' : ''}`} disabled={!party}
              onClick={() => { if (!confirmClear) { setConfirmClear(true); setTimeout(() => setConfirmClear(false), 3500); return; } setConfirmClear(false); setUi(() => ({ party: null, slots: defaultSlots(current), toggles: noToggles(), main: null })); }}>
              {confirmClear ? 'Confirmar limpeza' : 'Limpar party'}
            </button>
          </div>
        )}
        {error && <p className="notice err">{error}</p>}
      </div>

      {io === 'import' && <PartyImport onClose={() => setIo(null)} onLoad={(p) => { setUi((u) => ({ ...u, party: { objective: p.objective, members: p.members, ...(p.main != null ? { main: p.main } : {}), ...(p.auto ? { auto: p.auto } : {}) }, slots: slotsFromParty(p), toggles: noToggles(), main: p.main ?? null })); setIo(null); flash(p.avisos?.length ? `Party importada. ${p.avisos.join(' ')}` : 'Party importada'); }} />}
      {io === 'export' && party && evalRes && <PartyExport party={party} ev={evalRes} icons={icons} onClose={() => setIo(null)} />}
      {io === 'saved' && <PartySaved party={party} onClose={() => setIo(null)} onLoad={(p) => { setUi((u) => ({ ...u, party: { objective: p.objective, members: p.members, ...(p.main != null ? { main: p.main } : {}), ...(p.auto ? { auto: p.auto } : {}) }, slots: slotsFromParty(p), toggles: noToggles(), main: p.main ?? null })); setIo(null); }} flash={flash} />}

      {party && evalRes && (
        <div className="party-res">
          {party.auto && (
            <p className="faint" style={{ margin: 0 }}>
              Gerada no modo automático: <b>{goalDef(party.auto.objetivo).nome}</b>
              {party.auto.chefe ? ` · ${bossList(party.auto.objetivo).find((x) => x.id === party.auto!.chefe)?.nome ?? party.auto.chefe}` : ''}
              {party.auto.foco ? ` · foco ${party.auto.foco === 'principal' ? 'DPS Principal' : 'DPS da Party'}` : ''}
              {party.auto.escolha ? ` · alternativa ${party.auto.escolha}` : ' · melhor composição encontrada'}. Os números abaixo usam o simulador de party (alvo escolhido na Simulação ao vivo); editar um herói recalcula tudo.
            </p>
          )}
          <div className="hl-grid">
            <div className="hl focus"><span>DPS da equipe</span><b className="num">{compact(evalRes.teamDpsBoss)}</b></div>
            <div className="hl"><span>Sobrevivência<span className="est">est.</span></span><b className="num">{compact(evalRes.survival)}</b></div>
            <div className="hl"><span>Cura da equipe/s<span className="est">est.</span></span><b className="num">{compact(evalRes.teamHeal)}</b></div>
          </div>
          <label className="field party-main">DPS principal
            <select className="input" value={party.main ?? 'auto'} onChange={(e) => { const v = e.target.value === 'auto' ? null : +e.target.value; setUi((u) => ({ ...u, main: v, party: u.party ? { ...u.party, main: v ?? undefined } : u.party })); }}>
              <option value="auto">Automático (o de maior DPS: {classOf(party.members[effMain]?.build ?? current).nome})</option>
              {party.members.map((m, k) => <option key={k} value={k}>{classOf(m.build).nome} ({ROLE_NAME[m.role]})</option>)}
            </select>
          </label>
          <div className="seg three" role="tablist">
            <button role="tab" aria-selected={view === 'resumo'} className={view === 'resumo' ? 'on' : ''} onClick={() => setView('resumo')}>Resumo</button>
            <button role="tab" aria-selected={view === 'sim'} className={view === 'sim' ? 'on' : ''} onClick={() => setView('sim')}>Simulação ao vivo</button>
            <button role="tab" aria-selected={view === 'analise'} className={view === 'analise' ? 'on' : ''} onClick={() => setView('analise')}>Análise</button>
          </div>
          {view === 'analise' && (
            <div className="stack">
              <p className="faint" style={{ margin: 0 }}>Análise da composição pelo motor, com os interruptores da simulação. "Buff repetido" não é erro: o simulador oficial soma buffs iguais; é só uma sugestão de variar.</p>
              <DiagList items={diagnoseParty(party.members.map((m) => m.build), party.members.map((m) => m.role), effMain, toggles)} />
            </div>
          )}
          {view === 'sim' && (
            <PartySimPanel key={`${party.members.length}-${effMain}`} builds={party.members.map((m) => m.build)} initialFocus={effMain}
              toggles={toggles} setToggles={(fn) => setUi((u) => ({ ...u, toggles: fn(u.toggles) }))} />
          )}
          {view === 'resumo' && (<>
          <div className="party-members" style={{ '--cols': party.members.length } as React.CSSProperties}>
            {party.members.map((m, i) => {
              const e = evalRes.members[i];
              const hero = evaluate(m.build).hero;
              const gain = solo[i] ? e.dpsBoss / solo[i] - 1 : 0;
              return (
                <div key={i} className={`party-card ${detail === i ? 'on' : ''}`}>
                  <div className="party-sprite">{icons.sprites ? <Character sprites={spriteSet(hero, m.build.look ?? DEFAULT_LOOK)} size={130} scale={1.6} /> : null}</div>
                  <b className="gold-t">{hero.job}</b>
                  <div className="faint">{ROLE_NAME[m.role]} · Nv {hero.baseLevel}{slots[i]?.locked ? ' · travado' : ''}{i === effMain ? ' · ★ principal' : ''}</div>
                  <div className="kv-mini">
                    <span>DPS (chefe)</span><b className="num">{compact(e.dpsBoss)}</b>
                    <span>ganho com a party</span><b className={`num ${gain > 0.0005 ? 'up' : 'same'}`}>{gain > 0.0005 ? `+${fmt1(gain * 100)}%` : '-'}</b>
                    <span>Vida efetiva</span><b className="num">{compact(e.ehp)}</b>
                    <span>Potência de buff</span><b className="num">{mult(e.potency)}</b>
                    {e.heal > 0 && <><span>Cura/s <span className="est">est.</span></span><b className="num">{compact(e.heal)}</b></>}
                  </div>
                  {e.gives.length > 0 && <div className="faint" title="buffs de grupo deste herói">Para a equipe: {e.gives.map((g) => g.name).join(', ')}</div>}
                  <div className="row" style={{ justifyContent: 'center' }}>
                    <button className="btn sm" onClick={() => setDetail(i)}>Detalhes</button>
                    <button className={`btn sm ${slots[i]?.locked ? 'on' : ''}`} title="mantém este herói ao gerar de novo" onClick={() => setSlot(i, { locked: !slots[i]?.locked })}>{slots[i]?.locked ? 'Travado' : 'Travar'}</button>
                    <button className="btn sm" onClick={() => setConfirmOpen(i)}>Abrir no simulador</button>
                  </div>
                  {confirmOpen === i && (
                    <div className="notice warn">
                      Abrir este herói no simulador para editar? Enquanto estiver aberto, cada mudança atualiza a party na hora. (Ctrl+Z desfaz)
                      <div className="row" style={{ marginTop: 4 }}>
                        <button className="btn sm" onClick={() => { onOpenMember(m.build, i); setConfirmOpen(null); onClose(); }}>Abrir</button>
                        <button className="btn sm ghost" onClick={() => setConfirmOpen(null)}>Cancelar</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {party.members[detail] && <MemberDetail b={party.members[detail].build} />}
          <div className="grid2">
            <div>
              <div className="sub-title">Sinergias</div>
              <ul className="summary">{partySynergies(party.members, evalRes).map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
            <div>
              <div className="sub-title">Limitações</div>
              <ul className="summary">{partyLimits(party.members, evalRes).map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          </div>
          </>)}
          {runnersUp.length > 0 && view === 'resumo' && (
            <div className="faint">
              Outras composições avaliadas:{' '}
              {runnersUp.map((r, i) => (
                <span key={i}>{i ? ' · ' : ''}{r.chaves.map((c, k) => `${classes.find((x) => x.chave === c)?.nome ?? c} (${ROLE_NAME[r.roles[k]]})`).join(' + ')}: {fmt1(r.rel * 100)}%</span>
              ))}
            </div>
          )}
        </div>
      )}
      </>)}
    </Modal>
  );
}

function SlotCard({ i, s, set, classes, current, hasResult, range, taken, canRemove, onRemove, main, onMain }: {
  i: number; s: SlotCfg; set: (p: Partial<SlotCfg>) => void; classes: ReturnType<typeof classList>; current: BuildState; hasResult: boolean; range: [number, number];
  taken: Set<string>; canRemove: boolean; onRemove: () => void; main: boolean; onMain: () => void;
}) {
  const usingCurrent = i === 0 && s.useCurrent !== 'nao';
  const cores = useMemo(() => {
    if (s.chave === 'auto' || usingCurrent) return [];
    return skillTree(evaluate({ chave: s.chave, gender: current.gender, stats: null, eq: {}, skillLv: {}, arq: null, asc: {}, lo: {}, com: [], cia: {} }).hero)
      .filter((n) => n.slot === 'CORE' && n.archetype !== '-');
  }, [s.chave, usingCurrent, current.gender]);
  return (
    <div className={`party-slot ${s.locked ? 'locked' : ''}`}>
      <div className="spread">
        <b>{i === 0 ? 'Personagem 1' : `Personagem ${i + 1}`}</b>
        <span className="row" style={{ gap: 4 }}>
          {s.locked && hasResult && <span className="faint">travado</span>}
          <button className={`chip ${main ? 'on' : ''}`} aria-pressed={main} onClick={onMain} title="DPS principal: os suportes são especializados para ele (sem escolher, é o de maior DPS)">★ principal</button>
          <button className="btn sm ghost party-x" onClick={onRemove} disabled={!canRemove} aria-label={`Remover personagem ${i + 1}`} title={canRemove ? 'Remover este personagem' : 'A party precisa de pelo menos 1 personagem'}>×</button>
        </span>
      </div>
      {i === 0 && (
        <div className="field">
          Build atual
          <div className="seg three">
            {([['nao', 'Não usar'], ['manter', 'Manter'], ['otimizar', 'Otimizar']] as const).map(([k, l]) => (
              <button key={k} className={s.useCurrent === k ? 'on' : ''} onClick={() => set({ useCurrent: k, chave: k === 'nao' ? s.chave : current.chave })}>{l}</button>
            ))}
          </div>
        </div>
      )}
      <label className="field">Classe
        <select className="input" value={usingCurrent ? current.chave : s.chave} disabled={usingCurrent || s.locked} onChange={(e) => set({ chave: e.target.value, core: '' })}>
          <option value="auto">Automático</option>
          {classes.map((c) => <option key={c.chave} value={c.chave} disabled={taken.has(c.chave)}>{c.nome}{taken.has(c.chave) ? ' (já na party)' : ''}</option>)}
        </select>
      </label>
      <label className="field">Função
        <select className="input" value={s.role} disabled={s.locked} onChange={(e) => set({ role: e.target.value as Role })}>
          {ROLES.map((r) => <option key={r.key} value={r.key}>{r.nome}</option>)}
        </select>
      </label>
      {!usingCurrent && (
        <div className="grid2">
          <label className="field">Nível
            <input className="input" type="number" min={range[0]} max={range[1]} placeholder={`${range[1]}`} value={s.lv} disabled={s.locked} onChange={(e) => set({ lv: e.target.value })} />
          </label>
          <label className="field">Habilidade principal
            <select className="input" value={s.core} disabled={!cores.length || s.locked} onChange={(e) => set({ core: e.target.value })}>
              <option value="">automática</option>
              {cores.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </label>
        </div>
      )}
      {i === 0 && s.useCurrent === 'otimizar' && <small className="faint">A build atual é otimizada junto com a equipe, mantendo as Core escolhidas.</small>}
    </div>
  );
}

export function MemberDetail({ b }: { b: BuildState }) {
  const ev = useMemo(() => evaluate(b), [b]);
  const win = ev.arch.filter((a) => a.ok).sort((x, y) => y.valor - x.valor)[0];
  return (
    <div className="cmp-panel">
      <b className="gold-t">{ev.hero.job}</b>
      <div className="party-detail">
        <div>
          {SLOTS.map((s) => {
            const p = b.eq[s];
            const it = p ? gd().items.equip[p.aegis] : undefined;
            return (
              <div key={s} className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
                <ItemIcon aegis={p?.aegis} sm refine={p?.refino} awaken={p?.estrelas} cards={p?.cards.length} gems={p?.gemas} />
                <span><small className="faint">{SLOT_LABEL[s]}</small><br />{it ? <span className={`rtext r-${it.rarity}`}>{it.name}</span> : <span className="faint">vazio</span>}
                  {p?.cards.length ? <small className="faint"> · {p.cards.map((c) => gd().items.cards[c]?.name ?? c).join(', ')}</small> : null}
                  {p?.gemas?.length ? <> <GemStrip aegis={p.aegis} gemas={p.gemas} hero={ev.hero} /></> : null}</span>
              </div>
            );
          })}
        </div>
        <div>
          <div className="kv-mini">
            {STAT_KEYS.map((k) => <Fragment key={k}><span>{STAT_LABEL[k]}</span><b className="num">{ev.budget.stats[k]}</b></Fragment>)}
            <span>Arquétipo</span><b>{win ? `${win.nome} ${mult(win.mult)}` : 'nenhum'}</b>
          </div>
          {(['core', 'support', 'passive'] as const).map((k) => (
            <div key={k} style={{ marginTop: 6 }}>
              <small className="faint">{k === 'core' ? 'Core' : k === 'support' ? 'Support' : 'Passivas'}</small>
              {equipped(ev.hero, k).map((id) => (
                <div key={id} className="row" style={{ flexWrap: 'nowrap', gap: 4 }}><SkillIcon id={id} cls="ico" /> {gd().skillById[id]?.name} <span className="faint">Nv {ev.hero.loadout.levels[id] ?? 0}</span></div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PartyImport({ onClose, onLoad }: { onClose: () => void; onLoad: (p: PartySet) => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    const p = await importPartyText(text);
    if (!p) return setErr('Não consegui ler essa party (JSON do RagnaForge ou link com várias builds).');
    const probs = partyRuleProblems(p).filter((x) => /repetida/.test(x));
    if (probs.length) return setErr(probs.join(' ') + ' Ajuste a party antes de importar.');
    onLoad(p);
  };
  return (
    <div className="cmp-panel">
      <div className="spread"><b>Importar party</b><button className="btn sm ghost" onClick={onClose}>fechar</button></div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="JSON exportado ou link #z= com várias builds" style={{ minHeight: 80 }} />
      <div className="row">
        <button className="btn sm" onClick={go}>Abrir</button>
        <label className="btn sm">Arquivo .json<input type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); } }} /></label>
        {err && <span className="bad-t">{err}</span>}
      </div>
    </div>
  );
}

function PartyExport({ party, ev, icons, onClose }: { party: PartySet; ev: PartyEval; icons: React.ContextType<typeof IconCtx>; onClose: () => void }) {
  const json = exportPartyJson(party);
  const [png, setPng] = useState<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ragnaforge-party.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  const copyLink = async () => {
    const h = await encodePartyHash(party);
    await navigator.clipboard.writeText(location.origin + location.pathname + h).catch(() => {});
    const extra = party.auto ? ' O link segue o formato do simulador oficial e não leva o objetivo nem a configuração do gerador automático; o JSON leva.' : '';
    setLinkMsg((party.members.some((m) => hasGems(m.build)) ? 'Link copiado (modo grupo com todos os heróis). O simulador oficial não tem gemas: lá a party abre sem elas.' : 'Link copiado (modo grupo com todos os heróis).') + extra);
  };
  const image = async () => {
    setBusy(true);
    const members = party.members.map((m, i) => {
      const e = ev.members[i];
      const evm = evaluate(m.build);
      return {
        b: m.build, ev: evm, role: ROLE_NAME[m.role],
        lines: [
          { label: 'DPS (chefe)', value: compact(e.dpsBoss) }, { label: 'Vida efetiva', value: compact(e.ehp) },
          { label: 'Potência de buff', value: mult(e.potency) }, { label: 'Cura/s (est.)', value: compact(e.heal) },
        ],
        gives: e.gives.map((g) => g.name),
      };
    });
    const cv = await renderPartyImage({
      members, objectiveName: party.auto ? `${goalDef(party.auto.objetivo).nome}${party.auto.chefe ? ` · ${bossList(party.auto.objetivo).find((x) => x.id === party.auto!.chefe)?.nome ?? ''}` : ''}` : 'DPS', icons,
      team: [
        { label: 'DPS da equipe (chefe)', value: compact(ev.teamDpsBoss) },
        { label: 'Sobrevivência (est.)', value: compact(ev.survival) }, { label: 'Cura/s (est.)', value: compact(ev.teamHeal) },
      ],
      synergies: partySynergies(party.members.map((m) => ({ ...m, build: m.build })), ev),
    });
    setPng(cv);
    setBusy(false);
  };
  return (
    <div className="cmp-panel">
      <div className="spread"><b>Exportar party</b><button className="btn sm ghost" onClick={onClose}>fechar</button></div>
      <div className="row">
        <button className="btn sm" onClick={download}>Baixar .json</button>
        <button className="btn sm" onClick={() => navigator.clipboard.writeText(json)}>Copiar JSON</button>
        <button className="btn sm" onClick={copyLink} title="formato da mesa do simulador oficial (várias builds)">Copiar link</button>
        <button className="btn sm" onClick={image} disabled={busy}>{busy ? 'Desenhando…' : 'Imagem PNG'}</button>
      </div>
      {linkMsg && <div className="faint">{linkMsg}</div>}
      {png && (
        <div className="stack">
          <img className="png-preview" src={png.toDataURL('image/png')} alt="prévia da imagem da party" />
          <button className="btn" onClick={() => downloadCanvas(png, 'ragnaforge-party.png')}>Salvar PNG</button>
        </div>
      )}
    </div>
  );
}

function PartySaved({ party, onClose, onLoad, flash }: { party: PartySet | null; onClose: () => void; onLoad: (p: PartySet) => void; flash: (t: string) => void }) {
  const [list, setList] = useState<SavedParty[]>(listSavedParties);
  const [name, setName] = useState('');
  return (
    <div className="cmp-panel">
      <div className="spread"><b>Parties salvas neste navegador</b><button className="btn sm ghost" onClick={onClose}>fechar</button></div>
      <div className="row">
        <input className="input" style={{ flex: 1 }} placeholder="Nome da party" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn sm" disabled={!name.trim() || !party} onClick={() => { if (party) { setList(saveParty(name.trim(), party)); setName(''); flash('Party salva'); } }}>Salvar atual</button>
      </div>
      {list.map((s) => (
        <div key={s.nome} className="saved-row">
          <span>{s.nome}<div className="faint">{new Date(s.salvoEm).toLocaleString('pt-BR')}</div></span>
          <button className="btn sm" onClick={async () => { const p = await importPartyText(s.json); if (p) onLoad(p); }}>Carregar</button>
          <button className="btn sm ghost" onClick={() => setList(deleteSavedParty(s.nome))}>Apagar</button>
        </div>
      ))}
      {!list.length && <p className="muted">Nenhuma party salva ainda.</p>}
    </div>
  );
}
