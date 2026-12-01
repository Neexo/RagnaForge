// Gerador com gemas: só gemas válidas no jogo, nota nunca pior que sem gemas, cadeados respeitados.
import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { generate, type GenOptions, type Objective } from '../src/engine/optimizer';
import { gemLineCount, gemProblems, gemSockets, gemTypeOfItem, gemRarityRank } from '../src/engine/gems';
import type { BuildState } from '../src/engine/build';
import type { EquipSlot } from '../src/types/game';

loadData();
const base = (chave: string, objective: Objective, extra: Partial<GenOptions> = {}): GenOptions => ({
  chave, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth: 1, ...extra,
});
function legalGems(b: BuildState, max: string) {
  for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq']['acc1']>][]) {
    const gs = p.gemas ?? [];
    if (!gs.length) continue;
    const t = gemTypeOfItem(p.aegis)!;
    expect(t, slot).toBeTruthy();
    expect(gs.length, slot).toBeLessThanOrEqual(gemSockets(p.aegis));
    gs.forEach((g, i) => {
      expect(gemProblems(g, t, gs.filter((_, k) => k !== i)), `${slot} gema ${i}`).toEqual([]);
      expect(gemRarityRank(g.r)).toBeLessThanOrEqual(gemRarityRank(max));
      expect(g.l.length).toBeLessThanOrEqual(gemLineCount(g.r));
    });
  }
}

describe('gerador com gemas', () => {
  for (const [chave, objective] of [['Mage|A|third', 'dps'], ['Acolyte|A|third', 'suporte'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque']] as [string, Objective][]) {
    it(`${chave} · ${objective}: gemas válidas e nota ≥ sem gemas`, async () => {
      const sem = await generate(base(chave, objective));
      const com = await generate(base(chave, objective, { gemMax: 'mythic' }));
      expect(Object.values(sem.build.eq).some((p) => p?.gemas?.length)).toBe(false);
      expect(Object.values(com.build.eq).some((p) => p?.gemas?.length)).toBe(true);
      legalGems(com.build, 'mythic');
      expect(com.score).toBeGreaterThanOrEqual(sem.score - 1e-9);
    }, 300000);
  }

  it('raridade máxima Épica: só gemas Épicas, 2 linhas', async () => {
    const r = await generate(base('Mage|A|third', 'dps', { gemMax: 'epic' }));
    legalGems(r.build, 'epic');
    for (const p of Object.values(r.build.eq)) for (const g of p?.gemas ?? []) { expect(g.r).toBe('epic'); expect(g.l.length).toBeLessThanOrEqual(2); expect(g.l.length).toBeGreaterThan(0); }
  }, 300000);

  it('gema travada e linha travada ficam como estão', async () => {
    const first = await generate(base('Mage|A|third', 'dps', { gemMax: 'mythic' }));
    const slot = (Object.keys(first.build.eq) as EquipSlot[]).find((s) => (first.build.eq[s]?.gemas?.length ?? 0) > 0)!;
    const b0: BuildState = JSON.parse(JSON.stringify(first.build));
    // troca a gema 0 por uma escolha "ruim" mas válida e trava; trava a linha 1 da gema 1 (se houver)
    const t = gemTypeOfItem(b0.eq[slot]!.aegis)!;
    const weak = { r: 'epic' as const, l: [{ s: 'sp', v: 120 }] };
    expect(gemProblems(weak, t)).toEqual([]);
    b0.eq[slot]!.gemas![0] = weak;
    const locks = { slots: [slot], gems: [`${slot}:0`, ...(b0.eq[slot]!.gemas![1] ? [`${slot}:1:0`] : [])] };
    const lineKept = b0.eq[slot]!.gemas![1]?.l[0];
    const r = await generate(base('Mage|A|third', 'dps', { gemMax: 'mythic', base: b0, locks, fresh: false }));
    expect(r.build.eq[slot]!.gemas![0]).toEqual(weak);
    if (lineKept) expect(r.build.eq[slot]!.gemas![1].l).toContainEqual(lineKept);
    legalGems(r.build, 'mythic');
  }, 300000);

  it('"Sem" remove as gemas não travadas da build de partida', async () => {
    const first = await generate(base('Mage|A|third', 'dps', { gemMax: 'mythic' }));
    const r = await generate(base('Mage|A|third', 'dps', { gemMax: 'none', base: first.build, fresh: false }));
    expect(Object.values(r.build.eq).some((p) => p?.gemas?.length)).toBe(false);
  }, 300000);
});
