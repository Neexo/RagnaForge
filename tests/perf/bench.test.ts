// Benchmark do gerador (qualidade × tempo). Só roda com RF_BENCH=<rótulo>:
//   RF_BENCH=antes npx vitest run tests/perf/bench.test.ts
//   RF_BENCH=gemas RF_BENCH_GEMS=mythic …  (gerador com gemas até essa raridade)
// Grava tests/perf/bench-<rótulo>.json com nota, métricas, avaliações e tempo de cada configuração,
// todas nas mesmas condições (mesma classe, nível, objetivo, alvo, limites e orçamento).
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, type GenOptions, type Objective } from '../../src/engine/optimizer';
import { skillTotalCost, totalSkillPoints, findClass } from '../../src/engine/rules';

const label = process.env.RF_BENCH;
export const BENCH: [string, Objective, number?][] = [
  ['Swordman|A|third', 'dps'], ['Mage|A|third', 'dps'], ['Archer|A|third', 'dps'], ['Thief|A|third', 'dps'],
  ['Acolyte|A|third', 'suporte'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque'], ['Merchant|A|third', 'suporte'],
  ['Swordman|A|second', 'dps', 60],
];

describe.skipIf(!label)('benchmark do gerador', () => {
  it('roda as configurações', async () => {
    loadData();
    const out: Record<string, unknown>[] = [];
    for (const depth of [2, 1] as const) {
      for (const [chave, objective, lv] of BENCH) {
        const o: GenOptions = {
          chave, gender: 'm', lv, objective, picks: undefined as never, allowMythicEquip: true, allowMythicCards: true,
          maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth, fresh: true, gemMax: (process.env.RF_BENCH_GEMS ?? 'none') as GenOptions['gemMax'],
        } as GenOptions;
        const r = await generate(o);
        const sp = Object.entries(r.build.skillLv).reduce((s, [id, l]) => s + skillTotalCost(id, l), 0);
        const row = {
          chave, objective, lv: lv ?? null, depth, score: r.score, dps: r.metrics.dps, dpsBoss: r.metrics.dpsBoss, ehp: r.metrics.ehp,
          heal: r.metrics.heal, potency: r.metrics.potency, evaluations: r.evaluations, seconds: r.seconds, complete: r.complete,
          skillPoints: sp, skillPointsGame: totalSkillPoints(findClass(chave, 'm')!.fase),
        };
        out.push(row);
        console.log(JSON.stringify(row));
      }
    }
    fs.writeFileSync(path.join(__dirname, `bench-${label}.json`), JSON.stringify(out, null, 2));
  }, 1800000);
});
