// Otimizador de gemas do herói inteiro (src/engine/gemOpt.ts), sobre builds fixas.
// Reproduz os problemas relatados (casas vazias, peças de 2 casas com 1 gema) e confere regras do jogo,
// cadeados, distribuição entre peças e a qualidade contra busca exaustiva em cenários reduzidos.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadData, useLegacyGemCap } from './helpers';
import { carryGems, generate, measure, objectiveTargets, score, secondaryScore, type GenOptions, type Objective } from '../src/engine/optimizer';
import { buildSockets, layoutLines, lexGt, materialize, optimizeHeroGems, type Pair } from '../src/engine/gemOpt';
import { classifyGemLines } from '../src/engine/compare';
import { gemHasEffect, gemLineCount, gemProblems, gemScale, gemSockets, gemStatus, gemStatusFor, gemTypeOfItem } from '../src/engine/gems';
import { gd } from '../src/engine/data';
import { toHero, type BuildState } from '../src/engine/build';
import type { EquipSlot, GemRarity } from '../src/types/game';

loadData();
const opts = (chave: string, objective: Objective): GenOptions => ({
  chave, gender: 'm', objective, allowMythicEquip: true, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1,
});
function evaluator(o: GenOptions, b: BuildState) {
  const tg = objectiveTargets(o, toHero(b).baseLevel);
  return (x: BuildState): Pair => { const m = measure(x, o, tg); return [score(m, o), secondaryScore(m)]; };
}
const allGems = (b: BuildState) => Object.entries(b.eq).flatMap(([slot, p]) => (p?.gemas ?? []).map((g, i) => ({ slot: slot as EquipSlot, i, g, aegis: p!.aegis })));
function expectLegal(b: BuildState, R: GemRarity) {
  for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
    const gs = p.gemas ?? [];
    expect(gs.length, slot).toBeLessThanOrEqual(gemSockets(p.aegis));
    const t = gemTypeOfItem(p.aegis);
    gs.forEach((g, i) => {
      expect(gemProblems(g, t!, gs.filter((_, k) => k !== i)), `${slot} ${i}`).toEqual([]);
      expect(g.l.length).toBeLessThanOrEqual(gemLineCount(g.r));
      if (g.r !== R) return;
    });
  }
}

