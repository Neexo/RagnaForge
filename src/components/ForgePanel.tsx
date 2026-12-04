import { useEffect, useMemo, useRef, useState } from 'react';
import { gd } from '../engine/data';
import { ascensionCost, ascensionNodes, classList, levelRange, limitFoods, skillTree, HOMUN_SKILL } from '../engine/rules';
import { OBJECTIVES, type GenLocks, type GenOptions, type GenResult, type Objective } from '../engine/optimizer';
import { emptyBuild, type BuildState, type Evaluation } from '../engine/build';
import { fmt, PHASE_LABEL, petLinhas } from '../utils/format';
import { ItemIcon, LockBtn, Modal, SkillIcon, UiIcon } from './common';
import type { GemRarity, LoadoutKind } from '../types/game';
import { gemRarities } from '../engine/gems';

const GEM_LABEL: Record<GemRarity, string> = { rare: 'Raras', epic: 'Épicas', legendary: 'Lendárias', mythic: 'Míticas' };

export interface GenSettings {
  objective: Objective;
  picks: Record<LoadoutKind, string[]>;
  /** raridade máxima dos equipamentos */
  eqMax: 'legendary' | 'mythic';
  /** raridade máxima das cartas ('none' = sem cartas) */
  cardMax: 'none' | 'epic' | 'legendary' | 'mythic';
  /** raridade máxima das gemas ('none' = sem gemas, o padrão) */
  gemMax: 'none' | 'epic' | 'legendary' | 'mythic';
  maxRefine: number;
  maxAwaken: number;
  arq: string;
  depth: 1 | 2;
}
export const DEFAULT_GEN: GenSettings = {
  objective: 'dps', picks: { core: [], support: [], passive: [] }, eqMax: 'mythic', cardMax: 'mythic', gemMax: 'none', maxRefine: 20, maxAwaken: 10, arq: '', depth: 2,
};

export const OBJECTIVE_ICON: Record<Objective, string> = { dps: 'explosao', suporte: 'grupo', cura: 'pocao', tanque: 'escudo', hibrido: 'espadas-cruzadas' };
export const ARQS: [string, string][] = [
  ['', 'Automático (o melhor válido)'], ['LETALIDADE', 'Letalidade'], ['COMBO', 'Combo'], ['ELEMENTAL', 'Elemental'],
  ['GUARDIAO', 'Guardião'], ['REGENCIA', 'Regência'], ['INVOCADOR', 'Invocador'],
];
const KINDS: [LoadoutKind, 'CORE' | 'ENGINE' | 'SPICE', string][] = [['core', 'CORE', 'Core'], ['support', 'ENGINE', 'Support'], ['passive', 'SPICE', 'Passiva']];
const PCT = ['100%', '70%', '40%'];

interface Props {
  b: BuildState;
  ev: Evaluation;
  set: (fn: (b: BuildState) => BuildState) => void;
  gen: GenSettings;
  setGen: (fn: (g: GenSettings) => GenSettings) => void;
  locks: Required<GenLocks>;
  setLocks?: (fn: (l: Required<GenLocks>) => Required<GenLocks>) => void;
  onResult: (r: GenResult) => void;
  result: GenResult | null;
}

