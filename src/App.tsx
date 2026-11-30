import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { loadGameData, gd } from './engine/data';
import { emptyBuild, evaluate, type BuildState } from './engine/build';
import { OBJECTIVES, type GenLocks, type GenResult } from './engine/optimizer';
import { decodeHash, encodeHash, exportJson, hasGems, hashFromText, importJson, listSaved, saveBuild, deleteSaved, importPartyText, exportPartyJson, type PartySet, type SavedBuild, type UnpackReport } from './utils/share';
import { initHistory, record, redo, replacePresent, undo, isTextTarget, shortcut, useUndoable, type History } from './utils/history';
import { snapshot, type CompareCtx } from './engine/compare';
import { downloadCanvas, indicatorsFor, renderBuildImage } from './utils/exportImage';
import { CompareModal } from './components/CompareModal';
import { PartyModal, defaultSlots, noToggles, slotsFromParty, type PartyUi } from './components/PartyModal';
import { ForgePanel, DEFAULT_GEN, type GenSettings } from './components/ForgePanel';
import { CharacterPanel } from './components/CharacterPanel';
import { ResultPanel } from './components/ResultPanel';
import { IconCtx, Modal, UiIcon, type IconManifest } from './components/common';
import type { Evaluation } from './engine/build';

const LAST = 'ragnaforge.last.v1';
const PREFS = 'ragnaforge.prefs.v2';
const REF = 'ragnaforge.ref.v1';
const PARTY = 'ragnaforge.party.last.v1';
/** vagas, principal e interruptores da party (a composição fica em PARTY) */
const PARTY_UI = 'ragnaforge.party.ui.v1';
type Snap = { b: BuildState; locks: Required<GenLocks> };
/** true quando só a aparência mudou (não entra no histórico). */
const onlyLook = (x: BuildState, y: BuildState) => JSON.stringify({ ...x, look: undefined }) === JSON.stringify({ ...y, look: undefined });
const readStored = <T,>(key: string, parse: (raw: string) => T | null): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? parse(raw) : null;
  } catch {
    return null;
  }
};
const writeStored = (key: string, v: string | null) => {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* armazenamento indisponível */
  }
};
type Locks = Required<GenLocks>;
const NO_LOCKS: Locks = { slots: [], cards: [], skills: [], stats: [], archetype: false, gems: [] };

