// Gemas na interface: ícone original, tooltip, edição das casas de uma peça (raridade, linhas,
// valores, cadeados) e comparação/alternativas pelo motor (build inteira).
import { useEffect, useMemo, useState } from 'react';
import { gd } from '../engine/data';
import type { BuildState } from '../engine/build';
import type { GenLocks } from '../engine/optimizer';
import {
  gemAegis, gemCapBreak, gemHasSumCap, gemHasEffect, gemLineCount, gemLineText, gemName, gemOverCap, gemProblems, gemRarities, gemRarityInfo,
  gemSockets, gemStatus, gemStatusFor, gemTypeOfItem, gemValues,
} from '../engine/gems';
import { classifyGemLines, gemAlternatives, gemCompareRarity, gemContribution, gemFreeReason, type GemLineKind, gemLineAlternatives, relative, setGem, snapshot, topChanges, type CompareCtx, type Snap } from '../engine/compare';
import { FREE_REASON_TEXT } from '../engine/gemOpt';
import { DeltaTable, GainsLosses, RelBadge } from './CompareParts';
import { LockBtn, Tip } from './common';
import { RARITY } from '../utils/format';
import type { EquipSlot, Gem, GemLine, GemRarity, GemType, Hero } from '../types/game';

const BASE = import.meta.env.BASE_URL;
type Locks = Required<GenLocks>;
export const gemLockKey = (slot: EquipSlot, i: number, j?: number) => (j === undefined ? `${slot}:${i}` : `${slot}:${i}:${j}`);
const pct = (x: number) => `${Math.round(x * 1000) / 10}`.replace('.', ',') + '%';
const FREE_LINE = 'nenhum status melhora esta build agora; no jogo, qualquer status serve';
export const FLEX_TEXT = 'Atributo flexível — pode ser substituído por outro atributo válido sem comprometer o objetivo atual da build.';
const KIND_LABEL: Record<GemLineKind, { txt: string; title: string }> = {
  essencial: { txt: 'essencial', title: 'Tirar esta linha reduz o objetivo da build.' },
  complementar: { txt: 'complementar', title: 'Não muda o objetivo; tirar reduz sobrevivência, SP, velocidade, cura ou buffs.' },
  flexivel: { txt: 'flexível', title: FLEX_TEXT },
};
const sgn = (x: number) => `${x >= 0 ? '+' : ''}${pct(x)}`;
const TETO_LABEL = { cdr: 'recarga', pierce: 'penetração', reflect: 'reflexão', crit: 'crítico' } as const;
/** teto normal de cada atributo, em % (dados do jogo) */
const baseCap = (k: keyof typeof TETO_LABEL) => {
  const g = gd().game;
  return { cdr: g.combatCaps.HARD_CAPS.CDR_MAX, pierce: g.scalars.pierceCap, reflect: (g.scalars as unknown as { reflectCap: number }).reflectCap, crit: (g.scalars as unknown as { critCap: number }).critCap }[k] * 100;
};

/** Ícone original da gema (posição + raridade), moldura redonda para diferenciar de carta e peça. */
export function GemIcon({ t, r, sm, xs, title }: { t: GemType; r: GemRarity; sm?: boolean; xs?: boolean; title?: string }) {
  const aegis = gemAegis(t, r);
  return (
    <span className={`gem-ico r-${r} ${sm ? 'sm' : ''} ${xs ? 'xs' : ''}`} title={title}>
      <img src={`${BASE}assets/gems/${aegis}.png`} alt={title ?? gemName(t, r)} draggable={false} />
    </span>
  );
}

/** Selo "quebra o teto" (regra do jogo: só a parte das gemas passa do teto normal). */
function CapBadge({ s }: { s: string }) {
  const c = gemCapBreak(s);
  if (!c) return null;
  const n = baseCap(c.teto);
  return <span className="gem-cap" title={`Quebra o teto: a parte que vem das gemas passa do limite normal do herói (${TETO_LABEL[c.teto]} ${Math.round(n)}% → até ${Math.round(n + c.extra)}%). Carta, item, atributo e buff continuam parando no limite de sempre.`}>⇡ teto</span>;
}