export function ForgePanel({ b, ev, set, gen, setGen, locks, setLocks, onResult, result }: Props) {
  const classes = useMemo(() => classList(b.gender), [b.gender]);
  const groups = useMemo(() => {
    const g: Record<string, typeof classes> = {};
    for (const c of classes) (g[c.line] ??= []).push(c);
    for (const k in g) g[k].sort((x, y) => x.ordem - y.ordem);
    return g;
  }, [classes]);
  const entry = classes.find((c) => c.chave === b.chave) ?? classes[0];
  const [lo, hi] = levelRange(entry.fase);
  const tree = useMemo(() => skillTree(ev.hero), [ev.hero]);
  const counts = gd().classes.loadoutSlots[ev.phase];
  const [busy, setBusy] = useState<{ stage: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ascOpen, setAscOpen] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  // escolhas de skill valem para a classe atual
  useEffect(() => {
    const ids = new Set(tree.map((t) => t.id));
    setGen((g) => ({ ...g, picks: { core: g.picks.core.filter((x) => ids.has(x)), support: g.picks.support.filter((x) => ids.has(x)), passive: g.picks.passive.filter((x) => ids.has(x)) } }));
  }, [tree, setGen]);

  const setLevel = (v: number) => {
    const n = Math.max(lo, Math.min(hi, Math.round(v) || hi));
    set((x) => ({ ...x, lv: n === hi ? undefined : n }));
  };
  const setPick = (k: LoadoutKind, i: number, id: string) =>
    setGen((g) => {
      const list = [...g.picks[k]];
      while (list.length < i) list.push('');
      list[i] = id;
      const clean = list.map((x, j) => (x && list.indexOf(x) === j ? x : '')).slice(0, counts[k]);
      return { ...g, picks: { ...g.picks, [k]: clean } };
    });

  const run = () => {
    worker.current?.terminate();
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    setError(null);
    setBusy({ stage: 'Acendendo a forja', pct: 0 });
    const opts: GenOptions = {
      chave: b.chave, gender: b.gender, lv: b.lv, objective: gen.objective,
      cores: gen.picks.core.filter(Boolean), supports: gen.picks.support.filter(Boolean), passives: gen.picks.passive.filter(Boolean),
      allowMythicEquip: gen.eqMax === 'mythic', allowMythicCards: gen.cardMax === 'mythic', useCards: gen.cardMax !== 'none', cardsUpToEpic: gen.cardMax === 'epic', gemMax: gen.gemMax, maxRefine: gen.maxRefine, maxAwaken: gen.maxAwaken,
      archetype: locks.archetype ? b.arq : gen.arq || null, alvo: gen.objective === 'dps' ? b.alvo : undefined,
      foods: b.com, asc: b.asc, ramo: b.ramo, depth: gen.depth,
      base: hasLocks(locks) ? b : undefined,
      locks: hasLocks(locks) ? locks : undefined,
      fresh: true,
      dataId: gd().dataId,
    };
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') setBusy({ stage: m.stage, pct: m.pct });
      else if (m.type === 'done') {
        setBusy(null);
        onResult(m.res as GenResult);
        w.terminate();
      } else if (m.type === 'error') {
        setBusy(null);
        setError(m.message);
        w.terminate();
      }
    };
    w.onerror = (e) => {
      setBusy(null);
      setError(e.message || 'Falha no gerador');
    };
    w.postMessage(opts);
  };

  const hasHomun = tree.some((t) => t.id === HOMUN_SKILL);
  const hasVentus = tree.some((t) => t.id === 'SO_SUMMON_VENTUS');
  const hasDecoy = tree.some((t) => t.id === 'ME_MAGICDECOY');
  const ascSpent = ascensionNodes().reduce((s, n) => {
    let c = 0;
    for (let i = 0; i < (b.asc[n.id] ?? 0); i++) c += ascensionCost(n, i);
    return s + c;
  }, 0);
  const desc = OBJECTIVES.find((o) => o.key === gen.objective)?.desc;
  // cadeado de peça mítica com a geração em "Até lendários": só avisa (o cadeado não é removido)
  const lockedMythic = gen.eqMax === 'legendary' ? locks.slots.map((s) => b.eq[s] && gd().items.equip[b.eq[s]!.aegis]).filter((it) => it && it.rarity === 'mythic').map((it) => it!.name) : [];
  const nLocks = locks.slots.length + locks.cards.length + locks.skills.length + locks.stats.length + (locks.archetype ? 1 : 0) + (locks.pet ? 1 : 0);

  return (
    <div className="frame">
      <h2 className="frame-title"><UiIcon name="martelo" /> Forja da build</h2>
      <div className="frame-body stack">
      <label className="field">
        Classe
        <select
          className="input"
          value={b.chave}
          onChange={(e) => set((x) => ({ ...emptyBuild(e.target.value, x.gender), alvo: x.alvo, asc: x.asc, com: x.com, look: x.look }))}
        >
          {Object.entries(groups).map(([line, list]) => (
            <optgroup key={line} label={gd().classes.lineNamesPt[line] ?? line}>
              {list.map((c) => <option key={c.chave} value={c.chave}>{c.nome} · {PHASE_LABEL[c.fase]}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="grid2">
        <div className="field">
          Gênero
          <div className="row">
            <button className={`chip ${b.gender === 'm' ? 'on' : ''}`} onClick={() => set((x) => ({ ...x, gender: 'm' }))}>Homem</button>
            <button className={`chip ${b.gender === 'f' ? 'on' : ''}`} onClick={() => set((x) => ({ ...x, gender: 'f' }))}>Mulher</button>
          </div>
        </div>
        <div className="field">
          Nível <span className="faint">({lo}–{hi})</span>
          <div className="stepper">
            <button className="btn" onClick={() => setLevel(ev.hero.baseLevel - 1)} aria-label="diminuir nível">−</button>
            <input className="input num" type="number" min={lo} max={hi} value={ev.hero.baseLevel} onChange={(e) => setLevel(Number(e.target.value))} aria-label="nível base" />
            <button className="btn" onClick={() => setLevel(ev.hero.baseLevel + 1)} aria-label="aumentar nível">+</button>
          </div>
        </div>
      </div>
      {entry.line === 'Ninja' && (
        <div className="field">
          Ramo do Ninja
          <div className="row">
            {(['TAI', 'NIN'] as const).map((r) => (
              <button key={r} className={`chip ${(b.ramo ?? 'TAI') === r ? 'on' : ''}`} onClick={() => set((x) => ({ ...x, ramo: r, skillLv: {}, lo: {} }))}>
                {r === 'TAI' ? 'Taijutsu' : 'Ninjutsu'}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="field">
        Objetivo da build
        <select className="input" value={gen.objective} onChange={(e) => setGen((g) => ({ ...g, objective: e.target.value as Objective }))}>
          {OBJECTIVES.map((o) => <option key={o.key} value={o.key}>{o.nome}</option>)}
        </select>
      </label>
      <div className="row faint" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <UiIcon name={OBJECTIVE_ICON[gen.objective]} size={16} />
        <span>{desc}</span>
      </div>

      <details className="adv" open={gen.picks.core.some(Boolean) || gen.picks.support.some(Boolean) || gen.picks.passive.some(Boolean)}>
        <summary>Habilidades desejadas (opcional) · {[...gen.picks.core, ...gen.picks.support, ...gen.picks.passive].filter(Boolean).length} escolhida(s)</summary>
        <div className="stack" style={{ gap: 6 }}>
          <span className="faint">Vazio = o gerador escolhe a melhor combinação para o objetivo.</span>
          {KINDS.map(([k, slot, label]) =>
            Array.from({ length: counts[k] }, (_, i) => {
              const opts = tree.filter((t) => t.slot === slot);
              const val = gen.picks[k][i] ?? '';
              return (
                <div key={k + i} className="row" style={{ flexWrap: 'nowrap' }}>
                  {val ? <SkillIcon id={val} /> : <div className="sk-icon">{k === 'core' ? PCT[i] : '·'}</div>}
                  <select className="input" value={val} onChange={(e) => setPick(k, i, e.target.value)} aria-label={`${label} ${i + 1}`}>
                    <option value="">{label} {i + 1}{k === 'core' ? ` (${PCT[i]})` : ''} · automático</option>
                    {opts.map((t) => <option key={t.id} value={t.id} disabled={gen.picks[k].includes(t.id) && val !== t.id}>{t.name}</option>)}
                  </select>
                </div>
              );
            }),
          )}
          {!counts.core && <span className="faint">Esta fase não tem slots de habilidade.</span>}
        </div>
      </details>

      <div className="field">
        Equipamentos (raridade máxima)
        <div className="seg" role="radiogroup" aria-label="raridade máxima dos equipamentos">
          {([['legendary', 'Até lendários'], ['mythic', 'Até míticos']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={gen.eqMax === k} className={gen.eqMax === k ? 'on' : ''} onClick={() => setGen((g) => ({ ...g, eqMax: k }))}>{l}</button>
          ))}
        </div>
        {lockedMythic.length > 0 && (
          <div className="notice warn" role="status">
            {lockedMythic.join(', ')} {lockedMythic.length > 1 ? 'são míticos travados' : 'é mítico e está travado'}: a geração mantém {lockedMythic.length > 1 ? 'essas peças' : 'a peça'} mesmo em "Até lendários". Destrave para gerar sem míticos.
          </div>
        )}
      </div>
      <div className="field">
        Cartas (raridade máxima)
        <div className="seg four" role="radiogroup" aria-label="raridade máxima das cartas">
          {([['none', 'Sem'], ['epic', 'Épicas'], ['legendary', 'Lendárias'], ['mythic', 'Míticas']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={gen.cardMax === k} className={gen.cardMax === k ? 'on' : ''} onClick={() => setGen((g) => ({ ...g, cardMax: k }))}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field">
        Gemas (raridade máxima)
        <div className="seg four" role="radiogroup" aria-label="raridade máxima das gemas">
          {([['none', 'Sem'], ...gemRarities().map((r) => [r, GEM_LABEL[r]])] as ['none' | GemRarity, string][]).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={gen.gemMax === k} className={gen.gemMax === k ? 'on' : ''} onClick={() => setGen((g) => ({ ...g, gemMax: k as GenSettings['gemMax'] }))}>{l}</button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <label className="field">
          Refino máximo
          <select className="input" value={gen.maxRefine} onChange={(e) => setGen((g) => ({ ...g, maxRefine: +e.target.value }))}>
            {Array.from({ length: gd().game.refine.max + 1 }, (_, i) => <option key={i} value={i}>+{i}</option>)}
          </select>
        </label>
        <label className="field">
          Despertar máximo
          <select className="input" value={gen.maxAwaken} onChange={(e) => setGen((g) => ({ ...g, maxAwaken: +e.target.value }))}>
            {Array.from({ length: gd().game.awaken.max + 1 }, (_, i) => <option key={i} value={i}>★{i}</option>)}
          </select>
        </label>
      </div>
      <small className="faint agi-rule-note" title="Regra do RagnaForge (não é do jogo): AGI base + AGI dos equipamentos até +15 ≥ 130. Cartas, gemas, despertar, passivas e buffs não contam. A AGI total da ficha continua normal.">Toda build gerada tem AGI válida ≥ 130 (base + equipamentos até +15).</small>

      <details className="adv">
        <summary>Opções avançadas</summary>
        <div className="stack" style={{ gap: 8 }}>
          <label className="field">
            Arquétipo
            <select className="input" value={gen.arq} onChange={(e) => setGen((g) => ({ ...g, arq: e.target.value }))}>
              {ARQS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={gen.depth === 1} onChange={(e) => setGen((g) => ({ ...g, depth: e.target.checked ? 1 : 2 }))} /> Busca rápida (menos rodadas)</label>
          <div className="field">
            Comidas de guerra <span className="faint">até {gd().foods.maxFoods} · 1 conversor</span>
            <div className="multi">
              {Object.values(gd().foods.foods).map((f) => {
                const on = b.com.includes(f.aegis);
                const can = on || limitFoods([...b.com, f.aegis]).includes(f.aegis);
                return (
                  <button key={f.aegis} className={`chip ${on ? 'on' : ''}`} disabled={!can} title={f.desc}
                    onClick={() => set((x) => ({ ...x, com: on ? x.com.filter((c) => c !== f.aegis) : limitFoods([...x.com, f.aegis]) }))}>
                    <span style={{ transform: 'scale(.55)', margin: '-12px -10px', display: 'inline-block' }}><ItemIcon aegis={f.aegis} sm /></span>{f.desc}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="spread">
            <span className="faint">Ascensão: {ascSpent ? `${fmt(ascSpent)} Cristais` : 'nenhum nó'}</span>
            <button className="btn sm" onClick={() => setAscOpen(true)}>Ajustar Ascensão</button>
          </div>
          <div className="field pet-field">
            <span className="row" style={{ gap: 6 }}>
              Pet (mascote que o herói carrega)
              {setLocks && <LockBtn on={locks.pet} onToggle={() => setLocks((l) => ({ ...l, pet: !l.pet }))} label="pet" />}
            </span>
            <select className="input" value={b.pet ?? ''} aria-label="Pet carregado pelo herói" onChange={(e) => set((x) => { const n = { ...x }; if (e.target.value) n.pet = e.target.value; else delete n.pet; return n; })}>
              <option value="">Sem pet</option>
              {Object.entries(gd().companions.pets ?? {}).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
            </select>
            {b.pet && gd().companions.pets?.[b.pet] && (() => {
              const l = petLinhas(gd().companions.pets![b.pet!].buffs as Record<string, number>);
              return (
                <div className="pet-bonus">
                  {l.calculo.length > 0 && <div><b>No cálculo:</b> {l.calculo.join(' · ')}</div>}
                  {l.fora.length > 0 && <div className="faint">Fora do simulador (grupo, economia): {l.fora.join(' · ')}</div>}
                </div>
              );
            })()}
            <span className="faint">Não é o companheiro de classe (homúnculo, elemental, torreta). Travado, o gerador mantém o pet; solto, escolhe o que mais rende para o objetivo.</span>
          </div>
          {hasHomun && (
            <div className="field">
              Homúnculo
              <div className="multi">
                {gd().companions.homunculi.map((h) => (
                  <button key={h.id} className={`chip ${b.cia.homun?.species === h.id ? 'on' : ''}`} title={`${h.papel} · aura: ${h.auraRotulo}`}
                    onClick={() => set((x) => ({ ...x, cia: { ...x.cia, homun: { species: h.id, lv: x.cia.homun?.lv ?? gd().game.scalars.homunMaxLv } } }))}>{h.nome}</button>
                ))}
                {b.cia.homun && <button className="chip" onClick={() => set((x) => ({ ...x, cia: { ...x.cia, homun: undefined } }))}>nenhum</button>}
              </div>
            </div>
          )}
          {hasVentus && (
            <div className="field">
              Espírito elemental
              <div className="multi">
                {gd().companions.elementals.map((el) => (
                  <button key={el.el} className={`chip ${b.cia.elem === el.el ? 'on' : ''}`} onClick={() => set((x) => ({ ...x, cia: { ...x.cia, elem: el.el } }))}>{el.nome}</button>
                ))}
              </div>
            </div>
          )}
          {hasDecoy && (
            <div className="field">
              Torreta
              <div className="multi">
                {gd().companions.turrets.map((t) => (
                  <button key={t.tipo} className={`chip ${(b.cia.turret ?? 'arcana') === t.tipo ? 'on' : ''}`} onClick={() => set((x) => ({ ...x, cia: { ...x.cia, turret: t.tipo } }))}>{t.nome}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </details>

      <div className="forge-actions">
        {busy ? (
          <div className="stack" style={{ gap: 6 }}>
            <div className="spread"><span className="faint">{busy.stage}…</span><span className="faint num">{busy.pct}%</span></div>
            <div className="progress" role="progressbar" aria-valuenow={busy.pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${busy.pct}%` }} /></div>
            <button className="btn block" onClick={() => { worker.current?.terminate(); setBusy(null); }}>Cancelar</button>
          </div>
        ) : (
          <>
            <button className="btn-forge" onClick={run}><UiIcon name="martelo-e-picareta" /> Gerar Build</button>
            {nLocks > 0 && <span className="faint"><UiIcon name="cadeado" size={11} /> {nLocks} elemento(s) travado(s) serão mantidos.</span>}
          </>
        )}
      </div>
      {error && <p className="notice err">{error}</p>}
      {result && !busy && (
        <div className={`notice ${result.complete ? 'ok' : 'warn'}`}>
          {!result.complete && <b>Build incompleta</b>}
          <ul className="summary" style={{ marginTop: result.complete ? 0 : 6 }}>{result.summary.slice(0, 3).map((s) => <li key={s}>{s}</li>)}</ul>
          {result.summary.length > 3 && (
            <details className="more">
              <summary>ver justificativa completa ({result.summary.length - 3} item(ns))</summary>
              <ul className="summary">{result.summary.slice(3).map((s) => <li key={s}>{s}</li>)}</ul>
            </details>
          )}
          {result.notes.length > 0 && <div style={{ marginTop: 6 }}>{result.notes.map((n) => <div key={n} className="faint">• {n}</div>)}</div>}
        </div>
      )}

      {ascOpen && (
        <Modal title="Ascensão (árvore de Cristais da conta)" onClose={() => setAscOpen(false)}>
          <div className="row">
            <button className="btn sm" onClick={() => set((x) => ({ ...x, asc: Object.fromEntries(ascensionNodes().map((n) => [n.id, n.max])) }))}>tudo no máximo</button>
            <button className="btn sm" onClick={() => set((x) => ({ ...x, asc: {} }))}>zerar</button>
          </div>
          <div className="picker-list" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            {ascensionNodes().map((n) => {
              const a = b.asc[n.id] ?? 0;
              const setA = (v: number) => set((x) => { const asc = { ...x.asc }; if (v > 0) asc[n.id] = v; else delete asc[n.id]; return { ...x, asc }; });
              return (
                <div key={n.id} className="spread" title={n.desc} style={{ padding: '4px 6px', border: '1px solid var(--line)' }}>
                  <span style={{ fontSize: 12 }}>{n.grupo ? n.name.replace(/^[^:]+:\s*/, '') : n.name}</span>
                  <span className="row">
                    <button className="btn icon" disabled={a <= 0} onClick={() => setA(a - 1)} aria-label="menos">−</button>
                    <span className="num" style={{ width: 38, textAlign: 'center', fontSize: 12 }}>{a}/{n.max}</span>
                    <button className="btn icon" disabled={a >= n.max} onClick={() => setA(a + 1)} aria-label="mais">+</button>
                  </span>
                </div>
              );
            })}
          </div>
        </Modal>
      )}
      </div>
    </div>
  );
}

export const hasLocks = (l: Required<GenLocks>) => !!(l.slots.length || l.cards.length || l.skills.length || l.stats.length || l.archetype || l.gems?.length || l.pet);
