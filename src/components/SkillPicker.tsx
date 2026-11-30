// Seletor de habilidade de um slot (Core/Support/Passiva) com comparação e alternativas.
// A troca é simulada com os pontos reais do jogo (swapSkill) e só vale depois de confirmar.
import { useEffect, useMemo, useRef, useState } from 'react';
import { gd } from '../engine/data';
import type { BuildState, Evaluation } from '../engine/build';
import { relative, skillAlternatives, snapshot, swapSkill, topChanges, type CompareCtx, type SkillAlternative, type Snap } from '../engine/compare';
import { equipped, skillTree } from '../engine/rules';
import { skillPreview } from '../engine/calculator';
import { compact, ARCHETYPE_LABEL } from '../utils/format';
import { Modal, SkillIcon, SkillTip, Tip } from './common';
import { DeltaTable, GainsLosses, RelBadge } from './CompareParts';
import type { LoadoutKind } from '../types/game';

const KIND_SLOT: Record<LoadoutKind, 'CORE' | 'ENGINE' | 'SPICE'> = { core: 'CORE', support: 'ENGINE', passive: 'SPICE' };
const TITLE = (kind: LoadoutKind, i: number) => (kind === 'core' ? `Core ${i + 1} (${['100%', '70%', '40%'][i]})` : kind === 'support' ? `Support ${i + 1}` : `Passiva ${i + 1}`);
const KIND_PT: Record<LoadoutKind, string> = { core: 'Core', support: 'Support', passive: 'Passiva' };

interface Props {
  kind: LoadoutKind;
  index: number;
  b: BuildState;
  ev: Evaluation;
  set: (fn: (b: BuildState) => BuildState) => void;
  cmp: CompareCtx;
  onClose: () => void;
}