/** Linhas de uma gema com faixa, efeito e selos. */
export function GemLines({ g, t, reason, kinds }: { g: Gem; t?: GemType; reason?: string; kinds?: (GemLineKind | undefined)[] }) {
  return (
    <ul className="gem-lines">
      {g.l.map((x, j) => {
        const st = gemStatus(x.s);
        const f = st?.faixa[g.r];
        return (
          <li key={j}>
            <span className={gemHasEffect(x.s) ? '' : 'faint'}>{gemLineText(x)}</span>
            {f && <small className="faint"> (faixa {f[0]}–{f[1]}{st?.un})</small>}
            <CapBadge s={x.s} />
            {!gemHasEffect(x.s) && <small className="faint"> · {x.s === 'pvp_spd' ? 'só no PvP' : 'sem efeito no combate do motor'}</small>}
            {kinds?.[j] && <small className={`gem-kind k-${kinds[j]}`} title={KIND_LABEL[kinds[j]!].title}> · {KIND_LABEL[kinds[j]!].txt}</small>}
          </li>
        );
      })}
      {t && g.l.length < gemLineCount(g.r) && <li className="faint">Gema incompleta: {g.l.length} de {gemLineCount(g.r)} linhas (no jogo, só a que nasceu com uma linha a menos até o Destravar). {gemLineCount(g.r) - g.l.length} linha(s) livre(s): {reason ?? FREE_LINE}</li>}
    </ul>
  );
}

/** Tooltip de uma gema engastada. */
export function GemTip({ g, t, hero, at }: { g: Gem; t: GemType; hero?: Hero; at?: { b: BuildState; slot: EquipSlot; i: number; cmp: CompareCtx } }) {
  const info = gemRarityInfo(g.r);
  const over = hero ? gemOverCap(hero).filter((o) => g.l.some((l) => l.s === o.s)) : [];
  const c = at ? gemContribution(at.b, at.slot, at.i, at.cmp) : null;
  const why = at && g.l.length < gemLineCount(g.r) ? gemFreeReason(at.b, at.slot, at.i, at.cmp) : null;
  const cls = at ? classifyGemLines(at.b, at.cmp, { slot: at.slot, i: at.i }) : null;
  const kinds = cls ? g.l.map((_, j) => cls.get(`${at!.slot}:${at!.i}:${j}`)) : undefined;
  return (
    <>
      <div className="t-title row" style={{ gap: 6 }}><GemIcon t={t} r={g.r} sm /><span className={`rtext r-${g.r}`}>{gemName(t, g.r)}</span></div>
      <div className="t-sub">Gema {info?.nome} · {gd().gems.tipos.find((x) => x.id === t)?.nome} · {info?.linhas} linhas · até {info?.rolagens} rolagens de Transmutar no jogo</div>
      <GemLines g={g} t={t} reason={why ? FREE_REASON_TEXT[why] : undefined} kinds={kinds} />
      {kinds?.includes('flexivel') && <div className="faint">{FLEX_TEXT}</div>}
      {c && <GemContrib c={c} objective={at!.cmp.objective} />}
      {over.map((o) => (
        <div key={o.s} className="faint">Teto no herói: {gemStatus(o.s)?.nome} soma {o.soma} nas gemas e rende {Math.round(o.rende * 10) / 10} (o excedente não rende).</div>
      ))}
      <div className="faint">A chance de sortear cada status e valor não é publicada pelo jogo (o sorteio acontece no servidor).</div>
    </>
  );
}

/** Contribuição individual da gema (build com × sem ela, o resto igual) e linhas aproveitadas/desperdiçadas. */
function GemContrib({ c, objective }: { c: NonNullable<ReturnType<typeof gemContribution>>; objective: CompareCtx['objective'] }) {
  const parts: string[] = [`DPS ${sgn(c.dps)}`];
  if (objective === 'cura' || c.heal) parts.push(`cura ${sgn(c.heal)}`);
  if (objective === 'suporte' || c.potency) parts.push(`potência ${sgn(c.potency)}`);
  parts.push(`vida efetiva ${sgn(c.ehp)} física / ${sgn(c.ehpMag)} mágica`);
  const waste = c.lines.filter((l) => l.effect && l.rende < l.v - 1e-9);
  const noFx = c.lines.filter((l) => !l.effect);
  return (
    <div className="gem-contrib">
      <div><b>Esta gema:</b> objetivo {sgn(c.rel - 1)} · {parts.join(' · ')}</div>
      <div className="faint">Build com a gema × sem ela, todo o resto igual (contribuição só desta gema, não de todas juntas).</div>
      {waste.map((l) => <div key={l.s} className="faint">{gemStatus(l.s)?.nome}: rende {Math.round(l.rende * 10) / 10} de {l.v} (teto da soma no herói).</div>)}
      {noFx.length > 0 && <div className="faint">Sem efeito no combate do motor: {noFx.map((l) => gemStatus(l.s)?.nome).join(', ')}.</div>}
    </div>
  );
}

