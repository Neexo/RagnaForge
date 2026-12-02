// Benchmark do Gerador Inteligente de Composições × gerador de party anterior (mesmas condições).
// Só roda com RF_BENCH_SMART=<grupo> (a, b, c ou all):
//   RF_BENCH_SMART=a npx vitest run tests/perf/bench-smart.test.ts
// Condições: Homem, nível 175 (teto), equipamentos e cartas até Míticos, sem gemas, refino +20, despertar ★10,
// alvo = chefe da faixa (DPS Principal/Party/Torre) ou o chefe escolhido (World/Guild Boss). Node, sem
// paralelismo (no navegador o gerador usa até 4 Web Workers). Grava tests/perf/bench-smart-<grupo>.json.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, type GenOptions } from '../../src/engine/optimizer';
import { generateParty, type PartyCfg } from '../../src/engine/party';
import { className, contributions, evalGoal, type GoalCfg } from '../../src/engine/endgame';
import { clearCandidateCache, generateSmartParty, type Depth, type SmartCfg, type SmartResult } from '../../src/engine/smartParty';
import type { BuildState } from '../../src/engine/build';

const group = process.env.RF_BENCH_SMART;
const LIM = { eqMax: 'mythic' as const, cardMax: 'mythic' as const, gemMax: 'none' as const, maxRefine: 20, maxAwaken: 10 };
const base = (chave: string): GenOptions => ({ chave, gender: 'm', objective: 'dps', allowMythicEquip: true, allowMythicCards: true, useCards: true, gemMax: 'none', maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth: 2, fresh: true });
const free = (n: number) => Array.from({ length: n }, () => ({ chave: 'auto' as const, role: 'auto' as const }));

/** pico de memória do processo durante a execução */
async function withMem<T>(fn: () => Promise<T>): Promise<{ r: T; peakMB: number; seconds: number }> {
  let peak = process.memoryUsage().heapUsed;
  const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().heapUsed); }, 200);
  const t0 = performance.now();
  try {
    const r = await fn();
    return { r, peakMB: Math.round(peak / 1e6), seconds: +((performance.now() - t0) / 1000).toFixed(1) };
  } finally { clearInterval(iv); }
}

const describeComp = (builds: BuildState[], roles: string[], goal: GoalCfg) => {
  const ev = evalGoal(builds, goal, { roles });
  const c = contributions(builds, { ...goal, main: ev.main >= 0 ? ev.main : undefined }, roles);
  return {
    classes: builds.map(className), roles,
    dpsSolo: ev.members.map((m) => Math.round(m.dpsSolo)), dpsTeam: ev.members.map((m) => Math.round(m.dpsTeam)),
    agi: ev.members.map((m) => Math.round(m.agi)),
    main: ev.main, mainDps: Math.round(ev.mainDps), teamDps: Math.round(ev.teamDps), teamPack: Math.round(ev.teamPack),
    heal: Math.round(ev.teamHeal), survival: Math.round(ev.survival), primary: ev.primary, primaryKind: ev.primaryKind, windowDamage: ev.windowDamage, score: ev.score,
    agiShort: ev.agiShort.length,
    supportsGain: c.noBuffs > 0 ? c.full / c.noBuffs - 1 : 0,
    marginal: c.members.map((m) => ({ cls: className(builds[m.i]), marginal: Math.round(m.marginal), allyGain: Math.round(m.allyGain), perAlly: m.perAlly.map((x) => ({ to: className(builds[x.j]), pct: +(x.pct * 100).toFixed(1) })) })),
    interaction: Math.round(c.interaction),
    supports: builds.map((b) => (b.lo.supports ?? []).join(',')),
    cores: builds.map((b) => (b.lo.cores ?? []).join(',')),
  };
};

async function runSmart(label: string, cfg: SmartCfg) {
  clearCandidateCache();
  const { r, peakMB, seconds } = await withMem(() => generateSmartParty(cfg, { generate: (o) => generate(o) }));
  const res = r as SmartResult;
  const best = describeComp(res.best.members.map((m) => m.build), res.best.members.map((m) => m.role), cfg.goal);
  const alts = res.alternatives.map((a) => ({ classes: a.members.map((m) => className(m.build)), roles: a.members.map((m) => m.role), primary: a.eval.primary, refined: a.refined }));
  console.log(`[${label}] ${seconds}s · ${best.classes.map((c, i) => `${c}(${best.roles[i]})`).join(' + ')} · primário ${best.primary.toExponential(4)} · aval ${res.stats.evaluations} · comps ${res.stats.compositions} · gerações ${res.stats.generations} · pico ${peakMB} MB`);
  return { label, kind: 'novo', depth: cfg.depth, seconds, peakMB, stats: res.stats, best, alternatives: alts, notes: res.notes };
}

