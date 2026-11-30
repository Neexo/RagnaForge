// Analisar Build: problemas, oportunidades e pontos positivos, calculados pelo motor.
// Correções só com confirmação (entram no desfazer/refazer do app).
import { useEffect, useRef, useState } from 'react';
import type { BuildState } from '../engine/build';
import type { CompareCtx } from '../engine/compare';
import type { GenLocks } from '../engine/optimizer';
import { diagnose, type Diag, type DiagLevel } from '../engine/diagnose';
import { Modal } from './common';

const SECTIONS: { level: DiagLevel; title: string; empty: string }[] = [
  { level: 'problema', title: 'Problemas', empty: 'Nenhuma configuração inválida ou incompatível.' },
  { level: 'oportunidade', title: 'Oportunidades de melhoria', empty: 'Nenhuma melhoria relevante encontrada com os limiares usados.' },
  { level: 'positivo', title: 'Pontos positivos', empty: '-' },
];

export function DiagnoseModal({ b, cmp, locks, onApply, onClose }: { b: BuildState; cmp: CompareCtx; locks: GenLocks; onApply: (nb: BuildState) => void; onClose: () => void }) {
  const [res, setRes] = useState<Diag[] | null>(null);
  const [busy, setBusy] = useState<{ stage: string; pct: number } | null>(null);
  const cancel = useRef(false);
  useEffect(() => {
    cancel.current = false;
    setRes(null);
    setBusy({ stage: 'Analisando', pct: 0 });
    diagnose(b, cmp, { locks, progress: (stage, pct) => setBusy({ stage, pct }), cancelled: () => cancel.current }).then((r) => {
      if (cancel.current) return;
      setRes(r);
      setBusy(null);
    });
    return () => { cancel.current = true; };
  }, [b, cmp, locks]);

  return (
    <Modal title="Analisar build" onClose={() => { cancel.current = true; onClose(); }} wide>
      <p className="faint" style={{ margin: 0 }}>
        Tudo calculado pelo motor do RagnaForge com as regras do jogo. "Oportunidade" só aparece quando a melhoria passa de um limiar
        (equipamento 5%, habilidade 3%, carta 2%, atributos e ordem das Core 1% de eficiência para o objetivo); diferenças menores não são tratadas como erro.
      </p>
      {busy && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="spread"><span className="faint">{busy.stage}…</span><span className="faint num">{busy.pct}%</span></div>
          <div className="progress" role="progressbar" aria-valuenow={busy.pct} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${busy.pct}%` }} /></div>
          <button className="btn" onClick={() => { cancel.current = true; setBusy(null); }}>Cancelar</button>
        </div>
      )}
      {res && <DiagList items={res} onApply={onApply} />}
    </Modal>
  );
}

/** Lista de diagnósticos em três categorias (Analisar Build e análise da party). */
export function DiagList({ items, onApply }: { items: Diag[]; onApply?: (nb: BuildState) => void }) {
  const [confirm, setConfirm] = useState<number | null>(null);
  return (
    <>
      {SECTIONS.map((sec) => {
        const list = items.map((d, i) => ({ d, i })).filter(({ d }) => d.level === sec.level);
        return (
          <section key={sec.level} className={`diag diag-${sec.level}`}>
            <div className="sub-title">{sec.title} <small>{list.length}</small></div>
            {!list.length && <p className="faint" style={{ margin: 0 }}>{sec.empty}</p>}
            {list.map(({ d, i }) => (
              <div key={i} className="diag-item">
                <div className="spread"><b>{d.title}</b>{d.impact && <span className={`num ${d.level === 'oportunidade' ? 'up' : ''}`}>{d.impact}</span>}</div>
                <div>{d.what}</div>
                <div className="faint">{d.why}</div>
                {d.locked && <div className="faint">Elemento travado: a correção não é oferecida.</div>}
                {d.fix && onApply && (confirm === i ? (
                  <div className="row notice warn" style={{ gap: 6, padding: '4px 8px' }}>
                    Aplicar "{d.fix.label}"? (Ctrl+Z desfaz)
                    <button className="btn sm" onClick={() => { onApply(d.fix!.build); setConfirm(null); }}>Aplicar</button>
                    <button className="btn sm ghost" onClick={() => setConfirm(null)}>Cancelar</button>
                  </div>
                ) : <button className="btn sm" onClick={() => setConfirm(i)}>{d.fix.label}…</button>)}
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}