/** Motivo de a casa estar vazia (calculado depois do desenho, sem travar a tela). */
function EmptyReason({ b, slot, i, cmp }: { b: BuildState; slot: EquipSlot; i: number; cmp: CompareCtx }) {
  const [why, setWhy] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (cmp.gemMax === 'none') { setWhy(null); return; }
    setWhy(undefined);
    const h = setTimeout(() => { const r = gemFreeReason(b, slot, i, cmp); setWhy(r ? FREE_REASON_TEXT[r] : null); }, 60);
    return () => clearTimeout(h);
  }, [b, slot, i, cmp]);
  if (!why) return null;
  return <div className="faint gem-why">Vazia porque {why}.</div>;
}

/** Ícones pequenos das gemas de uma peça (para o slot e listas). */
export function GemStrip({ aegis, gemas, hero }: { aegis: string; gemas?: Gem[]; hero?: Hero }) {
  const t = gemTypeOfItem(aegis);
  const n = gemSockets(aegis);
  if (!t || !n) return null;
  return (
    <span className="gem-strip" aria-label={`${gemas?.length ?? 0} de ${n} casa(s) de gema`}>
      {Array.from({ length: n }, (_, i) => {
        const g = gemas?.[i];
        return g ? (
          <Tip key={i} content={() => <GemTip g={g} t={t} hero={hero} />}><GemIcon t={t} r={g.r} xs /></Tip>
        ) : <span key={i} className="gem-ico empty xs" title="casa de gema livre" />;
      })}
    </span>
  );
}

/** Ajusta uma gema para outra raridade: mantém as linhas que existem nela, com o valor dentro da nova faixa. */
function changeRarity(g: Gem, r: GemRarity, t: GemType): Gem {
  const l: GemLine[] = [];
  for (const x of g.l) {
    const vals = gemValues(x.s, r);
    if (!vals.length || !gemStatus(x.s)?.tipos.includes(t)) continue;
    const v = vals.reduce((best, cur) => (Math.abs(cur - x.v) < Math.abs(best - x.v) ? cur : best), vals[0]);
    l.push({ s: x.s, v });
  }
  return { r, l: l.slice(0, gemLineCount(r)) };
}

