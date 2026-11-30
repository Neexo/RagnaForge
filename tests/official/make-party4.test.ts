// Gera as composições de 4 heróis para conferir no modo GRUPO do simulador oficial (só sob demanda):
//   RF_MAKE_PARTY4=1 npx vitest run tests/official/make-party4.test.ts
// Usa builds já conferidas individualmente (fixtures/official-builds.json). O link leva g = 4.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import fixture from '../fixtures/official-builds.json';
import { loadData } from '../helpers';
import { decodeHash, encodeHashMany } from '../../src/utils/share';

loadData();
const COMPS: [string, string[]][] = [
  ['Rune Knight + Arch Bishop + Sorcerer + Sura', ['Swordman|A|third', 'Acolyte|A|third', 'Mage|B|third', 'Acolyte|B|third']],
  ['Ranger + Warlock + Arch Bishop + Genetic', ['Archer|A|third', 'Mage|A|third', 'Acolyte|A|third', 'Merchant|B|third']],
];
describe.skipIf(!process.env.RF_MAKE_PARTY4)('composições de 4 heróis para o oficial', () => {
  it('grava tests/fixtures/official-party4-candidates.json', async () => {
    const out = [];
    for (const [nome, chaves] of COMPS) {
      const builds = await Promise.all(chaves.map(async (c) => (await decodeHash(fixture.builds.find((b) => b.chave === c)!.hash))!.build));
      out.push({ nome, heroes: builds.length, hash: await encodeHashMany(builds, builds.length) });
    }
    fs.writeFileSync(path.resolve(__dirname, '../fixtures/official-party4-candidates.json'), JSON.stringify(out, null, 1));
  });
});
