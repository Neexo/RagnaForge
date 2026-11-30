// Simulação de party em tempo real: quanto cada herói recebe dos outros, ligando e
// desligando heróis e buffs. Tudo pelo motor do jogo:
//  - desligar um buff/herói = ele não lança aquele Support (o herói continua na party:
//    a party continua com os mesmos heróis);
//  - os buffs PRÓPRIOS do herói analisado ficam sempre ligados (só os externos saem);
//  - "máximo" = buffs sempre ativos (como o motor e o simulador oficial calculam);
//  - "médio" é ESTIMATIVA: cada buff externo fica ligado uma fração duração ÷ recarga do
//    tempo, de forma independente, e o DPS médio é a média ponderada desses estados.
import { gd } from './data';
import { evaluate, toHero, type BuildState } from './build';
import type { Diag } from './diagnose';
import { compact } from '../utils/format';
import {
  buffPotency, combatIndicators, combatSheet, computeSheet, defenseOnSheet, fightOnSheet, partyBuffs, supportBuffs,
} from './calculator';
import { equipped, foodBuffs, skillDef, STAT_KEYS } from './rules';
import { healPerSecond } from './estimates';
import { objectiveTargets } from './optimizer';
import type { Hero, Target, StatKey } from '../types/game';

export interface SimToggles {
  /** heróis desligados como fonte de buffs (índices) */
  providersOff: Set<number>;
  /** buffs desligados: `${índice do herói}:${id da skill}` */
  buffsOff: Set<string>;
}
export const buffKey = (caster: number, id: string) => `${caster}:${id}`;

export interface ExternalBuff {
  key: string;
  caster: number;
  id: string;
  name: string;
  lv: number;
  potency: number;
  durationS: number;
  cooldownS: number;
  uptime: number;
  fixedPotency: boolean;
  needs?: string;
  /** chega no herói analisado (scope party e requisito cumprido) */
  reaches: boolean;
  /** heróis que recebem (índices) */
  beneficiaries: number[];
  stats: string[];
}

export interface FocusState {
  dps: number;
  maxHp: number;
  ehp: number;
  ehpMag: number;
  speed: number;
  cdr: number;
  crit: number;
  critDmg: number;
  pierceDef: number;
  pierceMag: number;
  sustain: number;
  stats: Record<StatKey, number>;
  /** cura por segundo que chega da equipe (ESTIMATIVA: curas aliadas e de buff dos heróis ligados) */
  healIn: number;
}

/** Heróis da party com ids estáveis. */
export const partyHeroes = (builds: BuildState[]) => builds.map((b, i) => toHero(b, `p${i}`));

/** Cópia do herói lançando só os Supports permitidos (o resto do herói é igual). */
function withSupports(h: Hero, allowed: (id: string) => boolean): Hero {
  const list = equipped(h, 'support').filter(allowed);
  return { ...h, loadout: { ...h.loadout, supports: list } };
}

/** Party efetiva para o herói `focus`: aplica os interruptores só nos OUTROS heróis. */
export function effectiveParty(heroes: Hero[], focus: number, t: SimToggles, extraOff?: Set<string>): Hero[] {
  return heroes.map((h, i) => {
    if (i === focus) return h;
    if (t.providersOff.has(i)) return withSupports(h, () => false);
    return withSupports(h, (id) => !t.buffsOff.has(buffKey(i, id)) && !extraOff?.has(buffKey(i, id)));
  });
}

/** Buffs dos outros heróis, com quem recebe e se chegam no herói analisado. */
export function externalBuffs(heroes: Hero[], focus: number): ExternalBuff[] {
  const out: ExternalBuff[] = [];
  heroes.forEach((h, i) => {
    if (i === focus) return;
    const pot = buffPotency(h);
    for (const s of supportBuffs(h)) {
      const d = skillDef(s.id);
      const party = (d?.scope ?? 'party') === 'party';
      const needs = d?.requer_na_party as string | undefined;
      const reqOk = !needs || heroes.some((o) => o.id !== h.id && equipped(o, 'support').includes(needs));
      const fixed = !!d?.potencia_fixa;
      out.push({
        key: buffKey(i, s.id), caster: i, id: s.id, name: s.name, lv: s.lv, potency: fixed ? 1 : pot,
        durationS: s.durationS, cooldownS: s.cooldownS, uptime: Math.min(1, s.durationS / Math.max(1, s.cooldownS)),
        fixedPotency: fixed, needs: needs ? gd().skillById[needs]?.name ?? needs : undefined,
        reaches: party && reqOk,
        beneficiaries: !reqOk ? [] : party ? heroes.map((_, k) => k) : [i],
        stats: (s.effects ?? []).map((e) => e.stat),
      });
    }
  });
  return out;
}