/** Seção de gemas do editor de peça. */
export function GemSockets({ slot, b, set, locks, setLocks, cmp, hero, base }: {
  slot: EquipSlot; b: BuildState; set: (fn: (b: BuildState) => BuildState) => void; locks: Locks; setLocks: (fn: (l: Locks) => Locks) => void;
  cmp: CompareCtx; hero: Hero; base: Snap;
}) {
  const p = b.eq[slot]!;
  const t = gemTypeOfItem(p.aegis);
  const n = gemSockets(p.aegis);
  const [alt, setAlt] = useState<{ i: number; j?: number } | null>(null);
  const it = gd().items.equip[p.aegis];
  if (!t) return null;
  if (!n) return <div className="faint">Gemas: esta peça {RARITY[it?.rarity ?? ''] ?? ''} não tem casa de gema (Épica tem 1 casa; Lendária e Mítica, 2).</div>;
  const defR: GemRarity = gemCompareRarity(cmp);
  const lk = (i: number, j?: number) => locks.gems.includes(gemLockKey(slot, i, j));
  const toggleLock = (k: string) => setLocks((l) => ({ ...l, gems: l.gems.includes(k) ? l.gems.filter((x) => x !== k) : [...l.gems, k] }));
  const write = (i: number, g: Gem | null) => {
    set((x) => setGem(x, slot, i, g));
    if (!g) {
      // a gema sai e as de trás sobem uma casa: os cadeados acompanham
      setLocks((l) => ({
        ...l,
        gems: l.gems.flatMap((k) => {
          const [s, a, c] = k.split(':');
          if (s !== slot) return [k];
          if (+a === i) return [];
          if (+a > i) return [c === undefined ? `${s}:${+a - 1}` : `${s}:${+a - 1}:${c}`];
          return [k];
        }),
      }));
    }
  };
  const gemas = p.gemas ?? [];
  const over = gemOverCap(hero);
  return (
    <div className="gem-sec">
      <div className="spread">
        <b>Gemas <span className="faint">({gemas.length}/{n} casa{n > 1 ? 's' : ''} · {gd().gems.tipos.find((x) => x.id === t)?.nome})</span></b>
        <span className="faint">valores e linhas só dentro das regras do jogo</span>
      </div>
      {Array.from({ length: n }, (_, i) => {
        const g = gemas[i];
        if (!g) {
          // casas são ocupadas em ordem (a 2ª só depois da 1ª)
          if (i > gemas.length) return null;
          return (
            <div key={i} className="gem-casa vazia">
              <span className="gem-ico empty sm" />
              <span className="faint" style={{ flex: 1 }}>Casa {i + 1}: livre</span>
              <button className="btn sm" onClick={() => write(i, { r: defR, l: [] })}>Adicionar gema</button>
              <button className={`btn sm ${alt?.i === i && alt.j === undefined ? 'on' : ''}`} onClick={() => setAlt(alt?.i === i && alt.j === undefined ? null : { i })}>Melhores gemas</button>
              {i === gemas.length && <EmptyReason b={b} slot={slot} i={i} cmp={cmp} />}
            </div>
          );
        }
        const used = new Set(g.l.map((x) => x.s));
        const otherUnique = new Set(gemas.filter((_, k) => k !== i).flatMap((x) => x.l.map((y) => y.s)).filter((s) => gemStatus(s)?.unico));
        const probs = gemProblems(g, t, gemas.filter((_, k) => k !== i));
        return (
          <div key={i} className={`gem-casa r-${g.r}`}>
            <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
              <Tip content={() => <GemTip g={g} t={t} hero={hero} at={{ b, slot, i, cmp }} />}><GemIcon t={t} r={g.r} sm /></Tip>
              <b className={`rtext r-${g.r}`} style={{ flex: 1 }}>Casa {i + 1}: {gemName(t, g.r)}</b>
              <select className="input sm" aria-label={`raridade da gema ${i + 1}`} value={g.r} disabled={lk(i)}
                onChange={(e) => write(i, changeRarity(g, e.target.value as GemRarity, t))}>
                {gemRarities().map((r) => <option key={r} value={r}>{gemRarityInfo(r)?.nome} · {gemLineCount(r)} linhas</option>)}
              </select>
              <button className={`btn sm ${alt?.i === i && alt.j === undefined ? 'on' : ''}`} onClick={() => setAlt(alt?.i === i && alt.j === undefined ? null : { i })}>Melhores gemas</button>
              <LockBtn on={lk(i)} onToggle={() => toggleLock(gemLockKey(slot, i))} label={`gema ${i + 1}`} />
              <button className="btn sm ghost" disabled={lk(i)} onClick={() => write(i, null)}>Tirar</button>
            </div>
            <div className="gem-rows">
              {Array.from({ length: gemLineCount(g.r) }, (_, j) => {
                const ln = g.l[j];
                const st = ln ? gemStatus(ln.s) : undefined;
                const opts = gemStatusFor(t, g.r).filter((s) => s.s === ln?.s || (!used.has(s.s) && !(s.unico && otherUnique.has(s.s))));
                const vals = ln ? gemValues(ln.s, g.r) : [];
                const locked = lk(i) || lk(i, j);
                const setLine = (nl: GemLine | null) => {
                  const l = [...g.l];
                  if (nl) l[j] = nl; else l.splice(j, 1);
                  write(i, { ...g, l: l.filter(Boolean) });
                };
                if (!ln && j > g.l.length) return null;
                return (
                  <div key={j} className="gem-row">
                    <span className="faint gem-n">{j + 1}</span>
                    <select className="input sm" aria-label={`linha ${j + 1} da gema ${i + 1}`} value={ln?.s ?? ''} disabled={locked}
                      onChange={(e) => {
                        const s = e.target.value;
                        if (!s) return setLine(null);
                        const v = gemValues(s, g.r);
                        setLine({ s, v: v[v.length - 1] });
                      }}>
                      <option value="">{ln ? 'tirar a linha' : 'linha vazia'}</option>
                      {opts.map((s) => {
                        const f = s.faixa[g.r]!;
                        return <option key={s.s} value={s.s}>{s.nome}{s.un ? ` (${s.un})` : ''} · {f[0]}–{f[1]}{gemHasEffect(s.s) ? '' : ' · sem efeito no motor'}</option>;
                      })}
                    </select>
                    {ln && (
                      <select className="input sm gem-v" aria-label={`valor da linha ${j + 1}`} value={ln.v} disabled={locked} onChange={(e) => setLine({ s: ln.s, v: +e.target.value })}>
                        {vals.map((v) => <option key={v} value={v}>{String(v).replace('.', ',')}{st?.un}</option>)}
                      </select>
                    )}
                    {ln && <CapBadge s={ln.s} />}
                    {ln && !gemHasEffect(ln.s) && <small className="faint">{ln.s === 'pvp_spd' ? 'só PvP' : 'sem efeito'}</small>}
                    <span className="spacer" />
                    {ln && <button className={`linkish ${alt?.i === i && alt.j === j ? 'on' : ''}`} disabled={locked} onClick={() => setAlt(alt?.i === i && alt.j === j ? null : { i, j })}>alternativas</button>}
                    {ln && !lk(i) && <LockBtn on={lk(i, j)} onToggle={() => toggleLock(gemLockKey(slot, i, j))} label={`linha ${j + 1} da gema ${i + 1}`} />}
                  </div>
                );
              })}
            </div>
            {probs.map((x) => <div key={x.msg} className="notice warn">{x.msg}</div>)}
          </div>
        );
      })}
      {over.filter((o) => gemas.some((g) => g.l.some((l) => l.s === o.s))).map((o) => (
        <div key={o.s} className="faint">⚠ Teto no herói: {gemStatus(o.s)?.nome} soma {o.soma} em todas as gemas e rende {Math.round(o.rende * 10) / 10}; passou do topo de uma linha Mítica (regra do jogo), então cada linha rende proporcionalmente menos.</div>
      ))}
      <div className="faint">Linhas: Épica {gemLineCount('epic')}, Lendária {gemLineCount('legendary')}, Mítica {gemLineCount('mythic')}. Um status não se repete dentro da gema; duas gemas da mesma peça podem repetir (os valores somam até o teto no herói). A chance de sortear cada status e valor não é publicada pelo jogo.</div>
      {alt && alt.j === undefined && <GemAltPanel b={b} base={base} slot={slot} i={alt.i} cmp={cmp} t={t} hero={hero} onEquip={(nb) => { set(() => nb); setAlt(null); }} />}
      {alt && alt.j !== undefined && gemas[alt.i] && <GemLineAltPanel b={b} slot={slot} i={alt.i} j={alt.j} cmp={cmp} onEquip={(nb) => { set(() => nb); setAlt(null); }} />}
    </div>
  );
}

