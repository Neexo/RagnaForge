// Composição automática (Gerador Inteligente de Composições endgame), dentro da janela de party.
// Só a última evolução das classes entra aqui; o modo manual, o gerador individual e o simulador
// continuam com todas as classes.
import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { gd } from '../engine/data';
import { classOf, evaluate, type BuildState } from '../engine/build';
import { PARTY_MAX, PARTY_MIN, type PartyLimits } from '../engine/party';
import { createGenPool, type GenPool } from '../engine/pool';
import { spriteSet, DEFAULT_LOOK } from '../engine/sprites';
import {
  bossList, className, contributions, DISCARDED_GOALS, endgameClasses, evalGoal, goalDef, GOALS, isBossGoal, isEndgameClass, TOWER_MIN_AGI,
  type BossFocus, type GoalCfg, type GoalId,
} from '../engine/endgame';
import {
  compareWithCurrent, DEPTHS, generateSmartParty, SMART_ROLES, STAGES,
  type Depth, type SmartCfg, type SmartComposition, type SmartMemberCfg, type SmartProgress, type SmartResult, type SmartRole,
} from '../engine/smartParty';
import { equipped, levelRange, totalStatPoints, totalSkillPoints } from '../engine/rules';
import { ARQS } from './ForgePanel';
import type { PartyAutoMeta, PartySet } from '../utils/share';
import { compact, fmt1, mult, ELEMENT, RACE, SIZE } from '../utils/format';
import { Character } from './Character';
import { IconCtx } from './common';
import { MemberDetail } from './PartyModal';

/** nome do elemento em português (o catálogo de monstros usa "Dark" para Sombrio) */
const elName = (e: string) => ELEMENT[e.toUpperCase() === 'DARK' ? 'SHADOW' : e.toUpperCase()] ?? e;
const ROLE_NAME: Record<string, string> = { dps: 'DPS', suporte: 'Suporte', cura: 'Cura', auto: 'Automática' };
const AUTO_KEY = 'ragnaforge.party.auto.v1';

export interface AutoCfg {
  goal: GoalId;
  bossWb: string;
  bossGb: string;
  focus: BossFocus;
  /** alvo (DPS Principal / DPS da Party); '' = chefe da faixa de nível */
  alvo: string;
  size: number;
  depth: Depth;
  /** personagem atual: não usar, manter a build exatamente, ou manter só a classe e reotimizar */
  useCurrent: 'nao' | 'manter' | 'classe';
  /** nível dos integrantes gerados ('' = teto da fase; com o personagem atual, o nível dele) */
  lv: string;
  slots: { chave: string | 'auto'; role: SmartRole | 'auto'; keepParty: boolean; arq?: string }[];
}
const emptyAutoSlot = (): AutoCfg['slots'][number] => ({ chave: 'auto', role: 'auto', keepParty: false, arq: '' });
export function defaultAutoCfg(): AutoCfg {
  return { goal: 'dpsPrincipal', bossWb: 'morocc', bossGb: 'pyuriel', focus: 'principal', alvo: '', size: 4, depth: 'rapido', useCurrent: 'manter', lv: '', slots: Array.from({ length: 4 }, emptyAutoSlot) };
}
export function readAutoCfg(): AutoCfg {
  try {
    const raw = localStorage.getItem(AUTO_KEY);
    if (!raw) return defaultAutoCfg();
    const j = JSON.parse(raw);
    const d = defaultAutoCfg();
    const c: AutoCfg = { ...d, ...j };
    delete (c as Partial<AutoCfg> & { minAgi?: number }).minAgi; // AGI mínima exclusiva da Torre saiu (regra global)
    if (!GOALS.some((g) => g.id === c.goal)) c.goal = d.goal;
    c.size = Math.max(PARTY_MIN, Math.min(PARTY_MAX, Number(c.size) || d.size));
    c.depth = c.depth === 'completo' ? 'completo' : 'rapido';
    c.slots = Array.from({ length: 4 }, (_, i) => ({ ...emptyAutoSlot(), ...(Array.isArray(j.slots) ? j.slots[i] : {}) }));
    return c;
  } catch {
    return defaultAutoCfg();
  }
}
const usingCurrentOf = (c: AutoCfg) => c.useCurrent !== 'nao';
const writeAutoCfg = (c: AutoCfg) => { try { localStorage.setItem(AUTO_KEY, JSON.stringify(c)); } catch { /* sem armazenamento */ } };

/** último resultado (vive enquanto o app está aberto; fechar e abrir a janela não perde a busca) */
let lastResult: SmartResult | null = null;

interface Props {
  current: BuildState;
  party: PartySet | null;
  onApply: (p: PartySet) => void;
  flash: (t: string) => void;
  /** em geração (a janela trava as ações que mudam a party) */
  onBusy?: (b: boolean) => void;
}

const goalCfgOf = (c: AutoCfg): GoalCfg => ({
  goal: c.goal,
  ...(c.goal === 'worldBoss' ? { bossId: c.bossWb, focus: c.focus } : c.goal === 'guildBoss' ? { bossId: c.bossGb, focus: c.focus } : {}),
  ...((c.goal === 'dpsPrincipal' || c.goal === 'dpsParty') && c.alvo ? { alvo: c.alvo } : {}),
});

