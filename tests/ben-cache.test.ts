// Cache exato do dano do beneficiário (otimização de desempenho do suporte com beneficiários):
// a mesma geração com e sem o cache dá a MESMA build e a mesma nota; mede o tempo das duas.
import { beforeAll, expect, it } from 'vitest';
import fixture4 from './fixtures/official-party4.json';
import { loadData } from './helpers';
import { decodeHashAll } from '../src/utils/share';
import { generate, setBeneficiaryCache, type GenOptions } from '../src/engine/optimizer';
import type { BuildState } from '../src/engine/build';

loadData();
let p: BuildState[] = [];
beforeAll(async () => { p = (await decodeHashAll(fixture4.parties[0].hash)).map((r) => r.build); });

it('suporte com dois beneficiários: com e sem cache, build idêntica', async () => {
  const o: GenOptions = { chave: 'Archer|B|third', gender: 'm', objective: 'suporte', allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true, beneficiaries: [p[0], p[3]], allies: [p[1]] };
  setBeneficiaryCache(false);
  let t = performance.now();
  const off = await generate(o);
  const tOff = (performance.now() - t) / 1000;
  setBeneficiaryCache(true);
  t = performance.now();
  const on = await generate(o);
  const tOn = (performance.now() - t) / 1000;
  console.log(`sem cache ${tOff.toFixed(1)} s · com cache ${tOn.toFixed(1)} s (${((1 - tOn / tOff) * 100).toFixed(0)}% menos)`);
  expect(JSON.stringify(on.build)).toBe(JSON.stringify(off.build));
  expect(on.score).toBe(off.score);
}, 600_000);
