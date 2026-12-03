// Separação entre a raridade da GERAÇÃO automática ("Até lendários"/"Até míticos") e o filtro de raridade da
// janela de alternativas de equipamento (Todas / Até lendários / Míticos).
import { beforeAll, describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import type { BuildState } from '../src/engine/build';
import { generate, measure, score, type GenOptions, type Objective } from '../src/engine/optimizer';
import {
  alternatives, altEvaluationCount, compareScore, measureOpts, partyImpact, relative, swapPiece, type CompareCtx, type PartyCompareCtx,
} from '../src/engine/compare';
import { AGI_MIN, agiOfBuild } from '../src/engine/agiRule';
import { diagnose } from '../src/engine/diagnose';
import { cardFits } from '../src/engine/rules';
import type { EquipSlot } from '../src/types/game';

const data = loadData();
const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'armor', 'garment', 'shoes', 'headTop', 'headMid', 'headLow', 'acc1', 'acc2'];
const rar = (a: string) => data.items.equip[a].rarity;
const opts = (chave: string, objective: Objective, extra: Partial<GenOptions> = {}): GenOptions => ({
  chave, gender: 'm', objective, allowMythicEquip: false, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true, ...extra,
});
const noMythic = (b: BuildState) => Object.values(b.eq).every((p) => !p || rar(p.aegis) !== 'mythic');

let leg: BuildState; // Swordman DPS gerado "Até lendários"
let cura: BuildState; // Acolyte Cura gerado "Até lendários" (botas lendárias melhores que qualquer mítica)
const ctxCura: CompareCtx = { objective: 'cura', maxRefine: 20, maxAwaken: 10, eqMax: 'legendary' };
const ctx: CompareCtx = { objective: 'dps', maxRefine: 20, maxAwaken: 10, eqMax: 'legendary' };

beforeAll(async () => {
  leg = (await generate(opts('Swordman|A|third', 'dps'))).build;
  cura = (await generate(opts('Acolyte|A|third', 'cura'))).build;
}, 300_000);

describe('geração: a raridade máxima continua valendo', () => {
  it('"Até lendários" não escolhe míticos', () => {
    expect(noMythic(leg)).toBe(true);
  });
  it('"Até míticos" pode escolher míticos (eficiência decide)', async () => {
    const r = await generate(opts('Swordman|A|third', 'dps', { allowMythicEquip: true }));
    expect(Object.values(r.build.eq).some((p) => p && rar(p.aegis) === 'mythic')).toBe(true);
  }, 300_000);
});

describe('alternativas: filtro próprio, independente da geração', () => {
  it('build lendária consulta alternativas míticas ("Todas" é o padrão)', () => {
    const found = SLOTS.filter((s) => leg.eq[s]).some((s) => alternatives(leg, s, ctx).list.some((x) => x.rarity === 'mythic'));
    expect(found).toBe(true);
  });

  it('Todas = Até lendários ∪ Míticos, na mesma ordem (filtro aplicado antes de escolher as primeiras)', () => {
    for (const s of SLOTS.filter((x) => leg.eq[x])) {
      const all = alternatives(leg, s, { ...ctx, altRarity: 'all' }).list;
      const lo = alternatives(leg, s, { ...ctx, altRarity: 'upToLegendary' }).list;
      const my = alternatives(leg, s, { ...ctx, altRarity: 'mythic' }).list;
      expect(lo.every((x) => x.rarity !== 'mythic')).toBe(true);
      expect(my.every((x) => x.rarity === 'mythic')).toBe(true);
      expect(lo.length + my.length).toBe(all.length);
      expect(lo.map((x) => x.aegis)).toEqual(all.filter((x) => x.rarity !== 'mythic').map((x) => x.aegis));
      expect(my.map((x) => x.aegis)).toEqual(all.filter((x) => x.rarity === 'mythic').map((x) => x.aegis));
      for (let i = 1; i < all.length; i++) expect(all[i - 1].score).toBeGreaterThanOrEqual(all[i].score);
    }
  });

  it('ordem pelo benefício, não pela raridade: há lendário acima de mítico', () => {
    const hit = SLOTS.filter((s) => cura.eq[s]).some((s) => {
      const l = alternatives(cura, s, ctxCura).list;
      const firstMyth = l.findIndex((x) => x.rarity === 'mythic');
      return firstMyth > 0 && l.slice(0, firstMyth).some((x) => x.rarity === 'legendary');
    });
    expect(hit).toBe(true);
  });

  it('"Míticos" mostra os melhores míticos mesmo quando nenhum supera a peça atual', () => {
    let saw = false;
    for (const s of SLOTS.filter((x) => cura.eq[x])) {
      const my = alternatives(cura, s, { ...ctxCura, altRarity: 'mythic' }).list;
      if (my.length && my.every((x) => x.rel < 1)) saw = true;
      // a relação é sempre a nota real (nunca arredondada para "melhoria")
      for (const x of my) expect(x.rel).toBeCloseTo(relative(compareScore(cura, ctxCura), x.score), 10);
    }
    expect(saw).toBe(true);
  });

  it('mesmas condições: refino e despertar da peça atual; cartas incompatíveis saem e a troca pede ajustes', () => {
    for (const s of SLOTS.filter((x) => leg.eq[x])) {
      const p = leg.eq[s]!;
      for (const a of alternatives(leg, s, ctx).list.slice(0, 8)) {
        expect(a.refino).toBe(Math.min(p.refino, 20));
        expect(a.estrelas).toBe(Math.min(p.estrelas, 10));
        const np = a.build.eq[s]!;
        expect(np.cards.length).toBeLessThanOrEqual(data.items.equip[a.aegis].slots ?? 0);
        expect(np.cards.every((c) => cardFits(c, a.aegis))).toBe(true);
      }
    }
    // peça com menos encaixes que a atual
    const s = SLOTS.find((x) => leg.eq[x] && leg.eq[x]!.cards.length > 0)!;
    const fewer = Object.keys(data.items.equip).find((a) => data.items.equip[a].builderSlots.includes(s) && (data.items.equip[a].slots ?? 0) < leg.eq[s]!.cards.length);
    if (fewer) {
      const r = swapPiece(leg, s, fewer, ctx);
      expect(r.adjust).toBe(true);
      expect(r.build.eq[s]!.cards.length).toBeLessThanOrEqual(data.items.equip[fewer].slots ?? 0);
    }
  });
});

