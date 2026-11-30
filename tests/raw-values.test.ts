// Valores brutos × efetivos (tetos do jogo confirmados no código oficial: recarga 60% CDR_MAX,
// redução de dano 60% DMG_RED_MAX, penetração 70% Fe, crítico 95% j5). Os brutos são só para
// análise: o combate continua usando os efetivos.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds-extra.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate } from '../src/engine/build';

const data = loadData();
describe('valores brutos e efetivos', () => {
  it('tetos lidos dos dados batem com o código oficial', () => {
    expect(data.game.combatCaps.HARD_CAPS.CDR_MAX).toBe(0.6);
    expect(data.game.combatCaps.HARD_CAPS.DMG_RED_MAX).toBe(0.6);
    expect(data.game.scalars.pierceCap).toBe(0.7);
    expect((data.game.scalars as unknown as { critCap: number }).critCap).toBe(0.95);
  });
  it('efetivo = min(bruto, teto) em todas as builds de referência', async () => {
    for (const b of fixture.builds) {
      const ev = evaluate({ ...(await decodeHash(b.hash))!.build, alvo: undefined });
      const raw = ev.fight.sheet.raw!;
      expect(ev.fight.sheet.gear.cdr).toBeCloseTo(Math.min(raw.cdr, raw.cdrCap), 12);
      expect(ev.fight.sheet.gear.dmg_red).toBeCloseTo(Math.min(raw.dmgRed, raw.dmgRedCap), 12);
      expect(ev.fight.critRate).toBeCloseTo(Math.min(raw.crit, raw.critCap), 12);
      for (const p of raw.pierce) {
        const core = ev.fight.sheet.rotation.find((r) => r.core.skill_id === p.skill || r.core.skill_id === data.skillById[p.skill]?.skill_id);
        if (core) expect(core.core.def_pierce).toBeCloseTo(Math.min(p.raw, p.cap), 12);
      }
    }
  });
});