/** Estado do herói analisado com a party efetiva (motor do jogo). */
export function focusState(builds: BuildState[], heroes: Hero[], focus: number, eff: Hero[], target: Target): FocusState {
  const hero = heroes[focus];
  const buffs = [...partyBuffs(eff, hero), ...foodBuffs(builds[focus].com)];
  const sheet = computeSheet(hero, { buffFrom: eff });
  const cs = combatSheet(hero, buffs);
  const fight = fightOnSheet(cs, hero.baseLevel, target.mob, target.chefe);
  const def = defenseOnSheet(cs);
  const ind = combatIndicators(hero, buffs);
  let healIn = 0;
  eff.forEach((h, i) => {
    if (i === focus) return;
    const hs = computeSheet(h, { buffFrom: eff });
    const hcs = combatSheet(h, partyBuffs(eff, h));
    // cura aliada da party (curas em área chegam em todos) + curas de buff que o motor aplica
    healIn += healPerSecond(h, hs, defenseOnSheet(hcs).cdr, buffPotency(h), 0);
  });
  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, sheet.totalStats[k]])) as Record<StatKey, number>;
  return {
    dps: fight.dps, sustain: fight.sustain, maxHp: sheet.maxHp,
    ehp: sheet.maxHp / Math.max(0.01, def.red), ehpMag: sheet.maxHp / Math.max(0.01, def.redMag),
    speed: sheet.speed, cdr: def.cdr, crit: ind.crit, critDmg: ind.critDmg,
    pierceDef: Math.min(1, cs._aux.fis), pierceMag: Math.min(1, cs._aux.mag), stats, healIn,
  };
}

/** Só o DPS (barato, para os cenários e contribuições). */
function dpsOf(builds: BuildState[], heroes: Hero[], focus: number, eff: Hero[], target: Target) {
  const hero = heroes[focus];
  const cs = combatSheet(hero, [...partyBuffs(eff, hero), ...foodBuffs(builds[focus].com)]);
  return fightOnSheet(cs, hero.baseLevel, target.mob, target.chefe).dps;
}

export interface SimResult {
  focus: number;
  target: Target;
  solo: FocusState;
  current: FocusState;
  /** DPS com cada outro herói sozinho como fonte (respeitando os buffs desligados) */
  perProvider: { index: number; dps: number }[];
  /** DPS com todos os outros heróis ligados (respeitando os buffs desligados) */
  allProviders: number;
  buffs: (ExternalBuff & { on: boolean; marginal: number | null })[];
  /** ESTIMATIVA: DPS médio considerando duração ÷ recarga dos buffs externos ligados */
  average: number;
  averageExact: boolean;
}

export function defaultTarget(builds: BuildState[], focus: number): Target {
  return objectiveTargets({ objective: 'dps' }, toHero(builds[focus]).baseLevel).boss;
}