describe('regra global de AGI nas alternativas', () => {
  it('avisa quando a troca derruba a AGI válida abaixo de 130, sem esconder a peça nem mexer nos atributos', () => {
    // AGI base ajustada para a build ficar EXATAMENTE em 130 válidos: tirar AGI de peça derruba a regra
    // coloca uma peça que dá AGI válida e acerta a AGI base para a build ficar em 130 exatos
    let slot: EquipSlot | null = null, b0: BuildState = leg;
    for (const s of SLOTS) {
      const a = alternatives(leg, s, ctx).list.find((x) => agiOfBuild(x.build).equip > agiOfBuild(leg).equip);
      if (a) { slot = s; b0 = a.build; break; }
    }
    expect(slot).not.toBeNull();
    const b: BuildState = { ...b0, stats: { ...b0.stats!, agi: AGI_MIN - agiOfBuild(b0).equip } };
    expect(agiOfBuild(b).valid).toBe(AGI_MIN);
    const list = alternatives(b, slot!, ctx).list;
    const broken = list.filter((x) => !x.agi.ok);
    expect(broken.length).toBeGreaterThan(0);
    for (const x of broken) {
      expect(x.agi.wasOk).toBe(true);
      expect(x.agi.after).toBe(agiOfBuild(x.build).valid);
      expect(x.adjust).toBe(true);
      expect(x.notes.some((n) => n.startsWith('AGI válida cai'))).toBe(true);
      expect(x.build.stats).toEqual(b.stats); // atributos não são redistribuídos
    }
  });
});

describe('substituição manual por mítico e nova geração', () => {
  it('equipar um mítico pela janela não muda a geração; nova geração "Até lendários" não usa mítico; mítico travado fica e o conflito é avisado', async () => {
    const s = SLOTS.find((x) => leg.eq[x] && alternatives(leg, x, { ...ctx, altRarity: 'mythic' }).list.length)!;
    const myth = alternatives(leg, s, { ...ctx, altRarity: 'mythic' }).list[0];
    const manual = myth.build;
    expect(rar(manual.eq[s]!.aegis)).toBe('mythic');
    expect(ctx.eqMax).toBe('legendary'); // a configuração da forja não mudou
    const again = await generate(opts('Swordman|A|third', 'dps', { base: manual }));
    expect(noMythic(again.build)).toBe(true);
    const locked = await generate(opts('Swordman|A|third', 'dps', { base: manual, locks: { slots: [s] } }));
    expect(locked.build.eq[s]?.aegis).toBe(manual.eq[s]!.aegis);
    expect(locked.notes.some((n) => n.includes('mítico e está travado'))).toBe(true);
  }, 600_000);
});

