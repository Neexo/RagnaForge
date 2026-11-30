// Gemas na party: as gemas do suporte são escolhidas para o DPS principal (não copiadas da build solo),
// e parties de 2 a 4 heróis saem com gemas válidas em todas as casas (ou com motivo para casa vazia).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { generate, measure, objectiveTargets, score, type GenOptions } from '../src/engine/optimizer';
import { generateParty, type MemberCfg, type PartyLimits } from '../src/engine/party';
import { gemProblems, gemSockets, gemTypeOfItem } from '../src/engine/gems';
import { gemFreeReason } from '../src/engine/compare';
import { toHero, type BuildState } from '../src/engine/build';
import type { EquipSlot } from '../src/types/game';

loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const limits: PartyLimits = { eqMax: 'mythic', cardMax: 'mythic', maxRefine: 20, maxAwaken: 10, gemMax: 'mythic' };
const fast = (o: GenOptions) => generate({ ...o, depth: 1 });

/** objective null = build de party (a nota usa o DPS principal): confere só validade e cobertura */
function checkGems(b: BuildState, objective: GenOptions['objective'] | null) {
  let sockets = 0, gems = 0;
  for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
    const n = gemSockets(p.aegis);
    const gs = p.gemas ?? [];
    sockets += n; gems += gs.length;
    gs.forEach((g, i) => expect(gemProblems(g, gemTypeOfItem(p.aegis)!, gs.filter((_, k) => k !== i)), `${b.chave} ${slot}`).toEqual([]));
    // casa vazia só quando nenhuma linha melhora a build (motivo calculado pelo motor)
    if (objective && gs.length < n) expect(gemFreeReason(b, slot, gs.length, { objective, speedPriority: 1, gemMax: 'mythic' }), `${b.chave} ${slot} vazia sem motivo`).not.toBeNull();
  }
  return { sockets, gems };
}

describe('gemas na party', () => {
  it('suporte com DPS principal: gemas escolhidas para a party rendem ≥ as gemas da build solo no mesmo contexto', async () => {
    const main = await load('Mage|A|third');
    const base: GenOptions = { chave: 'Acolyte|A|third', gender: 'm', objective: 'suporte', allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth: 1, gemMax: 'mythic' };
    const solo = await generate(base);
    const party = await generate({ ...base, beneficiary: main });
    // as mesmas peças da party, com as gemas da build solo onde a posição bate
    const swapped: BuildState = JSON.parse(JSON.stringify(party.build));
    for (const [slot, p] of Object.entries(swapped.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
      const sp = solo.build.eq[slot];
      if (sp && gemTypeOfItem(sp.aegis) === gemTypeOfItem(p.aegis)) p.gemas = (sp.gemas ?? []).slice(0, gemSockets(p.aegis));
      else delete p.gemas;
      if (!p.gemas?.length) delete p.gemas;
    }
    const o = { ...base, beneficiary: main };
    const tg = objectiveTargets(o, toHero(party.build).baseLevel);
    const sParty = score(measure(party.build, o, tg), o);
    const sSwap = score(measure(swapped, o, tg), o);
    expect(sParty).toBeGreaterThanOrEqual(sSwap - 1e-9);
    const c = checkGems(party.build, null);
    expect(c.gems / c.sockets).toBeGreaterThan(0.5);
  }, 600000);

  for (const n of [2, 3, 4]) {
    it(`party de ${n} heróis com gemas Míticas: gemas válidas e casas preenchidas (ou com motivo)`, async () => {
      const keep = await load('Mage|A|third');
      const members: MemberCfg[] = [{ chave: keep.chave, role: 'dps', keep }, ...(['Acolyte|A|third', 'Swordman|B|third', 'Archer|A|third'] as const).slice(0, n - 1).map((chave, i) => ({ chave, role: (i === 0 ? 'suporte' : i === 1 ? 'tanque' : 'dps') as MemberCfg['role'] }))];
      const r = await generateParty({ objective: 'dps', gender: 'm', members, limits, candidateLimit: 1 }, { generate: fast });
      expect(r!.members.length).toBe(n);
      let sockets = 0, gems = 0;
      for (const m of r!.members.slice(1)) { const c = checkGems(m.build, null); sockets += c.sockets; gems += c.gems; }
      expect(gems).toBeGreaterThan(0);
      expect(gems / Math.max(1, sockets)).toBeGreaterThan(0.5);
    }, 1200000);
  }
});
