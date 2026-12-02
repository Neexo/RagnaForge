import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { gd } from '../engine/data';
import {
  canEquip, equipped, isTwoHanded, pruneSkillLevels, skillTree, slotCounts, STAT_KEYS, statCap, statCost, statSteps,
  skillLevelCost, canLearn, type SkillNode,
} from '../engine/rules';
import { skillPreview, DUMMY_MOB } from '../engine/calculator';
import { DEFAULT_LOOK, spriteSet } from '../engine/sprites';
import type { BuildState, Evaluation } from '../engine/build';
import type { GenLocks } from '../engine/optimizer';
import { Character } from './Character';
import { SlotEditor } from './SlotEditor';
import { SkillPicker } from './SkillPicker';
import { UpgradeModal } from './UpgradeModal';
import { DiagnoseModal } from './DiagnoseModal';
import { CoreOrderModal } from './CoreOrderModal';
import type { CompareCtx } from '../engine/compare';
import { IconCtx, ItemIcon, ItemTip, LockBtn, Modal, SkillIcon, SkillTip, Tip, UiIcon } from './common';
import { compact, fmt, fmt1, mult, PHASE_LABEL, SLOT_LABEL, STAT_HELP, STAT_LABEL, RARITY } from '../utils/format';
import type { EquipSlot, LoadoutKind, StatKey } from '../types/game';

const LEFT: EquipSlot[] = ['headTop', 'headMid', 'headLow', 'garment', 'acc1'];
const RIGHT: EquipSlot[] = ['rightHand', 'leftHand', 'armor', 'shoes', 'acc2'];
const LO_KEY: Record<LoadoutKind, 'cores' | 'supports' | 'passives'> = { core: 'cores', support: 'supports', passive: 'passives' };
const KIND_SLOT: Record<LoadoutKind, 'CORE' | 'ENGINE' | 'SPICE'> = { core: 'CORE', support: 'ENGINE', passive: 'SPICE' };
/** Ícones de UI do jogo usados para representar os arquétipos (o jogo não tem ícones próprios para eles). */
export const ARQ_ICON: Record<string, string> = { INVOCADOR: 'grupo', LETALIDADE: 'caveira', COMBO: 'explosao', ELEMENTAL: 'fogo', GUARDIAO: 'escudo', REGENCIA: 'coroa' };

