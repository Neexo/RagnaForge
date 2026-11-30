// Benchmark da party (tempo, avaliações e DPS da equipe) com 1, 2, 3 e 4 heróis, sem e com gemas.
// Só roda com RF_BENCH_PARTY=<rótulo>:  RF_BENCH_PARTY=ramo npx vitest run tests/perf/bench-party.test.ts
// Mesmas condições em todas: Rune Knight de referência mantido como principal + vagas com classe fixa
// (Arch Bishop suporte, Sorcerer e Sura em função automática), gerador em profundidade 1 (como na party),
// sem paralelismo (no navegador as candidatas rodam em vários Web Workers).
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import fixture from '../fixtures/official-builds.json';
import { loadData } from '../helpers';
import { decodeHash } from '../../src/utils/share';
import { generate } from '../../src/engine/optimizer';
import { generateParty, type MemberCfg } from '../../src/engine/party';

const label = process.env.RF_BENCH_PARTY;
describe.skipIf(!label)('benchmark da party', () => {
  it('1 a 4 heróis, sem e com gemas', async () => {
    loadData();
    const rk = (await decodeHash(fixture.builds.find((b) => b.chave === 'Swordman|A|third')!.hash))!.build;
    const slots: MemberCfg[] = [
      { chave: rk.chave, role: 'dps', keep: rk },
      { chave: 'Acolyte|A|third', role: 'suporte' },
      { chave: 'Mage|B|third', role: 'auto' },
      { chave: 'Acolyte|B|third', role: 'auto' },
    ];
    const out: Record<string, unknown>[] = [];
    for (const gemMax of ['none', 'mythic'] as const) {
      for (const n of [1, 2, 3, 4]) {
        let gens = 0;
        const t0 = performance.now();
        const r = await generateParty(
          { objective: 'dps', gender: 'm', members: slots.slice(0, n), limits: { eqMax: 'mythic', cardMax: 'mythic', gemMax, maxRefine: 20, maxAwaken: 10 } },
          { generate: (o) => { gens++; return generate(o); } },
        );
        const row = { gemMax, n, seconds: (performance.now() - t0) / 1000, generations: gens, evaluations: r!.evaluations, teamDps: r!.eval.teamDpsBoss, mainDps: r!.eval.members[0].dpsBoss };
        out.push(row);
        console.log(JSON.stringify(row));
      }
    }
    fs.writeFileSync(path.join(__dirname, `bench-party-${label}.json`), JSON.stringify(out, null, 2));
  }, 3600000);
});