export function simulate(builds: BuildState[], focus: number, t: SimToggles, target = defaultTarget(builds, focus)): SimResult {
  const heroes = partyHeroes(builds);
  const none: SimToggles = { providersOff: new Set(heroes.map((_, i) => i)), buffsOff: new Set() };
  const soloEff = effectiveParty(heroes, focus, none);
  const eff = effectiveParty(heroes, focus, t);
  const solo = focusState(builds, heroes, focus, soloEff, target);
  const current = focusState(builds, heroes, focus, eff, target);
  const others = heroes.map((_, i) => i).filter((i) => i !== focus);
  const perProvider = others.map((i) => {
    const only: SimToggles = { providersOff: new Set(others.filter((j) => j !== i)), buffsOff: t.buffsOff };
    return { index: i, dps: dpsOf(builds, heroes, focus, effectiveParty(heroes, focus, only), target) };
  });
  const allProviders = dpsOf(builds, heroes, focus, effectiveParty(heroes, focus, { providersOff: new Set(), buffsOff: t.buffsOff }), target);
  const ext = externalBuffs(heroes, focus);
  const isOn = (b: ExternalBuff) => !t.providersOff.has(b.caster) && !t.buffsOff.has(b.key);
  // contribuição marginal: DPS atual menos o DPS sem aquele buff (não somam entre si: há multiplicações)
  const buffs = ext.map((b) => ({
    ...b,
    on: isOn(b),
    marginal: isOn(b) && b.reaches ? current.dps - dpsOf(builds, heroes, focus, effectiveParty(heroes, focus, t, new Set([b.key])), target) : null,
  }));
  // média ponderada pelos estados liga/desliga (exata até 6 buffs; acima disso, amostragem fixa)
  const active = buffs.filter((b) => b.on && b.reaches && b.uptime < 0.999);
  let average = 0;
  const exact = active.length <= 6;
  if (!active.length) average = current.dps;
  else if (exact) {
    for (let mask = 0; mask < 1 << active.length; mask++) {
      let p = 1;
      const off = new Set<string>();
      active.forEach((b, k) => {
        if (mask & (1 << k)) p *= b.uptime;
        else {
          p *= 1 - b.uptime;
          off.add(b.key);
        }
      });
      if (p < 1e-9) continue;
      average += p * dpsOf(builds, heroes, focus, effectiveParty(heroes, focus, t, off), target);
    }
  } else {
    const N = 64;
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let n = 0; n < N; n++) {
      const off = new Set(active.filter((b) => rnd() >= b.uptime).map((b) => b.key));
      average += dpsOf(builds, heroes, focus, effectiveParty(heroes, focus, t, off), target) / N;
    }
  }
  return { focus, target, solo, current, perProvider, allProviders, buffs, average, averageExact: exact };
}

/** DPS de cada herói (com os interruptores atuais) e o total da equipe. */
export function teamDps(builds: BuildState[], t: SimToggles, target?: Target) {
  const heroes = partyHeroes(builds);
  const per = heroes.map((_, i) => {
    const tg = target ?? defaultTarget(builds, i);
    return dpsOf(builds, heroes, i, effectiveParty(heroes, i, t), tg);
  });
  return { per, total: per.reduce((s, x) => s + x, 0) };
}

/** Regra de acúmulo de um buff (texto). */
export function stackingRule(b: ExternalBuff): string {
  const parts = ['soma com outros buffs do mesmo efeito (o motor do jogo não descarta repetidos)'];
  if (b.fixedPotency) parts.push('potência fixa: não usa a potência de quem lança');
  else parts.push(`multiplicado uma vez pela potência de quem lança (×${b.potency.toFixed(2).replace('.', ',')})`);
  if (b.needs) parts.push(`só vale com ${b.needs} em outro herói`);
  if (b.stats.includes('max_hp_pct')) parts.push('HP de buff de aliado não entra no dano baseado em HP (só o buff próprio entra, regra do motor)');
  return parts.join('; ');
}

// ---------------------------------------------------------------------------
// Diagnóstico da composição (mesmas categorias do Analisar Build)
// ---------------------------------------------------------------------------

