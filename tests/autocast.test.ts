// Autoconjurações: separação exata do DPS (pelo motor) e nomes.
import { describe, expect, it } from 'vitest';
import extra from './fixtures/official-builds-extra.json';
import old from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate, targetOf } from '../src/engine/build';
import { autocastSplit, combatSheet, fightOnSheet, partyBuffs } from '../src/engine/calculator';
import { autocastInfo, autocastPct, foodBuffs } from '../src/engine/rules';

const data = loadData();
describe('autoconjurações', () => {
  it('separação: total = habilidades + autoconjurações, e o total é o DPS validado', async () => {
    let withAuto = 0;
    for (const h of [...old.builds.map((b) => b.hash), ...extra.builds.map((b) => b.hash)]) {
      const b = (await decodeHash(h))!.build;
      const ev = evaluate(b);
      const t = targetOf(b);
      const s = autocastSplit(ev.hero, t.mob, t.chefe, ev.buffs);
      expect(s.total).toBeCloseTo(ev.fight.dps, 3);
      expect(s.skills + s.auto).toBeCloseTo(s.total, 3);
      if (s.autocastPct > 0) { withAuto++; expect(s.auto).toBeGreaterThan(0); }
    }
    expect(withAuto).toBeGreaterThan(0);
  });

  it('o DPS é linear no multiplicador de autoconjuração (por isso a divisão por fonte é exata)', async () => {
    for (const h of [...old.builds.map((b) => b.hash), ...extra.builds.map((b) => b.hash)]) {
      const b = (await decodeHash(h))!.build;
      const ev = evaluate(b);
      const l = combatSheet(ev.hero, [...partyBuffs([ev.hero], ev.hero), ...foodBuffs(b.com)]);
      const p = l.gear.autocast_pct ?? 0;
      if (!p) continue;
      const at = (k: number) => {
        const g = <T extends object>(x: T) => ({ ...x, autocast_pct: p * k });
        return fightOnSheet({ ...l, gear: g(l.gear), rotation: l.rotation?.map((r) => ({ ...r, gear: r.gear ? g(r.gear) : r.gear })) }, ev.hero.baseLevel, ev.target.mob, ev.target.chefe).dps;
      };
      const d0 = at(0), d5 = at(0.5), d1 = at(1);
      expect(d1 - d5).toBeCloseTo(d5 - d0, 0);
    }
  });

  it('a soma das fontes conhecidas não passa do multiplicador total do motor', async () => {
    for (const h of [...old.builds.map((b) => b.hash), ...extra.builds.map((b) => b.hash)]) {
      const b = (await decodeHash(h))!.build;
      const ev = evaluate(b);
      let sum = 0;
      for (const p of Object.values(b.eq)) if (p) for (const src of [p.aegis, ...p.cards]) for (const a of (data.items.equip[src] ?? data.items.cards[src])?.proc?.autocast ?? []) sum += autocastPct(a);
      expect(sum).toBeLessThanOrEqual((ev.extra.autocast ?? 0) + 1e-9);
    }
  });

  it('nomes: só de fontes confiáveis (árvore, id legado, tabela de autoconjuração, tabela clássica do bundle)', () => {
    const ids = new Set<string>();
    for (const src of [data.items.equip, data.items.cards]) for (const it of Object.values(src)) for (const a of it.proc?.autocast ?? []) ids.add(a.skill);
    const named = [...ids].filter((id) => autocastInfo(id).nome);
    expect(named.length).toBeGreaterThanOrEqual(76);
    expect(autocastInfo('WZ_FROSTNOVA').nome).toBe('Frost Nova');
  });
});
