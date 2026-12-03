// Candidatas para validar no simulador oficial a regra do build de 03/12/2026: a Core principal recebe o elemento
// do espírito escolhido (Ventus do Sorcerer). Só roda com RF_MAKE_ELEMENTO=1; grava
// tests/fixtures/official-elemento-candidates.json (capturar com scripts/official-capture.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate } from '../../src/engine/optimizer';
import { classList } from '../../src/engine/rules';
import { encodeHash } from '../../src/utils/share';
import { evaluate, type BuildState } from '../../src/engine/build';

describe.skipIf(!process.env.RF_MAKE_ELEMENTO)('candidatas: elemento da Core principal', () => {
  it('gera', async () => {
    loadData();
    const sorc = classList('m').find((c) => c.nome.startsWith('Sorcerer'))!;
    const r = await generate({ chave: sorc.chave, gender: 'm', objective: 'dps', cores: ['SO_SUMMON_VENTUS'], allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true });
    const out = [];
    for (const elem of ['WIND', 'FIRE', 'WATER', 'EARTH']) {
      const b: BuildState = { ...r.build, cia: { ...r.build.cia, elem }, alvo: 'mvp-1832' };
      const ev = evaluate(b);
      out.push({ nome: `Sorcerer · Ventus · espírito ${elem}`, chave: sorc.chave, config: `cores ${b.lo.cores?.join(',')} elem=${elem}`, hash: await encodeHash(b), previsto: { dps: ev.fight.dps, maxHp: ev.sheet.maxHp } });
    }
    fs.writeFileSync(path.join(__dirname, '../fixtures/official-elemento-candidates.json'), JSON.stringify(out, null, 1));
    console.log(out.map((x) => `${x.nome}: ${x.previsto.dps.toFixed(1)}`).join('\n'));
  }, 600000);
});