const builds: Record<string, { o: GenOptions; b: BuildState }> = {};
beforeAll(async () => {
  for (const [chave, obj] of [['Mage|A|third', 'dps'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque']] as [string, Objective][]) {
    const o = opts(chave, obj);
    const r = await generate(o);
    builds[`${chave}|${obj}`] = { o, b: r.build };
  }
}, 300000);

describe('preenchimento das casas', () => {
  for (const key of ['Mage|A|third|dps', 'Acolyte|A|third|cura', 'Swordman|B|third|tanque']) {
    for (const R of ['epic', 'legendary', 'mythic'] as GemRarity[]) {
      it(`${key} · ${R}: todas as casas com gema e todas as linhas preenchidas (gemas completas)`, () => {
        const { o, b } = builds[key];
        const res = optimizeHeroGems({ build: b, rarity: R, evalBoth: evaluator(o, b) });
        expectLegal(res.build, R);
        // cada peça recebe tantas gemas quanto casas (Épica 1; Lendária e Mítica 2), cada gema com todas as linhas
        for (const [slot, p] of Object.entries(res.build.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
          expect(p.gemas?.length ?? 0, slot).toBe(gemSockets(p.aegis));
          for (const g of p.gemas ?? []) expect(g.l.length, slot).toBe(gemLineCount(R));
        }
        expect(res.report.free).toEqual([]);
        expect(res.report.lines).toBe(res.report.capacity);
        // nunca pior que sem gemas
        const none = JSON.parse(JSON.stringify(b)) as BuildState;
        for (const p of Object.values(none.eq)) if (p) delete p.gemas;
        expect(lexGt(evaluator(o, b)(none), res.score)).toBe(false);
      });
    }
  }

  it('peça Épica (1 casa) recebe gema; Lendária e Mítica recebem as 2', () => {
    const { o, b } = builds['Mage|A|third|dps'];
    const res = optimizeHeroGems({ build: b, rarity: 'mythic', evalBoth: evaluator(o, b) });
    const byRarity: Record<string, number[]> = {};
    for (const p of Object.values(res.build.eq)) {
      if (!p || !gemSockets(p.aegis)) continue;
      const rar = gd().items.equip[p.aegis].rarity;
      (byRarity[rar] ??= []).push((p.gemas?.length ?? 0) - gemSockets(p.aegis));
    }
    for (const [rar, diffs] of Object.entries(byRarity)) expect(diffs.every((d) => d === 0), rar).toBe(true);
    expect(res.report.free.filter((f) => f.lines === gemLineCount('mythic'))).toEqual([]);
  });
});

describe('regras e distribuição', () => {
  it('status exclusivo da posição não perde a vaga para status que cabe em qualquer peça (fluxo)', () => {
    const { b } = builds['Mage|A|third|dps'];
    const sockets = buildSockets(b, 'epic').filter((k) => k.slot === 'rightHand' || k.slot === 'acc1');
    const arma = sockets.filter((k) => k.slot === 'rightHand').length * 2;
    // 4 status só da Arma + INT e crítico (cabem no Acessório também), exatamente a capacidade
    const only = ['def_pierce', 'mdef_pierce', 'tam_large', 'tam_medium'].slice(0, arma);
    const chosen = new Map([...only, 'int', 'crit'].slice(0, sockets.reduce((a, k) => a + k.cap, 0)).map((s) => [s, 1]));
    const lay = layoutLines(sockets, chosen);
    expect(lay).not.toBeNull();
    lay!.forEach((ls, k) => ls.forEach((s) => expect(gemStatus(s)!.tipos).toContain(sockets[k].t)));
    for (const s of only) expect(lay!.some((ls, k) => sockets[k].slot === 'rightHand' && ls.includes(s))).toBe(true);
  });

  it('elementos em gemas diferentes quando cabe (maestria elemental soma o maior de cada gema)', () => {
    const { b } = builds['Mage|A|third|dps'];
    const sockets = buildSockets(b, 'mythic').filter((k) => k.t === 'topo');
    if (sockets.length < 2) return;
    const lay = layoutLines(sockets, new Map([['ele_fire', 1], ['ele_water', 1]]))!;
    expect(lay.filter((ls) => ls.some((s) => s.startsWith('ele_'))).length).toBe(2);
  });

  it('repetição: o mesmo status em gemas diferentes, inclusive nas duas gemas da mesma peça (só não repete dentro da gema)', () => {
    const { b } = builds['Mage|A|third|dps'];
    const arma = buildSockets(b, 'mythic').filter((k) => k.slot === 'rightHand');
    expect(arma.length).toBe(2);
    // INT nas duas gemas da Arma: o fluxo aceita (nenhum status é exclusivo no herói)
    const lay = layoutLines(arma, new Map([['int', 2], ['tam_large', 2]]))!;
    expect(lay).not.toBeNull();
    expect(lay.every((ls) => ls.includes('int') && ls.includes('tam_large'))).toBe(true);
    // e as regras do jogo aceitam as duas gemas com o mesmo status
    const g1 = { r: 'mythic' as const, l: [{ s: 'int', v: 12 }, { s: 'tam_large', v: 12 }] };
    expect(gemProblems(g1, 'arma', [g1])).toEqual([]);
    // dentro da mesma gema, não
    expect(gemProblems({ r: 'mythic', l: [{ s: 'int', v: 12 }, { s: 'int', v: 6 }] }, 'arma').length).toBeGreaterThan(0);
    // exceção do jogo: Velocidade no PvP, uma linha por peça
    expect(gemProblems({ r: 'mythic', l: [{ s: 'pvp_spd', v: 1 }] }, 'calcado', [{ r: 'mythic', l: [{ s: 'pvp_spd', v: 1 }] }]).length).toBeGreaterThan(0);
  });

  it('linhas flexíveis: completam a gema sem mudar objetivo nem nota secundária (trocáveis) — regra do teto até 30/11/2026', () => {
    const restore = useLegacyGemCap();
    try {
    const { o, b } = builds['Mage|A|third|dps'];
    const ev = evaluator(o, b);
    const res = optimizeHeroGems({ build: b, rarity: 'mythic', evalBoth: ev });
    expect(res.report.flexible).toBeGreaterThan(0);
    const kinds = classifyGemLines(res.build, { objective: o.objective, gemMax: 'mythic' });
    const flex = [...kinds].filter(([, k]) => k === 'flexivel');
    expect(flex.length).toBeGreaterThan(0);
    // tirar todas as flexíveis de uma vez não muda nada (objetivo e nota secundária)
    const x = JSON.parse(JSON.stringify(res.build)) as BuildState;
    for (const [key] of [...flex].reverse()) { const [slot, i, j] = key.split(':'); x.eq[slot as EquipSlot]!.gemas![+i].l.splice(+j, 1); }
    const a = ev(res.build), z = ev(x);
    expect(Math.abs(a[0] - z[0])).toBeLessThan(1e-9);
    expect(Math.abs(a[1] - z[1])).toBeLessThan(1e-9);
    } finally { restore(); }
  });

  it('Épica: o mesmo status em gemas diferentes até chegar ao teto da soma, sem passar à toa — regra até 30/11/2026', () => {
    const restore = useLegacyGemCap();
    try {
    const { o, b } = builds['Mage|A|third|dps'];
    const res = optimizeHeroGems({ build: b, rarity: 'epic', evalBoth: evaluator(o, b) });
    const sum = new Map<string, number>(), cnt = new Map<string, number>();
    for (const { g } of allGems(res.build)) for (const l of g.l) { sum.set(l.s, (sum.get(l.s) ?? 0) + l.v); cnt.set(l.s, (cnt.get(l.s) ?? 0) + 1); }
    expect([...cnt.values()].some((c) => c > 1)).toBe(true);
    // linhas que rendem (essenciais/complementares): o excesso sobre o teto é menor que o mínimo da faixa
    const kinds = classifyGemLines(res.build, { objective: o.objective, gemMax: 'epic' });
    const useful = new Map<string, number>();
    for (const [slot, p] of Object.entries(res.build.eq)) (p?.gemas ?? []).forEach((g, i) => g.l.forEach((l, j) => {
      if (kinds.get(`${slot}:${i}:${j}`) !== 'flexivel') useful.set(l.s, (useful.get(l.s) ?? 0) + l.v);
    }));
    for (const [s, v] of useful) {
      const st = gemStatus(s)!;
      if (['crit', 'cdr', 'def_pierce', 'mdef_pierce', 'refletir'].includes(s)) continue;
      expect(v - st.faixa.mythic![1], s).toBeLessThan(st.faixa.epic![0] + 1e-9);
    }
    } finally { restore(); }
  });

  it('build de 03/12/2026 (sem teto da soma): linhas úteis do mesmo status somam além de 1 linha Mítica', () => {
    const { o, b } = builds['Mage|A|third|dps'];
    expect(gd().gems.somaLinhas).toBeNull();
    const res = optimizeHeroGems({ build: b, rarity: 'mythic', evalBoth: evaluator(o, b) });
    expect(gemScale(toHero(res.build))).toBeNull();
    const kinds = classifyGemLines(res.build, { objective: o.objective, gemMax: 'mythic' });
    const useful = new Map<string, number>();
    for (const [slot, p] of Object.entries(res.build.eq)) (p?.gemas ?? []).forEach((g, i) => g.l.forEach((l, j) => {
      if (kinds.get(`${slot}:${i}:${j}`) !== 'flexivel') useful.set(l.s, (useful.get(l.s) ?? 0) + l.v);
    }));
    const over = [...useful].filter(([s, v]) => !['crit', 'cdr', 'def_pierce', 'mdef_pierce', 'refletir'].includes(s) && v > gemStatus(s)!.faixa.mythic![1] + 1e-9);
    expect(over.length).toBeGreaterThan(0);
  });

  it('1º status no teto (travado), os outros continuam sendo escolhidos', () => {
    const { o, b } = builds['Mage|A|third|dps'];
    const x = JSON.parse(JSON.stringify(b)) as BuildState;
    x.eq.rightHand!.gemas = [{ r: 'mythic', l: [{ s: 'int', v: 12 }] }];
    const res = optimizeHeroGems({ build: x, rarity: 'mythic', evalBoth: evaluator(o, x), locked: new Set(['rightHand:0:0']) });
    const g0 = res.build.eq.rightHand!.gemas![0];
    expect(g0.l[0]).toEqual({ s: 'int', v: 12 });
    expect(g0.l.length).toBe(gemLineCount('mythic'));
    // INT continua rendendo o teto inteiro (12); se aparecer de novo, é linha flexível (excedente)
    const h = toHero(res.build);
    const intSum = allGems(res.build).flatMap(({ g }) => g.l).filter((l) => l.s === 'int').reduce((a, l) => a + l.v, 0);
    expect(intSum * ((gemScale(h) ?? {}).int ?? 1)).toBeGreaterThanOrEqual(12 - 1e-9);
    // outros status foram escolhidos e rendem
    const kinds = classifyGemLines(res.build, { objective: o.objective, gemMax: 'mythic' });
    expect([...kinds.values()].filter((k) => k === 'essencial').length).toBeGreaterThan(3);
  });

  it('gema travada fica igual e no mesmo índice; linha travada fica no mesmo índice', () => {
    const { o, b } = builds['Mage|A|third|dps'];
    const x = JSON.parse(JSON.stringify(b)) as BuildState;
    const weak = { r: 'epic' as const, l: [{ s: 'sp', v: 120 }] };
    x.eq.rightHand!.gemas = [weak, { r: 'mythic', l: [{ s: 'hp', v: 2000 }, { s: 'flee', v: 1 }, { s: 'luk', v: 12 }] }];
    // flee não nasce na Arma: só para garantir que a linha 2 (luk) é a travada e fica no índice 2
    x.eq.rightHand!.gemas[1].l[1] = { s: 'sp', v: 350 };
    const res = optimizeHeroGems({ build: x, rarity: 'mythic', evalBoth: evaluator(o, x), locked: new Set(['rightHand:0', 'rightHand:1:2']) });
    const gs = res.build.eq.rightHand!.gemas!;
    expect(gs[0]).toEqual(weak);
    expect(gs[1].l[2]).toEqual({ s: 'luk', v: 12 });
    expectLegal(res.build, 'mythic');
  });

  it('linha sem efeito no combate só entra como flexível (nunca no lugar de uma que rende)', () => {
    for (const { o, b } of Object.values(builds)) {
      const res = optimizeHeroGems({ build: b, rarity: 'mythic', evalBoth: evaluator(o, b) });
      const kinds = classifyGemLines(res.build, { objective: o.objective, gemMax: 'mythic' });
      for (const [slot, p] of Object.entries(res.build.eq)) (p?.gemas ?? []).forEach((g, i) => g.l.forEach((l, j) => {
        if (!gemHasEffect(l.s)) expect(kinds.get(`${slot}:${i}:${j}`)).toBe('flexivel');
      }));
      // nenhum status válido com efeito e ainda abaixo do teto ficou de fora melhorando a build: o relatório não tem linhas livres
      expect(res.report.free).toEqual([]);
    }
  });

  it('partir das gemas atuais nunca piora o resultado', () => {
    const { o, b } = builds['Swordman|B|third|tanque'];
    const ev = evaluator(o, b);
    const a = optimizeHeroGems({ build: b, rarity: 'legendary', evalBoth: ev });
    const c = optimizeHeroGems({ build: a.build, rarity: 'legendary', evalBoth: ev, fromCurrent: true });
    expect(lexGt(a.score, c.score)).toBe(false);
  });
});

describe('qualidade: busca exaustiva em cenário reduzido', () => {
  // só a Arma com casas (as outras peças saem): todas as combinações de linhas Épicas que cabem
  for (const key of ['Mage|A|third|dps', 'Swordman|B|third|tanque']) {
    it(`${key}: o otimizador chega ao melhor da busca exaustiva (Arma, gemas Épicas)`, () => {
      const { o, b } = builds[key];
      const x = JSON.parse(JSON.stringify(b)) as BuildState;
      for (const s of Object.keys(x.eq) as EquipSlot[]) if (s !== 'rightHand') delete x.eq[s];
      const ev = evaluator(o, x);
      const res = optimizeHeroGems({ build: x, rarity: 'epic', evalBoth: ev });
      const sockets = buildSockets(x, 'epic');
      const cap = sockets.reduce((a, k) => a + k.cap, 0);
      const pool = [...new Set(sockets.flatMap((k) => gemStatusFor(k.t, 'epic').map((s) => s.s)))].filter(gemHasEffect);
      let best: Pair = ev(x);
      let n = 0;
      const rec = (from: number, chosen: Map<string, number>, size: number) => {
        if (size > 0) {
          const lay = layoutLines(sockets, chosen);
          if (lay) {
            // mesmos valores ideais do otimizador: avalia pela própria rotina (gemas montadas no lugar)
            const y = materialize(x, sockets, lay);
            const v = ev(y);
            n++;
            if (lexGt(v, best)) best = v;
          }
        }
        if (size === cap) return;
        for (let i = from; i < pool.length; i++) {
          const c = chosen.get(pool[i]) ?? 0;
          if (c >= sockets.length) continue;
          const m = new Map(chosen); m.set(pool[i], c + 1);
          rec(i, m, size + 1);
        }
      };
      rec(0, new Map(), 0);
      expect(n).toBeGreaterThan(100);
      console.log(`${key}: ${n} combinações; exaustiva ${best[0].toFixed(6)} · otimizador ${res.score[0].toFixed(6)}`);
      expect(res.score[0]).toBeGreaterThanOrEqual(best[0] - 1e-9);
    }, 300000);
  }
});

describe('peça trocada durante a otimização', () => {
  const pick = (rar: string, t: string) => Object.entries(gd().items.equip).find(([a, it]) => it.rarity === rar && gemTypeOfItem(a) === t)![0];
  it('casa a mais recebe os status úteis sem vaga (não uma cópia que não rende); posição diferente não leva gemas', () => {
    const epic = pick('epic', 'acessorio'), mythic = pick('mythic', 'acessorio'), arma = pick('mythic', 'arma');
    expect(gemSockets(epic)).toBe(1);
    expect(gemSockets(mythic)).toBe(2);
    const prev = { aegis: epic, refino: 0, estrelas: 0, cards: [], gemas: [{ r: 'mythic' as const, l: [{ s: 'matk_pct', v: 12 }] }] };
    // sem status sobrando: a casa nova fica livre (antes: cópia da 1ª gema, que o teto da soma anulava)
    expect(carryGems(prev, mythic).gemas).toEqual(prev.gemas);
    const r = carryGems(prev, mythic, { r: 'mythic', spare: ['crit', 'hit', 'cdr', 'def'] }).gemas!;
    expect(r[0]).toEqual(prev.gemas[0]);
    // só status que nascem em Acessório (Acerto e DEF não nascem): crítico e recarga
    expect(r[1].l.map((l) => l.s)).toEqual(['crit', 'cdr']);
    expect(gemProblems(r[1], 'acessorio', [r[0]])).toEqual([]);
    expect(carryGems(prev, arma).gemas ?? []).toEqual([]);
  });
});
