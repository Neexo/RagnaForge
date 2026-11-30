// Prioridade de aprimoramento (janela): ranking de refino/despertar pela eficiência para o
// objetivo, com simulação acumulada e aplicação só com confirmação.
import { useEffect, useMemo, useState } from 'react';
import { gd } from '../engine/data';
import type { BuildState } from '../engine/build';
import { EFFICIENCY_HELP, relative, snapshot, type CompareCtx } from '../engine/compare';
import { upgradeOptionsAsync, type UpgradeOption } from '../engine/upgrades';
import { compact, fmt1, SLOT_LABEL } from '../utils/format';
import { ItemIcon, Modal } from './common';
import { GainsLosses, RelBadge } from './CompareParts';

export function UpgradeModal({ b, cmp, onApply, onClose }: { b: BuildState; cmp: CompareCtx; onApply: (nb: BuildState) => void; onClose: () => void }) {
  const [kind, setKind] = useState<'todos' | 'refino' | 'despertar'>('todos');
  const [reach, setReach] = useState<'imediato' | 'marco'>('imediato');
  const [steps, setSteps] = useState<UpgradeOption[]>([]);
  const [opts, setOpts] = useState<UpgradeOption[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const sim = steps.length ? steps[steps.length - 1].build : b;
  const base = useMemo(() => snapshot(b, cmp), [b, cmp]);
  const simSnap = useMemo(() => (steps.length ? snapshot(sim, cmp) : base), [sim, steps.length, base, cmp]);
  // recalcula a lista a partir da build simulada (a prioridade muda depois de cada aprimoramento)
  useEffect(() => {
    setOpts(null);
    let cancel = false;
    upgradeOptionsAsync(sim, cmp, simSnap, () => cancel).then((r) => { if (!cancel && r) setOpts(r); });
    return () => { cancel = true; };
  }, [sim, cmp, simSnap]);
  const list = (opts ?? [])
    .filter((o) => kind === 'todos' || o.kind === kind)
    .filter((o) => (reach === 'imediato' ? o.reach === 'imediato' : o.reach !== 'imediato'));
  const total = relative(base.score, simSnap.score);
  const dpsTotal = base.ev.fight.dps > 0 ? simSnap.ev.fight.dps / base.ev.fight.dps - 1 : 0;

  return (
    <Modal title="Prioridade de aprimoramento" onClose={onClose} wide>
      <p className="faint" style={{ margin: 0 }}>
        Cada aprimoramento é simulado na build inteira pelo motor. A ordem segue a <b title={EFFICIENCY_HELP}>eficiência para o objetivo</b> (nota composta); o DPS aparece à parte.
        Não considera custo, materiais ou chance de falha.
      </p>
      <div className="row">
        <div className="seg three" role="radiogroup" aria-label="tipo de aprimoramento" style={{ flex: '1 1 18rem' }}>
          {([['todos', 'Todos'], ['refino', 'Refino'], ['despertar', 'Despertar']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        <div className="seg" role="radiogroup" aria-label="alcance" style={{ flex: '1 1 18rem' }}>
          <button role="radio" aria-checked={reach === 'imediato'} className={reach === 'imediato' ? 'on' : ''} onClick={() => setReach('imediato')}>Próximo nível</button>
          <button role="radio" aria-checked={reach === 'marco'} className={reach === 'marco' ? 'on' : ''} onClick={() => setReach('marco')}>Até o marco / máximo</button>
        </div>
      </div>

      {steps.length > 0 && (
        <div className="cmp-panel">
          <div className="spread">
            <b>Simulação acumulada ({steps.length})</b>
            <span className="row" style={{ gap: 8 }}>
              <RelBadge rel={total} /> <span className={dpsTotal > 0 ? 'up' : 'same'}>DPS {dpsTotal >= 0 ? '+' : ''}{fmt1(dpsTotal * 100)}%</span>
            </span>
          </div>
          <div className="faint">{steps.map((s) => `${SLOT_LABEL[s.slot]} ${s.kind === 'refino' ? `+${s.from}→+${s.to}` : `★${s.from}→★${s.to}`}`).join(' · ')}</div>
          <div className="row">
            <button className="btn sm" onClick={() => setSteps((x) => x.slice(0, -1))}>Desfazer o último</button>
            <button className="btn sm ghost" onClick={() => setSteps([])}>Limpar simulação</button>
            {!confirm ? (
              <button className="btn sm" onClick={() => setConfirm(true)}>Aplicar à build…</button>
            ) : (
              <span className="row notice warn" style={{ gap: 6, padding: '4px 8px' }}>
                Aplicar os {steps.length} aprimoramento(s)? (Ctrl+Z desfaz)
                <button className="btn sm" onClick={() => { onApply(sim); onClose(); }}>Aplicar</button>
                <button className="btn sm ghost" onClick={() => setConfirm(false)}>Cancelar</button>
              </span>
            )}
          </div>
        </div>
      )}

      {!opts && <div className="faint">Calculando…</div>}
      {opts && !list.length && <div className="faint">Nada para aprimorar com esse filtro (peças já no máximo ou slots vazios).</div>}
      <div className="upg-list">
        {list.map((o, i) => {
          const p = sim.eq[o.slot]!;
          const it = gd().items.equip[p.aegis];
          return (
            <div key={o.key} className="alt-row upg-row">
              <span className="alt-n">{i + 1}</span>
              <ItemIcon aegis={p.aegis} sm refine={p.refino} awaken={p.estrelas} />
              <div className="alt-main">
                <div className="spread">
                  <span><b className={`rtext r-${it?.rarity}`}>{it?.name}</b> <span className="faint">{SLOT_LABEL[o.slot]} · +{p.refino} ★{p.estrelas}</span></span>
                  <span className="row" style={{ gap: 8 }}>
                    <b className="gold-t">{o.kind === 'refino' ? `+${o.from} → +${o.to}` : `★${o.from} → ★${o.to}`}</b>
                    {o.reach !== 'imediato' && <small className="faint">{o.reach === 'marco' ? 'próximo marco' : 'máximo'}</small>}
                    <RelBadge rel={o.rel} />
                  </span>
                </div>
                <div className="faint num">DPS {o.dpsGain >= 0 ? '+' : '−'}{compact(Math.abs(o.dpsGain))} ({o.dpsPct >= 0 ? '+' : ''}{fmt1(o.dpsPct * 100)}%)</div>
                <GainsLosses gains={o.gains} losses={o.losses} />
                {o.unlocks.map((u) => <div key={u} className="up">✦ {u}</div>)}
              </div>
              <div className="alt-act"><button className="btn sm" onClick={() => { setSteps((x) => [...x, o]); setConfirm(false); }}>Simular</button></div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