function GemAltPanel({ b, base, slot, i, cmp, t, hero, onEquip }: { b: BuildState; base: Snap; slot: EquipSlot; i: number; cmp: CompareCtx; t: GemType; hero: Hero; onEquip: (nb: BuildState) => void }) {
  const [res, setRes] = useState<ReturnType<typeof gemAlternatives> | null>(null);
  const [cmpWith, setCmpWith] = useState<number | null>(null);
  useEffect(() => {
    setRes(null);
    setCmpWith(null);
    const h = setTimeout(() => setRes(gemAlternatives(b, slot, i, cmp)), 30);
    return () => clearTimeout(h);
  }, [b, slot, i, cmp]);
  const cur = b.eq[slot]?.gemas?.[i];
  return (
    <div className="cmp-panel">
      <div className="spread">
        <b>Melhores gemas para a casa {i + 1}</b>
        <span className="faint">referência: {cur ? gemName(t, cur.r) : 'casa vazia'} = 100%</span>
      </div>
      {cmp.gemMax === 'none' && <div className="notice warn">A forja está em "sem gemas"; a lista usa gemas Míticas, só para comparar.</div>}
      <p className="faint" style={{ margin: 0 }}>
        Configurações <b>ideais</b> {res ? `(${gemRarityInfo(res.rarity)?.nome}, ` : '('}valores no máximo da faixa{gemHasSumCap() ? ', ou no menor que já chega ao teto da soma' : ''}), avaliadas na build inteira. No jogo as linhas e os valores são sorteados no servidor e a chance não é publicada: não é uma combinação garantida nem fácil de obter.
      </p>
      {!res && <div className="faint">Calculando…</div>}
      {res?.list.map((a, k) => <GemAltRow key={k} k={k} a={a} t={t} base={base} cmp={cmp} hero={hero} onEquip={onEquip} onCompare={() => setCmpWith(cmpWith === k ? null : k)} open={cmpWith === k} />)}
      {res && !res.list.length && <div className="faint">Nenhuma gema dessa posição muda o resultado deste objetivo.</div>}
    </div>
  );
}

