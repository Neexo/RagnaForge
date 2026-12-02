// Fumaça do Gerador Inteligente com o gerador REAL (pool reduzido). Só roda com RF_SMART=1.
import { describe, expect, it } from 'vitest';
import { loadData } from '../helpers';
import { generate } from '../../src/engine/optimizer';
import { generateSmartParty, type SmartCfg } from '../../src/engine/smartParty';
import { className } from '../../src/engine/endgame';

describe.skipIf(!process.env.RF_SMART)('gerador inteligente (fumaça)', () => {
  it('DPS Principal com 5 classes', async () => {
    loadData();
    const cfg: SmartCfg = {
      goal: { goal: (process.env.RF_SMART_GOAL as SmartCfg['goal']['goal']) ?? 'dpsPrincipal', bossId: process.env.RF_SMART_BOSS },
      gender: 'm', members: [0, 1, 2, 3].map(() => ({ chave: 'auto', role: 'auto' as const })),
      limits: { eqMax: 'mythic', cardMax: 'mythic', gemMax: 'none', maxRefine: 20, maxAwaken: 10 },
      depth: (process.env.RF_SMART_DEPTH as 'rapido') ?? 'rapido',
      classPool: ['Swordman|A|third', 'Acolyte|A|third', 'Mage|B|third', 'Archer|B|third', 'Acolyte|B|third', 'Merchant|B|third'],
    };
    let last = '';
    const r = await generateSmartParty(cfg, { generate: (o) => generate(o), progress: (p) => { const s = `${p.stage} ${p.detail ?? ''}`; if (s !== last) { last = s; console.log(`[${p.elapsedS.toFixed(1)}s] ${s} · aval ${p.evaluations}`); } } });
    expect(r).toBeTruthy();
    const show = (c: NonNullable<typeof r>['best']) => c.members.map((m) => `${className(m.build)}(${m.role}) ${Math.round(c.eval.members[c.members.indexOf(m)].dpsTeam)}`).join(' | ');
    console.log('MELHOR', show(r!.best), 'primary', Math.round(r!.best.eval.primary), 'refined', r!.best.refined);
    for (const m of r!.best.members) console.log('  ', className(m.build), m.role, '—', m.reason);
    for (const a of r!.alternatives) console.log('ALT', show(a), Math.round(a.eval.primary), a.refined);
    console.log('limites', r!.best.limits);
    console.log('stats', r!.stats);
  }, 3_600_000);
});