function readPrefs(): { gen: GenSettings; locks: Locks } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}');
    const gen = { ...DEFAULT_GEN, ...(p.gen ?? {}), picks: { ...DEFAULT_GEN.picks, ...(p.gen?.picks ?? {}) } };
    if (!OBJECTIVES.some((o) => o.key === gen.objective)) gen.objective = DEFAULT_GEN.objective;
    const legacy = p.gen ?? {};
    if (!['legendary', 'mythic'].includes(gen.eqMax)) gen.eqMax = legacy.mythEq === false ? 'legendary' : 'mythic';
    if (!['none', 'epic', 'legendary', 'mythic'].includes(gen.cardMax))
      gen.cardMax = legacy.useCards === false ? 'none' : legacy.cardsEpic ? 'epic' : legacy.mythCard === false ? 'legendary' : 'mythic';
    if (!['none', 'epic', 'legendary', 'mythic'].includes(gen.gemMax)) gen.gemMax = 'none';
    return { gen, locks: { ...NO_LOCKS, ...(p.locks ?? {}) } };
  } catch {
    return { gen: DEFAULT_GEN, locks: NO_LOCKS };
  }
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [icons, setIcons] = useState<IconManifest>({ items: new Set(), cards: new Set(), skills: new Set(), ui: new Set(), sprites: false });
  const [b, setB] = useState<BuildState>(() => emptyBuild());
  const [gen, setGen] = useState<GenSettings>(() => readPrefs().gen);
  const [locks, setLocks] = useState<Locks>(() => readPrefs().locks);
  const [result, setResult] = useState<GenResult | null>(null);
  const [modal, setModal] = useState<null | 'import' | 'export' | 'saved' | 'compare' | 'party' | 'about'>(null);
  const [reference, setReferenceState] = useState<BuildState | null>(null);
  // party com desfazer/refazer próprio (composição, vagas, travas e interruptores de buff)
  const partyU = useUndoable<PartyUi>({ party: null, slots: defaultSlots(b), toggles: noToggles() });
  const party = partyU.state.party;
  const setPartyState = (p: PartySet | null, track = true) => partyU.set((u) => (u.party === p ? u : { ...u, party: p }), track);
  /** herói da party aberto no simulador: editar aqui atualiza a party */
  const [partyEdit, setPartyEdit] = useState<number | null>(null);
  const partyEditRef = useRef<number | null>(null);
  partyEditRef.current = partyEdit;
  /** tamanho do histórico quando o herói foi aberto: desfazer para antes disso desvincula */
  const linkLen = useRef(0);
  const hist = useRef<History<Snap> | null>(null);
  const pending = useRef<Snap | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, setHv] = useState(0);
  const modalRef = useRef<string | null>(null);
  const partyRef = useRef<PartySet | null>(null);
  const bRef = useRef<BuildState | null>(null);
  const partyTravel = useRef<(d: 'undo' | 'redo') => void>(() => {});
  const [report, setReport] = useState<UnpackReport | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const lastHash = useRef('');

  useEffect(() => {
    (async () => {
      try {
        await loadGameData();
        const load = async (url: string) => {
          try {
            const r = await fetch(url);
            return r.ok ? await r.json() : null;
          } catch {
            return null;
          }
        };
        const [m, sm] = await Promise.all([load(`${import.meta.env.BASE_URL}assets/manifest.json`), load(`${import.meta.env.BASE_URL}assets/sprites/manifest.json`)]);
        setIcons({
          items: new Set(m?.items ?? []), cards: new Set(m?.cards ?? []), skills: new Set(m?.skills ?? []), ui: new Set(m?.ui ?? []),
          sprites: !!sm?.job?.length,
        });
        let rep: UnpackReport | null = null;
        if (location.hash.length > 3) rep = await decodeHash(location.hash);
        if (!rep) {
          try {
            const raw = localStorage.getItem(LAST);
            if (raw) rep = importJson(raw);
          } catch {
            /* ignore */
          }
        }
        if (rep) {
          prevClass.current = rep.build.chave; // carregar não é "trocar de classe" (não gera entrada no histórico)
          setB(rep.build);
          if (location.hash.length > 3) setReport(rep);
        }
        setReferenceState(readStored(REF, (raw) => importJson(raw)?.build ?? null));
        const lastParty = readStored(PARTY, (raw) => raw);
        const ui = readStored(PARTY_UI, (raw) => JSON.parse(raw) as { slots?: PartyUi['slots']; main?: number | null; off?: number[]; buffsOff?: string[] });
        if (lastParty) importPartyText(lastParty).then((p) => {
          if (!p) return;
          // a quantidade de vagas acompanha a party salva (parties antigas de 3 continuam iguais)
          const slots = ui?.slots && ui.slots.length >= p.members.length && ui.slots.length <= 4 ? ui.slots : slotsFromParty(p);
          partyU.set(() => ({
            party: p, slots, main: ui?.main ?? p.main ?? null,
            toggles: { providersOff: new Set((ui?.off ?? []).filter((k) => k < p.members.length)), buffsOff: new Set(ui?.buffsOff ?? []) },
          }), false);
        });
        else if (ui?.slots?.length && ui.slots.length <= 4) partyU.set((u) => ({ ...u, slots: ui.slots!, main: ui.main ?? null }), false);
        setReady(true);
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    encodeHash(b).then((h) => {
      if (!alive) return;
      lastHash.current = h;
      if (h !== location.hash) history.replaceState(null, '', location.pathname + location.search + h);
    });
    try {
      localStorage.setItem(LAST, exportJson(b));
    } catch {
      /* ignore */
    }
    return () => {
      alive = false;
    };
  }, [b, ready]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS, JSON.stringify({ gen, locks }));
    } catch {
      /* ignore */
    }
  }, [gen, locks]);

  // histórico: alterações seguidas em menos de 450 ms viram uma só (uma geração inteira = uma entrada)
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current && hist.current) {
      hist.current = record(hist.current, pending.current);
      pending.current = null;
      setHv((v) => v + 1);
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    const cur = { b, locks };
    if (!hist.current) {
      hist.current = initHistory(cur);
      return;
    }
    const base = pending.current ?? hist.current.present;
    if (base.b === b && base.locks === locks) return;
    if (base.locks === locks && onlyLook(base.b, b)) {
      if (pending.current) pending.current = cur;
      else hist.current = replacePresent(hist.current, cur);
      return;
    }
    pending.current = cur;
    setHv((v) => v + 1);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 450);
  }, [b, locks, ready, flush]);
  const skipLockReset = useRef(false);
  const travel = useCallback((dir: 'undo' | 'redo') => {
    flush();
    const h = hist.current;
    if (!h) return;
    const next = dir === 'undo' ? undo(h) : redo(h);
    if (next === h) return;
    hist.current = next;
    if (partyEditRef.current != null && next.past.length < linkLen.current) setPartyEdit(null);
    skipLockReset.current = true;
    setB(next.present.b);
    setLocks(next.present.locks);
    setHv((v) => v + 1);
  }, [flush]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextTarget(e.target)) return;
      const c = shortcut(e);
      if (!c) return;
      e.preventDefault();
      // com a janela da party aberta, o atalho vale para o histórico da party
      if (modalRef.current === 'party') partyTravel.current(c);
      else travel(c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [travel]);
  const canUndo = !!(pending.current || hist.current?.past.length);
  const canRedo = !pending.current && !!hist.current?.future.length;
  const setReference = (r: BuildState | null) => {
    setReferenceState(r);
    writeStored(REF, r ? exportJson(r) : null);
  };
  const setParty = (p: PartySet | null, track = true) => setPartyState(p, track);
  // a última party fica salva no navegador (qualquer mudança, inclusive desfazer)
  useEffect(() => {
    if (ready) writeStored(PARTY, party ? exportPartyJson(party) : null);
    if (ready) writeStored(PARTY_UI, JSON.stringify({ slots: partyU.state.slots, main: partyU.state.main ?? null, off: [...partyU.state.toggles.providersOff], buffsOff: [...partyU.state.toggles.buffsOff] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party, partyU.state.slots, partyU.state.main, partyU.state.toggles, ready]);
  // vínculo simulador ↔ party: cada mudança na build vai para o herói da party
  useEffect(() => {
    if (partyEdit == null || !party || !party.members[partyEdit]) return;
    if (party.members[partyEdit].build === b) return;
    const members = party.members.map((m, i) => (i === partyEdit ? { ...m, build: b } : m));
    // a edição já está no histórico da build; aqui só sincroniza (não cria entrada na party)
    setParty({ ...party, members }, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, partyEdit]);
  modalRef.current = modal;
  partyRef.current = party;
  bRef.current = b;
  partyTravel.current = partyU.travel;
  // o vínculo cai quando o herói vinculado deixa de ser a build aberta (nova geração, importação, desfazer na party…)
  useEffect(() => {
    if (partyEdit != null && party?.members[partyEdit]?.build !== b) {
      const t = setTimeout(() => setPartyEdit((cur) => (cur != null && partyRef.current?.members[cur]?.build !== bRef.current ? null : cur)), 0);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party]);
  const cmp = useMemo<CompareCtx>(() => ({ objective: gen.objective, speedPriority: gen.speed, maxRefine: gen.maxRefine, maxAwaken: gen.maxAwaken, eqMax: gen.eqMax, cardMax: gen.cardMax, gemMax: gen.gemMax }),
    [gen.objective, gen.speed, gen.maxRefine, gen.maxAwaken, gen.eqMax, gen.cardMax, gen.gemMax]);

  const set = useCallback((fn: (x: BuildState) => BuildState) => setB((x) => fn(x)), []);
  const setGenCb = useCallback((fn: (g: GenSettings) => GenSettings) => setGen((g) => fn(g)), []);
  const setLocksCb = useCallback((fn: (l: Locks) => Locks) => setLocks((l) => fn(l)), []);
  const ev = useMemo(() => (ready ? evaluate(b) : null), [b, ready]);
  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 2600);
  };
  // trocar de classe solta os travamentos que não fazem sentido na nova classe
  const prevClass = useRef(b.chave);
  useEffect(() => {
    if (prevClass.current !== b.chave) {
      prevClass.current = b.chave;
      setResult(null);
      if (skipLockReset.current) skipLockReset.current = false;
      else setLocks(NO_LOCKS);
    }
  }, [b.chave]);

  if (loadError)
    return (
      <div className="loading">
        <p className="bad-t">{loadError}</p>
        <p>Rode <code>npm run extract</code> para gerar os dados do jogo em public/data.</p>
      </div>
    );
  if (!ready || !ev)
    return (
      <div className="loading">
        <img className="loading-icon" src={`${import.meta.env.BASE_URL}brand/icon-192.png`} alt="" />
        <div>Acendendo a forja…</div>
      </div>
    );

  const copyLink = async () => {
    const url = location.origin + location.pathname + (lastHash.current || (await encodeHash(b)));
    try {
      await navigator.clipboard.writeText(url);
      flash(hasGems(b) ? 'Link copiado. No RagnaForge abre igual, com as gemas; o simulador oficial não tem gemas e abre a build sem elas' : 'Link copiado. Abre igual no RagnaForge e no simulador oficial');
    } catch {
      flash('Não consegui copiar; o link está na barra de endereço');
    }
  };
  const meta = gd().items as unknown as { _meta?: { extraidoEm?: string } };

  return (
    <IconCtx.Provider value={icons}>
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-title">
            <picture>
              <source srcSet={`${import.meta.env.BASE_URL}brand/logo-header.webp`} type="image/webp" />
              <img className="brand-logo" src={`${import.meta.env.BASE_URL}brand/logo-header.png`} alt="RagnaForge" width={660} height={220} />
            </picture>
          </h1>
        </div>
        <div className="actions">
          <span className="undo-group">
            <button className="btn icon-btn" onClick={() => travel('undo')} disabled={!canUndo} title="Desfazer (Ctrl+Z)" aria-label="Desfazer"><Arrow dir="undo" /></button>
            <button className="btn icon-btn" onClick={() => travel('redo')} disabled={!canRedo} title="Refazer (Ctrl+Y ou Ctrl+Shift+Z)" aria-label="Refazer"><Arrow dir="redo" /></button>
          </span>
          <button className="btn" onClick={copyLink}><UiIcon name="carta-correio" /> Copiar link</button>
          <button className="btn" onClick={() => setModal('import')}><UiIcon name="pergaminho" /> Importar</button>
          <button className="btn" onClick={() => setModal('export')}><UiIcon name="nota" /> Exportar</button>
          <button className="btn" onClick={() => setModal('saved')}><UiIcon name="cofre" /> Salvar / Carregar</button>
          <button className="btn" onClick={() => setModal('compare')} title="comparar duas builds lado a lado"><UiIcon name="lupa" /> Comparar</button>
          <button className="btn" onClick={() => setModal('party')} title="montar e otimizar uma party de até 3 heróis"><UiIcon name="grupo" /> Party</button>
          <button
            className={`btn ${confirmClear ? 'on' : ''}`}
            title="limpa equipamentos, atributos e habilidades (mantém classe, gênero, nível e aparência)"
            onClick={() => {
              if (!confirmClear) {
                setConfirmClear(true);
                setTimeout(() => setConfirmClear(false), 3500);
                return;
              }
              setConfirmClear(false);
              setB((x) => ({ ...emptyBuild(x.chave, x.gender), lv: x.lv, alvo: x.alvo, ramo: x.ramo, look: x.look }));
              setLocks(NO_LOCKS);
              setResult(null);
              flash('Build limpa');
            }}
          >
            <UiIcon name="vassoura" /> {confirmClear ? 'Confirmar limpeza' : 'Limpar'}
          </button>
        </div>
      </header>
      {toast && <div className="notice ok toast">{toast}</div>}
      {partyEdit != null && party?.members[partyEdit] && (
        <div className="party-link" role="status">
          Editando um herói da party: as mudanças atualizam a party na hora.
          <button className="btn sm" onClick={() => setModal('party')}>Ver a party</button>
          <button className="btn sm ghost" onClick={() => setPartyEdit(null)}>Desvincular</button>
        </div>
      )}

      {report && (report.perdidos.length || report.vetados.length || report.aparadas.length || report.desencaixadas.length) ? (
        <div style={{ padding: '12px 18px 0', maxWidth: 1720, margin: '0 auto' }}>
          <div className="notice warn">
            {report.perdidos.length > 0 && <div>Itens que não existem mais no jogo (fora da conta): {report.perdidos.join(', ')}.</div>}
            {report.vetados.length > 0 && <div>Peças que esta classe não pode usar: {report.vetados.map((v) => `${v.nome} (${v.motivo})`).join(', ')}.</div>}
            {report.desencaixadas.length > 0 && <div>Cartas ou gemas que não valem nesta peça: {report.desencaixadas.map((v) => `${v.nome} (${v.motivo})`).join(', ')}.</div>}
            {report.aparadas.length > 0 && <div>Habilidades reduzidas por pré-requisito/teto: {report.aparadas.length}.</div>}
            <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setReport(null)}>ok</button>
          </div>
        </div>
      ) : null}

      <main className="layout">
        <div className="col">
          <ForgePanel
            b={b} ev={ev} set={set} gen={gen} setGen={setGenCb} locks={locks} result={result}
            onResult={(r) => {
              setB({ ...r.build, look: b.look });
              setResult(r);
              flash(r.complete ? 'Build gerada' : 'Build gerada com pendências. Veja os avisos');
            }}
          />
        </div>
        <div className="col">
          <CharacterPanel b={b} ev={ev} set={set} locks={locks} setLocks={setLocksCb} cmp={cmp} />
        </div>
        <div className="col col-result">
          <ResultPanel b={b} ev={ev} set={set} objective={gen.objective} speedPriority={gen.speed} />
        </div>
      </main>
      <footer className="footer">
        <span className="runes" aria-hidden="true">ᚱᚨᚷᚾᚨᚠᛟᚱᚷᛖ · ᛗᛁᛞᚷᚨᚱᛞ · ᚠᛟᚱᚷᛖ ᚦᛁᚾ ᛒᚢᛁᛚᛞ</span>
        Desenvolvido por <b className="gold-t">@Matchuska</b> · Ferramenta <b>não oficial</b>, feita por jogadores para a comunidade. Dados, fórmulas, ícones e sprites do{' '}
        <a href="https://www.ragnaidle.com.br/" target="_blank" rel="noreferrer">RagnaIdle</a> (extraídos em {meta._meta?.extraidoEm?.slice(0, 10) ?? '-'}).{' '}
        <button className="linkish" onClick={() => setModal('about')}>Sobre o RagnaForge</button>
      </footer>

      {modal === 'import' && <ImportModal onClose={() => setModal(null)} onLoad={(r) => { setPartyEdit(null); setB(r.build); setReport(r); setModal(null); flash('Build importada'); }} />}
      {modal === 'export' && <ExportModal b={b} ev={ev} objective={gen.objective} speedPriority={gen.speed} onClose={() => setModal(null)} />}
      {modal === 'about' && <AboutModal onClose={() => setModal(null)} />}
      {modal === 'compare' && (
        <CompareModal current={b} reference={reference} setReference={setReference} objective={gen.objective} speedPriority={gen.speed}
          onApply={(nb) => { setPartyEdit(null); setB(nb); flash('Build aplicada (Ctrl+Z desfaz)'); }} onClose={() => setModal(null)} />
      )}
      {modal === 'party' && (
        <PartyModal current={b} ui={partyU.state} setUi={partyU.set}
          history={{ undo: partyU.undo, redo: partyU.redo, canUndo: partyU.canUndo, canRedo: partyU.canRedo }} flash={flash}
          onOpenMember={(nb, i) => {
            flush();
            // abrir é UMA alteração: a troca de classe já leva o reset dos cadeados junto
            const nl = nb.chave !== b.chave ? NO_LOCKS : locks;
            if (hist.current) hist.current = record(hist.current, { b: nb, locks: nl });
            linkLen.current = hist.current?.past.length ?? 0;
            setLocks(nl);
            setB(nb);
            setPartyEdit(i);
            flash('Herói da party aberto no simulador');
          }} onClose={() => setModal(null)} />
      )}
      {modal === 'saved' && <SavedModal b={b} onClose={() => setModal(null)} onLoad={(r) => { setPartyEdit(null); setB(r.build); setReport(r); setModal(null); }} flash={flash} />}
    </IconCtx.Provider>
  );
}

function ImportModal({ onClose, onLoad }: { onClose: () => void; onLoad: (r: UnpackReport) => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const go = async (t: string) => {
    const s = t.trim();
    if (!s) return;
    const hash = s.startsWith('{') ? null : hashFromText(s);
    const r = hash ? await decodeHash(hash) : importJson(s);
    if (!r) setErr(hash ? 'Não consegui ler esse link. Confira se veio inteiro.' : 'JSON inválido ou de outra ferramenta.');
    else onLoad(r);
  };
  return (
    <Modal title="Importar build" onClose={onClose}>
      <p className="faint" style={{ margin: 0 }}>Cole um link do RagnaForge ou do simulador oficial (#z=, #p=, #a=) ou um JSON exportado.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="https://www.ragnaidle.com.br/wiki/builder#z=…" />
      <div className="row">
        <button className="btn" onClick={() => go(text)}>Abrir</button>
        <label className="btn">
          Arquivo .json
          <input type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) go(await f.text()); }} />
        </label>
      </div>
      {err && <p className="notice err">{err}</p>}
    </Modal>
  );
}

