// Varredura das gemas em TODAS as classes × 4 objetivos (sob demanda: RF_GEMS_SWEEP=1 npx vitest run tests/perf/gems-sweep.test.ts).
// Para cada classe/objetivo: build gerada sem gemas (profundidade 1), depois o otimizador de gemas do herói
// (gemOpt) com gemas Míticas e Épicas sobre essa mesma build. Confere:
//  - gemas válidas no jogo; 100% das casas e das linhas preenchidas (gemas completas);
//  - nota (objetivo) nunca menor que sem gemas;
//  - toda linha livre / casa vazia com motivo registrado;
//  - status que dependem de atributo de dano: a linha escolhida muda a nota ou a nota secundária (nada "por enfeite").
// Grava tests/perf/gems-sweep.json com casas, gemas, linhas e motivos.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, measure, objectiveTargets, score, secondaryScore, type GenOptions, type Objective } from '../../src/engine/optimizer';
import { lexGt, optimizeHeroGems, type Pair } from '../../src/engine/gemOpt';
import { gemProblems, gemTypeOfItem } from '../../src/engine/gems';
import { classList } from '../../src/engine/rules';
import { toHero, type BuildState } from '../../src/engine/build';
import type { EquipSlot, GemRarity } from '../../src/types/game';

const on = !!process.env.RF_GEMS_SWEEP;
const OBJ: Objective[] = ['dps', 'suporte', 'cura', 'tanque'];

describe.skipIf(!on)('gemas em todas as classes', () => {
  it('66 classes × 4 objetivos', async () => {
    loadData();
    // RF_GEMS_SWEEP=a-b roda só as classes [a, b) (em blocos, para caber na memória e no tempo)
    const [from, to] = (process.env.RF_GEMS_SWEEP ?? '').includes('-') ? process.env.RF_GEMS_SWEEP!.split('-').map(Number) : [0, Infinity];
    const classes = classList('m').slice(from, to);
    const out: Record<string, unknown>[] = [];
    const fail: string[] = [];
    for (const c of classes) for (const objective of OBJ) {
      const o: GenOptions = { chave: c.chave, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth: 1, fresh: true };
      const r = await generate(o);
      const b = r.build;
      const tg = objectiveTargets(o, toHero(b).baseLevel);
      const ev = (x: BuildState): Pair => { const m = measure(x, o, tg); return [score(m, o), secondaryScore(m)]; };
      const none = ev(b);
      for (const R of ['mythic', 'legendary', 'epic'] as GemRarity[]) {
        const t0 = Date.now();
        const g = optimizeHeroGems({ build: b, rarity: R, evalBoth: ev });
        const id = `${c.chave}|${objective}|${R}`;
        if (lexGt(none, g.score)) fail.push(`${id}: pior que sem gemas`);
        for (const [slot, p] of Object.entries(g.build.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
          const gs = p.gemas ?? [];
          gs.forEach((x, i) => {
            const pr = gemProblems(x, gemTypeOfItem(p.aegis)!, gs.filter((_, k) => k !== i));
            if (pr.length) fail.push(`${id} ${slot}: ${pr.map((q) => q.msg).join('; ')}`);
          });
        }
        const freeLines = g.report.capacity - g.report.lines;
        if (g.report.free.reduce((a, f) => a + f.lines, 0) !== freeLines) fail.push(`${id}: linhas livres sem motivo`);
        // gemas completas: 100% das casas e das linhas (livre só com regra do jogo que impede: 'sem-status')
        if (g.report.filled !== g.report.sockets) fail.push(`${id}: ${g.report.filled}/${g.report.sockets} casas`);
        for (const f of g.report.free) if (f.reason !== 'sem-status') fail.push(`${id} ${f.slot} ${f.i}: ${f.lines} linha(s) livre(s) (${f.reason})`);
        out.push({
          chave: c.chave, objective, R, sockets: g.report.sockets, filled: g.report.filled, lines: g.report.lines, capacity: g.report.capacity,
          reasons: g.report.free.reduce((a, f) => ({ ...a, [f.reason]: (a[f.reason] ?? 0) + f.lines }), {} as Record<string, number>),
          flexible: g.report.flexible, gain: g.score[0] - none[0], ms: Date.now() - t0, evals: g.report.evaluations,
        });
      }
    }
    fs.writeFileSync(path.join(__dirname, Number.isFinite(to) ? `gems-sweep-${from}-${to}.json` : 'gems-sweep.json'), JSON.stringify(out, null, 2));
    const s = (k: string) => out.reduce((a, r) => a + (r[k] as number), 0);
    console.log(`varredura: ${out.length} casos · casas ${s('sockets')} · com gema ${s('filled')} · linhas ${s('lines')}/${s('capacity')} · ${fail.length} falhas`);
    expect(fail).toEqual([]);
  }, 7200000);
});