describe('objetivos e party', () => {
  for (const [chave, objective] of [['Acolyte|A|third', 'suporte'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque']] as [string, Objective][]) {
    it(`${objective}: alternativas ordenadas pela nota do objetivo, com míticos visíveis`, async () => {
      const b = (await generate(opts(chave, objective))).build;
      const c: CompareCtx = { objective, maxRefine: 20, maxAwaken: 10, eqMax: 'legendary' };
      const s = SLOTS.find((x) => b.eq[x])!;
      const r = alternatives(b, s, c);
      expect(r.list.length).toBeGreaterThan(0);
      for (let i = 1; i < r.list.length; i++) expect(r.list[i - 1].score).toBeGreaterThanOrEqual(r.list[i].score);
      const top = r.list[0];
      expect(top.rel).toBeCloseTo(relative(r.current, score(measure(top.build, { objective, alvo: b.alvo }), { objective })), 10);
      expect(SLOTS.some((x) => b.eq[x] && alternatives(b, x, c).list.some((y) => y.rarity === 'mythic'))).toBe(true);
    }, 300_000);
  }

  it('suporte na party: nota pela função com o DPS principal como beneficiário; nada muda nos outros heróis', async () => {
    const sup = (await generate(opts('Acolyte|A|third', 'suporte'))).build;
    const builds = [leg, sup];
    const party: PartyCompareCtx = { builds, index: 1, role: 'suporte', main: 0 };
    const c: CompareCtx = { objective: 'dps', maxRefine: 20, maxAwaken: 10, eqMax: 'legendary', party };
    const o = measureOpts(sup, c);
    expect(o.objective).toBe('suporte');
    expect(o.beneficiary).toBe(leg);
    const s = SLOTS.find((x) => sup.eq[x])!;
    const r = alternatives(sup, s, c);
    const top = r.list[0];
    const m = measure(top.build, o);
    expect(m.benefDps).toBeGreaterThan(0);
    expect(top.rel).toBeCloseTo(relative(r.current, score(m, o)), 10);
    // o resultado da party é diferente do individual (contribuição efetiva, não o DPS do suporte)
    const solo = alternatives(sup, s, { ...c, party: undefined, objective: 'suporte' }).list.map((x) => x.aegis);
    expect(r.list.map((x) => x.aegis).slice(0, 10)).not.toEqual(solo.slice(0, 10));
    const imp = partyImpact(party, top.build);
    expect(Number.isFinite(imp.teamDps)).toBe(true);
    expect(builds[0]).toBe(leg); // os outros heróis não foram alterados
    expect(party.builds[1]).toBe(sup);
  }, 300_000);
});

describe('cache das alternativas', () => {
  it('reaproveita a lista: repetir e trocar o filtro não reavalia; outro objetivo ou outra party recalcula', () => {
    const s = SLOTS.find((x) => leg.eq[x])!;
    const c0 = altEvaluationCount();
    alternatives(leg, s, { ...ctx, objective: 'tanque' });
    const c1 = altEvaluationCount();
    expect(c1).toBeGreaterThan(c0);
    alternatives(leg, s, { ...ctx, objective: 'tanque' });
    alternatives(leg, s, { ...ctx, objective: 'tanque', altRarity: 'mythic' });
    alternatives(leg, s, { ...ctx, objective: 'tanque', altRarity: 'upToLegendary' });
    expect(altEvaluationCount()).toBe(c1);
    alternatives(leg, s, { ...ctx, objective: 'hibrido' });
    const c2 = altEvaluationCount();
    expect(c2).toBeGreaterThan(c1);
    const p: PartyCompareCtx = { builds: [leg], index: 0, role: 'dps', main: 0 };
    alternatives(leg, s, { ...ctx, objective: 'hibrido', party: p });
    expect(altEvaluationCount()).toBeGreaterThan(c2);
    // build diferente (outro alvo) = outra entrada
    const c3 = altEvaluationCount();
    alternatives({ ...leg }, s, { ...ctx, objective: 'hibrido' });
    expect(altEvaluationCount()).toBeGreaterThan(c3);
  });

  it('a análise da build continua sugerindo trocas dentro do limite da forja', async () => {
    const r = await diagnose(leg, { ...ctx }, {});
    const fixes = (r ?? []).filter((x) => x.title.includes('alternativa melhor') && x.fix?.build);
    for (const f of fixes) expect(noMythic(f.fix!.build)).toBe(true);
  }, 300_000);
});