function ExportModal({ b, ev, objective, speedPriority, onClose }: { b: BuildState; ev: Evaluation; objective: GenSettings['objective']; speedPriority: 0 | 1 | 2; onClose: () => void }) {
  const icons = useContext(IconCtx);
  const [tab, setTab] = useState<'json' | 'png'>('json');
  const [mode, setMode] = useState<'resumo' | 'completa'>('resumo');
  const [png, setPng] = useState<{ cv: HTMLCanvasElement; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const json = exportJson(b);
  const fileBase = `ragnaforge-${b.chave.replace(/\|/g, '-')}`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  useEffect(() => {
    if (tab !== 'png') return;
    let alive = true;
    setBusy(true);
    setPng(null);
    const snap = snapshot(b, { objective, speedPriority });
    renderBuildImage({
      b, ev, mode, icons, objectiveName: OBJECTIVES.find((o) => o.key === objective)?.nome ?? objective,
      indicators: indicatorsFor(ev, objective, snap.m),
    }).then((cv) => {
      if (!alive) return;
      setPng({ cv, url: cv.toDataURL('image/png') });
      setBusy(false);
    });
    return () => {
      alive = false;
    };
  }, [tab, mode, b, ev, objective, speedPriority, icons]);
  return (
    <Modal title="Exportar build" onClose={onClose} wide={tab === 'png'}>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'json'} className={tab === 'json' ? 'on' : ''} onClick={() => setTab('json')}>JSON</button>
        <button role="tab" aria-selected={tab === 'png'} className={tab === 'png' ? 'on' : ''} onClick={() => setTab('png')}>Imagem PNG</button>
      </div>
      {tab === 'json' ? (
        <>
          <textarea readOnly value={json} onFocus={(e) => e.target.select()} />
          <div className="row">
            <button className="btn" onClick={download}>Baixar .json</button>
            <button className="btn" onClick={() => navigator.clipboard.writeText(json)}>Copiar</button>
          </div>
        </>
      ) : (
        <>
          <div className="seg" role="radiogroup" aria-label="tipo de imagem">
            <button role="radio" aria-checked={mode === 'resumo'} className={mode === 'resumo' ? 'on' : ''} onClick={() => setMode('resumo')}>Resumida</button>
            <button role="radio" aria-checked={mode === 'completa'} className={mode === 'completa' ? 'on' : ''} onClick={() => setMode('completa')}>Completa</button>
          </div>
          <p className="faint" style={{ margin: 0 }}>{mode === 'resumo' ? 'Personagem, equipamentos, atributos, arquétipo, habilidades e principais indicadores.' : 'Tudo da resumida mais cartas, marcos de despertar, ficha detalhada e DPS por habilidade.'}</p>
          {busy && <div className="faint">Desenhando a imagem (carregando ícones e sprites)…</div>}
          {png && <img className="png-preview" src={png.url} alt="prévia da imagem da build" />}
          <div className="row">
            <button className="btn" disabled={!png} onClick={() => png && downloadCanvas(png.cv, `${fileBase}-${mode}.png`)}>Salvar PNG</button>
            {png && <span className="faint num">{png.cv.width} × {png.cv.height} px</span>}
          </div>
        </>
      )}
    </Modal>
  );
}

