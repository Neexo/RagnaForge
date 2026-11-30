// Regressão contra o simulador oficial: 14 builds reais (classes, fases e
// mecânicas variadas) abertas no simulador oficial em 30/11/2026. Os valores
// exibidos lá estão em fixtures/official-builds.json. Aqui cada link é
// decodificado pelo nosso codec e recalculado pelo nosso motor.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate } from '../src/engine/build';

loadData();

describe('motor = simulador oficial (ficha, intervalo, DPS, arquétipo)', () => {
  for (const b of fixture.builds) {
    it(b.chave, async () => {
      const r = await decodeHash(b.hash);
      expect(r).not.toBeNull();
      const ev = evaluate(r!.build);
      const o = b.oficial;
      for (const k of ['maxHp', 'maxSp', 'atk', 'matk', 'def', 'mdef', 'hit', 'flee', 'crit'] as const)
        expect(Math.round((ev.sheet as any)[k]), k).toBe(o[k]);
      expect(ev.sheet.interval).toBe(o.interval);
      expect(Math.round(ev.fight.dps)).toBe(o.dps);
      const win = ev.arch.filter((a) => a.ok).sort((x, y) => y.valor - x.valor)[0];
      const label = win ? `${win.nome} ×${win.mult.toFixed(2).replace('.', ',')}` : 'nenhum ativo ×1,00';
      expect(label).toBe(o.arquetipo);
      const det = `por golpe ${ev.fight.perCast.toLocaleString('pt-BR')}`;
      expect(o.detalhe.startsWith(det), `${det} | ${o.detalhe}`).toBe(true);
    });
  }
});
