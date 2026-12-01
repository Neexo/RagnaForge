// Comparação entre duas builds completas, lado a lado, nas mesmas condições
// (mesmo alvo e mesmo objetivo de avaliação). Nada é aplicado sem confirmação.
import { useMemo, useState } from 'react';
import { gd } from '../engine/data';
import { classOf, type BuildState } from '../engine/build';
import { snapshot, diff, relative, skillDiff, formatDelta, EFFICIENCY_HELP } from '../engine/compare';
import { OBJECTIVES, type Objective } from '../engine/optimizer';
import { equipped, STAT_KEYS } from '../engine/rules';
import { decodeHash, hashFromText, importJson, listSaved } from '../utils/share';
import { compact, fmt1, RARITY, SLOT_LABEL, STAT_LABEL } from '../utils/format';
import { ItemIcon, Modal, SkillIcon } from './common';
import { gemLineText } from '../engine/gems';
import type { Gem } from '../types/game';
import { valueOf } from './CompareParts';
import type { EquipSlot, LoadoutKind } from '../types/game';

const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'headTop', 'headMid', 'headLow', 'armor', 'garment', 'shoes', 'acc1', 'acc2'];

interface Props {
  current: BuildState;
  reference: BuildState | null;
  setReference: (b: BuildState | null) => void;
  objective: Objective;
  speedPriority: 0 | 1 | 2;
  onApply: (b: BuildState) => void;
  onClose: () => void;
}

type Src = { b: BuildState; label: string };

