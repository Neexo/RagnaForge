// Regra global de AGI mínima do RagnaForge (regra de GERAÇÃO, não do jogo):
//   AGI válida = AGI base + AGI dos equipamentos (natural + trilha de refino limitada a +15) ≥ 130.
// Cartas, gemas, despertar, passivas, buffs e refino acima de +15 não contam; a AGI total da ficha não muda.
import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { emptyBuild, toHero, type BuildState } from '../src/engine/build';
import { computeSheet } from '../src/engine/calculator';
import { AGI_MIN, agiImpossibleReason, agiOfBuild, pieceEligibleAgi } from '../src/engine/agiRule';
import { generate, measure, score, type GenOptions, type Objective } from '../src/engine/optimizer';
import { statCap } from '../src/engine/rules';
import { diagnose } from '../src/engine/diagnose';
import { evalGoal } from '../src/engine/endgame';

const data = loadData();
const RK = 'Swordman|A|third';
/** build com AGI base exata (o resto na base da classe) */
const withAgi = (agi: number, chave = RK): BuildState => {
  const b = emptyBuild(chave, 'm');
  b.stats = { ...toHero(b).stats, agi };
  return b;
};
const piece = (aegis: string, refino: number, extra: Partial<BuildState['eq'][keyof BuildState['eq']]> = {}) => ({ aegis, refino, estrelas: 0, cards: [], ...extra });

describe('AGI válida (cálculo separado da AGI total)', () => {
  it('1) 130 só de AGI base é válido; 129 não', () => {
    expect(agiOfBuild(withAgi(130)).ok).toBe(true);
    const r = agiOfBuild(withAgi(129));
    expect(r.ok).toBe(false);
    expect(r.short).toBe(1);
  });

  it('2) AGI base complementada pela AGI natural dos equipamentos', () => {
    const it = Object.entries(data.items.equip).find(([, v]) => (v.fx?.agi as number) >= 3 && !v.refine?.some((x) => x?.agi))!;
    const nat = it[1].fx!.agi as number;
    const b = withAgi(130 - nat);
    b.eq[it[1].builderSlots[0]] = piece(it[0], 0);
    const r = agiOfBuild(b);
    expect(r.equip).toBe(nat);
    expect(r.valid).toBe(130);
    expect(r.ok).toBe(true);
  });

  it('3) insuficiente mesmo com equipamento', () => {
    const b = withAgi(100);
    b.eq.shoes = piece('Siege_Boots_Virtude', 20);
    const r = agiOfBuild(b);
    expect(r.ok).toBe(false);
    expect(r.valid).toBe(100 + r.equip);
  });

  it('4) cartas, 5) gemas, 6) passivas e 7) buffs não contam (mas a ficha continua somando)', () => {
    const b = withAgi(122);
    // carta de AGI (Dullahan, acessório)
    const acc = Object.entries(data.items.equip).find(([, v]) => v.builderSlots.includes('acc1') && !v.fx?.agi && (v.slots ?? 0) > 0 && !v.jobs)![0];
    b.eq.acc1 = piece(acc, 0, { cards: ['Dullahan_Card'] });
    // gema Mítica de AGI numa peça com casa
    const arm = Object.entries(data.items.equip).find(([, v]) => v.rarity === 'mythic' && v.builderSlots.includes('armor') && !v.fx?.agi && !v.jobs)![0];
    b.eq.armor = piece(arm, 0, { gemas: [{ r: 'mythic', l: [{ s: 'agi', v: 12 }] }] });
    const r = agiOfBuild(b, true);
    expect(r.valid).toBe(122 + r.equip);
    expect(r.ok).toBe(false);
    expect(r.total!).toBeGreaterThan(130); // a ficha soma carta e gema
    // passiva de AGI (Star Emperor: SJ_UNIVERSESTANCE) e buff de aliado não mudam a AGI válida
    const se = withAgi(125, 'Taekwon|A|third');
    se.skillLv = { SJ_UNIVERSESTANCE: 5 };
    se.lo = { passives: ['SJ_UNIVERSESTANCE'] };
    expect(agiOfBuild(se).valid).toBe(125);
    const ally = emptyBuild('Acolyte|A|third', 'm');
    ally.skillLv = { AL_INCAGI: 10 };
    ally.lo = { supports: ['AL_INCAGI'] };
    const ev = evalGoal([withAgi(125), ally], { goal: 'dpsParty' });
    expect(ev.members[0].agi).toBe(125);
    expect(ev.agiShort.find((x) => x.i === 0)?.falta).toBe(5);
  });

  it('8–11) refino: abaixo de +15 conta o real, +15 conta, acima de +15 conta só até +15 (bônus que aparecem depois não entram)', () => {
    // Siege_Boots_Virtude: trilha de AGI 3 (+5), 6 (+10), 9 (+15), 12 (+20)
    expect(pieceEligibleAgi('Siege_Boots_Virtude', 10, null).refino).toBe(6);
    expect(pieceEligibleAgi('Siege_Boots_Virtude', 15, null).refino).toBe(9);
    expect(pieceEligibleAgi('Siege_Boots_Virtude', 20, null).refino).toBe(9);
    // um +10 não recebe o bônus do +15
    expect(pieceEligibleAgi('Siege_Boots_Virtude', 10, null).refino).toBeLessThan(pieceEligibleAgi('Siege_Boots_Virtude', 15, null).refino);
    // a ficha real usa o refino real (+20 dá mais AGI total que +15)
    const b15 = withAgi(100); b15.eq.shoes = piece('Siege_Boots_Virtude', 15);
    const b20 = withAgi(100); b20.eq.shoes = piece('Siege_Boots_Virtude', 20);
    expect(agiOfBuild(b20).valid).toBe(agiOfBuild(b15).valid);
    expect(computeSheet(toHero(b20)).totalStats.agi).toBeGreaterThan(computeSheet(toHero(b15)).totalStats.agi);
  });

  it('a regra não muda nenhum cálculo de combate (ficha com e sem o módulo)', () => {
    const b = withAgi(90); b.eq.shoes = piece('Siege_Boots_Virtude', 20);
    const before = JSON.stringify(computeSheet(toHero(b)));
    agiOfBuild(b, true);
    expect(JSON.stringify(computeSheet(toHero(b)))).toBe(before);
  });

  it('12) builds que naturalmente passam de 130 continuam válidas', () => {
    expect(agiOfBuild(withAgi(160)).ok).toBe(true);
  });

  it('13) impossibilidade comprovada: AGI travada ou pontos do nível insuficientes', () => {
    expect(agiImpossibleReason(withAgi(80), true, statCap())).toMatch(/AGI travada/);
    const low = emptyBuild('Swordman|first', 'm');
    low.lv = 10;
    expect(agiImpossibleReason(low, false, statCap())).toMatch(/Mesmo com todos os pontos/);
    expect(agiImpossibleReason(emptyBuild(RK, 'm'), false, statCap())).toBeNull();
  });

  it('14) build manual abaixo da regra não é alterada; a análise só informa', async () => {
    const b = withAgi(90);
    const copy = JSON.stringify(b);
    const d = (await diagnose(b, { objective: 'dps' }))!;
    expect(JSON.stringify(b)).toBe(copy);
    const item = d.find((x) => /AGI válida/.test(x.title))!;
    expect(item.level).toBe('oportunidade');
    expect(item.title).toMatch(/faltam 40/);
    expect(item.fix).toBeUndefined();
  });

  it('15) configurações antigas com "prioridade de movimento" abrem e o campo é ignorado', () => {
    const b = withAgi(130);
    const m = measure(b, { objective: 'dps' });
    expect(score(m, { objective: 'dps', speedPriority: 2 })).toBe(score(m, { objective: 'dps', speedPriority: 0 }));
    expect(score(m, { objective: 'dps' })).toBe(score(m, { objective: 'dps', speedPriority: 1 }));
  });
});

