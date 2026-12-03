// Referência do simulador OFICIAL para a regra nova do build de 03/12/2026 (gamedata-Cy6pI_GL.js): a Core principal
// recebe o elemento escolhido (aqui: o espírito do Ventus do Sorcerer), contra o Ifrit (Fogo).
// Capturado com scripts/official-capture.mjs (tests/fixtures/official-elemento.json). Sem o ajuste no motor, os
// três espíritos diferentes de Vento davam outro DPS (ex.: Fogo 46.843.333.891.244,6 × oficial 46.948.981.075.743).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-elemento.json';
import { loadData } from './helpers';
import { evaluate } from '../src/engine/build';
import { decodeHash } from '../src/utils/share';

loadData();

describe('elemento da Core principal (oficial, build de 03/12/2026)', () => {
  for (const b of fixture.builds) {
    it(b.nome, async () => {
      const build = (await decodeHash(b.hash))!.build;
      const ev = evaluate(build);
      expect(build.cia.elem).toBeTruthy();
      expect(Math.abs(ev.fight.dps / b.oficial!.dps - 1)).toBeLessThan(1e-9);
      expect(ev.sheet.maxHp).toBe(b.oficial!.maxHp);
    });
  }
});