export function SkillPicker({ kind, index, b, ev, set, cmp, onClose }: Props) {
  const hero = ev.hero;
  const nodes = skillTree(hero).filter((t) => t.slot === KIND_SLOT[kind]);
  const current = equipped(hero, kind);
  const occupied = !!current[index];
  const [cand, setCand] = useState<string | null>(null);
  const [altOpen, setAltOpen] = useState(false);
  const base = useMemo<Snap>(() => snapshot(b, cmp), [b, cmp]);
  const cache = useRef(new Map<string, { snap: Snap; swap: ReturnType<typeof swapSkill> }>());
  useEffect(() => cache.current.clear(), [b, cmp]);
  const simulate = (id: string) => {
    let r = cache.current.get(id);
    if (!r) {
      const swap = swapSkill(b, kind, index, id);
      r = { swap, snap: snapshot(swap.build, cmp) };
      cache.current.set(id, r);
    }
    return r;
  };
  const apply = (nb: BuildState) => {
    set(() => nb);
    onClose();
  };
  const remove = () => set((x) => {
    const list = [...current];
    list.splice(index, 1);
    const key = kind === 'core' ? 'cores' : kind === 'support' ? 'supports' : 'passives';
    return { ...x, lo: { ...x.lo, [key]: list.filter(Boolean) } };
  });
  const candSim = cand ? simulate(cand) : null;

  return (
    <Modal title={TITLE(kind, index)} onClose={onClose} wide={occupied}>
      <div className="row">
        <p className="faint" style={{ margin: 0, flex: 1 }}>
          {occupied
            ? 'Clique numa habilidade para comparar com a atual (com os pontos de habilidade reais do jogo); ela só entra quando você confirmar.'
            : 'Escolher aprende a habilidade no maior nível que cabe nos pontos do jogo, com os pré-requisitos.'}
        </p>
        {occupied && <button className={`btn sm ${altOpen ? 'on' : ''}`} onClick={() => setAltOpen((v) => !v)}>Melhores alternativas</button>}
      </div>

      {altOpen && occupied && <SkillAlts b={b} base={base} kind={kind} index={index} cmp={cmp} onCompare={(id) => { setCand(id); setAltOpen(false); }} onEquip={apply} />}

      {cand && candSim && occupied && (
        <div className="cmp-panel" role="region" aria-label="comparação de habilidade">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <SkillIcon id={cand} />
            <div style={{ flex: 1 }}>
              <b>{gd().skillById[cand]?.name}</b> <span className="faint">no lugar de</span> <b>{gd().skillById[current[index]]?.name}</b>
              <div className="faint">simulada no Nv {candSim.swap.level} · {KIND_PT[kind]}{kind === 'core' ? ` ${index + 1} (${['100%', '70%', '40%'][index]})` : ''}</div>
            </div>
            <RelBadge rel={relative(base.score, candSim.snap.score)} />
          </div>
          {candSim.swap.notes.length > 0 && <ul className={`cmp-notes ${candSim.swap.feasible ? 'info' : ''}`}>{candSim.swap.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          <DeltaTable a={base} b={candSim.snap} labels={['Atual', 'Com a nova']} />
          <div className="row">
            <button className="btn" onClick={() => apply(candSim.swap.build)} disabled={!candSim.swap.feasible} title={candSim.swap.feasible ? '' : 'não cabe nos pontos de habilidade do jogo'}>Equipar esta habilidade</button>
            <button className="btn ghost" onClick={() => setCand(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <div className="picker-list">
        {nodes.map((n) => {
          const lv = b.skillLv[n.id] ?? 0;
          const pre = kind === 'core' ? skillPreview({ ...hero, loadout: { ...hero.loadout, levels: { ...hero.loadout.levels, [n.id]: n.maxLv } } }, n.id, ev.target.mob, ev.target.chefe, ev.buffs) : null;
          const isCur = current[index] === n.id;
          return (
            <Tip key={n.id} content={() => (
              <>
                <SkillTip id={n.id} lv={lv || n.maxLv} />
                {occupied && !isCur && <QuickSkill base={base} sim={simulate(n.id)} />}
              </>
            )}>
              <button className={`pick ${isCur ? 'on' : ''} ${cand === n.id ? 'cand' : ''}`} onClick={() => {
                if (isCur) return;
                if (occupied) setCand(n.id);
                else apply(swapSkill(b, kind, index, n.id).build);
              }}>
                <SkillIcon id={n.id} />
                <span>
                  {n.name}
                  <small>
                    {current.includes(n.id) ? `equipada (slot ${current.indexOf(n.id) + 1}) · ` : ''}Nv {lv}/{n.maxLv}
                    {n.slot === 'CORE' && n.archetype !== '-' ? ` · ${ARCHETYPE_LABEL[n.archetype] ?? n.archetype}` : ''}
                    {pre ? ` · ~${compact(pre.porSegundo)}/s sozinha` : ''}
                  </small>
                </span>
              </button>
            </Tip>
          );
        })}
      </div>
      {occupied && <button className="btn" onClick={() => { remove(); onClose(); }}>Tirar do slot</button>}
    </Modal>
  );
}

function QuickSkill({ base, sim }: { base: Snap; sim: { snap: Snap; swap: ReturnType<typeof swapSkill> } }) {
  const { gains, losses } = topChanges(base, sim.snap, 3);
  return (
    <div className="t-sec">
      <div className="spread"><b>Comparada à atual (Nv {sim.swap.level})</b><RelBadge rel={relative(base.score, sim.snap.score)} /></div>
      <GainsLosses gains={gains} losses={losses} />
      {!sim.swap.feasible && <div className="bad-t">Não cabe nos pontos do jogo.</div>}
    </div>
  );
}

const IMPACT: [string, string][] = [['dps', 'DPS'], ['ehp', 'Vida efetiva'], ['heal', 'Cura'], ['pot', 'Potência']];

function SkillAlts({ b, base, kind, index, cmp, onCompare, onEquip }: { b: BuildState; base: Snap; kind: LoadoutKind; index: number; cmp: CompareCtx; onCompare: (id: string) => void; onEquip: (nb: BuildState) => void }) {
  const [res, setRes] = useState<SkillAlternative[] | null>(null);
  useEffect(() => {
    setRes(null);
    const t = setTimeout(() => setRes(skillAlternatives(b, kind, index, cmp).list), 30);
    return () => clearTimeout(t);
  }, [b, kind, index, cmp]);
  return (
    <div className="cmp-panel">
      <div className="spread"><b>Melhores alternativas para {TITLE(kind, index)}</b><span className="faint">atual = 100%</span></div>
      <p className="faint" style={{ margin: 0 }}>Cada alternativa entra no maior nível que cabe nos pontos do jogo, com os pré-requisitos; a ordem é pela eficiência para o objetivo.</p>
      {!res && <div className="faint">Calculando…</div>}
      {res && !res.length && <div className="faint">Não há outra habilidade deste tipo na árvore.</div>}
      {res?.slice(0, 5).map((a, i) => <SkillAltRow key={a.id} i={i} a={a} base={base} cmp={cmp} onCompare={onCompare} onEquip={onEquip} />)}
    </div>
  );
}

function SkillAltRow({ i, a, base, cmp, onCompare, onEquip }: { i: number; a: SkillAlternative; base: Snap; cmp: CompareCtx; onCompare: (id: string) => void; onEquip: (nb: BuildState) => void }) {
  const snap = useMemo(() => snapshot(a.build, cmp), [a.build, cmp]);
  const { gains, losses } = topChanges(base, snap, 2);
  const s = gd().skillById[a.id];
  const pct = (k: string) => {
    const get: Record<string, (x: Snap) => number> = { dps: (x) => x.ev.fight.dps, ehp: (x) => x.m.ehp, heal: (x) => x.ev.extra.healEstimate, pot: (x) => x.ev.extra.potency };
    const va = get[k](base), vb = get[k](snap);
    if (va <= 0) return vb > 0 ? 'novo' : '-';
    const d = vb / va - 1;
    return Math.abs(d) < 0.0005 ? '=' : `${d > 0 ? '+' : ''}${(d * 100).toFixed(1).replace('.', ',')}%`;
  };
  return (
    <div className="alt-row">
      <span className="alt-n">{i + 1}</span>
      <SkillIcon id={a.id} cls="ico" />
      <div className="alt-main">
        <div className="spread"><span><b>{s?.name}</b> <span className="faint">{s?.slot === 'CORE' ? 'Core' : s?.slot === 'ENGINE' ? 'Support' : 'Passiva'} · Nv {a.level}</span></span><RelBadge rel={a.rel} /></div>
        <div className="faint num">{IMPACT.map(([k, l]) => `${l} ${pct(k)}`).join(' · ')}</div>
        <GainsLosses gains={gains} losses={losses} />
        {a.notes.map((n) => <div key={n} className={a.feasible ? 'faint' : 'bad-t'}>{n}</div>)}
      </div>
      <div className="alt-act">
        <button className="btn sm" onClick={() => onCompare(a.id)}>Comparar</button>
        <button className="btn sm" disabled={!a.feasible} onClick={() => onEquip(a.build)}>Equipar</button>
      </div>
    </div>
  );
}
