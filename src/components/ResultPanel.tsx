import { useMemo } from 'react';
import { gd } from '../engine/data';
import { autocastInfo, autocastPct, skillDef } from '../engine/rules';
import { autocastSplit } from '../engine/calculator';
import type { BuildState, Evaluation } from '../engine/build';
import { measure, type Objective } from '../engine/optimizer';
import { compact, fmt, fmt1, mult, pct } from '../utils/format';
import { autocastLabel, SkillIcon, UiIcon } from './common';
import { ARQ_ICON } from './CharacterPanel';

interface Props {
  b: BuildState;
  ev: Evaluation;
  set: (fn: (b: BuildState) => BuildState) => void;
  objective: Objective;
}

const TIPOS: [string, string][] = [['boneco', 'Boneco de treino'], ['chefe', 'Chefes de faixa'], ['comum', 'Mobs comuns de mapa'], ['mundial', 'Chefe Mundial']];

export function ResultPanel({ b, ev, set, objective }: Props) {
  const f = ev.fight;
  const L = ev.layers;
  const x = ev.extra;
  // estimativas do RagnaForge para o objetivo (alvos da faixa do nível)
  const est = useMemo(() => measure(b, { objective, alvo: b.alvo }), [b, objective]);
  // indicador principal e destaques mudam com o objetivo (só a hierarquia; os números são os mesmos)
  const sups = ev.activeBuffs;
  const groupBuffs = sups.filter((y) => (skillDef(y.id)?.scope ?? 'party') === 'party');
  const uptime = sups.length ? sups.reduce((t, y) => t + Math.min(1, y.durationS / Math.max(1, y.cooldownS)), 0) / sups.length : 0;
  // tetos com a parte das gemas (regra do jogo: só a parte das gemas passa do teto normal)
  const raw = f.sheet.raw;
  const capTip = (k: 'cdr' | 'crit' | 'pierce') => {
    if (!raw) return undefined;
    if (k === 'cdr' && raw.gemCaps.cdr > 0) return `teto ${pct(raw.cdrCap)} = ${pct(raw.baseCaps.cdr)} do jogo + ${pct(raw.gemCaps.cdr)} das gemas`;
    if (k === 'crit' && raw.gemCaps.crit > 0) return `teto ${pct(raw.critCap)} = ${pct(raw.baseCaps.crit)} do jogo + ${pct(raw.gemCaps.crit)} das gemas`;
    if (k === 'pierce' && (raw.gemCaps.pierce > 0 || raw.gemCaps.pierceMag > 0)) return `teto ${pct(raw.baseCaps.pierce + raw.gemCaps.pierce)} (DEF) / ${pct(raw.baseCaps.pierce + raw.gemCaps.pierceMag)} (MDEF) = ${pct(raw.baseCaps.pierce)} do jogo + perfuração das gemas`;
    return undefined;
  };
  const gemUp = (k: 'cdr' | 'crit' | 'pierce') => (capTip(k) ? ' ⇡' : '');
  const T: Record<string, { label: string; value: string; est?: boolean; title?: string }> = {
    dps: { label: 'DPS estimado', value: compact(f.dps) },
    boss: { label: 'DPS contra chefe', value: compact(est.dpsBoss), title: `chefe da faixa do nível` },
    crit: { label: 'Chance de crítico', value: pct(ev.ind.com.crit) + gemUp('crit'), title: capTip('crit') },
    critDmg: { label: 'Multiplicador crítico', value: mult(ev.ind.com.critDmg) },
    pen: { label: 'Penetração DEF / MDEF', value: `${pct(x.pierceDef)} / ${pct(x.pierceMag)}` + gemUp('pierce'), title: capTip('pierce') },
    cdr: { label: 'Redução de recarga', value: pct(ev.ind.com.cdr) + gemUp('cdr'), title: capTip('cdr') },
    speed: { label: 'Vel. de movimento', value: fmt1(ev.sheet.speed) },
    hp: { label: 'HP máximo', value: compact(L.total.maxHp) },
    def: { label: 'DEF', value: fmt(L.total.def) },
    mdef: { label: 'MDEF', value: fmt(L.total.mdef) },
    red: { label: 'Redução de dano', value: pct(x.dmgRed) },
    ehp: { label: 'Vida efetiva (físico)', value: compact(est.ehp) },
    ehpMag: { label: 'Vida efetiva (mágico)', value: compact(est.ehpMag) },
    pot: { label: 'Potência de buff', value: mult(x.potency) },
    uptime: { label: 'Tempo ativo dos buffs', value: pct(uptime), title: 'média de duração ÷ recarga dos Supports' },
    nbuffs: { label: 'Buffs de grupo', value: `${groupBuffs.length} de ${sups.length}`, title: 'Supports que chegam na party (os outros valem só no herói)' },
    heal: { label: 'Cura/s', value: compact(x.healEstimate), est: true },
    sp: { label: 'Regeneração de SP', value: `${fmt1(x.spSupply)}/s` },
  };
  const PLAN: Record<Objective, { main: { label: string; value: string; est?: boolean; sub: string }; tiles: string[] }> = {
    dps: {
      main: { label: 'DPS estimado', value: compact(f.dps), sub: `por golpe ${compact(f.perCast)} · crítico ${fmt1(f.critRate * 100)}% ×${fmt1(f.critMult)} · alvos ${f.targets}${ev.solo.dps !== f.dps ? ` · sem buffs ${compact(ev.solo.dps)}` : ''}` },
      tiles: ['boss', 'crit', 'critDmg', 'pen', 'cdr', 'speed'],
    },
    hibrido: {
      main: { label: 'DPS estimado', value: compact(f.dps), sub: `potência de buff ${mult(x.potency)}` },
      tiles: ['pot', 'uptime', 'boss', 'crit', 'cdr', 'ehp'],
    },
    suporte: {
      main: { label: 'Potência de buff', value: mult(x.potency), sub: `${groupBuffs.length} buff(s) de grupo · tempo ativo médio ${pct(uptime)} · DPS ${compact(f.dps)}` },
      tiles: ['uptime', 'nbuffs', 'cdr', 'ehp', 'sp', 'dps'],
    },
    cura: {
      main: { label: 'Cura por segundo', value: compact(x.healEstimate), est: true, sub: `potência ${mult(x.potency)} · recarga ${pct(ev.ind.com.cdr)} · SP ${fmt1(x.spSupply)}/s` },
      tiles: ['pot', 'cdr', 'sp', 'ehp', 'hp', 'dps'],
    },
    tanque: {
      main: { label: 'Vida efetiva contra dano físico', value: compact(est.ehp), sub: `contra dano mágico ${compact(est.ehpMag)} · HP ${compact(L.total.maxHp)} · redução ${pct(x.dmgRed)}` },
      tiles: ['hp', 'def', 'mdef', 'red', 'ehpMag', 'sp'],
    },
  };
  const plan = PLAN[objective];
  // autoconjurações de peças e cartas equipadas (mesma conta do motor, por fonte)
  const autos = useMemo(() => {
    const list: { label: string; info: ReturnType<typeof autocastInfo>; lv: number; rate: number; whenHit?: boolean; from: string; pct: number; share: number }[] = [];
    for (const p of Object.values(b.eq)) {
      if (!p) continue;
      for (const src of [p.aegis, ...p.cards]) {
        const it = gd().items.equip[src] ?? gd().items.cards[src];
        for (const a of it?.proc?.autocast ?? []) list.push({ label: autocastLabel(a.skill), info: autocastInfo(a.skill), lv: a.lv, rate: a.rate, whenHit: a.whenHit, from: it?.name ?? src, pct: autocastPct(a), share: 0 });
      }
    }
    // separação exata pelo motor (DPS com e sem o multiplicador de autoconjuração); como o dano é
    // linear nesse multiplicador, cada fonte fica com a parte proporcional à sua contribuição
    const split = autocastSplit(ev.hero, ev.target.mob, ev.target.chefe, ev.buffs);
    const pTotal = split.autocastPct;
    for (const a of list) a.share = pTotal > 0 ? (split.auto * a.pct) / pTotal : 0;
    const known = list.reduce((t, a) => t + a.pct, 0);
    return { list, split, other: pTotal > known + 1e-9 ? (split.auto * (pTotal - known)) / pTotal : 0 };
  }, [b.eq, ev]);
  const ordered = plan.tiles.map((k, i) => ({ k, ...T[k], focus: i < 3 }));
  const maxSkill = Math.max(1, ...ev.perSkill.map((p) => p.preview?.porSegundo ?? 0));
  const valid = ev.arch.filter((a) => a.ok);
  const locked = b.arq ? valid.find((a) => a.key === b.arq) : undefined;
  const win = locked ?? valid.reduce<(typeof valid)[number] | undefined>((r, a) => (!r || a.valor > r.valor ? a : r), undefined);

  const rows: [string, string, boolean?][] = [
    ['ATK', fmt(L.total.atk), objective === 'dps'],
    ['MATK', fmt(L.total.matk)],
    ['DEF', fmt(L.total.def), objective === 'tanque'],
    ['MDEF', fmt(L.total.mdef), objective === 'tanque'],
    ['SP máximo', fmt(L.total.maxSp), objective === 'cura' || objective === 'suporte'],
    ['Acerto / Esquiva', `${fmt(L.total.hit)} / ${fmt(L.total.flee)}`],
    ['Intervalo de ataque', `${fmt(ev.sheet.interval)} ms`],
    // alcance (exibição, como no jogo): arma/classe e com as habilidades à distância
    ['Alcance (arma e classe)', fmt(ev.sheet.range)],
    ['Alcance com habilidades', fmt(ev.sheet.rangeLinha)],
    ['Recarga (CDR)', pct(ev.ind.com.cdr), objective === 'cura' || objective === 'suporte'],
    ['Chance de crítico', pct(ev.ind.com.crit), objective === 'dps'],
    ['Dano crítico', mult(ev.ind.com.critDmg)],
    ['Penetração de DEF', pct(x.pierceDef)],
    ['Penetração de MDEF', pct(x.pierceMag)],
    ['Dano físico recebido', pct(ev.ind.com.red), objective === 'tanque'],
    ['Dano mágico recebido', pct(ev.ind.com.redMag), objective === 'tanque'],
    ['Reflexão', pct(ev.ind.com.reflexo)],
    ['Dano por HP', mult(ev.ind.com.hpDmg)],
    ['Dano de invocação', mult(ev.ind.com.summonDmg)],
    ['Dano de combo', mult(ev.ind.com.comboDmg)],
    ['Regeneração de SP', `${fmt1(x.spSupply)}/s`],
    ['Autoconjuração', pct(x.autocast)],
  ];

  return (
    <div className="frame">
      <h2 className="frame-title"><UiIcon name="trofeu" /> Resultado</h2>
      <div className="frame-body stack">
      <label className="field">
        Dano por segundo contra
        <select className="input" value={ev.target.id} onChange={(e) => set((y) => ({ ...y, alvo: e.target.value }))}>
          {TIPOS.map(([t, label]) => (
            <optgroup key={t} label={label}>
              {gd().targets.targets.filter((y) => y.tipo === t).map((y) => <option key={y.id} value={y.id}>{y.nome} · Nv {y.nivel}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="dps-box" data-main={objective}>
        <div className="lab">{plan.main.label}{plan.main.est && <span className="est" title="estimativa do RagnaForge (não é fórmula do jogo)">est.</span>}</div>
        <div className="val num">{plan.main.value}</div>
        <small className="num">{plan.main.sub}</small>
        {f.detail.sp_starved && <div className="notice warn" style={{ marginTop: 6 }}>Falta SP: a rotação fica ativa {pct(f.detail.sustain_gate)} do tempo.</div>}
      </div>
      <div className="hl-grid">
        {ordered.map((t) => (
          <div key={t.k} className={`hl ${t.focus ? 'focus' : ''}`} title={t.title}>
            <span>{t.label}{t.est && <span className="est" title="estimativa do RagnaForge (não é fórmula do jogo)">est.</span>}</span>
            <b className="num">{t.value}</b>
          </div>
        ))}
      </div>

      {ev.perSkill.length > 0 && (
        <div>
          <div className="sub-title">DPS por habilidade <small>contra {ev.target.mob.name}, fora da rotação</small></div>
          <div className="bars">
            {ev.perSkill.map(({ id, preview }, i) => (
              <div key={id} className="barrow">
                <SkillIcon id={id} cls="ico" />
                <div>
                  <div className="spread"><span>{gd().skillById[id]?.name} <span className="faint">{ev.rotation[i]}</span></span><b className="num">{preview ? compact(preview.porSegundo) : '-'}</b></div>
                  <div className="track"><div style={{ width: `${((preview?.porSegundo ?? 0) / maxSkill) * 100}%` }} /></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {autos.list.length > 0 && (
        <div>
          <div className="sub-title">Autoconjurações <small>separadas do DPS das habilidades equipadas</small></div>
          <div className="spread" style={{ fontSize: '0.92rem' }}>
            <span>DPS das habilidades equipadas</span><b className="num">{compact(autos.split.skills)}</b>
          </div>
          <div className="spread" style={{ fontSize: '0.92rem' }}>
            <span>DPS das autoconjurações <span className="faint">(×{(1 + x.autocast).toFixed(2).replace('.', ',')} no motor)</span></span><b className="num">{compact(autos.split.auto)}</b>
          </div>
          {autos.list.map((a, i) => (
            <div key={i} className="spread auto-row">
              <span className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                {a.info.skillId ? <SkillIcon id={a.info.skillId} cls="ico" /> : <span className="ico" />}
                <span>{a.label} <span className="faint">Nv {a.lv} · {a.rate / 10}% {a.whenHit ? 'ao ser atingido' : 'ao atacar'} · {a.from}{a.info.elemento ? ` · ${a.info.elemento}` : ''}</span></span>
              </span>
              <span className="num faint">{a.pct > 0 ? `~${compact(a.share)}/s` : 'não entra no DPS'}</span>
            </div>
          ))}
          {autos.other > 0 && <div className="spread auto-row"><span className="faint">bônus de autoconjuração de itens (sem habilidade própria)</span><span className="num faint">~{compact(autos.other)}/s</span></div>}
          <p className="faint" style={{ margin: '4px 0 0' }}>No motor, cada autoconjuração soma max(2%, chance) × (0,4 + 0,12 × nível) a um multiplicador do dano dos golpes (não de dano contínuo nem de invocações). A separação é exata: o motor recalcula o DPS sem esse multiplicador. "Ao ser atingido" e as excluídas não entram no DPS.</p>
        </div>
      )}

      <div>
        <div className="sub-title">Ficha <small>atributos → equipamento → passivas → buffs</small></div>
        <table className="kv">
          <tbody>
            <tr className={objective === 'tanque' ? 'hl-row' : ''}>
              <th>HP máximo</th><td>{fmt(L.total.maxHp)}</td>
              <td className="layers">{compact(L.base.maxHp)} → {compact(L.equip.maxHp)} → {compact(L.skills.maxHp)}</td>
            </tr>
            {rows.map(([k, v, hl]) => (
              <tr key={k} className={hl ? 'hl-row' : ''}><th>{k}</th><td colSpan={2}>{v}</td></tr>
            ))}
            <tr><th>Cura estimada <span className="est">est.</span></th><td colSpan={2}>{compact(x.healEstimate)}/s</td></tr>
          </tbody>
        </table>
        <p className="faint" style={{ margin: '6px 0 0' }}>
          Crítico físico e mágico usam a mesma chance no motor do jogo (classes que não são de crítico contam metade). Valores “est.” são estimativas do RagnaForge.
        </p>
      </div>

      <div>
        <div className="sub-title">Arquétipos <small>vale só o maior</small></div>
        {ev.arch.slice().sort((p, q) => q.valor - p.valor).map((a) => (
          <div key={a.key} className={`arq-row ${a.ok ? '' : 'off'} ${win?.key === a.key ? 'win' : ''}`} role="button" tabIndex={0}
            title={a.ok ? 'clique para travar (o gerador mantém)' : 'trancado'}
            onClick={() => (b.arq === a.key ? set((y) => ({ ...y, arq: null })) : a.ok && set((y) => ({ ...y, arq: a.key })))}>
            <UiIcon name={ARQ_ICON[a.key]} />
            <b>{a.nome}{b.arq === a.key ? ' (travado)' : ''}</b>
            <span className="num">{!a.ok && <small className="faint">se ativo </small>}{mult(a.mult)}</span>
            <span className="why">
              <span className={a.condOk ? 'ok-t' : 'bad-t'}>{a.cond} {a.condOk ? '✓' : '✗'}</span> ·{' '}
              <span className={a.attrVal >= a.attrMin ? 'ok-t' : 'bad-t'}>{a.attr} {Math.round(a.attrVal)} (mín. {a.attrMin})</span> · peças {Math.round(a.gearFrac * 100)}%
            </span>
          </div>
        ))}
      </div>

      {ev.activeBuffs.length > 0 && (
        <div>
          <div className="sub-title">Buffs ativos <small>{ev.activeBuffs.length} neste herói</small></div>
          {ev.activeBuffs.map((s) => (
            <div key={s.id} className="spread" style={{ fontSize: 12, padding: '3px 0' }}>
              <span className="row" style={{ flexWrap: 'nowrap' }}><SkillIcon id={s.id} cls="ico" /> {s.name}</span>
              <span className="faint num">Nv efetivo {fmt1(s.effLv)} · {fmt1(s.durationS)}s/{fmt1(s.cooldownS)}s</span>
            </div>
          ))}
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>
        Mesma conta do simulador oficial (validada em 14 builds). Use para comparar builds: no jogo entram respawn, deslocamento e o dano que sobra quando o alvo morre.
      </p>
      </div>
    </div>
  );
}
