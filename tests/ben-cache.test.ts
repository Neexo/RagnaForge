// Cache exato do dano do beneficiário (otimização de desempenho do gerador com beneficiários):
// a mesma geração com e sem o cache dá a MESMA build e a mesma nota, em composições, objetivos e classes
// diferentes. Mede o tempo das duas.
import { beforeAll, describe, expect, it } from 'vitest';
import fixture4 from './fixtures/official-party4.json';
import { loadData } from './helpers';
import { decodeHashAll } from '../src/utils/share';
import { generate, setBeneficiaryCache, type GenOptions } from '../src/engine/optimizer';
import { goalTarget } from '../src/engine/endgame';
import type { BuildState } from '../src/engine/build';

loadData();
let a: BuildState[] = []; // Rune Knight, Arch Bishop, Sorcerer, Sura
let b: BuildState[] = []; // Ranger, Warlock, Arch Bishop, Genetic
beforeAll(async () => {
  a = (await decodeHashAll(fixture4.parties[0].hash)).map((r) => r.build);
  b = (await decodeHashAll(fixture4.parties[1].hash)).map((r) => r.build);
});
const base = (chave: string, objective: GenOptions['objective'], extra: Partial<GenOptions>): GenOptions => ({
  chave, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true, ...extra,
});

async function both(o: GenOptions) {
  setBeneficiaryCache(false);
  let t = performance.now();
  const off = await generate(o);
  const tOff = (performance.now() - t) / 1000;
  setBeneficiaryCache(true);
  t = performance.now();
  const on = await generate(o);
  const tOn = (performance.now() - t) / 1000;
  console.log(`${o.chave} ${o.objective}: sem cache ${tOff.toFixed(1)} s · com cache ${tOn.toFixed(1)} s (${((1 - tOn / tOff) * 100).toFixed(0)}% menos)`);
  expect(JSON.stringify(on.build)).toBe(JSON.stringify(off.build));
  expect(on.score).toBe(off.score);
  expect(on.metrics.benefDps).toBe(off.metrics.benefDps);
  expect(on.agi.ok).toBe(true);
}

describe('cache do beneficiário não muda o resultado', () => {
  it('Minstrel suporte, dois beneficiários (soma), um aliado', () => both(base('Archer|B|third', 'suporte', { beneficiaries: [a[0], a[3]], allies: [a[1]] })), 600_000);
  it('Arch Bishop cura, dois DPS da Torre (média geométrica)', () => both(base('Acolyte|A|third', 'cura', { beneficiaries: [b[0], b[1]], benefMode: 'geo', allies: [a[2]] })), 600_000);
  it('Sorcerer suporte contra o World Boss (alvo explícito), um beneficiário', () => both(base('Mage|B|third', 'suporte', { beneficiaries: [b[1]], targetOverride: goalTarget({ goal: 'worldBoss', bossId: 'freyja' }, 175) })), 600_000);
  it('Soul Reaper híbrido com gemas Míticas, beneficiários de dano', () => both(base('Taekwon|B|third', 'hibrido', { beneficiaries: [a[0], b[0]], allies: [a[1]], gemMax: 'mythic' })), 900_000);
});