const primaryLabel = (g: GoalId, focusMain: boolean) =>
  g === 'torre' ? 'Nota da Torre' : isBossGoal(g) ? (focusMain ? 'Dano do principal em 60 s' : 'Dano da party em 60 s') : g === 'dpsPrincipal' ? 'DPS do principal' : 'DPS da party';

export function SmartPartyPanel({ current, party, onApply, flash, onBusy }: Props) {
  const icons = useContext(IconCtx);
  const [cfg, setCfgState] = useState<AutoCfg>(readAutoCfg);
  const setCfg = (fn: (c: AutoCfg) => AutoCfg) => setCfgState((c) => { const n = fn(c); writeAutoCfg(n); return n; });
  const [limits, setLimits] = useState<PartyLimits>({ eqMax: 'mythic', cardMax: 'mythic', gemMax: 'none', maxRefine: 20, maxAwaken: 10 });
  const [busy, setBusy] = useState<SmartProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SmartResult | null>(lastResult);
  const [tab, setTab] = useState(0);
  const pool = useRef<GenPool | null>(null);
  const cancelled = useRef(false);
  const t0 = useRef(0);
  const [, tick] = useState(0);
  useEffect(() => () => pool.current?.cancel(), []);
  useEffect(() => { onBusy?.(!!busy); }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  // relógio do progresso (tempo decorrido real, mesmo entre um passo e outro)
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [!!busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const eligible = useMemo(() => endgameClasses(current.gender), [current.gender]);
  const [lo, hi] = levelRange('third');
  const lvShown = usingCurrentOf(cfg) ? (current.lv ?? hi) : cfg.lv ? Math.max(lo, Math.min(hi, +cfg.lv)) : hi;
  const currentEligible = isEndgameClass(current.chave);
  const n = cfg.size;
  const slots = cfg.slots.slice(0, n);
  const usingCurrent = cfg.useCurrent !== 'nao';
  const setSlot = (i: number, p: Partial<AutoCfg['slots'][number]>) => setCfg((c) => ({ ...c, slots: c.slots.map((x, k) => (k === i ? { ...x, ...p } : x)) }));
  const slotClass = (i: number): string | null => {
    if (i === 0 && usingCurrent) return current.chave;
    const s = slots[i];
    if (s.keepParty && party?.members[i]) return party.members[i].build.chave;
    return s.chave !== 'auto' ? s.chave : null;
  };
  const taken = (i: number) => new Set(slots.map((_, k) => (k === i ? null : slotClass(k))).filter(Boolean) as string[]);
  const g = goalCfgOf(cfg);
  const focusMain = cfg.goal === 'dpsPrincipal' || (isBossGoal(cfg.goal) && cfg.focus === 'principal');

  const run = async () => {
    pool.current?.cancel();
    const p = createGenPool();
    pool.current = p;
    cancelled.current = false;
    setError(null);
    t0.current = performance.now();
    setBusy({ stage: STAGES.classes, elapsedS: 0, evaluations: 0, compositions: 0 });
    const members: SmartMemberCfg[] = slots.map((s, i) => {
      if (i === 0 && cfg.useCurrent === 'manter') return { chave: current.chave, role: s.role, keep: current };
      if (i === 0 && cfg.useCurrent === 'classe') return { chave: current.chave, role: s.role, base: current };
      if (s.keepParty && party?.members[i]) return { chave: party.members[i].build.chave, role: s.role !== 'auto' ? s.role : (party.members[i].role === 'cura' ? 'cura' : party.members[i].role === 'dps' ? 'dps' : 'suporte'), keep: party.members[i].build };
      return { chave: s.chave, role: s.role, ...(s.chave !== 'auto' && s.arq ? { archetype: s.arq } : {}) };
    });
    const used = members.map((m) => (m.chave !== 'auto' ? m.chave : null)).filter(Boolean) as string[];
    const dupe = used.find((c, k) => used.indexOf(c) !== k);
    if (dupe) {
      setBusy(null);
      setError(`${eligible.find((c) => c.chave === dupe)?.nome ?? dupe} está em duas vagas: o RagnaIdle não deixa repetir classe na party.`);
      p.cancel();
      return;
    }
    const smart: SmartCfg = {
      goal: { ...g, ...(focusMain && usingCurrent ? { main: 0 } : {}) },
      gender: current.gender, lv: usingCurrent ? current.lv : cfg.lv ? Math.max(lo, Math.min(hi, +cfg.lv)) : undefined, members, limits, depth: cfg.depth,
    };
    try {
      const res = await generateSmartParty(smart, { generate: p.generate, progress: (x) => setBusy(x), cancelled: () => cancelled.current });
      if (res) {
        lastResult = res;
        setResult(res);
        setTab(0);
        flash(res.interrupted ? 'Busca interrompida: mostrando a melhor composição encontrada até ali' : `Composição gerada (${res.stats.seconds.toFixed(0)} s)`);
      } else if (cancelled.current) flash('Geração cancelada (nenhuma composição completa ainda)');
    } catch (e) {
      if (!cancelled.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      p.cancel();
      pool.current = null;
      setBusy(null);
    }
  };
  const cancel = () => {
    cancelled.current = true;
    // as gerações em andamento são encerradas (workers terminados); a busca devolve o melhor até aqui
    pool.current?.cancel();
  };

  const comps = result ? [result.best, ...result.alternatives] : [];
  const resRef = useRef<HTMLDivElement | null>(null);
  const shownRef = useRef<SmartResult | null>(result);
  // resultado novo: rola a janela até ele (a configuração fica acima)
  useEffect(() => {
    if (result && result !== shownRef.current && !busy) { shownRef.current = result; resRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }, [result, busy]);
  const comp = comps[tab];

  const apply = (c: SmartComposition, k: number) => {
    const r = result!;
    const meta: PartyAutoMeta = {
      objetivo: r.cfg.goal.goal, tamanho: c.members.length, profundidade: r.cfg.depth, escolha: k, geradoEm: new Date().toISOString(),
      ...(r.cfg.goal.bossId ? { chefe: r.cfg.goal.bossId } : {}), ...(r.cfg.goal.focus ? { foco: r.cfg.goal.focus } : {}),
      ...(r.cfg.goal.alvo ? { alvo: r.cfg.goal.alvo } : {}),
      limites: { ...r.cfg.limits },
    };
    onApply({
      objective: 'dps',
      members: c.members.map((m) => ({ role: m.role, build: { ...m.build, alvo: c.eval.target.id } })),
      ...(c.eval.main >= 0 ? { main: c.eval.main } : {}),
      auto: meta,
    });
  };

  return (
    <div className="party-cfg smart">
      <div className="field">
        Objetivo
        <div className="seg smart-goals" role="radiogroup" aria-label="objetivo da composição automática">
          {GOALS.map((x) => (
            <button key={x.id} role="radio" aria-checked={cfg.goal === x.id} className={cfg.goal === x.id ? 'on' : ''} title={x.desc} onClick={() => setCfg((c) => ({ ...c, goal: x.id }))} disabled={!!busy}>{x.nome}</button>
          ))}
        </div>
        <small className="faint">{goalDef(cfg.goal).desc}{' '}
          <details className="more inline"><summary>Conteúdos fora da lista</summary>
            <ul className="summary">{DISCARDED_GOALS.map((d) => <li key={d.nome}><b>{d.nome}:</b> {d.motivo}</li>)}</ul>
          </details>
        </small>
      </div>

      {isBossGoal(cfg.goal) && (
        <div className="smart-bosses">
          {bossList(cfg.goal).map((b) => {
            const on = (cfg.goal === 'worldBoss' ? cfg.bossWb : cfg.bossGb) === b.id;
            return (
              <button key={b.id} className={`smart-boss ${on ? 'on' : ''}`} aria-pressed={on} disabled={!!busy}
                onClick={() => setCfg((c) => (cfg.goal === 'worldBoss' ? { ...c, bossWb: b.id } : { ...c, bossGb: b.id }))}>
                {b.retrato ? <img src={`${import.meta.env.BASE_URL}assets/bosses/${b.retrato.arquivo}`} alt="" draggable={false} /> : <span className="faint">sem imagem</span>}
                <b>{b.nome}</b>
                <small>Nv {b.stats.level} · {RACE[b.raca.toUpperCase()] ?? b.raca} · {elName(b.elementoMob)}{b.elementoNivel ? ` ${b.elementoNivel}` : ''} · {SIZE[b.tamanho.toUpperCase()] ?? b.tamanho}</small>
                <small className="faint">DEF {b.stats.def} · MDEF {b.stats.mdef} · ATK {compact(b.stats.atk)} · MATK {compact(b.stats.matk)}</small>
              </button>
            );
          })}
        </div>
      )}
      {isBossGoal(cfg.goal) && (() => {
        const b = bossList(cfg.goal).find((x) => x.id === (cfg.goal === 'worldBoss' ? cfg.bossWb : cfg.bossGb)) ?? bossList(cfg.goal)[0];
        const ar = gd().endgame.arena;
        return (
          <details className="more">
            <summary>Mecânicas de {b.nome} (lidas do jogo)</summary>
            <ul className="summary">
              <li>Luta de {ar.duracaoS} s contra o chefe ({b.tipo === 'mundial' ? 'o HP da arena não acaba: conta o dano causado' : 'HP global da guilda, tier e árvore vêm do servidor'}).</li>
              <li>Habilidades: {b.kit.map((k) => `${k.key.replace('WB_', '')} (${elName(k.elemento)}, conjura ${k.conjuracaoMs / 1000} s, recarga ${k.recargaMs / 1000} s)`).join(' · ')}.</li>
              {b.lacaios.length > 0 && <li>Lacaios: {b.lacaios.map((l) => l.nome).join(', ')}.</li>}
              <li>Janela de ruína: ao bater um marco a partir de {ar.janelaRuina.marcoMinimo}, {ar.janelaRuina.duracaoS} s de vulnerabilidade (recarga {ar.janelaRuina.recargaS} s). A Ruína é conjurada com {ar.ruina.restanteS.join(' e ')} s restantes. <i>Não simulado: o RagnaForge usa DPS sustentado × {ar.duracaoS} s.</i></li>
              {b.elementoArena && elName(b.elementoArena) !== elName(b.elementoMob) && <li>Tema da arena: {elName(b.elementoArena)}; o combate usa o elemento do monstro ({elName(b.elementoMob)}).</li>}
            </ul>
          </details>
        );
      })()}

      <div className="grid2 smart-opts">
        {isBossGoal(cfg.goal) && (
          <div className="field">
            Foco
            <div className="seg" role="radiogroup">
              {([['principal', 'DPS Principal'], ['party', 'DPS da Party']] as const).map(([k, l]) => (
                <button key={k} role="radio" aria-checked={cfg.focus === k} className={cfg.focus === k ? 'on' : ''} disabled={!!busy} onClick={() => setCfg((c) => ({ ...c, focus: k }))}>{l}</button>
              ))}
            </div>
          </div>
        )}
        {(cfg.goal === 'dpsPrincipal' || cfg.goal === 'dpsParty') && (
          <label className="field">Alvo
            <select className="input" value={cfg.alvo} disabled={!!busy} onChange={(e) => setCfg((c) => ({ ...c, alvo: e.target.value }))}>
              <option value="">Chefe da faixa de nível</option>
              {gd().targets.targets.filter((t) => t.tipo !== 'boneco').map((t) => <option key={t.id} value={t.id}>{t.nome} · Nv {t.nivel}</option>)}
            </select>
          </label>
        )}
        {cfg.goal === 'torre' && (
          <div className="field">
            Andares
            <small className="faint">O jogo não publica os andares no cliente (quota, chefe e tempo vêm do servidor por andar). A nota usa o chefe e o monstro comum da faixa de nível; padrão do cliente: {gd().endgame.torre.tempoPadraoS} s por andar, Guardião a cada {gd().endgame.torre.guardiaoACada}, Thanatos a cada {gd().endgame.torre.thanatosACada} (corta a cura).</small>
          </div>
        )}
        <div className="field">
          Integrantes
          <div className="seg four" role="radiogroup" aria-label="quantidade de integrantes">
            {[1, 2, 3, 4].map((k) => (
              <button key={k} role="radio" aria-checked={n === k} className={n === k ? 'on' : ''} disabled={!!busy} onClick={() => setCfg((c) => ({ ...c, size: k }))}>{k}</button>
            ))}
          </div>
          {n === 4 && <small className="faint">No jogo, o 4º integrante exige o nó "Legião" da Ascensão. A simulação funciona sem ele.</small>}
        </div>
        <div className="field">
          Profundidade
          <div className="seg" role="radiogroup" aria-label="profundidade da otimização">
            {([['rapido', 'Rápido'], ['completo', 'Completo']] as const).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={cfg.depth === k} className={cfg.depth === k ? 'on' : ''} disabled={!!busy} onClick={() => setCfg((c) => ({ ...c, depth: k }))}
                title={k === 'rapido' ? `Feixe de ${DEPTHS.rapido.beam}, ${DEPTHS.rapido.refineTop} composições otimizadas em conjunto, 1 volta` : `Feixe de ${DEPTHS.completo.beam}, ${DEPTHS.completo.refineTop} composições, ${DEPTHS.completo.rounds} voltas, substituição de classes e volta final no gerador completo`}>{l}</button>
            ))}
          </div>
        </div>
        <label className="field">Nível dos integrantes gerados
          <input className="input" type="number" min={lo} max={hi} placeholder={`${hi}`} value={usingCurrent ? String(current.lv ?? hi) : cfg.lv} disabled={usingCurrent || !!busy} onChange={(e) => setCfg((c) => ({ ...c, lv: e.target.value }))} />
          <small className="faint">{usingCurrent ? 'Com o personagem atual, todos usam o nível dele. ' : ''}Nível {lvShown}: {totalStatPoints('third', true, lvShown)} pontos de atributo e {totalSkillPoints('third')} de habilidade (regras do jogo, faixa {lo}–{hi}).</small>
        </label>
        <div className="field">
          Personagem atual ({classOf(current).nome})
          <div className="seg three" role="radiogroup">
            {([['nao', 'Não usar'], ['manter', 'Manter build'], ['classe', 'Só a classe']] as const).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={cfg.useCurrent === k} className={cfg.useCurrent === k ? 'on' : ''} disabled={!!busy}
                title={k === 'manter' ? 'Entra exatamente como está' : k === 'classe' ? 'Entra com a classe e a build é reotimizada junto com a party' : 'A party é gerada do zero'}
                onClick={() => setCfg((c) => ({ ...c, useCurrent: k }))}>{l}</button>
            ))}
          </div>
          {usingCurrent && !currentEligible && <small className="faint">{classOf(current).nome} não é da última evolução: entra porque você escolheu, mas o gerador só escolhe classes endgame para as outras vagas.</small>}
        </div>
      </div>

      <div className="party-slots smart-slots" style={{ '--cols': n } as React.CSSProperties}>
        {slots.map((s, i) => {
          const isCur = i === 0 && usingCurrent;
          const fromParty = s.keepParty && party?.members[i];
          return (
            <div key={i} className={`party-slot ${isCur || fromParty ? 'locked' : ''}`}>
              <b>Vaga {i + 1}{isCur ? ' · personagem atual' : ''}</b>
              <label className="field">Classe
                <select className="input" value={isCur ? current.chave : fromParty ? party!.members[i].build.chave : s.chave} disabled={isCur || !!fromParty || !!busy} onChange={(e) => setSlot(i, { chave: e.target.value })}>
                  <option value="auto">Automática</option>
                  {isCur && !currentEligible && <option value={current.chave}>{classOf(current).nome}</option>}
                  {fromParty && !isEndgameClass(party!.members[i].build.chave) && <option value={party!.members[i].build.chave}>{classOf(party!.members[i].build).nome}</option>}
                  {eligible.map((c) => <option key={c.chave} value={c.chave} disabled={taken(i).has(c.chave)}>{c.nome}{taken(i).has(c.chave) ? ' (já na party)' : ''}</option>)}
                </select>
              </label>
              <label className="field">Função
                <select className="input" value={s.role} disabled={!!busy} onChange={(e) => setSlot(i, { role: e.target.value as SmartRole | 'auto' })}>
                  {SMART_ROLES.filter((r) => r.key !== 'cura' || cfg.goal === 'torre').map((r) => <option key={r.key} value={r.key}>{r.nome}</option>)}
                </select>
              </label>
              {!isCur && !fromParty && (
                <label className="field">Arquétipo
                  <select className="input" value={s.arq ?? ''} disabled={s.chave === 'auto' || !!busy} onChange={(e) => setSlot(i, { arq: e.target.value })} title={s.chave === 'auto' ? 'Escolha a classe da vaga para pedir um arquétipo' : 'Arquétipo pedido para esta vaga'}>
                    {ARQS.map(([k, l]) => <option key={k} value={k}>{k ? l : 'Automático'}</option>)}
                  </select>
                </label>
              )}
              {!isCur && party?.members[i] && (
                <label className="row smart-keep" title="Mantém o integrante desta posição da party atual exatamente como está">
                  <input type="checkbox" checked={s.keepParty} disabled={!!busy} onChange={(e) => setSlot(i, { keepParty: e.target.checked })} />
                  Travar {classOf(party.members[i].build).nome} da party atual
                </label>
              )}
            </div>
          );
        })}
      </div>

      <details className="more smart-limits">
        <summary>Equipamentos {limits.eqMax === 'mythic' ? 'até míticos' : 'até lendários'} · cartas {({ none: 'sem', epic: 'até épicas', legendary: 'até lendárias', mythic: 'até míticas' } as Record<string, string>)[limits.cardMax]} · gemas {({ none: 'sem', epic: 'até épicas', legendary: 'até lendárias', mythic: 'até míticas' } as Record<string, string>)[limits.gemMax ?? 'none']} · refino +{limits.maxRefine} · despertar ★{limits.maxAwaken}</summary>
        <LimitsFields limits={limits} setLimits={setLimits} disabled={!!busy} />
      </details>

      {busy ? (
        <div className="stack smart-progress" style={{ gap: 6 }} aria-live="polite">
          <div className="spread">
            <span><b className="gold-t">{busy.stage}</b>{busy.detail ? <span className="faint"> · {busy.detail}</span> : null}</span>
            <span className="faint num">{fmt1((performance.now() - t0.current) / 1000)} s</span>
          </div>
          <div className="smart-steps">
            {Object.values(STAGES).map((st) => <span key={st} className={st === busy.stage ? 'on' : ''}>{st}</span>)}
          </div>
          <div className="faint">{busy.evaluations.toLocaleString('pt-BR')} avaliações · {busy.compositions.toLocaleString('pt-BR')} composições completas{busy.best ? <> · melhor até agora: <b>{busy.best.label}</b></> : null}</div>
          <button className="btn" onClick={cancel} disabled={cancelled.current}>{cancelled.current ? 'Cancelando…' : 'Cancelar'}</button>
        </div>
      ) : (
        <div className="row">
          <button className="btn-forge" style={{ flex: 1 }} onClick={run}>Gerar composição</button>
        </div>
      )}
      {error && <p className="notice err">{error}</p>}

      {result && comp && !busy && (
        <div className="party-res" ref={resRef}>
          {result.interrupted && <p className="notice warn" style={{ margin: 0 }}>Busca interrompida: esta é a melhor composição encontrada até o cancelamento (pode não ter passado por todas as etapas).</p>}
          <div className="seg smart-tabs" role="tablist" style={{ '--n': comps.length } as React.CSSProperties}>
            {comps.map((c, k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {k === 0 ? 'Melhor composição encontrada' : `Alternativa ${k}`}
                <small>{c.members.map((m) => className(m.build)).join(' · ')}</small>
              </button>
            ))}
          </div>
          <CompositionView key={tab} comp={comp} k={tab} result={result} party={party} icons={icons} onApply={() => apply(comp, tab)} />
          <details className="more">
            <summary>Como a busca foi feita</summary>
            <ul className="summary">
              <li>{result.stats.eligible} classes elegíveis (última evolução) de {result.stats.totalClasses} cadastradas; {result.stats.candidates} builds candidatas ({result.stats.generations} gerações, {result.stats.cacheHits} reaproveitadas do cache).</li>
              <li>{result.stats.evaluations.toLocaleString('pt-BR')} avaliações do motor e {result.stats.compositions.toLocaleString('pt-BR')} composições completas testadas em {fmt1(result.stats.seconds)} s ({result.cfg.depth === 'completo' ? 'Completo' : 'Rápido'}).</li>
              {result.notes.map((x) => <li key={x}>{x}</li>)}
              <li>"Melhor composição encontrada" é o melhor resultado desta busca, não uma garantia de ótimo absoluto.</li>
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}

function CompositionView({ comp, k, result, party, icons, onApply }: { comp: SmartComposition; k: number; result: SmartResult; party: PartySet | null; icons: React.ContextType<typeof IconCtx>; onApply: () => void }) {
  const goal = result.cfg.goal;
  const [off, setOff] = useState<Set<number>>(new Set());
  const [detail, setDetail] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [cmp, setCmp] = useState(false);
  const builds = comp.members.map((m) => m.build);
  const roles = comp.members.map((m) => m.role);
  const gcfg: GoalCfg = { ...goal, main: comp.eval.main >= 0 ? comp.eval.main : undefined };
  const ev = useMemo(() => (off.size ? evalGoal(builds, gcfg, { roles, providersOff: off }) : comp.eval), [off, comp]); // eslint-disable-line react-hooks/exhaustive-deps
  const contrib = comp.contrib ?? contributions(builds, gcfg, roles);
  const focusMain = ev.main >= 0;
  const base = comp.eval;
  const delta = (a: number, b: number) => (b > 0 ? a / b - 1 : 0);
  const comparison = useMemo(() => (cmp && party ? compareWithCurrent(party.members.map((m) => m.build), party.members.map((m) => m.role), comp, { ...goal }) : null), [cmp, party, comp]); // eslint-disable-line react-hooks/exhaustive-deps
  const supportGain = contrib.noBuffs > 0 ? contrib.full / contrib.noBuffs - 1 : 0;
  return (
    <div className="stack">
      {comp.eval.agiShort.length > 0 && <p className="notice err" style={{ margin: 0 }}>Composição <b>inválida</b> pela regra de AGI do RagnaForge: {comp.eval.agiShort.map((x) => `${className(comp.members[x.i].build)} (AGI válida ${Math.round(x.agi)}/${TOWER_MIN_AGI}${comp.members[x.i].kept ? ', mantido como está' : ''})`).join(', ')}. O gerador não altera integrantes mantidos: troque a build ou deixe a vaga livre.</p>}
      {!comp.refined && <p className="faint" style={{ margin: 0 }}>Composição do feixe, sem a otimização conjunta das builds (as builds são as candidatas de cada classe).</p>}
      <div className="hl-grid smart-hl">
        <div className="hl focus" title={ev.primaryKind === 'nota' ? 'Heurística do RagnaForge: 0,4·log(DPS no chefe) + 0,4·log(DPS em área) + 0,2·log(sobrevivência), com penalidade de AGI' : ev.primaryKind === 'dano60' ? 'DPS sustentado do motor × duração da luta (estimativa)' : 'DPS do motor com os buffs da party'}>
          <span>{primaryLabel(goal.goal, focusMain)}{ev.primaryKind !== 'dps' && <span className="est">{ev.primaryKind === 'nota' ? 'heur.' : 'est.'}</span>}</span>
          <b className="num">{ev.primaryKind === 'nota' ? fmt1(ev.primary) : compact(ev.primary)}</b>
          {off.size > 0 && <small className="faint num">{fmt1(delta(ev.primary, base.primary) * 100)}% sem os buffs desligados</small>}
        </div>
        {focusMain && ev.primaryKind !== 'dps' && <div className="hl"><span>DPS do principal</span><b className="num">{compact(ev.mainDps)}</b></div>}
        <div className="hl"><span>DPS da party</span><b className="num">{compact(ev.teamDps)}</b></div>
        <div className="hl" title="Métrica de dano do objetivo com a party inteira ÷ cada um só com os próprios buffs"><span>Ganho dos buffs da party</span><b className="num">{supportGain > 0 ? `+${fmt1(supportGain * 100)}%` : '-'}</b></div>
        {goal.goal === 'torre' && <div className="hl"><span>DPS em área (grupo de {gd().game.combatCaps.TARGET_CAPS.AOE ?? 7})</span><b className="num">{compact(ev.teamPack)}</b></div>}
        <div className="hl"><span>Cura/s<span className="est">est.</span></span><b className="num">{compact(ev.teamHeal)}</b></div>
        <div className="hl"><span>Sobrevivência<span className="est">est.</span></span><b className="num">{compact(ev.survival)}</b></div>
      </div>
      <div className="party-members" style={{ '--cols': comp.members.length } as React.CSSProperties}>
        {comp.members.map((m, i) => {
          const e = ev.members[i];
          const hero = evaluate(m.build).hero;
          const gain = e.dpsSolo > 0 ? e.dpsTeam / e.dpsSolo - 1 : 0;
          const debuffs = equipped(hero, 'support').filter((id) => gd().skillById[id]?.inimigo_def_red_per_lv);
          return (
            <div key={i} className={`party-card ${detail === i ? 'on' : ''}`}>
              <div className="party-sprite">{icons.sprites ? <Character sprites={spriteSet(hero, m.build.look ?? DEFAULT_LOOK)} size={120} scale={1.5} /> : null}</div>
              <b className="gold-t">{hero.job}</b>
              <div className="faint">{ROLE_NAME[m.role]}{i === ev.main ? ' · ★ principal' : ''}{m.kept ? ' · mantido' : ''}</div>
              <div className="kv-mini">
                <span>DPS sem buffs</span><b className="num">{compact(e.dpsSolo)}</b>
                <span>DPS com buffs</span><b className="num">{compact(e.dpsTeam)}</b>
                <span>ganho com os buffs</span><b className={`num ${gain > 0.0005 ? 'up' : 'same'}`}>{gain > 0.0005 ? `+${fmt1(gain * 100)}%` : '-'}</b>
                <span title="Regra do RagnaForge: AGI base + AGI dos equipamentos até +15 (sem cartas, gemas, despertar, passivas e buffs)">AGI válida</span><b className={`num ${ev.agiShort.some((x) => x.i === i) ? 'bad-t' : ''}`} title={`Base ${e.agiBase} + equipamentos até +15 ${e.agiEquip} = ${e.agi} (mín. ${TOWER_MIN_AGI}) · AGI total da ficha ${Math.round(e.agiTotal)} · velocidade ${fmt1(e.speed)}`}>{Math.round(e.agi)}/{TOWER_MIN_AGI}</b>
                <span>AGI total · velocidade</span><b className="num">{Math.round(e.agiTotal)} · {fmt1(e.speed)}</b>
                <span>Potência de buff</span><b className="num">{mult(e.potency)}</b>
                <span>Vida efetiva</span><b className="num">{compact(e.ehp)}</b>
                {e.heal > 0 && <><span>Cura/s <span className="est">est.</span></span><b className="num">{compact(e.heal)}</b></>}
              </div>
              {e.gives.length > 0 && <div className="faint smart-buffs" title="buffs de grupo deste herói">Buffs: {e.gives.map((x) => x.name).join(', ')}</div>}
              {debuffs.length > 0 && <div className="faint smart-buffs" title="no motor do jogo, o debuff no alvo vale só para o próprio herói">Debuff (pessoal): {debuffs.map((id) => gd().skillById[id]?.name).join(', ')}</div>}
              <small className="smart-reason">{m.reason}</small>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="btn sm" onClick={() => setDetail(detail === i ? null : i)}>{detail === i ? 'Fechar build' : 'Ver build'}</button>
                <label className="row smart-toggle" title="Desliga os buffs deste integrante para ver a diferença (o dano próprio continua)">
                  <input type="checkbox" checked={!off.has(i)} onChange={(x) => setOff((s) => { const nx = new Set(s); if (x.target.checked) nx.delete(i); else nx.add(i); return nx; })} /> buffs
                </label>
              </div>
            </div>
          );
        })}
      </div>
      {detail != null && comp.members[detail] && <MemberDetail b={comp.members[detail].build} />}
      <div className="grid2">
        <div>
          <div className="sub-title">Pontos fortes</div>
          <ul className="summary">{comp.strengths.map((s) => <li key={s}>{s}</li>)}{!comp.strengths.length && <li className="faint">—</li>}</ul>
        </div>
        <div>
          <div className="sub-title">Limitações</div>
          <ul className="summary">{comp.limits.map((s) => <li key={s}>{s}</li>)}{!comp.limits.length && <li className="faint">—</li>}</ul>
        </div>
      </div>
      <details className="more">
        <summary>Contribuição de cada integrante</summary>
        <table className="kv smart-contrib">
          <thead>
            <tr><th>Integrante</th><th>DPS próprio</th><th>Contribuição marginal dos buffs</th><th>Dano a mais nos aliados</th>{goal.goal === 'torre' ? <th>Benefício em cada DPS</th> : <th>Maior benefício</th>}<th>Cura/s <span className="est">est.</span></th></tr>
          </thead>
          <tbody>
            {contrib.members.map((c) => {
              const dpsTargets = c.perAlly.filter((x) => (goal.goal === 'torre' ? comp.members[x.j].role === 'dps' : true)).sort((a, b) => b.gain - a.gain);
              return (
                <tr key={c.i}>
                  <th>{className(comp.members[c.i].build)} <span className="faint">({ROLE_NAME[comp.members[c.i].role]})</span></th>
                  <td className="num">{compact(c.ownDps)}</td>
                  <td className="num">{c.marginal > 0 ? `+${compact(c.marginal)} (${fmt1(delta(contrib.full, c.withoutBuffs) * 100)}%)` : '-'}</td>
                  <td className="num">{c.allyGain > 0 ? `+${compact(c.allyGain)}` : '-'}</td>
                  <td>{(goal.goal === 'torre' ? dpsTargets : dpsTargets.slice(0, 1)).filter((x) => x.gain > 0).map((x) => `${className(comp.members[x.j].build)} +${fmt1(x.pct * 100)}%`).join(' · ') || '-'}</td>
                  <td className="num">{c.heal > 0 ? compact(c.heal) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="faint" style={{ margin: '6px 0 0' }}>
          Métrica: {contrib.full === ev.mainDps && focusMain ? 'DPS do principal' : 'DPS da party'} no alvo. Contribuição conjunta dos buffs: <b>{compact(contrib.joint)}</b> · soma das marginais: {compact(contrib.sumMarginal)} · interação: {contrib.interaction >= 0 ? '+' : ''}{compact(contrib.interaction)}.
          As marginais não se somam: buffs que se multiplicam, tetos e efeitos que se cobrem fazem a conjunta diferir da soma.
        </p>
      </details>

      {comparison && (
        <div className="cmp-panel">
          <div className="spread"><b>Party atual × {k === 0 ? 'melhor composição' : `alternativa ${k}`}</b><button className="btn sm ghost" onClick={() => setCmp(false)}>Manter a atual e fechar</button></div>
          {comparison.conditions.length > 0 && <p className="notice warn" style={{ margin: 0 }}>Condições diferentes: {comparison.conditions.join(' ')}</p>}
          <table className="kv">
            <thead><tr><th></th><th>Atual</th><th>Recomendada</th><th>Diferença</th></tr></thead>
            <tbody>
              {comparison.rows.map((r) => (
                <tr key={r.label}><th>{r.label}</th><td className="num">{compact(r.atual)}</td><td className="num">{compact(r.nova)}</td>
                  <td className={`num ${r.nova > r.atual ? 'up' : r.nova < r.atual ? 'down' : 'same'}`}>{r.atual > 0 ? `${r.nova >= r.atual ? '+' : ''}${fmt1(delta(r.nova, r.atual) * 100)}%` : r.nova > 0 ? `+${compact(r.nova)}` : '-'}</td></tr>
              ))}
            </tbody>
          </table>
          <ul className="summary">
            <li>Classes: {comparison.classes.sai.length || comparison.classes.entra.length ? <>sai {comparison.classes.sai.join(', ') || '—'}; entra {comparison.classes.entra.join(', ') || '—'}</> : 'as mesmas'}.</li>
            <li>Funções: atual {comparison.roles.atual.map((r) => ROLE_NAME[r] ?? r).join(', ')}; recomendada {comparison.roles.nova.map((r) => ROLE_NAME[r] ?? r).join(', ')}.</li>
            <li>Buffs de grupo: {comparison.buffs.entra.length ? `entram ${comparison.buffs.entra.join(', ')}` : 'nenhum novo'}{comparison.buffs.sai.length ? `; saem ${comparison.buffs.sai.join(', ')}` : ''}.</li>
            <li>Habilidades (Core e Support): {comparison.skills.entra.length ? `entram ${comparison.skills.entra.join(', ')}` : 'nenhuma nova'}{comparison.skills.sai.length ? `; saem ${comparison.skills.sai.join(', ')}` : ''}.</li>
            <li>Motivos das substituições: {comp.members.filter((m) => comparison.classes.entra.includes(className(m.build))).map((m) => `${className(m.build)} — ${m.reason}`).join(' ') || 'sem troca de classe; mudam as builds.'}</li>
          </ul>
        </div>
      )}

      {confirm ? (
        <div className="notice warn">
          {party ? `Substituir a party atual (${party.members.map((m) => className(m.build)).join(', ')}) por esta composição?` : 'Levar esta composição para o simulador de party?'} Ctrl+Z na janela da party desfaz.
          <div className="row" style={{ marginTop: 4 }}>
            <button className="btn sm" onClick={() => { setConfirm(false); onApply(); }}>Aplicar</button>
            <button className="btn sm ghost" onClick={() => setConfirm(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button className="btn-forge" style={{ flex: 1 }} onClick={() => setConfirm(true)}>Aplicar ao simulador de party</button>
          <button className="btn" disabled={!party} onClick={() => setCmp((x) => !x)} title={party ? 'Compara com a party atual nas mesmas condições (mesmo objetivo e alvo)' : 'Não há party atual para comparar'}>Comparar com a party atual</button>
        </div>
      )}
    </div>
  );
}

/** Raridades, refino e despertar (os mesmos controles do modo manual). */
export function LimitsFields({ limits, setLimits, disabled }: { limits: PartyLimits; setLimits: (fn: (x: PartyLimits) => PartyLimits) => void; disabled?: boolean }) {
  const gemNames: Record<string, string> = { epic: 'Épicas', legendary: 'Lendárias', mythic: 'Míticas', rare: 'Raras' };
  return (
    <div className="grid2">
      <div className="field">
        Equipamentos (raridade máxima)
        <div className="seg" role="radiogroup">
          {([['legendary', 'Até lendários'], ['mythic', 'Até míticos']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={limits.eqMax === k} disabled={disabled} className={limits.eqMax === k ? 'on' : ''} onClick={() => setLimits((x) => ({ ...x, eqMax: k }))}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field">
        Cartas (raridade máxima)
        <div className="seg four" role="radiogroup">
          {([['none', 'Sem'], ['epic', 'Épicas'], ['legendary', 'Lendárias'], ['mythic', 'Míticas']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={limits.cardMax === k} disabled={disabled} className={limits.cardMax === k ? 'on' : ''} onClick={() => setLimits((x) => ({ ...x, cardMax: k }))}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field">
        Gemas (raridade máxima)
        <div className="seg four" role="radiogroup" aria-label="raridade máxima das gemas da party">
          {(['none', 'epic', 'legendary', 'mythic'] as const).map((k) => (
            <button key={k} role="radio" aria-checked={(limits.gemMax ?? 'none') === k} disabled={disabled} className={(limits.gemMax ?? 'none') === k ? 'on' : ''} onClick={() => setLimits((x) => ({ ...x, gemMax: k }))}>{k === 'none' ? 'Sem' : gemNames[k]}</button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <label className="field">Refino máximo
          <select className="input" value={limits.maxRefine} disabled={disabled} onChange={(e) => setLimits((x) => ({ ...x, maxRefine: +e.target.value }))}>
            {Array.from({ length: gd().game.refine.max + 1 }, (_, k) => <option key={k} value={k}>+{k}</option>)}
          </select>
        </label>
        <label className="field">Despertar máximo
          <select className="input" value={limits.maxAwaken} disabled={disabled} onChange={(e) => setLimits((x) => ({ ...x, maxAwaken: +e.target.value }))}>
            {Array.from({ length: gd().game.awaken.max + 1 }, (_, k) => <option key={k} value={k}>★{k}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

void Fragment;