function Arrow({ dir }: { dir: 'undo' | 'redo' }) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" style={{ transform: dir === 'redo' ? 'scaleX(-1)' : undefined }}>
      <path d="M7 4 L3 8 L7 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 8 H12 a5 5 0 0 1 0 10 H8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SavedModal({ b, onClose, onLoad, flash }: { b: BuildState; onClose: () => void; onLoad: (r: UnpackReport) => void; flash: (t: string) => void }) {
  const [list, setList] = useState<SavedBuild[]>(listSaved);
  const [name, setName] = useState('');
  return (
    <Modal title="Builds salvas neste navegador" onClose={onClose}>
      <div className="row">
        <input className="input" style={{ flex: 1 }} placeholder="Nome da build" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={!name.trim()} onClick={() => { setList(saveBuild(name.trim(), b)); setName(''); flash('Build salva'); }}>Salvar atual</button>
      </div>
      <div>
        {list.map((s) => (
          <div key={s.nome} className="saved-row">
            <span>{s.nome}<div className="faint">{new Date(s.salvoEm).toLocaleString('pt-BR')}</div></span>
            <button className="btn sm" onClick={() => { const r = importJson(JSON.stringify(s.build)); if (r) onLoad(r); }}>Carregar</button>
            <button className="btn sm ghost" onClick={() => setList(deleteSaved(s.nome))} aria-label={`apagar ${s.nome}`}>Apagar</button>
          </div>
        ))}
        {!list.length && <p className="muted">Nenhuma build salva ainda.</p>}
      </div>
    </Modal>
  );
}

