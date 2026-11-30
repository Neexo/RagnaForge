// Ordem das Core: compara todas as ordens das Core equipadas (100/70/40% da rotação) e
// aplica só a ordem escolhida, sem mexer em equipamentos, atributos ou níveis.
import { useMemo, useState } from 'react';
import { gd } from '../engine/data';
import type { BuildState } from '../engine/build';
import { coreOrders } from '../engine/optimizer';
import { EFFICIENCY_HELP, relative, type CompareCtx } from '../engine/compare';
import { equipped } from '../engine/rules';
import { toHero } from '../engine/build';
import { compact, fmt1 } from '../utils/format';
import { Modal, SkillIcon } from './common';
import { RelBadge } from './CompareParts';

export function CoreOrderModal({ b, cmp, onApply, onClose }: { b: BuildState; cmp: CompareCtx; onApply: (nb: BuildState) => void; onClose: () => void }) {
  const [confirm, setConfirm] = useState<number | null>(null);
  const cores = useMemo(() => equipped(toHero(b), 'core'), [b]);
  const list = useMemo(() => coreOrders({ ...b, lo: { ...b.lo, cores } }, { objective: cmp.objective, speedPriority: cmp.speedPriority, alvo: b.alvo }), [b, cores, cmp]);
  const cur = list.find((x) => x.cores.join() === cores.join()) ?? list[0];
  return (
    <Modal title="Ordem das Core" onClose={onClose}>
      <p className="faint" style={{ margin: 0 }}>
        A Core 1 é a âncora (decide físico/mágico) e as posições valem 100%, 70% e 40% da força de cada skill no motor do jogo.
        Aqui só muda a ordem; equipamentos, atributos e níveis ficam como estão. Ordenado pela <span title={EFFICIENCY_HELP}>eficiência para o objetivo</span>.
      </p>
      {cores.length < 2 && <p className="muted">Equipe pelo menos 2 Core para comparar ordens.</p>}
      {list.map((o, i) => {
        const isCur = o.cores.join() === cores.join();
        const dps = cur ? o.m.dps / Math.max(1e-9, cur.m.dps) - 1 : 0;
        return (
          <div key={o.cores.join()} className={`alt-row ${isCur ? 'cur' : ''}`}>
            <span className="alt-n">{i + 1}</span>
            <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>{o.cores.map((id) => <SkillIcon key={id} id={id} cls="ico" />)}</span>
            <div className="alt-main">
              <span>{o.cores.map((id, k) => `${gd().skillById[id]?.name ?? id} (${['100%', '70%', '40%'][k]})`).join(' → ')}</span>
              <span className="faint num">DPS {compact(o.m.dps)}{!isCur ? ` (${dps >= 0 ? '+' : ''}${fmt1(dps * 100)}%)` : ' · atual'}</span>
            </div>
            <div className="alt-act">
              {cur && <RelBadge rel={relative(cur.s, o.s)} />}
              {!isCur && (confirm === i ? (
                <>
                  <button className="btn sm" onClick={() => { onApply(o.build); onClose(); }}>Confirmar</button>
                  <button className="btn sm ghost" onClick={() => setConfirm(null)}>Cancelar</button>
                </>
              ) : <button className="btn sm" onClick={() => setConfirm(i)}>Usar esta ordem</button>)}
            </div>
          </div>
        );
      })}
    </Modal>
  );
}
