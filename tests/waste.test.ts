// Desperdício por teto (bruto × efetivo), individual e na party.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import extra from './fixtures/official-builds-extra.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate, type BuildState } from '../src/engine/build';
import { capWaste } from '../src/engine/diagnose';
import { partyCapWaste } from '../src/engine/partySim';

const data = loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const withSups = (b: BuildState, ids: string[]): BuildState => ({ ...b, skillLv: { ...b.skillLv, ...Object.fromEntries(ids.map((id) => [id, data.skillById[id].max_lv])) }, lo: { ...b.lo, supports: ids } });

describe('desperdício por teto', () => {
  it('build individual com atributo acima do teto: excesso medido e fontes classificadas', async () => {
    const all = [...fixture.builds.map((b) => b.hash), ...extra.builds.map((b) => b.hash)];
    let found = 0;
    for (const h of all) {
      const b = (await decodeHash(h))!.build;
      const raw = evaluate(b).fight.sheet.raw!;
      const over = raw.cdr > raw.cdrCap + 0.0005 || raw.dmgRed > raw.dmgRedCap + 0.0005 || raw.crit > raw.critCap + 0.0005;
      const d = capWaste(b);
      expect(d.length > 0).toBe(over || raw.pierce.some((p) => p.raw > p.cap + 0.0005));
      if (over) {
        found++;
        expect(d.some((x) => /acima do teto/.test(x.title) && /excesso/.test(x.what) && /Fontes:/.test(x.what))).toBe(true);
        expect(d.every((x) => !x.fix)).toBe(true); // nunca recomenda tirar a peça só por excesso
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it('party: Sacramento (recarga) num DPS que já está no teto é totalmente desperdiçado para ele', async () => {
    const wl = await load('Mage|A|third');
    const wlRaw = evaluate(wl).fight.sheet.raw!;
    expect(wlRaw.cdr).toBeGreaterThanOrEqual(wlRaw.cdrCap); // Warlock do fixture já no teto de recarga
    const ab = withSups(await load('Acolyte|A|third'), ['AB_SECRAMENT', 'AB_CLEMENTIA']);
    const d = partyCapWaste([wl, ab], 0, { providersOff: new Set(), buffsOff: new Set() }, ['Warlock', 'Arch Bishop']);
    const cdr = d.find((x) => /recarga acima do teto/.test(x.title));
    expect(cdr).toBeTruthy();
    expect(cdr!.what).toContain(data.skillById.AB_SECRAMENT.name);
    expect(cdr!.what).toMatch(/totalmente desperdiçado/);
  });
});