export function CompareModal({ current, reference, setReference, objective, speedPriority, onApply, onClose }: Props) {
  const [A, setA] = useState<Src>(() => (reference ? { b: reference, label: 'Referência' } : { b: current, label: 'Build atual' }));
  const [B, setB] = useState<Src>(() => ({ b: current, label: 'Build atual' }));
  const [obj, setObj] = useState<Objective>(objective);
  const [pickFor, setPickFor] = useState<'A' | 'B' | null>(null);
  const [confirm, setConfirm] = useState<'A' | 'B' | null>(null);
  // mesmo alvo nas duas (o de A), para a comparação ser justa
  const alvo = A.b.alvo;
  const bA = A.b;
  const bB = useMemo(() => ({ ...B.b, alvo }), [B.b, alvo]);
  const ctx = useMemo(() => ({ objective: obj, speedPriority }), [obj, speedPriority]);
  const sA = useMemo(() => snapshot(bA, ctx), [bA, ctx]);
  const sB = useMemo(() => snapshot(bB, ctx), [bB, ctx]);
  const deltas = diff(sA, sB);
  const skills = skillDiff(sA, sB);
  const rel = relative(sA.score, sB.score);
  const setSide = (side: 'A' | 'B', s: Src) => (side === 'A' ? setA(s) : setB(s));

  return (
    <Modal title="Comparar builds" onClose={onClose} wide>
      <div className="cmp-head">
        <SideHead s={A} side="A" onPick={() => setPickFor('A')} onApply={() => setConfirm('A')} />
        <div className="cmp-mid">
          <button className="btn sm" onClick={() => { setA(B); setB(A); }} title="trocar a ordem">⇄ trocar</button>
          <label className="field">
            Avaliar pelo objetivo
            <select className="input" value={obj} onChange={(e) => setObj(e.target.value as Objective)}>
              {OBJECTIVES.map((o) => <option key={o.key} value={o.key}>{o.nome}</option>)}
            </select>
          </label>
          <div className="faint" style={{ textAlign: 'center' }} title={EFFICIENCY_HELP}>Eficiência para o objetivo (B ÷ A)<br /><b className={rel > 1.0005 ? 'up' : rel < 0.9995 ? 'down' : 'same'} style={{ fontSize: '1.3rem' }}>{fmt1(rel * 100)}%</b></div>
        </div>
        <SideHead s={B} side="B" onPick={() => setPickFor('B')} onApply={() => setConfirm('B')} />
      </div>
      <div className="row">
        <button className="btn sm" onClick={() => { setReference(current); setA({ b: current, label: 'Referência' }); }}>Capturar a build atual como referência (A)</button>
        {reference && <button className="btn sm ghost" onClick={() => setReference(null)}>Esquecer referência</button>}
        <span className="faint">Alvo usado nas duas: {gd().targets.targets.find((t) => t.id === alvo)?.nome ?? gd().targets.targets[0].nome}</span>
      </div>
      {confirm && (
        <div className="notice warn">
          Aplicar a build {confirm} ao simulador? A build atual será substituída (dá para desfazer com Ctrl+Z).
          <div className="row" style={{ marginTop: 6 }}>
            <button className="btn sm" onClick={() => { onApply((confirm === 'A' ? A : B).b); onClose(); }}>Aplicar</button>
            <button className="btn sm ghost" onClick={() => setConfirm(null)}>Cancelar</button>
          </div>
        </div>
      )}
      {pickFor && <SourcePicker current={current} reference={reference} onPick={(s) => { setSide(pickFor, s); setPickFor(null); }} onClose={() => setPickFor(null)} />}

      <div className="cmp-grid">
        <section>
          <div className="sub-title">Indicadores <small>melhor destacado; mesmo alvo e objetivo</small></div>
          <table className="kv cmp-t">
            <thead><tr><th /><td>A</td><td>B</td><td>Diferença</td></tr></thead>
            <tbody>
              {deltas.map((d) => (
                <tr key={d.def.k}>
                  <th>{d.def.label}{d.def.est && <span className="est">est.</span>}</th>
                  <td className={`num ${d.sign < 0 ? 'win' : ''}`}>{valueOf(d.def, d.a)}</td>
                  <td className={`num ${d.sign > 0 ? 'win' : ''}`}>{valueOf(d.def, d.b)}</td>
                  <td className={`num ${d.sign > 0 ? 'up' : d.sign < 0 ? 'down' : 'same'}`}>{formatDelta(d)}</td>
                </tr>
              ))}
              {skills.map((s) => (
                <tr key={s.id}>
                  <th><span className="row" style={{ flexWrap: 'nowrap' }}><SkillIcon id={s.id} cls="ico" /> DPS {gd().skillById[s.id]?.name}</span></th>
                  <td className={`num ${s.a > s.b ? 'win' : ''}`}>{s.a ? compact(s.a) : '-'}</td>
                  <td className={`num ${s.b > s.a ? 'win' : ''}`}>{s.b ? compact(s.b) : '-'}</td>
                  <td className="num faint">{s.a && s.b ? `${s.b >= s.a ? '+' : ''}${fmt1(((s.b - s.a) / s.a) * 100)}%` : s.b ? 'só em B' : 'só em A'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="faint" style={{ margin: '6px 0 0' }}>Nenhuma build é declarada melhor em tudo: cada linha mostra quem vence naquele indicador.</p>
        </section>
        <section>
          <div className="sub-title">Equipamentos</div>
          <table className="kv cmp-t eq">
            <tbody>
              {SLOTS.map((s) => {
                const pa = bA.eq[s], pb = bB.eq[s];
                const same = JSON.stringify(pa ?? null) === JSON.stringify(pb ?? null);
                return (
                  <tr key={s} className={same ? '' : 'diff'}>
                    <th>{SLOT_LABEL[s]}</th>
                    <td><Piece p={pa} /></td>
                    <td><Piece p={pb} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="sub-title">Atributos, arquétipo e habilidades</div>
          <table className="kv cmp-t">
            <tbody>
              {STAT_KEYS.map((k) => {
                const va = sA.ev.budget.stats[k], vb = sB.ev.budget.stats[k];
                return <tr key={k} className={va !== vb ? 'diff' : ''}><th>{STAT_LABEL[k]}</th><td className="num">{va}</td><td className="num">{vb}</td></tr>;
              })}
              <tr className={arqName(sA) !== arqName(sB) ? 'diff' : ''}><th>Arquétipo</th><td>{arqName(sA)}</td><td>{arqName(sB)}</td></tr>
              {(['core', 'support', 'passive'] as LoadoutKind[]).map((k) => {
                const la = equipped(sA.ev.hero, k), lb = equipped(sB.ev.hero, k);
                return (
                  <tr key={k} className={la.join() !== lb.join() ? 'diff' : ''}>
                    <th>{k === 'core' ? 'Core' : k === 'support' ? 'Support' : 'Passivas'}</th>
                    <td>{la.map((id) => <SkillLine key={id} id={id} other={lb} lv={sA.ev.hero.loadout.levels[id]} />)}</td>
                    <td>{lb.map((id) => <SkillLine key={id} id={id} other={la} lv={sB.ev.hero.loadout.levels[id]} />)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
    </Modal>
  );
}

const arqName = (s: ReturnType<typeof snapshot>) => {
  const w = s.ev.arch.filter((a) => a.ok).sort((x, y) => y.valor - x.valor)[0];
  return w ? `${w.nome} ×${fmt1(w.mult)}` : 'nenhum';
};

function SideHead({ s, side, onPick, onApply }: { s: Src; side: 'A' | 'B'; onPick: () => void; onApply: () => void }) {
  const c = classOf(s.b);
  return (
    <div className="cmp-side">
      <div className="faint">Build {side} · {s.label}</div>
      <b className="gold-t">{c.nome}</b>
      <div className="faint">Nível {s.b.lv ?? 'máx. da fase'}</div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn sm" onClick={onPick}>Trocar…</button>
        <button className="btn sm ghost" onClick={onApply}>Aplicar ao simulador</button>
      </div>
    </div>
  );
}

function Piece({ p }: { p?: { aegis: string; refino: number; estrelas: number; cards: string[]; gemas?: Gem[] } }) {
  if (!p) return <span className="faint">vazio</span>;
  const it = gd().items.equip[p.aegis];
  return (
    <span className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
      <ItemIcon aegis={p.aegis} sm gems={p.gemas} />
      <span>
        <span className={`rtext r-${it?.rarity}`}>{it?.name ?? p.aegis}</span> <span className="faint">{p.refino ? `+${p.refino}` : ''}{p.estrelas ? ` ★${p.estrelas}` : ''}</span>
        {p.cards.length > 0 && <small className="faint" style={{ display: 'block' }}>{p.cards.map((c) => gd().items.cards[c]?.name ?? c).join(', ')}</small>}
        {!p.cards.length && it?.slots ? <small className="faint" style={{ display: 'block' }}>{RARITY[it.rarity]} · sem cartas</small> : null}
        {(p.gemas ?? []).map((g, i) => <small key={i} className={`rtext r-${g.r}`} style={{ display: 'block' }}>◆ {g.l.map(gemLineText).join(' · ') || 'gema sem linhas'}</small>)}
      </span>
    </span>
  );
}

function SkillLine({ id, other, lv }: { id: string; other: string[]; lv?: number }) {
  return (
    <div className={`row ${other.includes(id) ? '' : 'only'}`} style={{ flexWrap: 'nowrap', gap: 4 }}>
      <SkillIcon id={id} cls="ico" /> {gd().skillById[id]?.name ?? id} <span className="faint">Nv {lv ?? 0}</span>
    </div>
  );
}

function SourcePicker({ current, reference, onPick, onClose }: { current: BuildState; reference: BuildState | null; onPick: (s: Src) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const saved = listSaved();
  const go = async () => {
    const s = text.trim();
    if (!s) return;
    const hash = s.startsWith('{') ? null : hashFromText(s);
    const r = hash ? await decodeHash(hash) : importJson(s);
    if (!r) setErr('Não consegui ler esse link ou JSON.');
    else onPick({ b: r.build, label: 'Importada' });
  };
  return (
    <div className="cmp-panel">
      <div className="spread"><b>Escolher a build</b><button className="btn sm ghost" onClick={onClose}>fechar</button></div>
      <div className="row">
        <button className="btn sm" onClick={() => onPick({ b: current, label: 'Build atual' })}>Build atual</button>
        {reference && <button className="btn sm" onClick={() => onPick({ b: reference, label: 'Referência' })}>Referência capturada</button>}
      </div>
      {saved.length > 0 && (
        <div className="row">
          {saved.map((s) => (
            <button key={s.nome} className="chip" onClick={() => { const r = importJson(JSON.stringify(s.build)); if (r) onPick({ b: r.build, label: s.nome }); }}>{s.nome}</button>
          ))}
        </div>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Cole um link (#z=…) ou um JSON exportado" style={{ minHeight: 70 }} />
      <div className="row"><button className="btn sm" onClick={go}>Importar como esta build</button>{err && <span className="bad-t">{err}</span>}</div>
    </div>
  );
}
