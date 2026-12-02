// Gerador Inteligente com o gerador de builds REAL (pool reduzido de classes para caber na suíte).
// Rune Knight de Sopro do Dragão (build conferida no simulador oficial) mantido como DPS principal, e
// uma composição de Torre (2 DPS + 2 suportes, AGI válida ≥ 130 em todos).
import { beforeAll, describe, expect, it } from 'vitest';
import fixture4 from './fixtures/official-party4.json';
import { loadData } from './helpers';
import { decodeHashAll } from '../src/utils/share';
import { toHero, type BuildState } from '../src/engine/build';
import { computeSheet } from '../src/engine/calculator';
import { equipped } from '../src/engine/rules';
import { generate } from '../src/engine/optimizer';
import { contributions, evalGoal, TOWER_MIN_AGI } from '../src/engine/endgame';
import { clearCandidateCache, generateSmartParty, type SmartCfg } from '../src/engine/smartParty';

loadData();
let rk: BuildState;
beforeAll(async () => { rk = (await decodeHashAll(fixture4.parties[0].hash)).map((r) => r.build)[0]; });
const LIM = { eqMax: 'mythic' as const, cardMax: 'mythic' as const, gemMax: 'none' as const, maxRefine: 20, maxAwaken: 10 };

describe('gerador inteligente com o gerador real', () => {
  it('DPS Principal: Rune Knight (Sopro do Dragão) mantido + 3 suportes escolhidos pelo dano que somam a ele', async () => {
    clearCandidateCache();
    expect(equipped(toHero(rk), 'core')).toContain('RK_DRAGONBREATH');
    const cfg: SmartCfg = {
      goal: { goal: 'dpsPrincipal', main: 0 }, gender: 'm', limits: LIM, depth: 'rapido',
      members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...[1, 2, 3].map(() => ({ chave: 'auto' as const, role: 'auto' as const }))],
      classPool: ['Acolyte|A|third', 'Acolyte|B|third', 'Mage|B|third', 'Archer|B|third', 'Merchant|B|third', 'Swordman|B|third'],
    };
    const r = await generateSmartParty(cfg, { generate: (o) => generate(o) });
    const best = r!.best;
    expect(JSON.stringify(best.members[0].build)).toBe(JSON.stringify(rk));
    expect(best.members.map((m) => m.role)).toEqual(['dps', 'suporte', 'suporte', 'suporte']);
    const solo = evalGoal([rk], { goal: 'dpsPrincipal', main: 0 }).mainDps;
    expect(best.eval.mainDps).toBeGreaterThan(solo * 1.05); // os suportes somam dano real ao principal
    // cada suporte é avaliado pelo que soma AO PRINCIPAL (com os outros presentes)
    const c = contributions(best.members.map((m) => m.build), { goal: 'dpsPrincipal', main: 0 }, best.members.map((m) => m.role));
    expect(c.joint).toBeGreaterThan(0);
    expect(c.members.slice(1).filter((m) => m.marginal > 0).length).toBeGreaterThanOrEqual(2);
    // a otimização conjunta nunca entrega menos que a melhor composição de candidatas
    expect(best.refined).toBe(true);
    console.log('DPS Principal (RK):', best.members.map((m) => `${toHero(m.build).job}(${m.role})`).join(' + '), '| principal', Math.round(best.eval.mainDps), 'solo', Math.round(solo), `+${((best.eval.mainDps / solo - 1) * 100).toFixed(1)}%`);
    for (const m of best.members) console.log('   ', toHero(m.build).job, '—', m.reason);
  }, 1_800_000);

  it('Torre: 2 DPS + 2 suportes, todos com AGI válida ≥ 130 (regra global), suportes beneficiando os dois DPS', async () => {
    clearCandidateCache();
    const cfg: SmartCfg = {
      goal: { goal: 'torre' }, gender: 'm', limits: LIM, depth: 'rapido',
      members: [0, 1, 2, 3].map(() => ({ chave: 'auto' as const, role: 'auto' as const })),
      classPool: ['Swordman|A|third', 'Archer|A|third', 'Acolyte|A|third', 'Acolyte|B|third', 'Mage|B|third', 'Archer|B|third'],
    };
    const r = await generateSmartParty(cfg, { generate: (o) => generate(o) });
    const best = r!.best;
    expect(best.members.filter((m) => m.role === 'dps').length).toBe(2);
    for (const m of best.members) expect(computeSheet(toHero(m.build)).totalStats.agi).toBeGreaterThanOrEqual(TOWER_MIN_AGI);
    expect(best.eval.agiShort.length).toBe(0);
    const c = best.contrib!;
    const dps = best.members.map((m, i) => (m.role === 'dps' ? i : -1)).filter((i) => i >= 0);
    // pelo menos um suporte aumenta o dano dos DOIS DPS
    const sups = c.members.filter((m) => best.members[m.i].role !== 'dps');
    expect(sups.some((s) => dps.every((j) => (s.perAlly.find((x) => x.j === j)?.gain ?? 0) > 0))).toBe(true);
    console.log('Torre:', best.members.map((m, i) => `${toHero(m.build).job}(${m.role}, AGI ${Math.round(best.eval.members[i].agi)})`).join(' + '), '| nota', best.eval.primary.toFixed(2));
    for (const s of sups) console.log('   ', toHero(best.members[s.i].build).job, s.perAlly.filter((x) => dps.includes(x.j)).map((x) => `${toHero(best.members[x.j].build).job} +${(x.pct * 100).toFixed(1)}%`).join(', '));
  }, 1_800_000);
});
