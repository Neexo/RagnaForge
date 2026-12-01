// Benchmark de qualidade das gemas. Só roda com RF_BENCH_GEMS_LABEL=<rótulo>:
//   RF_BENCH_GEMS_LABEL=v1 npx vitest run tests/perf/bench-gems.test.ts
// Mesmas configurações para todas as versões (classe, nível, objetivo, alvo, limites, profundidade).
// Grava tests/perf/bench-gems-<rótulo>.json: casas, gemas, linhas, desperdício, métricas, tempo, avaliações.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, type GenOptions, type Objective } from '../../src/engine/optimizer';
import { gemLineCount, gemScale, gemSockets, gemStatus, gemSums } from '../../src/engine/gems';
import { toHero, type BuildState } from '../../src/engine/build';

const label = process.env.RF_BENCH_GEMS_LABEL;
const CONFIGS: [string, Objective, number?][] = [
  ['Swordman|A|third', 'dps'], ['Mage|A|third', 'dps'], ['Archer|A|third', 'dps'], ['Thief|A|third', 'dps'],
  ['Acolyte|A|third', 'suporte'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque'], ['Merchant|A|third', 'suporte'],
  ['Swordman|A|second', 'dps', 60],
];
const RUNS: { gemMax: 'epic' | 'legendary' | 'mythic'; depth: 1 | 2 }[] = [
  { gemMax: 'epic', depth: 1 }, { gemMax: 'legendary', depth: 1 }, { gemMax: 'mythic', depth: 1 }, { gemMax: 'mythic', depth: 2 },
];

/** contagem das casas e linhas da build (independe da versão do gerador) */
export function gemCoverage(b: BuildState) {
  let sockets = 0, gems = 0, lines = 0, capacity = 0, emptySockets = 0;
  for (const p of Object.values(b.eq)) {
    if (!p) continue;
    const n = gemSockets(p.aegis);
    const gs = (p.gemas ?? []).filter((g) => g.l.length);
    sockets += n; gems += gs.length; emptySockets += Math.max(0, n - gs.length);
    for (const g of gs) { lines += g.l.length; capacity += gemLineCount(g.r); }
  }
  const h = toHero(b);
  const sums = gemSums(h);
  const sc = gemScale(h) ?? {};
  // desperdício em "linhas Míticas cheias": o que soma além do que rende (teto da soma por status e por família)
  let waste = 0;
  for (const [s, v] of Object.entries(sums)) { const r = sc[s] ?? 1; if (r < 1) waste += (v * (1 - r)) / (gemStatus(s)?.faixa.mythic?.[1] ?? 1); }
  return { sockets, gems, emptySockets, lines, lineCapacity: capacity, freeLines: capacity - lines, wasteLines: Math.round(waste * 1000) / 1000 };
}

describe.skipIf(!label)('benchmark das gemas', () => {
  it('roda as configurações', async () => {
    loadData();
    const out: Record<string, unknown>[] = [];
    for (const run of RUNS) for (const [chave, objective, lv] of CONFIGS) {
      const o = { chave, gender: 'm', lv, objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth: run.depth, fresh: true, gemMax: run.gemMax } as GenOptions;
      const r = await generate(o);
      const rep = (r as unknown as { gemReport?: { free: { reason: string; lines: number }[]; flexible?: number } }).gemReport;
      const row = {
        chave, objective, lv: lv ?? null, gemMax: run.gemMax, depth: run.depth, ...gemCoverage(r.build),
        flexibleLines: rep?.flexible ?? null,
        freeReasons: rep ? rep.free.reduce((a, f) => ({ ...a, [f.reason]: (a[f.reason] ?? 0) + f.lines }), {} as Record<string, number>) : null,
        score: r.score, dps: r.metrics.dps, dpsBoss: r.metrics.dpsBoss, ehp: r.metrics.ehp, ehpMag: r.metrics.ehpMag,
        heal: r.metrics.heal, potency: r.metrics.potency, partyBuffs: r.metrics.partyBuffs, evaluations: r.evaluations, seconds: r.seconds,
        layout: (Object.entries(r.build.eq) as [string, BuildState['eq'][keyof BuildState['eq']]][]).map(([s, p]) => `${s}:${(p?.gemas ?? []).map((g) => g.l.map((l) => `${l.s}=${l.v}`).join(',')).join('|')}`).join(' '),
      };
      out.push(row);
      console.log(JSON.stringify({ ...row, layout: undefined }));
    }
    fs.writeFileSync(path.join(__dirname, `bench-gems-${label}.json`), JSON.stringify(out, null, 2));
  }, 3600000);
});
