// Benchmark do Gerador Inteligente (Cenário C: regra global de AGI, sem prioridade de movimento, melhorias de
// desempenho) × gerador de party anterior SOB A MESMA REGRA (A'), em condições equivalentes.
// Só roda com RF_BENCH_SMART=<lista de cenários separada por vírgula> ou "all". Um cenário pesado por vez,
// gerações em fila de 1 (sem paralelismo; no navegador o gerador usa até 4 Web Workers):
//   RF_BENCH_SMART=all npx vitest run tests/perf/bench-smart.test.ts --maxWorkers=1
// Condições padrão: Homem, nível 175, equipamentos e cartas até Míticos, sem gemas, +20, ★10.
// Resultados: tests/perf/bench-smart-C.json (um objeto por cenário, gravado ao fim de cada um).
// Os resultados do Cenário B (gerador inteligente ANTES da regra de AGI) estão em bench-smart-B-*.json.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, type GenOptions, type GenResult } from '../../src/engine/optimizer';
import { generateParty, type PartyCfg, type PartyLimits } from '../../src/engine/party';
import { className, contributions, evalGoal, type GoalCfg } from '../../src/engine/endgame';
import { clearCandidateCache, generateSmartParty, type Depth, type SmartCfg, type SmartMemberCfg, type SmartResult } from '../../src/engine/smartParty';
import { agiOfBuild } from '../../src/engine/agiRule';
import { toHero, type BuildState } from '../../src/engine/build';

const want = (process.env.RF_BENCH_SMART ?? '').split(',').filter(Boolean);
const LIM: PartyLimits = { eqMax: 'mythic', cardMax: 'mythic', gemMax: 'none', maxRefine: 20, maxAwaken: 10 };
const OUT = path.join(__dirname, 'bench-smart-C.json');
const free = (n: number): SmartMemberCfg[] => Array.from({ length: n }, () => ({ chave: 'auto', role: 'auto' }));

/** fila de 1: as gerações rodam uma por vez (memória realista de um worker) */
function queued(fn: (o: GenOptions) => Promise<GenResult>) {
  let tail: Promise<unknown> = Promise.resolve();
  let n = 0;
  const g = (o: GenOptions) => { n++; const p = tail.then(() => fn(o)); tail = p.catch(() => {}); return p; };
  return Object.assign(g, { count: () => n });
}
async function withMem<T>(fn: () => Promise<T>) {
  if (global.gc) global.gc();
  let peak = process.memoryUsage().heapUsed;
  const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().heapUsed); }, 100);
  const t0 = performance.now();
  try { const r = await fn(); return { r, peakMB: Math.round(peak / 1e6), seconds: +((performance.now() - t0) / 1000).toFixed(1) }; } finally { clearInterval(iv); }
}

function describeComp(builds: BuildState[], roles: string[], goal: GoalCfg) {
  const ev = evalGoal(builds, goal, { roles });
  const c = contributions(builds, { ...goal, main: ev.main >= 0 ? ev.main : undefined }, roles);
  return {
    classes: builds.map(className), roles,
    dpsSolo: ev.members.map((m) => m.dpsSolo), dpsTeam: ev.members.map((m) => m.dpsTeam),
    potency: ev.members.map((m) => +m.potency.toFixed(2)), heal: ev.members.map((m) => Math.round(m.heal)), ehp: ev.members.map((m) => Math.round(m.ehp)),
    agi: builds.map((b) => { const a = agiOfBuild(b, true); return { base: a.base, equip: a.equip, valid: a.valid, total: Math.round(a.total ?? 0), speed: +(a.speed ?? 0).toFixed(1), ok: a.ok }; }),
    stats: builds.map((b) => toHero(b).stats),
    gear: builds.map((b) => Object.fromEntries(Object.entries(b.eq).map(([s, p]) => [s, `${p!.aegis}+${p!.refino}★${p!.estrelas}`]))),
    cores: builds.map((b) => (b.lo.cores ?? []).join(',')), supports: builds.map((b) => (b.lo.supports ?? []).join(',')),
    main: ev.main, mainDps: ev.mainDps, teamDps: ev.teamDps, teamPack: ev.teamPack, teamHeal: ev.teamHeal, survival: ev.survival,
    primary: ev.primary, primaryKind: ev.primaryKind, windowDamage: ev.windowDamage, score: ev.score, agiShort: ev.agiShort.length,
    buffsGain: c.noBuffs > 0 ? c.full / c.noBuffs - 1 : 0, joint: c.joint, interaction: c.interaction,
    contrib: c.members.map((m) => ({ cls: className(builds[m.i]), marginal: m.marginal, allyGain: m.allyGain, perAlly: m.perAlly.map((x) => ({ to: className(builds[x.j]), pct: +(x.pct * 100).toFixed(1) })) })),
  };
}

const results: Record<string, unknown>[] = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [];
const save = (r: Record<string, unknown>) => { const i = results.findIndex((x) => x.label === r.label); if (i >= 0) results[i] = r; else results.push(r); fs.writeFileSync(OUT, JSON.stringify(results, null, 1)); };