interface DataVersion { ragnaforge: string; dados: { fonte: string | null; bundle: string | null; extraidoEm: string | null; id: string }; geradoEm: string }
function AboutModal({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState<DataVersion | null | 'erro'>(null);
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/version.json`).then((r) => (r.ok ? r.json() : 'erro')).then(setV).catch(() => setV('erro'));
  }, []);
  const d = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : '-');
  return (
    <Modal title="Sobre o RagnaForge" onClose={onClose}>
      <table className="kv">
        <tbody>
          <tr><th>Versão do RagnaForge</th><td>{__APP_VERSION__}</td></tr>
          <tr><th>Build da aplicação</th><td>{d(__BUILD_DATE__)}</td></tr>
          <tr><th>Dados do RagnaIdle (identificador)</th><td className="num">{v && v !== 'erro' ? v.dados.id : '-'}</td></tr>
          <tr><th>Extraídos em</th><td>{v && v !== 'erro' ? d(v.dados.extraidoEm) : '-'}</td></tr>
          <tr><th>Origem</th><td>{v && v !== 'erro' ? `${v.dados.bundle ?? '-'}` : '-'}</td></tr>
        </tbody>
      </table>
      <p className="faint" style={{ margin: 0 }}>
        O RagnaIdle não publica um número de versão dos dados; o identificador é um hash do conteúdo extraído do simulador oficial
        {v && v !== 'erro' && v.dados.fonte ? ` (${v.dados.fonte})` : ''}. Ferramenta não oficial, desenvolvida por @Matchuska.
      </p>
      {v === 'erro' && <p className="notice warn">Não encontrei public/data/version.json. Rode npm run extract ou node scripts/data-version.mjs.</p>}
    </Modal>
  );
}