function GemAltRow({ k, a, t, base, cmp, hero, onEquip, onCompare, open }: {
  k: number; a: ReturnType<typeof gemAlternatives>['list'][number]; t: GemType; base: Snap; cmp: CompareCtx; hero: Hero; onEquip: (nb: BuildState) => void; onCompare: () => void; open: boolean;
}) {
  const snap = useMemo(() => snapshot(a.build, cmp), [a.build, cmp]);
  const { gains, losses } = topChanges(base, snap, 3);
  const dps = base.ev.fight.dps > 0 ? snap.ev.fight.dps / base.ev.fight.dps - 1 : 0;
  return (
    <>
      <div className="alt-row">
        <span className="alt-n">{k + 1}</span>
        <Tip content={() => <GemTip g={a.gem} t={t} hero={hero} />}><GemIcon t={t} r={a.gem.r} sm /></Tip>
        <div className="alt-main">
          <div className="spread"><span><b className={`rtext r-${a.gem.r}`}>{gemName(t, a.gem.r)}</b> <span className="faint">ideal</span></span><RelBadge rel={a.rel} /></div>
          <div className="faint">{a.gem.l.map(gemLineText).join(' · ')}{a.gem.l.length < gemLineCount(a.gem.r) ? ` · ${gemLineCount(a.gem.r) - a.gem.l.length} linha(s) livre(s)` : ''}</div>
          <div className="faint num">DPS {dps >= 0 ? '+' : ''}{pct(dps)}</div>
          <GainsLosses gains={gains} losses={losses} />
        </div>
        <div className="alt-act">
          <button className={`btn sm ${open ? 'on' : ''}`} onClick={onCompare}>Comparar</button>
          <button className="btn sm" onClick={() => onEquip(a.build)}>Engastar</button>
        </div>
      </div>
      {open && <DeltaTable a={base} b={snap} labels={['Atual', 'Com a gema']} />}
    </>
  );
}

function GemLineAltPanel({ b, slot, i, j, cmp, onEquip }: { b: BuildState; slot: EquipSlot; i: number; j: number; cmp: CompareCtx; onEquip: (nb: BuildState) => void }) {
  const [res, setRes] = useState<ReturnType<typeof gemLineAlternatives> | null>(null);
  useEffect(() => {
    setRes(null);
    const h = setTimeout(() => setRes(gemLineAlternatives(b, slot, i, j, cmp)), 30);
    return () => clearTimeout(h);
  }, [b, slot, i, j, cmp]);
  const cur = b.eq[slot]?.gemas?.[i]?.l[j];
  return (
    <div className="cmp-panel">
      <div className="spread"><b>Alternativas para a linha {j + 1} da casa {i + 1}</b><span className="faint">referência: {cur ? gemLineText(cur) : '-'} = 100%</span></div>
      <p className="faint" style={{ margin: 0 }}>Cada status com o valor máximo da faixa (ideal), na build inteira. As outras linhas e gemas ficam como estão.</p>
      {!res && <div className="faint">Calculando…</div>}
      {res?.map((x, k) => (
        <div key={k} className="alt-row">
          <span className="alt-n">{k + 1}</span>
          <div className="alt-main"><div className="spread"><span>{gemLineText(x.line)} <CapBadge s={x.line.s} /></span><RelBadge rel={x.rel} /></div></div>
          <div className="alt-act"><button className="btn sm" onClick={() => onEquip(x.build)}>Usar</button></div>
        </div>
      ))}
      {res && !res.length && <div className="faint">Nenhuma alternativa válida para esta linha.</div>}
    </div>
  );
}

export { relative };