async function runOld(label: string, cfg: PartyCfg, goal: GoalCfg) {
  const { r, peakMB, seconds } = await withMem(() => generateParty(cfg, { generate: (o) => generate(o) }));
  const res = r!;
  const best = describeComp(res.members.map((m) => m.build), res.members.map((m) => (m.role === 'dps' || m.role === 'hibrido' || m.role === 'tanque' ? 'dps' : m.role)), goal);
  console.log(`[${label}] ${seconds}s · ${best.classes.join(' + ')} · primário ${best.primary.toExponential(4)} · aval ${res.evaluations} · pico ${peakMB} MB`);
  return { label, kind: 'anterior', seconds, peakMB, stats: { evaluations: res.evaluations, runnersUp: res.runnersUp.length }, best };
}

const out: Record<string, unknown>[] = [];
const save = () => fs.writeFileSync(path.join(__dirname, `bench-smart-${group}.json`), JSON.stringify(out, null, 1));

describe.skipIf(!group)('benchmark do gerador inteligente', () => {
  it('roda os cenários', async () => {
    loadData();
    const want = (g: string) => group === 'all' || group === g;

    if (want('a')) {
      // 1) Rune Knight (gerado pelo gerador individual, mesmas condições) mantido como DPS principal
      const rk = (await generate(base('Swordman|A|third'))).build;
      const goal: GoalCfg = { goal: 'dpsPrincipal', main: 0 };
      out.push(await runOld('rk-principal · anterior', { objective: 'dps', gender: 'm', members: [{ chave: rk.chave, role: 'dps', keep: rk }, ...free(3)], limits: LIM, main: 0 }, goal)); save();
      for (const depth of ['rapido', 'completo'] as Depth[]) {
        out.push(await runSmart(`rk-principal · ${depth}`, { goal, gender: 'm', members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...free(3)], limits: LIM, depth })); save();
      }
      // 2) DPS mágico como principal (classe travada, build reotimizada com a party)
      out.push(await runSmart('warlock-principal · rapido', { goal: { goal: 'dpsPrincipal', main: 0 }, gender: 'm', members: [{ chave: 'Mage|A|third', role: 'dps' }, ...free(3)], limits: LIM, depth: 'rapido' })); save();
      // 3) DPS físico à distância como principal
      out.push(await runSmart('ranger-principal · rapido', { goal: { goal: 'dpsPrincipal', main: 0 }, gender: 'm', members: [{ chave: 'Archer|A|third', role: 'dps' }, ...free(3)], limits: LIM, depth: 'rapido' })); save();
    }

    if (want('b')) {
      // 4) DPS da Party do zero (4) × gerador anterior (todas as vagas automáticas)
      const goal: GoalCfg = { goal: 'dpsParty' };
      out.push(await runOld('party-zero · anterior', { objective: 'dps', gender: 'm', members: free(4).map(() => ({ chave: 'auto', role: 'auto' as const })), limits: LIM }, goal)); save();
      for (const depth of ['rapido', 'completo'] as Depth[]) {
        out.push(await runSmart(`party-zero · ${depth}`, { goal, gender: 'm', members: free(4), limits: LIM, depth })); save();
      }
      // 5) referência exaustiva em cenário reduzido (5 classes, 3 vagas, todas as distribuições)
      const pool = ['Swordman|A|third', 'Mage|A|third', 'Acolyte|A|third', 'Archer|B|third', 'Taekwon|B|third'];
      for (const depth of ['rapido', 'completo'] as Depth[]) {
        out.push(await runSmart(`exaustiva-reduzida · ${depth}`, { goal, gender: 'm', members: free(3), limits: LIM, depth, classPool: pool, exhaustiveCheck: true })); save();
      }
    }

    if (want('c')) {
      // 6) Torre (2 DPS + 2 suportes, AGI ≥ 130)
      for (const depth of ['rapido', 'completo'] as Depth[]) {
        out.push(await runSmart(`torre · ${depth}`, { goal: { goal: 'torre' }, gender: 'm', members: free(4), limits: LIM, depth })); save();
      }
      // 7) World Boss e Guild Boss
      out.push(await runSmart('wb-morocc-principal · rapido', { goal: { goal: 'worldBoss', bossId: 'morocc', focus: 'principal' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' })); save();
      out.push(await runSmart('wb-freyja-party · rapido', { goal: { goal: 'worldBoss', bossId: 'freyja', focus: 'party' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' })); save();
      out.push(await runSmart('gb-kades-principal · rapido', { goal: { goal: 'guildBoss', bossId: 'kades', focus: 'principal' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' })); save();
      out.push(await runSmart('gb-gioia-party · rapido', { goal: { goal: 'guildBoss', bossId: 'gioia', focus: 'party' }, gender: 'm', members: free(4), limits: LIM, depth: 'rapido' })); save();
    }
  }, 6 * 3600_000);
});