/** RF_BENCH_SKIPDONE=1: retomada depois de interrupção (pula os cenários já gravados) */
const done = (label: string) => !!process.env.RF_BENCH_SKIPDONE && results.some((x) => x.label === label);
async function smart(label: string, cfg: SmartCfg, opts: { keepCache?: boolean } = {}) {
  if (done(label)) return null;
  if (!opts.keepCache) clearCandidateCache();
  const g = queued((o) => generate(o));
  const { r, peakMB, seconds } = await withMem(() => generateSmartParty(cfg, { generate: g }));
  const res = r as SmartResult;
  const best = describeComp(res.best.members.map((m) => m.build), res.best.members.map((m) => m.role), cfg.goal);
  const out = {
    label, kind: 'C', depth: cfg.depth, seconds, peakMB, stats: res.stats,
    best: { ...best, reasons: res.best.members.map((m) => m.reason) },
    alternatives: res.alternatives.map((a) => ({ classes: a.members.map((m) => className(m.build)), roles: a.members.map((m) => m.role), primary: a.eval.primary, score: a.eval.score, refined: a.refined })),
    notes: res.notes,
  };
  console.log(`[${label}] ${seconds}s · ${best.classes.map((c, i) => `${c}(${best.roles[i]})`).join(' + ')} · primário ${best.primary.toExponential(4)} · AGI ${best.agi.map((a) => a.valid).join('/')} · gerações ${res.stats.generations} (cache ${res.stats.cacheHits}) · pico ${peakMB} MB · etapas ${JSON.stringify(res.stats.phases)}`);
  save(out);
  return res;
}
async function old(label: string, cfg: PartyCfg, goal: GoalCfg) {
  if (done(label)) return;
  const g = queued((o) => generate(o));
  const { r, peakMB, seconds } = await withMem(() => generateParty(cfg, { generate: g }));
  const res = r!;
  const roles = res.members.map((m) => (m.role === 'dps' || m.role === 'hibrido' || m.role === 'tanque' ? 'dps' : m.role));
  const best = describeComp(res.members.map((m) => m.build), roles, goal);
  console.log(`[${label}] ${seconds}s · ${best.classes.join(' + ')} · primário ${best.primary.toExponential(4)} · AGI ${best.agi.map((a) => a.valid).join('/')} · gerações ${g.count()} · pico ${peakMB} MB`);
  save({ label, kind: "A'", seconds, peakMB, stats: { evaluations: res.evaluations, generations: g.count() }, best });
}
const indiv = async (chave: string, extra: Partial<GenOptions> = {}) =>
  (await generate({ chave, gender: 'm', objective: 'dps', allowMythicEquip: true, allowMythicCards: true, useCards: true, gemMax: 'none', maxRefine: 20, maxAwaken: 10, depth: 2, fresh: true, ...extra })).build;