describe('gerador: a regra é obrigatória em todos os objetivos', () => {
  const opts = (objective: Objective, extra: Partial<GenOptions> = {}): GenOptions => ({
    chave: RK, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true, ...extra,
  });
  for (const [chave, objective] of [[RK, 'dps'], ['Acolyte|A|third', 'suporte'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque'], ['Mage|A|third', 'dps']] as [string, Objective][]) {
    it(`${chave} · ${objective}: AGI válida ≥ 130, cartas/gemas fora da conta`, async () => {
      const r = await generate(opts(objective, { chave, gemMax: 'mythic' }));
      expect(r.agi.ok).toBe(true);
      expect(r.agi.valid).toBe(agiOfBuild(r.build).valid);
      expect(r.agi.valid).toBeGreaterThanOrEqual(AGI_MIN);
      expect(r.complete).toBe(true);
      expect(r.agiProblem).toBeUndefined();
    }, 300_000);
  }

  it('AGI travada abaixo de 130 com a regra impossível: build marcada inválida, com o conflito explicado (sem destravar)', async () => {
    const base = withAgi(60);
    const r = await generate(opts('dps', { base, fresh: false, locks: { stats: ['agi'] } }));
    expect(r.build.stats!.agi).toBe(60);
    expect(r.complete).toBe(false);
    expect(r.agiProblem).toMatch(/AGI travada/);
    expect(r.notes[0]).toMatch(/NÃO cumpre/);
  }, 300_000);

  it('nível baixo sem pontos suficientes: impossibilidade comprovada', async () => {
    const r = await generate(opts('dps', { chave: 'Swordman|first', lv: 10 }));
    expect(r.agi.ok).toBe(false);
    expect(r.agiProblem).toMatch(/Mesmo com todos os pontos/);
  }, 300_000);
});