type Locks = Required<GenLocks>;
interface Props {
  b: BuildState;
  ev: Evaluation;
  set: (fn: (b: BuildState) => BuildState) => void;
  locks: Locks;
  setLocks: (fn: (l: Locks) => Locks) => void;
  cmp: CompareCtx;
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function CharacterPanel({ b, ev, set, locks, setLocks, cmp }: Props) {
  const hero = ev.hero;
  const icons = useContext(IconCtx);
  const dir = 0; // de frente
  // o sprite acompanha o tamanho do palco (que cresce/encolhe com a janela)
  const stageRef = useRef<HTMLDivElement>(null);
  const [charSize, setCharSize] = useState(240);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setCharSize(Math.max(140, Math.min(560, Math.round(Math.min(width * 0.9, height - 70)))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [slotOpen, setSlotOpen] = useState<EquipSlot | null>(null);
  const [skillOpen, setSkillOpen] = useState<{ kind: LoadoutKind; i: number } | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  const [tool, setTool] = useState<null | 'upgrades' | 'diagnose' | 'order'>(null);
  const look = b.look ?? DEFAULT_LOOK;
  const sprites = useMemo(() => spriteSet(hero, look), [hero, look]);
  const counts = slotCounts(hero);
  const eq = { core: equipped(hero, 'core'), support: equipped(hero, 'support'), passive: equipped(hero, 'passive') };
  const { budget } = ev;
  const valid = ev.arch.filter((a) => a.ok);
  const lockedArq = b.arq ? valid.find((a) => a.key === b.arq) : undefined;
  const win = lockedArq ?? valid.reduce<(typeof valid)[number] | undefined>((r, a) => (!r || a.valor > r.valor ? a : r), undefined);
  const sp = gd().sprites;

  const changeStat = (k: StatKey, delta: number) =>
    set((x) => {
      const s = { ...budget.stats };
      if (delta < 0) s[k] = Math.max(budget.base[k], s[k] + delta);
      else {
        const { steps } = statSteps(s[k], budget.free, delta);
        if (!steps) return x;
        s[k] += steps;
      }
      return { ...x, stats: s };
    });

  const slotBtn = (slot: EquipSlot, side: 'left' | 'right') => {
    const p = b.eq[slot];
    const it = p ? gd().items.equip[p.aegis] : undefined;
    const v = p ? canEquip(hero, p.aegis) : { ok: true };
    const twoHand = slot === 'leftHand' && b.eq.rightHand && isTwoHanded(b.eq.rightHand.aegis);
    const locked = locks.slots.includes(slot);
    const btn = (
      <button className={`slot ${v.ok ? '' : 'bad'} ${locked ? 'locked' : ''}`} onClick={() => setSlotOpen(slot)} aria-label={`${SLOT_LABEL[slot]}: ${it?.name ?? 'vazio'}`}>
        <ItemIcon aegis={p?.aegis} refine={p?.refino} awaken={p?.estrelas} cards={p?.cards.length} gems={p?.gemas} />
        <span style={{ minWidth: 0 }}>
          <span className="s-lab">{SLOT_LABEL[slot]}{it ? ` · ${RARITY[it.rarity] ?? it.rarity}` : ''}</span>
          <span className={`s-name ${it ? `rtext r-${it.rarity}` : 'muted'}`}>{it ? it.name : twoHand ? 'duas mãos' : 'vazio'}</span>
          {p && p.cards.length > 0 && <span className="s-cards">{p.cards.map((c) => gd().items.cards[c]?.name.replace(/^Carta (d[aoe]s? )?/, '') ?? c).join(', ')}</span>}
          {!v.ok && <span className="s-cards bad-t">{v.reason}</span>}
        </span>
        {p && <LockBtn on={locked} onToggle={() => setLocks((l) => ({ ...l, slots: toggle(l.slots, slot) }))} label={SLOT_LABEL[slot]} />}
      </button>
    );
    return (
      <span key={slot} style={{ display: 'contents' }} data-side={side}>
        {p ? <Tip content={() => <ItemTip aegis={p.aegis} hero={hero} refine={p.refino} awaken={p.estrelas} cards={p.cards} gems={p.gemas} />}>{btn}</Tip> : btn}
      </span>
    );
  };

  const skillSlot = (kind: LoadoutKind, i: number) => {
    const id = eq[kind][i];
    const lv = id ? (b.skillLv[id] ?? 0) : 0;
    const locked = !!id && locks.skills.includes(id);
    const pre = id && kind === 'core' ? ev.perSkill.find((p) => p.id === id)?.preview : null;
    const body = (
      <button className={`skslot ${id ? '' : 'empty'} ${kind === 'core' && i === 0 ? 'anchor' : ''} ${locked ? 'locked' : ''}`} onClick={() => setSkillOpen({ kind, i })}
        aria-label={`${kind} ${i + 1}: ${id ? gd().skillById[id]?.name : 'vazio'}`}>
        {id ? <SkillIcon id={id} cls="sk-ico" /> : <div className="sk-ico">+</div>}
        <span className="nm">{id ? gd().skillById[id]?.name : 'vazio'}</span>
        {kind === 'core' && <span className="pct">{ev.rotation[i] ?? ['100%', '70%', '40%'][i]}</span>}
        {id && <span className="lv">Nv {lv}{pre ? ` · ${compact(pre.porSegundo)}/s` : ''}</span>}
        {id && <LockBtn on={locked} onToggle={() => setLocks((l) => ({ ...l, skills: toggle(l.skills, id) }))} label={gd().skillById[id]?.name ?? id} />}
      </button>
    );
    return id ? (
      <Tip key={kind + i} content={() => <SkillTip id={id} lv={lv} extra={pre ? <div className="t-sec">Contra {ev.target.mob.name}: {compact(pre.perCast)} por golpe · {compact(pre.porSegundo)}/s</div> : null} />}>{body}</Tip>
    ) : (
      <span key={kind + i} style={{ display: 'contents' }}>{body}</span>
    );
  };

  return (
    <div className="frame">
      <h2 className="frame-title"><UiIcon name="espadas-cruzadas" /> Personagem e build</h2>
      <div className="frame-body stack center-body">
      <div className="charwin">
        <div className="slotcol">{LEFT.map((s) => slotBtn(s, 'left'))}</div>
        <div className="stage" ref={stageRef}>
          <div className="stage-job">
            {hero.job}
            <small>{PHASE_LABEL[ev.phase]} · Nv {hero.baseLevel} · Classe {hero.jobLevel}</small>
          </div>
          {icons.sprites ? (
            <Character sprites={sprites} dir={dir} size={charSize} scale={charSize / 120} />
          ) : (
            <div className="char-missing" style={{ width: 220, height: 220 }}>
              Sprites não baixados.<br /><small>npm run extract -- --sprites</small>
            </div>
          )}
          <div className="stage-ctl">
            <div className="row">
              <button className="btn sm" title="qual refino ou despertar rende mais primeiro" onClick={() => setTool('upgrades')} disabled={!Object.keys(b.eq).some((k) => b.eq[k as EquipSlot])}><UiIcon name="martelo" /> Aprimoramentos</button>
              <button className="btn sm" title="problemas, desperdícios e oportunidades desta build" onClick={() => setTool('diagnose')}><UiIcon name="lupa" /> Analisar build</button>
              <button className="btn sm" title="estilo de cabelo" onClick={() => set((x) => ({ ...x, look: { ...look, hair: (look.hair % sp.hairMax) + 1, hairColor: look.hair % sp.hairMax + 1 <= 6 ? look.hairColor : 0 } }))}>
                Cabelo {look.hair}
              </button>
            </div>
          </div>
        </div>
        <div className="slotcol right">{RIGHT.map((s) => slotBtn(s, 'right'))}</div>
      </div>

      <div>
        <div className="sub-title">
          Atributos
          <small className={budget.free < 0 ? 'bad-t' : ''}>
            {budget.free >= 0 ? `${fmt(budget.free)} pontos livres de ${fmt(budget.total)}` : `${fmt(-budget.free)} pontos além do que o herói tem`}
            {budget.spent > 0 && <button className="btn sm ghost" style={{ marginLeft: 6 }} onClick={() => set((x) => ({ ...x, stats: null }))}>zerar</button>}
          </small>
        </div>
        <div className="statbar">
          {STAT_KEYS.map((k) => {
            const v = budget.stats[k];
            const canUp = statSteps(v, budget.free, 1).steps > 0;
            const atBase = v <= budget.base[k];
            const locked = locks.stats.includes(k);
            return (
              <div key={k} className={`stat ${locked ? 'locked' : ''}`} title={`${STAT_HELP[k]} · próximo ponto: ${v < statCap() ? statCost(v) : '-'}`}>
                <LockBtn on={locked} onToggle={() => setLocks((l) => ({ ...l, stats: toggle(l.stats, k) }))} label={STAT_LABEL[k]} />
                <b>{STAT_LABEL[k]}</b>
                <span className="v num">{v}</span>
                <div className="ctl">
                  <button className="btn" onClick={() => changeStat(k, -10)} disabled={atBase} aria-label={`${STAT_LABEL[k]} −10`}>«</button>
                  <button className="btn" onClick={() => changeStat(k, -1)} disabled={atBase} aria-label={`${STAT_LABEL[k]} −1`}>−</button>
                  <button className="btn" onClick={() => changeStat(k, 1)} disabled={!canUp} aria-label={`${STAT_LABEL[k]} +1`}>+</button>
                  <button className="btn" onClick={() => changeStat(k, 10)} disabled={!canUp} aria-label={`${STAT_LABEL[k]} +10`}>»</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="arqbar">
        {win ? <UiIcon name={ARQ_ICON[win.key]} /> : <UiIcon name="interrogacao" />}
        <div style={{ flex: 1, minWidth: 160 }}>
          <div className="faint">Arquétipo {lockedArq ? '(travado)' : '(automático: vale o maior)'}</div>
          <span className="name">{win ? win.nome : 'Nenhum ativo'}</span>
          {win && <span className="faint"> · {win.attr} {Math.round(win.attrVal)} · peças {Math.round(win.gearFrac * 100)}% do canal · maestria {fmt1(win.valor * 100)}%</span>}
        </div>
        <span className="mult num">{win ? mult(win.mult) : '×1,00'}</span>
        {win && (
          <LockBtn on={locks.archetype && b.arq === win.key} label="arquétipo"
            onToggle={() => {
              const on = !(locks.archetype && b.arq === win.key);
              setLocks((l) => ({ ...l, archetype: on }));
              set((x) => ({ ...x, arq: on ? win.key : null }));
            }} />
        )}
      </div>

      <div>
        <div className="sub-title">
          Habilidades equipadas
          <small>
            <button className="btn sm" onClick={() => setTool('order')} disabled={eq.core.length < 2} title="comparar as ordens das Core (100/70/40%)">Ordem das Core</button>
            <button className="btn sm" onClick={() => setTreeOpen(true)}><UiIcon name="livro" /> Árvore de habilidades</button>
          </small>
        </div>
        <div className="skillbar">
          {(['core', 'support', 'passive'] as LoadoutKind[]).map((k) => (
            <div key={k} className="skgroup">
              <h4><span>{k === 'core' ? 'Core' : k === 'support' ? 'Support' : 'Passivas'}</span><span className="num">{eq[k].length}/{counts[k]}</span></h4>
              <div className="slots">
                {counts[k] === 0 ? <span className="faint">sem slot nesta fase</span> : Array.from({ length: counts[k] }, (_, i) => skillSlot(k, i))}
              </div>
            </div>
          ))}
        </div>
        <p className="faint" style={{ margin: '6px 0 0' }}>A Core 1 é a âncora (decide físico/mágico). A ordem vale 100% / 70% / 40% da força de cada skill. Não é multiplicador de dano direto.</p>
      </div>

      {slotOpen && <SlotEditor slot={slotOpen} b={b} ev={ev} set={set} locks={locks} setLocks={setLocks} cmp={cmp} onClose={() => setSlotOpen(null)} />}
      {skillOpen && <SkillPicker kind={skillOpen.kind} index={skillOpen.i} b={b} ev={ev} set={set} cmp={cmp} onClose={() => setSkillOpen(null)} />}
      {tool === 'upgrades' && <UpgradeModal b={b} cmp={cmp} onApply={(nb) => set(() => nb)} onClose={() => setTool(null)} />}
      {tool === 'diagnose' && <DiagnoseModal b={b} cmp={cmp} locks={locks} onApply={(nb) => set(() => nb)} onClose={() => setTool(null)} />}
      {tool === 'order' && <CoreOrderModal b={b} cmp={cmp} onApply={(nb) => set(() => nb)} onClose={() => setTool(null)} />}
      {treeOpen && (
        <Modal title={`Árvore de habilidades: ${hero.job}`} onClose={() => setTreeOpen(false)} wide>
          <SkillTree b={b} ev={ev} set={set} />
        </Modal>
      )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Árvore de habilidades completa
// ---------------------------------------------------------------------------
function SkillTree({ b, ev, set }: { b: BuildState; ev: Evaluation; set: Props['set'] }) {
  const hero = ev.hero;
  const tree = useMemo(() => skillTree(hero), [hero]);
  const counts = slotCounts(hero);
  const eq = { core: equipped(hero, 'core'), support: equipped(hero, 'support'), passive: equipped(hero, 'passive') };
  const spent = Object.entries(b.skillLv).reduce((s, [id, lv]) => s + skillLevelTotal(id, lv), 0);
  const setLv = (id: string, lv: number) =>
    set((x) => {
      const levels = { ...x.skillLv, [id]: lv };
      if (lv >= (x.skillLv[id] ?? 0)) return { ...x, skillLv: levels };
      return { ...x, skillLv: pruneSkillLevels(hero, levels, x.ramo).levels };
    });
  const raise = (n: SkillNode, to: number) =>
    set((x) => {
      const levels = { ...x.skillLv };
      const tmap = new Map(tree.map((t) => [t.id, t]));
      const visit = (id: string, lv: number, d: number) => {
        const node = tmap.get(id);
        if (!node || d > 12) return;
        for (const [r, rl] of node.requires) visit(r, rl, d + 1);
        levels[id] = Math.max(levels[id] ?? 0, Math.min(node.maxLv, lv));
      };
      visit(n.id, to, 0);
      return { ...x, skillLv: levels };
    });
  const equipToggle = (kind: LoadoutKind, id: string) =>
    set((x) => {
      const cur = eq[kind];
      const next = cur.includes(id) ? cur.filter((v) => v !== id) : cur.length < counts[kind] ? [...cur, id] : cur;
      return { ...x, lo: { ...x.lo, [LO_KEY[kind]]: next } };
    });
  return (
    <>
      <p className="faint" style={{ margin: 0 }}>
        Esta build gasta <b>{fmt(spent)}</b> pontos de habilidade; o herói tem <b>{fmt(ev.skillPointsInGame)}</b> no jogo
        {spent > ev.skillPointsInGame ? <b className="bad-t">, passa {fmt(spent - ev.skillPointsInGame)}</b> : null}. “+” aprende os pré-requisitos que faltarem.
      </p>
      {(['core', 'support', 'passive'] as LoadoutKind[]).map((kind) => {
        const nodes = tree.filter((t) => t.slot === KIND_SLOT[kind]);
        if (!nodes.length) return null;
        return (
          <div key={kind}>
            <div className="sub-title">{kind === 'core' ? 'Core' : kind === 'support' ? 'Support' : 'Passivas'} <small>{nodes.length} na árvore · {counts[kind]} no combate</small></div>
            <div className="sk-grid">
              {nodes.map((n) => {
                const lv = b.skillLv[n.id] ?? 0;
                const on = eq[kind].includes(n.id);
                const can = canLearn({ ...hero, loadout: { ...hero.loadout, levels: b.skillLv } }, n.id);
                const preview = () => {
                  if (n.slot !== 'CORE' || lv <= 0) return null;
                  const pv = skillPreview(hero, n.id, DUMMY_MOB, false);
                  return pv ? <div className="t-sec">{compact(pv.perCast)} por golpe · {compact(pv.porSegundo)}/s<div className="faint">alvo neutro sem defesa, para comparar skills</div></div> : null;
                };
                return (
                  <Tip key={n.id} content={() => <SkillTip id={n.id} lv={lv} extra={preview()} />}>
                    <div className={`sk ${lv > 0 ? 'has' : ''} ${on ? 'eq' : ''}`}>
                      <SkillIcon id={n.id} />
                      <div>
                        <div className="sk-name">{n.name}</div>
                        <div className="sk-meta">{n.tier === 3 ? '3ª classe' : n.tier === 'T' ? 'transclasse' : n.tier === 2 ? '2ª classe' : '1ª classe'}</div>
                        <div className="sk-ctl">
                          <button className="btn icon" disabled={lv <= 0} onClick={() => setLv(n.id, lv - 1)} aria-label="baixar nível">−</button>
                          <span className="lv num">{lv}/{n.maxLv}</span>
                          <button className="btn icon" disabled={lv >= n.maxLv} title={can.ok ? `custa ${skillLevelCost(n.id, lv)} ponto(s)` : can.reason} onClick={() => raise(n, lv + 1)} aria-label="subir nível">+</button>
                          <button className="btn sm" disabled={lv >= n.maxLv} onClick={() => raise(n, n.maxLv)}>máx</button>
                          {lv > 0 && counts[kind] > 0 && (
                            <button className={`btn sm ${on ? 'on' : ''}`} disabled={!on && eq[kind].length >= counts[kind]} onClick={() => equipToggle(kind, n.id)}>
                              {on ? '✓ equipada' : 'equipar'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </Tip>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="row">
        <button className="btn sm" onClick={() => set((x) => ({ ...x, skillLv: {}, lo: {} }))}>zerar habilidades</button>
      </div>
    </>
  );
}
function skillLevelTotal(id: string, lv: number) {
  let t = 0;
  for (let n = 0; n < lv; n++) t += skillLevelCost(id, n);
  return t;
}