describe.skipIf(!want.length)('benchmark do gerador inteligente (cenário C)', () => {
  it('cenários em fila', async () => {
    loadData();
    const on = (k: string) => want.includes('all') || want.includes(k);
    const D: Depth[] = ['rapido', 'completo'];

    if (on('rk-hp')) {
      // DPS Principal baseado em HP: Rune Knight de Sopro do Dragão (build individual, mesmas condições) mantido
      const rk = await indiv('Swordman|A|third', { cores: ['RK_DRAGONBREATH'] });
      const goal: GoalCfg = { goal: 'dpsPrincipal', main: 0 };
      await old('rk-hp · anterior', { objective: 'dps', gender: 'm', members: [{ chave: rk.chave, role: 'dps', keep: rk }, ...free(3).map(() => ({ chave: 'auto' as const, role: 'auto' as const }))], limits: LIM, main: 0 }, goal);
      for (const depth of D) await smart(`rk-hp · ${depth}`, { goal, gender: 'm', members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...free(3)], limits: LIM, depth });
      await smart('rk-hp · completo · substituição anterior', { goal, gender: 'm', members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...free(3)], limits: LIM, depth: 'completo', substituteAll: true });
      await smart('rk-hp · rapido · refino sequencial', { goal, gender: 'm', members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...free(3)], limits: LIM, depth: 'rapido', sequentialRefine: true });
      // cache: mesma configuração de novo (candidatas reaproveitadas)
      await smart('rk-hp · rapido · com cache', { goal, gender: 'm', members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...free(3)], limits: LIM, depth: 'rapido' }, { keepCache: true });
      // gemas míticas
      const rkg = await indiv('Swordman|A|third', { cores: ['RK_DRAGONBREATH'], gemMax: 'mythic' });
      const LG: PartyLimits = { ...LIM, gemMax: 'mythic' };
      await old('rk-hp-gemas · anterior', { objective: 'dps', gender: 'm', members: [{ chave: rkg.chave, role: 'dps', keep: rkg }, ...free(3).map(() => ({ chave: 'auto' as const, role: 'auto' as const }))], limits: LG, main: 0 }, goal);
      await smart('rk-hp-gemas · rapido', { goal, gender: 'm', members: [{ chave: rkg.chave, role: 'auto', keep: rkg }, ...free(3)], limits: LG, depth: 'rapido' });
    }
    if (on('fisico')) await smart('ranger-fisico · rapido', { goal: { goal: 'dpsPrincipal', main: 0 }, gender: 'm', members: [{ chave: 'Archer|A|third', role: 'dps' }, ...free(3)], limits: LIM, depth: 'rapido' });
    if (on('magico')) await smart('warlock-magico · rapido', { goal: { goal: 'dpsPrincipal', main: 0 }, gender: 'm', members: [{ chave: 'Mage|A|third', role: 'dps' }, ...free(3)], limits: LIM, depth: 'rapido' });
    if (on('party')) {
      const goal: GoalCfg = { goal: 'dpsParty' };
      await old('party-zero · anterior', { objective: 'dps', gender: 'm', members: free(4).map(() => ({ chave: 'auto' as const, role: 'auto' as const })), limits: LIM }, goal);
      for (const depth of D) await smart(`party-zero · ${depth}`, { goal, gender: 'm', members: free(4), limits: LIM, depth });
      await smart('party-zero · completo · substituição anterior', { goal, gender: 'm', members: free(4), limits: LIM, depth: 'completo', substituteAll: true });
      await smart('party-zero · rapido · com cache', { goal, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' }, { keepCache: true });
      await smart('party-zero · rapido · cache + alvo trocado', { goal: { goal: 'dpsParty', alvo: 'mvp-1832' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' }, { keepCache: true });
      await smart('party-zero · rapido · cache + classe travada', { goal, gender: 'm', members: [{ chave: 'Mage|A|third', role: 'auto' }, ...free(3)], limits: LIM, depth: 'rapido' }, { keepCache: true });
      // refino diferente (+10 ★5)
      const L10: PartyLimits = { ...LIM, maxRefine: 10, maxAwaken: 5 };
      await old('party-refino10 · anterior', { objective: 'dps', gender: 'm', members: free(4).map(() => ({ chave: 'auto' as const, role: 'auto' as const })), limits: L10 }, goal);
      await smart('party-refino10 · rapido', { goal, gender: 'm', members: free(4), limits: L10, depth: 'rapido' });
    }
    if (on('mantidos')) {
      // integrantes mantidos (RK e Arch Bishop gerados individualmente) + travas de classe/função
      const rk = await indiv('Swordman|A|third');
      const ab = await indiv('Acolyte|A|third', { objective: 'suporte' });
      const goal: GoalCfg = { goal: 'dpsParty' };
      await old('mantidos · anterior', { objective: 'dps', gender: 'm', members: [{ chave: rk.chave, role: 'dps', keep: rk }, { chave: ab.chave, role: 'suporte', keep: ab }, { chave: 'auto', role: 'auto' }, { chave: 'auto', role: 'auto' }], limits: LIM }, goal);
      await smart('mantidos · rapido', { goal, gender: 'm', members: [{ chave: rk.chave, role: 'dps', keep: rk }, { chave: ab.chave, role: 'suporte', keep: ab }, ...free(2)], limits: LIM, depth: 'rapido' });
      await smart('travados · rapido', { goal, gender: 'm', members: [{ chave: 'Mage|A|third', role: 'dps' }, { chave: 'Archer|B|third', role: 'suporte' }, ...free(2)], limits: LIM, depth: 'rapido' });
    }
    if (on('torre')) {
      for (const depth of D) await smart(`torre · ${depth}`, { goal: { goal: 'torre' }, gender: 'm', members: free(4), limits: LIM, depth });
      await smart('torre · completo · substituição anterior', { goal: { goal: 'torre' }, gender: 'm', members: free(4), limits: LIM, depth: 'completo', substituteAll: true });
    }
    if (on('wb')) {
      await smart('wb-morocc-principal · rapido', { goal: { goal: 'worldBoss', bossId: 'morocc', focus: 'principal' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' });
      await smart('wb-freyja-party · rapido', { goal: { goal: 'worldBoss', bossId: 'freyja', focus: 'party' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' });
    }
    if (on('gb')) {
      await smart('gb-kades-principal · rapido', { goal: { goal: 'guildBoss', bossId: 'kades', focus: 'principal' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' });
      await smart('gb-gioia-party · rapido', { goal: { goal: 'guildBoss', bossId: 'gioia', focus: 'party' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' });
    }
    if (on('exaustiva')) {
      const pool = ['Swordman|A|third', 'Mage|A|third', 'Acolyte|A|third', 'Archer|B|third', 'Taekwon|B|third'];
      for (const depth of D) await smart(`exaustiva-reduzida · ${depth}`, { goal: { goal: 'dpsParty' }, gender: 'm', members: free(3), limits: LIM, depth, classPool: pool, exhaustiveCheck: true });
    }
  }, 12 * 3600_000);
});