export function diagnoseParty(builds: BuildState[], roles: string[], main: number, t: SimToggles = { providersOff: new Set(), buffsOff: new Set() }): Diag[] {
  const out: Diag[] = [];
  const jobs = builds.map((b) => evaluate(b).hero.job);
  const sim = simulate(builds, main, t);
  const gain = sim.solo.dps > 0 ? sim.current.dps / sim.solo.dps - 1 : 0;
  const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1).replace('.', ',')}%`;
  out.push({ level: 'positivo', title: `${jobs[main]} recebe ${pct(gain)} de DPS da equipe`, what: `${compact(sim.solo.dps)} → ${compact(sim.current.dps)} contra ${sim.target.nome}.`, why: 'Ganho com todos os buffs ligados (desempenho máximo, cálculo do motor).' });

  // buffs que se repetem entre heróis: o motor soma; avisa para conferir no jogo
  const byId = new Map<string, number[]>();
  for (const b of sim.buffs.filter((x) => x.reaches && x.on)) byId.set(b.id, [...(byId.get(b.id) ?? []), b.caster]);
  for (const [id, casters] of byId) if (casters.length > 1)
    out.push({ level: 'oportunidade', title: `Buff repetido: ${sim.buffs.find((b) => b.id === id)?.name ?? id}`, what: `Lançado por ${casters.map((c) => jobs[c]).join(' e ')}.`, why: 'O simulador oficial soma buffs iguais de heróis diferentes (conferido no modo grupo), então os dois contam. Vale ver na Simulação se um dos slots renderia mais com outro buff.' });

  // buffs que chegam no principal mas não mudam o DPS dele
  for (const b of sim.buffs.filter((x) => x.reaches && x.on && x.marginal !== null))
    if (Math.abs(b.marginal!) <= sim.current.dps * 0.001)
      out.push({ level: 'oportunidade', title: `${b.name} (${jobs[b.caster]}) não aumenta o DPS de ${jobs[main]}`, what: `Efeito: ${b.stats.join(', ') || '-'}; contribuição para o DPS ≈ 0.`, why: b.stats.some((st) => /dmg_red|def|hp|heal/.test(st)) ? 'É um buff de proteção/vida: ajuda a sobreviver, não a causar dano.' : 'O atributo pode já estar no teto ou não entrar nas fórmulas das habilidades do principal.' });
  // buffs só do próprio suporte
  for (const b of sim.buffs.filter((x) => !x.reaches && !x.needs && roles[x.caster] !== 'dps'))
    out.push({ level: 'oportunidade', title: `${b.name} só vale para ${jobs[b.caster]}`, what: 'Buff de alcance "self" num herói de suporte.', why: 'Não chega no resto da equipe; o slot de Support poderia ter um buff de grupo.' });
  for (const b of sim.buffs.filter((x) => x.needs && !x.beneficiaries.length))
    out.push({ level: 'problema', title: `${b.name} inativo`, what: `Precisa de ${b.needs} em outro herói da party.`, why: 'Regra "requer_na_party" do motor: sem a skill pedida o buff não vale.' });

  // atributos do principal acima do teto por causa dos buffs da equipe
  out.push(...partyCapWaste(builds, main, t, jobs));

  // contribuição de cada suporte
  for (const p of sim.perProvider) {
    const g = sim.solo.dps > 0 ? p.dps / sim.solo.dps - 1 : 0;
    const prov = sim.buffs.filter((b) => b.caster === p.index && b.reaches);
    if (roles[p.index] !== 'dps' && g < 0.02 && !prov.some((b) => b.stats.some((st) => /dmg_red|def|hp|heal/.test(st))))
      out.push({ level: 'oportunidade', title: `${jobs[p.index]} contribui pouco para ${jobs[main]}`, what: `DPS do principal só com ele: ${pct(g)}.`, why: 'Um suporte com DPS próprio baixo só se justifica pelo que dá à equipe; aqui o ganho é pequeno e não há buff de proteção.' });
    else if (g >= 0.02) out.push({ level: 'positivo', title: `${jobs[p.index]} dá ${pct(g)} de DPS a ${jobs[main]}`, what: prov.map((b) => b.name).join(', ') || '-', why: 'Contribuição marginal calculada pelo motor (desligando os outros heróis).' });
  }
  // sustentação e cura
  builds.forEach((_, i) => {
    const s = simulate(builds, i, t);
    if (s.current.sustain < 0.95) out.push({ level: 'oportunidade', title: `${jobs[i]}: falta SP`, what: `Rotação ativa ${(s.current.sustain * 100).toFixed(0)}% do tempo com a party.`, why: 'Sem SP a rotação para; o DPS real cai nessa proporção.' });
  });
  if (!sim.current.healIn && !builds.some((b) => evaluate(b).extra.healEstimate > 0))
    out.push({ level: 'oportunidade', title: 'Nenhuma cura na equipe', what: 'Ninguém tem Core de cura aliada nem cura de buff.', why: 'Para conteúdo longo a sobrevivência depende só de vida efetiva (estimativa).' });
  const low = sim.buffs.filter((b) => b.reaches && b.on && b.uptime < 0.7);
  if (low.length) out.push({ level: 'oportunidade', title: 'Buffs com pouco tempo ativo', what: low.map((b) => `${b.name} ${(b.uptime * 100).toFixed(0)}%`).join(', '), why: `O desempenho médio estimado (${compact(sim.average)}) fica abaixo do máximo (${compact(sim.current.dps)}); a recarga é maior que a duração.` });
  const dpsCount = roles.filter((r) => r === 'dps').length;
  if (dpsCount === builds.length && builds.length > 1) out.push({ level: 'oportunidade', title: 'Só heróis de dano', what: `${dpsCount} DPS e nenhum suporte.`, why: 'Compare com uma composição com suporte na aba Resumo (outras composições) ou gere com uma vaga em Suporte.' });
  const order: Record<string, number> = { problema: 0, oportunidade: 1, positivo: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** Teto atingido no herói `focus` com os buffs externos: quanto de cada buff é desperdiçado e se o excesso
 *  é permanente (só com os buffs de 100% de tempo ativo já passa do teto) ou só durante a sobreposição. */
export function partyCapWaste(builds: BuildState[], focus: number, t: SimToggles, jobs: string[]): Diag[] {
  const out: Diag[] = [];
  const heroes = partyHeroes(builds);
  const hero = heroes[focus];
  const rawWith = (extraOff?: Set<string>) => combatSheet(hero, [...partyBuffs(effectiveParty(heroes, focus, t, extraOff), hero), ...foodBuffs(builds[focus].com)]).raw!;
  const raw = rawWith();
  const ext = externalBuffs(heroes, focus).filter((b) => b.reaches && !t.providersOff.has(b.caster) && !t.buffsOff.has(b.key));
  const STATS = [
    { label: 'Redução de recarga', get: (r: typeof raw) => r.cdr, cap: (r: typeof raw) => r.cdrCap },
    { label: 'Redução de dano', get: (r: typeof raw) => r.dmgRed, cap: (r: typeof raw) => r.dmgRedCap },
    { label: 'Chance de crítico', get: (r: typeof raw) => r.crit, cap: (r: typeof raw) => r.critCap },
  ];
  const pp = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} p.p.`;
  const pc = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')}%`;
  for (const st of STATS) {
    const v = st.get(raw), cap = st.cap(raw);
    if (v <= cap + 0.0005) continue;
    const parts: string[] = [];
    for (const b of ext) {
      const without = st.get(rawWith(new Set([b.key])));
      const contrib = v - without;
      if (contrib <= 0.0005) continue;
      parts.push(`${b.name} (${jobs[b.caster]}): +${pp(contrib)}, ${without >= cap - 1e-9 ? 'totalmente desperdiçado para ' + jobs[focus] : pp(Math.min(contrib, v - cap)) + ' desperdiçado'}`);
    }
    if (!parts.length) continue; // o excesso é da própria build: aparece no Analisar Build
    // só com buffs sempre ativos (tempo ativo 100%)
    const temp = new Set(ext.filter((b) => b.uptime < 0.999).map((b) => b.key));
    const perm = st.get(rawWith(temp));
    out.push({
      level: 'oportunidade', title: `${jobs[focus]}: ${st.label.toLowerCase()} acima do teto com a equipe`,
      what: `Bruto ${pc(v)} · teto ${pc(cap)} · excesso ${pp(v - cap)}. ${parts.join('; ')}.`,
      why: (perm > cap + 0.0005 ? 'O excesso é permanente (passa do teto mesmo só com os buffs sempre ativos). ' : 'O excesso só acontece quando os buffs se sobrepõem (a recarga deles é maior que a duração); no resto do tempo ainda rende. ')
        + 'O buff pode trazer outros efeitos ou servir aos outros heróis: veja a contribuição marginal na Simulação antes de trocar.',
      impact: `excesso de ${pp(v - cap)}`,
    });
  }
  return out;
}
