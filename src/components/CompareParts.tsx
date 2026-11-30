import { useState } from 'react';
import { gd } from '../engine/data';
import { diff, EFFICIENCY_HELP, formatDelta, skillDiff, type Delta, type Snap } from '../engine/compare';
import { compact, fmt, fmt1, mult, pct } from '../utils/format';
import { SkillIcon } from './common';

export function valueOf(d: Delta['def'], v: number): string {
  if (d.kind === 'rate') return pct(v);
  if (d.kind === 'mult') return mult(v);
  return v >= 1e5 ? compact(v) : v % 1 ? fmt1(v) : fmt(v);
}

const cls = (sign: number) => (sign > 0 ? 'up' : sign < 0 ? 'down' : 'same');

/** Selo de eficiência para o objetivo (100% = referência). Nota composta, não é DPS. */
export function RelBadge({ rel, title }: { rel: number; title?: string }) {
  const p = Number.isFinite(rel) ? rel * 100 : 100;
  const s = Math.abs(p - 100) < 0.05 ? 0 : p > 100 ? 1 : -1;
  return (
    <span className={`rel ${cls(s)}`} title={title ?? `${EFFICIENCY_HELP} Referência (o que está equipado) = 100%.`}>
      <small>efic.</small> {fmt1(p)}%
    </span>
  );
}

/** Tabela de diferenças: só o que mudou, com opção de ver tudo. */
export function DeltaTable({ a, b, labels = ['Atual', 'Nova'], compact: small }: { a: Snap; b: Snap; labels?: [string, string]; compact?: boolean }) {
  const [all, setAll] = useState(false);
  const ds = diff(a, b);
  const changed = ds.filter((d) => d.sign !== 0);
  const rows = all ? ds : changed;
  const sk = skillDiff(a, b).filter((s) => Math.abs(s.b - s.a) > 1e-6 * Math.max(1, s.a));
  return (
    <div className="delta">
      <table className="kv delta-t">
        <thead>
          <tr><th /><td className="faint">{labels[0]}</td><td className="faint">{labels[1]}</td><td className="faint">Diferença</td></tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.def.k}>
              <th>{d.def.label}{d.def.est && <span className="est" title="estimativa do RagnaForge">est.</span>}</th>
              <td className="num">{valueOf(d.def, d.a)}</td>
              <td className="num">{valueOf(d.def, d.b)}</td>
              <td className={`num ${cls(d.sign)}`}>{formatDelta(d)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={4} className="faint">Nenhum indicador muda.</td></tr>}
        </tbody>
      </table>
      {!small && sk.length > 0 && (
        <div className="delta-skills">
          <div className="sub-title">DPS por habilidade</div>
          {sk.map((s) => {
            const d = s.a > 0 ? (s.b - s.a) / s.a : s.b > 0 ? Infinity : 0;
            return (
              <div key={s.id} className="spread">
                <span className="row" style={{ flexWrap: 'nowrap' }}><SkillIcon id={s.id} cls="ico" /> {gd().skillById[s.id]?.name ?? s.id}</span>
                <span className="num">
                  {compact(s.a)} → {compact(s.b)}{' '}
                  <b className={cls(Math.sign(d))}>{Number.isFinite(d) ? `${d > 0 ? '+' : ''}${fmt1(d * 100)}%` : 'nova'}</b>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {ds.length > changed.length && (
        <button className="btn sm ghost" onClick={() => setAll((v) => !v)}>{all ? 'mostrar só o que muda' : `mostrar todos os ${ds.length} indicadores`}</button>
      )}
    </div>
  );
}

/** Linhas curtas de ganhos/perdas. */
export function GainsLosses({ gains, losses }: { gains: Delta[]; losses: Delta[] }) {
  return (
    <div className="gl">
      {gains.map((d) => <span key={'g' + d.def.k} className="up">{d.def.label} {formatDelta(d)}</span>)}
      {losses.map((d) => <span key={'l' + d.def.k} className="down">{d.def.label} {formatDelta(d)}</span>)}
      {!gains.length && !losses.length && <span className="same">sem diferença nos indicadores</span>}
    </div>
  );
}
