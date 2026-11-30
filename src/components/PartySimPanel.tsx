// Simulação de party em tempo real (dentro da janela da party).
import { useMemo, useState } from 'react';
import { gd } from '../engine/data';
import { evaluate, type BuildState } from '../engine/build';
import { defaultTarget, simulate, stackingRule, teamDps, type SimToggles } from '../engine/partySim';
import { skillDef, STAT_KEYS } from '../engine/rules';
import { compact, fmt, fmt1, mult, pct, skillLines, STAT_LABEL } from '../utils/format';
import { SkillIcon, Tip } from './common';

const TIPOS: [string, string][] = [['chefe', 'Chefes de faixa'], ['boneco', 'Boneco de treino'], ['comum', 'Mobs comuns de mapa'], ['mundial', 'Chefe Mundial']];

export function PartySimPanel({ builds, initialFocus, toggles, setToggles }: { builds: BuildState[]; initialFocus: number; toggles: SimToggles; setToggles: (fn: (t: SimToggles) => SimToggles) => void }) {
  const [focus, setFocus] = useState(initialFocus);
  const [targetId, setTargetId] = useState<string>('');
  const jobs = useMemo(() => builds.map((b) => evaluate(b).hero.job), [builds]);
  const target = gd().targets.targets.find((t) => t.id === targetId);
  // recalcula sozinho quando qualquer herói, interruptor ou alvo muda
  const sim = useMemo(() => simulate(builds, Math.min(focus, builds.length - 1), toggles, target), [builds, focus, toggles, target]);
  const team = useMemo(() => teamDps(builds, toggles, target), [builds, toggles, target]);
  const flip = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };
  const s = sim.solo, c = sim.current;
  const gain = s.dps > 0 ? c.dps / s.dps : 1;
  const maxBar = Math.max(1, s.dps, c.dps, sim.allProviders, ...sim.perProvider.map((p) => p.dps));
  const scen: { label: string; dps: number }[] = [
    { label: 'Sem buffs externos (só os próprios)', dps: s.dps },
    ...sim.perProvider.map((p) => ({ label: `Só com ${jobs[p.index]}${toggles.providersOff.has(p.index) ? ' (desligado no momento)' : ''}`, dps: p.dps })),
    { label: 'Com todos os outros heróis', dps: sim.allProviders },
  ];
  const rows: { k: string; a: string; b: string; d: number; rate?: boolean }[] = [
    { k: 'DPS', a: compact(s.dps), b: compact(c.dps), d: c.dps / Math.max(1e-9, s.dps) - 1 },
    { k: 'HP máximo', a: fmt(s.maxHp), b: fmt(c.maxHp), d: c.maxHp / s.maxHp - 1 },
    { k: 'Vida efetiva (físico)', a: compact(s.ehp), b: compact(c.ehp), d: c.ehp / s.ehp - 1 },
    { k: 'Vida efetiva (mágico)', a: compact(s.ehpMag), b: compact(c.ehpMag), d: c.ehpMag / s.ehpMag - 1 },
    { k: 'Velocidade de movimento', a: fmt1(s.speed), b: fmt1(c.speed), d: c.speed / s.speed - 1 },
    { k: 'Redução de recarga', a: pct(s.cdr), b: pct(c.cdr), d: c.cdr - s.cdr, rate: true },
    { k: 'Chance de crítico', a: pct(s.crit), b: pct(c.crit), d: c.crit - s.crit, rate: true },
    { k: 'Multiplicador crítico', a: mult(s.critDmg), b: mult(c.critDmg), d: c.critDmg / s.critDmg - 1 },
    { k: 'Penetração de DEF', a: pct(s.pierceDef), b: pct(c.pierceDef), d: c.pierceDef - s.pierceDef, rate: true },
    { k: 'Penetração de MDEF', a: pct(s.pierceMag), b: pct(c.pierceMag), d: c.pierceMag - s.pierceMag, rate: true },
    { k: 'Rotação ativa (SP)', a: pct(s.sustain), b: pct(c.sustain), d: c.sustain - s.sustain, rate: true },
    ...STAT_KEYS.map((k) => ({ k: STAT_LABEL[k], a: fmt(s.stats[k]), b: fmt(c.stats[k]), d: c.stats[k] / Math.max(1, s.stats[k]) - 1 })),
  ];
  const fmtD = (r: (typeof rows)[number]) => {
    if (Math.abs(r.d) < (r.rate ? 0.0005 : 0.0005)) return 'sem alteração';
    const v = r.rate ? r.d * 100 : r.d * 100;
    return `${v > 0 ? '+' : ''}${fmt1(v)}${r.rate ? ' p.p.' : '%'}`;
  };
  const changed = rows.filter((r) => Math.abs(r.d) >= 0.0005);
  const unchanged = rows.length - changed.length;

  return (
    <div className="sim">
      <div className="row sim-bar">
        <span className="faint">Analisar</span>
        {jobs.map((j, i) => (
          <button key={i} className={`chip ${i === sim.focus ? 'on' : ''}`} onClick={() => setFocus(i)}>{j}</button>
        ))}
        <label className="row" style={{ marginLeft: 'auto', gap: 6 }}>
          <span className="faint">Alvo</span>
          <select className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)} aria-label="alvo da simulação">
            <option value="">chefe da faixa ({defaultTarget(builds, sim.focus).nome})</option>
            {TIPOS.map(([t, label]) => (
              <optgroup key={t} label={label}>
                {gd().targets.targets.filter((y) => y.tipo === t).map((y) => <option key={y.id} value={y.id}>{y.nome} · Nv {y.nivel}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <span className="faint">Heróis que dão buff:</span>
        {jobs.map((j, i) => i === sim.focus ? null : (
          <button key={i} role="switch" aria-checked={!toggles.providersOff.has(i)} className={`chip ${toggles.providersOff.has(i) ? '' : 'on'}`}
            onClick={() => setToggles((t) => ({ ...t, providersOff: flip(t.providersOff, i) }))}>
            {toggles.providersOff.has(i) ? '○' : '●'} {j}
          </button>
        ))}
        <span className="faint">(desligar não tira o herói da party)</span>
      </div>

      <div className="grid2 sim-grid">
        <section>
          <div className="sub-title">DPS de {jobs[sim.focus]} <small>contra {sim.target.nome}</small></div>
          {scen.map((x) => (
            <div key={x.label} className="sim-row">
              <div className="spread"><span>{x.label}</span><b className="num">{compact(x.dps)} <span className={x.dps > s.dps * 1.0005 ? 'up' : 'same'}>{s.dps > 0 && x.dps !== s.dps ? `${x.dps >= s.dps ? '+' : ''}${fmt1((x.dps / s.dps - 1) * 100)}%` : ''}</span></b></div>
              <div className="track"><div style={{ width: `${(x.dps / maxBar) * 100}%` }} /></div>
            </div>
          ))}
          <div className="hl-grid">
            <div className="hl focus"><span>Agora (buffs ligados)</span><b className="num">{compact(c.dps)}</b></div>
            <div className="hl focus"><span>Multiplicador total</span><b className="num">{mult(gain)}</b></div>
            <div className="hl" title="todos os buffs ativos o tempo todo (como o motor do jogo e o simulador oficial calculam)"><span>Desempenho máximo</span><b className="num">{compact(c.dps)}</b></div>
            <div className="hl" title={`cada buff externo ligado uma fração duração ÷ recarga do tempo, de forma independente${sim.averageExact ? '' : ' (amostragem de 64 estados)'}`}>
              <span>Desempenho médio<span className="est">est.</span></span><b className="num">{compact(sim.average)}</b>
            </div>
          </div>
          <div className="sub-title" style={{ marginTop: 10 }}>Equipe <small>DPS de cada herói com os buffs ligados</small></div>
          <table className="kv">
            <tbody>
              {jobs.map((j, i) => <tr key={i} className={i === sim.focus ? 'hl-row' : ''}><th>{j} (individual)</th><td>{compact(team.per[i])}</td></tr>)}
              <tr className="hl-row"><th>Total da equipe</th><td>{compact(team.total)}</td></tr>
            </tbody>
          </table>
        </section>
        <section>
          <div className="sub-title">Antes e depois dos buffs externos <small>buffs próprios sempre contam</small></div>
          <table className="kv delta-t">
            <thead><tr><th /><td className="faint">Sem</td><td className="faint">Com</td><td className="faint">Diferença</td></tr></thead>
            <tbody>
              {changed.map((r) => (
                <tr key={r.k}><th>{r.k}</th><td className="num">{r.a}</td><td className="num">{r.b}</td><td className={`num ${r.d > 0 ? 'up' : 'down'}`}>{fmtD(r)}</td></tr>
              ))}
              <tr><th>Cura recebida/s <span className="est">est.</span></th><td className="num">-</td><td className="num">{compact(c.healIn)}</td><td className="num same" /></tr>
            </tbody>
          </table>
          {unchanged > 0 && <p className="faint" style={{ margin: '4px 0 0' }}>{unchanged} indicador(es) sem alteração.</p>}
        </section>
      </div>

      <div className="sub-title">Buffs de outros heróis <small>ligue e desligue para ver a contribuição de cada um</small></div>
      <div className="sim-buffs">
        {sim.buffs.map((b) => {
          const d = skillDef(b.id);
          const effLv = b.lv * b.potency;
          return (
            <div key={b.key} className={`sim-buff ${b.on ? '' : 'off'} ${b.reaches ? '' : 'na'}`}>
              <button role="switch" aria-checked={b.on} aria-label={`${b.on ? 'desligar' : 'ligar'} ${b.name} de ${jobs[b.caster]}`}
                className={`chip ${b.on ? 'on' : ''}`} disabled={toggles.providersOff.has(b.caster)}
                onClick={() => setToggles((t) => ({ ...t, buffsOff: flip(t.buffsOff, b.key) }))}>{b.on ? '●' : '○'}</button>
              <Tip content={() => (
                <>
                  <div className="t-title">{b.name}</div>
                  <div className="t-sub">de {jobs[b.caster]} · Nv {b.lv} × potência {fmt1(b.potency)} = Nv efetivo {fmt1(effLv)}</div>
                  {d && <ul>{skillLines(d, effLv).map((l) => <li key={l}>{l}</li>)}</ul>}
                  <div className="t-sec faint">{stackingRule(b)}</div>
                </>
              )}>
                <span className="sim-buff-name"><SkillIcon id={b.id} cls="ico" /> <b>{b.name}</b> <span className="faint">de {jobs[b.caster]}</span></span>
              </Tip>
              <span className="faint sim-buff-meta">
                {b.reaches ? `para ${b.beneficiaries.map((k) => jobs[k]).join(', ')}` : b.needs && !b.beneficiaries.length ? `inativo: precisa de ${b.needs}` : 'só no próprio herói'}
                {' · '}{fmt1(b.durationS)}s / {fmt1(b.cooldownS)}s · ativo {pct(b.uptime)}
              </span>
              <span className="sim-buff-eff faint">{d ? skillLines(d, effLv).slice(0, 2).join(' · ') : b.stats.join(', ')}</span>
              <b className={`num ${b.marginal && b.marginal > 0 ? 'up' : 'same'}`} title="DPS atual menos o DPS sem este buff. As contribuições não somam entre si: os efeitos se multiplicam.">
                {b.marginal == null ? '-' : `${b.marginal >= 0 ? '+' : ''}${compact(b.marginal)} (${fmt1((b.marginal / Math.max(1e-9, c.dps - b.marginal)) * 100)}%)`}
              </b>
            </div>
          );
        })}
        {!sim.buffs.length && <p className="faint">Os outros heróis não têm Support equipado.</p>}
      </div>
      <p className="faint" style={{ margin: 0 }}>
        Contribuição de cada buff = quanto o DPS cai ao desligar só ele; elas não somam entre si porque os efeitos se multiplicam.
        Desempenho máximo é o cálculo do motor do jogo (buffs sempre ativos); o médio é estimativa do RagnaForge pela fração de tempo ativo.
      </p>
    </div>
  );
}
