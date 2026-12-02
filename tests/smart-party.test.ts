// Gerador Inteligente de Composições (endgame): classes elegíveis, objetivos, funções de avaliação,
// contribuições, sinergias e a lógica da busca (com um gerador simulado; o gerador real está em
// smart-party-gen.test.ts). As builds de referência são as do simulador oficial (official-party4.json).
import { beforeAll, describe, expect, it } from 'vitest';
import fixture4 from './fixtures/official-party4.json';
import { loadData } from './helpers';
import { decodeHashAll, exportPartyJson, importPartyText } from '../src/utils/share';
import { emptyBuild, toHero, type BuildState } from '../src/engine/build';
import { classList, findClass } from '../src/engine/rules';
import { combat, computeSheet } from '../src/engine/calculator';
import { AGI_MIN, agiOfBuild } from '../src/engine/agiRule';
import { foodBuffs } from '../src/engine/rules';
import { evalParty } from '../src/engine/party';
import { measure, type GenOptions, type GenResult } from '../src/engine/optimizer';
import {
  bossList, contributions, endgameClasses, evalGoal, goalTarget, isEndgameClass, GOALS, DISCARDED_GOALS, towerPack,
  type GoalCfg,
} from '../src/engine/endgame';
import { clearCandidateCache, compareWithCurrent, generateSmartParty, rolePatterns, type SmartCfg } from '../src/engine/smartParty';

const data = loadData();
let party4: BuildState[] = []; // Rune Knight + Arch Bishop + Sorcerer + Sura (conferida no oficial)
let party4b: BuildState[] = []; // Ranger + Warlock + Arch Bishop + Genetic
beforeAll(async () => {
  party4 = (await decodeHashAll(fixture4.parties[0].hash)).map((r) => r.build);
  party4b = (await decodeHashAll(fixture4.parties[1].hash)).map((r) => r.build);
});
const job = (b: BuildState) => toHero(b).job;

// ---------------------------------------------------------------------------
describe('classes endgame', () => {
  it('só a última evolução (fase "third"), com as expandidas; 66 → 16 por gênero (18 nomes)', () => {
    for (const g of ['m', 'f'] as const) {
      const all = classList(g);
      const eg = endgameClasses(g);
      expect(all.length).toBe(66);
      expect(eg.length).toBe(16);
      expect(eg.every((c) => c.fase === 'third')).toBe(true);
      // nenhuma de 1ª, 2ª ou transcendental
      expect(all.filter((c) => c.fase !== 'third').some((c) => eg.includes(c))).toBe(false);
    }
    const m = endgameClasses('m').map((c) => c.nome), f = endgameClasses('f').map((c) => c.nome);
    for (const n of ['Rune Knight', 'Royal Guard', 'Warlock', 'Sorcerer', 'Ranger', 'Arch Bishop', 'Sura', 'Guillotine Cross', 'Shadow Chaser', 'Mechanic', 'Genetic', 'Rebellion', 'Star Emperor', 'Soul Reaper']) {
      expect(m).toContain(n);
      expect(f).toContain(n);
    }
    // vagas com nome por gênero (mesma classe)
    expect(m).toContain('Minstrel'); expect(f).toContain('Wanderer');
    expect(m).toContain('Kagerou'); expect(f).toContain('Oboro');
    // expandidas não seguem a árvore tradicional e entram
    for (const k of ['Gunslinger|A|third', 'Taekwon|A|third', 'Taekwon|B|third', 'Ninja|A|third']) expect(isEndgameClass(k)).toBe(true);
    for (const k of ['Swordman|A|trans2', 'Swordman|A|second', 'Swordman|first', 'Gunslinger|A|second', 'Ninja|trans1']) expect(isEndgameClass(k)).toBe(false);
  });

  it('o gerador individual e o manual continuam com todas as classes', () => {
    // a lista usada pelo Forge e pelo modo manual é a classList inteira (66), sem filtro de fase
    expect(classList('m').some((c) => c.fase === 'second')).toBe(true);
    expect(findClass('Swordman|A|second', 'm')?.nome).toBe('Knight');
  });
});

// ---------------------------------------------------------------------------
describe('objetivos e distribuição de funções', () => {
  it('objetivos implementados e descartados (com motivo)', () => {
    expect(GOALS.map((g) => g.id)).toEqual(['dpsPrincipal', 'dpsParty', 'torre', 'worldBoss', 'guildBoss']);
    for (const d of DISCARDED_GOALS) expect(d.motivo.length).toBeGreaterThan(40);
    expect(DISCARDED_GOALS.map((d) => d.nome).join()).toMatch(/PvP/);
  });

  it('DPS Principal: 1 DPS + suportes; Torre: 2 DPS + 2 suportes (adapta a 3, 2 e 1); DPS da Party: todas as distribuições', () => {
    expect(rolePatterns({ goal: 'dpsPrincipal' }, 4)).toEqual([['dps', 'suporte', 'suporte', 'suporte']]);
    expect(rolePatterns({ goal: 'worldBoss', focus: 'principal' }, 3)).toEqual([['dps', 'suporte', 'suporte']]);
    const t4 = rolePatterns({ goal: 'torre' }, 4);
    expect(t4.every((p) => p.filter((r) => r === 'dps').length === 2 && p.length === 4)).toBe(true);
    expect(t4.length).toBe(3); // 2 suportes de buff, 1 + 1 cura, 2 curas
    expect(rolePatterns({ goal: 'torre' }, 3).every((p) => p.filter((r) => r === 'dps').length === 2)).toBe(true);
    expect(rolePatterns({ goal: 'torre' }, 2)).toEqual([['dps', 'suporte'], ['dps', 'cura']]);
    expect(rolePatterns({ goal: 'torre' }, 1)).toEqual([['dps']]);
    const p4 = rolePatterns({ goal: 'dpsParty' }, 4).map((p) => p.filter((r) => r === 'dps').length);
    expect(p4).toEqual([4, 3, 2, 1]);
    expect(rolePatterns({ goal: 'guildBoss', focus: 'party' }, 4).length).toBe(4);
  });
});

// ---------------------------------------------------------------------------
describe('chefes (dados do cliente)', () => {
  it('World Boss e Guild Boss com nível, raça, elemento, tamanho, DEF/MDEF e retrato original', () => {
    const wb = bossList('worldBoss'), gb = bossList('guildBoss');
    expect(wb.map((b) => b.id)).toEqual(['morocc', 'freyja']);
    expect(gb.map((b) => b.id)).toEqual(['pyuriel', 'daehyun', 'kades', 'gioia']);
    for (const b of [...wb, ...gb]) {
      expect(b.stats.level).toBeGreaterThan(140);
      expect(b.mob.level).toBe(b.stats.level);
      expect(b.mob.def).toBe(b.stats.def);
      expect(b.mob.atk2).toBe(b.stats.matk);
      expect(b.retrato?.arquivo).toMatch(/\.png$/);
      expect(b.kit.length).toBe(3);
    }
    expect(data.endgame.arena.duracaoS).toBe(60);
    // alvos: World Boss = targets.json (wb-*), Guild Boss = endgame.json (gb-*)
    expect(goalTarget({ goal: 'worldBoss', bossId: 'freyja' }, 175).id).toBe('wb-freyja');
    const t = goalTarget({ goal: 'guildBoss', bossId: 'gioia' }, 175);
    expect(t.id).toBe('gb-gioia');
    expect(t.tipo).toBe('guilda');
    expect(t.mob.element).toBe('Wind');
    expect(data.targets.targets.filter((x) => x.tipo === 'guilda').length).toBe(4);
  });
});

// ---------------------------------------------------------------------------
describe('avaliação (mesmo motor do simulador de party)', () => {
  it('DPS com a party = evalParty/modo GRUPO; DPS sem buffs = "sozinho seria" do oficial', () => {
    const ev = evalGoal(party4, { goal: 'dpsParty' });
    const ref = evalParty(party4, 'dps');
    ev.members.forEach((m, i) => expect(m.dpsTeam).toBeCloseTo(ref.members[i].dpsBoss, 6));
    // "sozinho seria" do oficial: o mesmo combate sem buff de Support nenhum (só comidas)
    ev.members.forEach((m, i) => { const f = foodBuffs(party4[i].com); expect(m.dpsSolo).toBeCloseTo(combat(toHero(party4[i]), ev.target.mob, ev.target.chefe, f.length ? f : undefined).dps, 6); });
    expect(ev.teamDps).toBeCloseTo(ref.teamDpsBoss, 6);
    expect(ev.primary).toBe(ev.teamDps);
  });

  it('buffs pessoais não chegam nos outros: sem os buffs dos aliados, cada um fica só com os próprios', () => {
    const all = new Set([0, 1, 2, 3]);
    for (let i = 0; i < 4; i++) {
      const others = new Set([...all].filter((k) => k !== i));
      const e = evalGoal(party4, { goal: 'dpsParty' }, { providersOff: others });
      const alone = evalGoal([party4[i]], { goal: 'dpsParty' });
      expect(e.members[i].dpsTeam).toBeCloseTo(alone.members[0].dpsTeam, 6);
    }
  });

  it('DPS Principal: a métrica é o DPS do principal com a party', () => {
    const ev = evalGoal(party4, { goal: 'dpsPrincipal', main: 0 });
    expect(job(party4[0])).toBe('Rune Knight');
    expect(ev.main).toBe(0);
    expect(ev.primary).toBe(ev.members[0].dpsTeam);
    expect(ev.mainDps).toBeGreaterThan(ev.members[0].dpsSolo); // os suportes somam
  });

  it('World/Guild Boss: alvo do chefe, dano em 60 s = DPS × 60, foco principal × party, chefes diferentes dão números diferentes', () => {
    const m = evalGoal(party4, { goal: 'worldBoss', bossId: 'morocc', focus: 'principal', main: 0 });
    const p = evalGoal(party4, { goal: 'worldBoss', bossId: 'morocc', focus: 'party' });
    expect(m.target.id).toBe('wb-morocc');
    expect(m.windowDamage).toBeCloseTo(m.mainDps * 60, 3);
    expect(p.windowDamage).toBeCloseTo(p.teamDps * 60, 3);
    expect(p.primary).toBeGreaterThan(m.primary);
    // raças/elementos/tamanhos diferentes (Demon Large Dark × Angel Medium Holy × Formless Large Wind × Demihuman Medium Fire)
    const dps = ['morocc', 'freyja'].map((b) => evalGoal(party4, { goal: 'worldBoss', bossId: b, focus: 'party' }).teamDps)
      .concat(['gioia', 'pyuriel', 'kades', 'daehyun'].map((b) => evalGoal(party4, { goal: 'guildBoss', bossId: b, focus: 'party' }).teamDps));
    expect(new Set(dps.map((x) => Math.round(x))).size).toBe(6);
    // o alvo usado é o do chefe (mesmo combate do simulador com o alvo gb-*)
    const g = evalGoal([party4[0]], { goal: 'guildBoss', bossId: 'kades' });
    const direct = measure(party4[0], { objective: 'dps', speedPriority: 0, targetOverride: goalTarget({ goal: 'guildBoss', bossId: 'kades' }, 175) });
    expect(g.members[0].dpsTeam).toBeCloseTo(direct.dps, 6);
  });

  it('regra global de AGI em todos os objetivos: AGI válida (base + equipamentos até +15) separada da AGI total; Torre com dano em área', () => {
    for (const goal of ['dpsPrincipal', 'dpsParty', 'torre', 'worldBoss', 'guildBoss'] as const) {
      const ev = evalGoal(party4, { goal, main: 0 });
      ev.members.forEach((m, i) => {
        const r = agiOfBuild(party4[i], true);
        expect(m.agi).toBe(r.valid);
        expect(m.agiBase + m.agiEquip).toBe(m.agi);
        expect(m.agiTotal).toBe(computeSheet(toHero(party4[i])).totalStats.agi);
      });
      expect(ev.agiShort.length).toBe(ev.members.filter((m) => m.agi < AGI_MIN).length);
    }
    const ev = evalGoal(party4, { goal: 'torre' });
    expect(towerPack()).toBe(data.game.combatCaps.TARGET_CAPS.AOE);
    expect(ev.teamPack).toBeGreaterThan(0);
    // as builds do oficial (manuais) ficam abaixo de 130: a composição é inválida (perde de qualquer válida)
    expect(ev.agiShort.length).toBeGreaterThan(0);
    expect(ev.score).toBeLessThan(-900);
  });
});

// ---------------------------------------------------------------------------
describe('contribuição e sinergias', () => {
  it('marginal, conjunta e interação (não somadas como independentes); benefício em cada DPS', () => {
    const cfg: GoalCfg = { goal: 'dpsParty' };
    const c = contributions(party4, cfg, ['dps', 'suporte', 'dps', 'dps']);
    const full = evalGoal(party4, cfg).teamDps;
    expect(c.full).toBeCloseTo(full, 6);
    expect(c.joint).toBeCloseTo(c.full - c.noBuffs, 6);
    expect(c.interaction).toBeCloseTo(c.joint - c.sumMarginal, 6);
    for (const m of c.members) {
      const off = evalGoal(party4, cfg, { providersOff: new Set([m.i]) }).teamDps;
      expect(m.marginal).toBeCloseTo(full - off, 6);
      expect(m.perAlly.length).toBe(3);
    }
    // alguém da party dá dano aos aliados pelos buffs (e esse ganho aparece por aliado)
    const giver = [...c.members].sort((a, b) => b.allyGain - a.allyGain)[0];
    expect(giver.allyGain).toBeGreaterThan(0);
    expect(giver.perAlly.some((x) => x.gain > 0 && x.pct > 0)).toBe(true);
  });

  it('trocar um integrante recalcula a composição inteira', () => {
    const a = evalGoal(party4, { goal: 'dpsParty' });
    const c = contributions(party4, { goal: 'dpsParty' });
    const k = [...c.members].sort((x, y) => y.allyGain - x.allyGain)[0].i; // quem mais dá buff de dano
    const swapped = party4.map((b, i) => (i === k ? emptyBuild(b.chave, b.gender) : b)); // mesma classe, sem build
    const b = evalGoal(swapped, { goal: 'dpsParty' });
    // os outros mudam junto (os buffs que chegavam neles saíram)
    expect([0, 1, 2, 3].filter((i) => i !== k).some((i) => a.members[i].dpsTeam - b.members[i].dpsTeam > 1e-6)).toBe(true);
  });

  it('buffs iguais de heróis diferentes somam (regra confirmada no oficial) e um suporte sem buffs de grupo não muda ninguém', () => {
    const naked = emptyBuild('Swordman|B|third', 'm');
    const withNaked = evalGoal([party4[0], naked], { goal: 'dpsPrincipal', main: 0 });
    const alone = evalGoal([party4[0]], { goal: 'dpsPrincipal', main: 0 });
    expect(withNaked.mainDps).toBeCloseTo(alone.mainDps, 6);
  });

  it('comparação com a party atual nas mesmas condições', () => {
    const goal: GoalCfg = { goal: 'dpsPrincipal', main: 0 };
    const ev = evalGoal(party4b, goal);
    const rec = { members: party4b.map((b) => ({ build: b, role: 'dps' as const, kept: false, reason: '' })), eval: ev, refined: true, strengths: [], limits: [] };
    const cmp = compareWithCurrent(party4, ['dps', 'suporte', 'suporte', 'suporte'], rec, goal);
    expect(cmp.rows[0].label).toBe('DPS principal');
    expect(cmp.classes.entra.sort()).toEqual(['Genetic', 'Ranger', 'Warlock']);
    expect(cmp.classes.sai.sort()).toEqual(['Rune Knight', 'Sorcerer', 'Sura']);
  });
});

// ---------------------------------------------------------------------------
describe('otimizador: extensões endgame', () => {
  it('vários beneficiários: soma e média geométrica pelo motor', () => {
    const [rk, ab, so] = party4;
    const team = evalGoal([ab, rk, so], { goal: 'dpsParty' });
    const sum = measure(ab, { objective: 'suporte', beneficiaries: [rk, so], benefMode: 'sum' });
    expect(sum.benefDps).toBeCloseTo(team.members[1].dpsTeam + team.members[2].dpsTeam, 3);
    const geo = measure(ab, { objective: 'suporte', beneficiaries: [rk, so], benefMode: 'geo' });
    expect(geo.benefDps).toBeCloseTo(Math.sqrt(team.members[1].dpsTeam * team.members[2].dpsTeam), 0);
    // um beneficiário: igual ao caminho antigo
    const one = measure(ab, { objective: 'suporte', beneficiary: rk });
    const oneNew = measure(ab, { objective: 'suporte', beneficiaries: [rk] });
    expect(oneNew.benefDps).toBe(one.benefDps);
  });

  it('a métrica traz a AGI válida da regra global (não a AGI total da ficha)', () => {
    const m = measure(party4[0], { objective: 'dps' });
    const r = agiOfBuild(party4[0]);
    expect(m.agiValid).toBe(r.valid);
    expect(m.agiShort).toBe(Math.max(0, 130 - r.valid));
  });
});

// ---------------------------------------------------------------------------
// Busca com gerador SIMULADO: devolve builds fixas por classe (as do oficial quando existem) e registra os pedidos.
function fakeGen(lib: Record<string, BuildState>, calls: GenOptions[]) {
  return async (o: GenOptions): Promise<GenResult> => {
    calls.push(o);
    const b: BuildState = JSON.parse(JSON.stringify(o.base && o.base.chave === o.chave ? o.base : lib[o.chave] ?? emptyBuild(o.chave, o.gender)));
    // simulado: sobe a AGI base até a regra global (o gerador real cumpre a regra pelos pontos do nível)
    const a = agiOfBuild(b);
    if (!a.ok) b.stats = { ...(b.stats ?? toHero(b).stats), agi: a.base + a.short };
    return { build: b, score: 0, metrics: {} as GenResult['metrics'], notes: [], summary: [], complete: true, evaluations: 1, skillPointsUsed: 0, skillPointsGame: 0, seconds: 0, agi: agiOfBuild(b) };
  };
}
const LIM = { eqMax: 'mythic' as const, cardMax: 'mythic' as const, gemMax: 'none' as const, maxRefine: 20, maxAwaken: 10 };

describe('busca (gerador simulado)', () => {
  const lib = () => Object.fromEntries([...party4, ...party4b].map((b) => [b.chave, b]));

  it('só classes endgame chegam no gerador; todas as elegíveis na etapa inicial; party completa sem classe repetida', async () => {
    clearCandidateCache();
    const calls: GenOptions[] = [];
    const cfg: SmartCfg = { goal: { goal: 'dpsParty' }, gender: 'm', members: [0, 1, 2, 3].map(() => ({ chave: 'auto', role: 'auto' })), limits: LIM, depth: 'rapido' };
    const r = await generateSmartParty(cfg, { generate: fakeGen(lib(), calls) });
    expect(r).toBeTruthy();
    expect(calls.every((o) => isEndgameClass(o.chave))).toBe(true);
    const asked = new Set(calls.filter((o) => o.objective === 'dps').map((o) => o.chave));
    expect(asked.size).toBe(16); // todas as elegíveis viram candidatas de DPS
    expect(r!.stats.eligible).toBe(16);
    expect(r!.stats.totalClasses).toBe(66);
    for (const c of [r!.best, ...r!.alternatives]) {
      expect(c.members.length).toBe(4);
      expect(new Set(c.members.map((m) => m.build.chave)).size).toBe(4);
    }
    // alternativas: diferença real de classes ou de funções
    const sig = (c: NonNullable<typeof r>['best']) => c.members.map((m) => `${m.build.chave}#${m.role}`).sort().join('|');
    const sigs = [r!.best, ...r!.alternatives].map(sig);
    expect(new Set(sigs).size).toBe(sigs.length);
  });

  it('DPS Principal mantendo o personagem atual: build intacta, 1 DPS + 3 suportes, suportes miram nele', async () => {
    clearCandidateCache();
    const calls: GenOptions[] = [];
    const rk = party4[0];
    const cfg: SmartCfg = {
      goal: { goal: 'dpsPrincipal', main: 0 }, gender: 'm', limits: LIM, depth: 'rapido',
      members: [{ chave: rk.chave, role: 'auto', keep: rk }, ...[1, 2, 3].map(() => ({ chave: 'auto' as const, role: 'auto' as const }))],
    };
    const r = await generateSmartParty(cfg, { generate: fakeGen(lib(), calls) });
    const best = r!.best;
    expect(JSON.stringify(best.members[0].build)).toBe(JSON.stringify(rk));
    expect(best.members[0].kept).toBe(true);
    expect(best.members.map((m) => m.role)).toEqual(['dps', 'suporte', 'suporte', 'suporte']);
    expect(best.eval.main).toBe(0);
    expect(calls.some((o) => o.chave === rk.chave)).toBe(false); // a build mantida nunca é regerada
    expect(calls.some((o) => o.objective === 'dps')).toBe(false); // o principal está mantido: nenhuma candidata de DPS é gerada à toa
    // otimização conjunta: suportes refeitos com o principal como beneficiário
    const sup = calls.filter((o) => o.objective === 'suporte' && o.beneficiaries?.length);
    expect(sup.length).toBeGreaterThan(0);
    expect(sup.every((o) => o.beneficiaries!.length === 1 && o.beneficiaries![0].chave === rk.chave)).toBe(true);
    expect(best.eval.mainDps).toBeGreaterThanOrEqual(evalGoal([rk], { goal: 'dpsPrincipal', main: 0 }).mainDps);
  });

  it('Torre: 2 DPS + 2 suportes, todos com AGI válida ≥ 130 e suportes mirando nos dois DPS (média geométrica)', async () => {
    clearCandidateCache();
    const calls: GenOptions[] = [];
    const cfg: SmartCfg = { goal: { goal: 'torre' }, gender: 'm', members: [0, 1, 2, 3].map(() => ({ chave: 'auto', role: 'auto' })), limits: LIM, depth: 'rapido' };
    const r = await generateSmartParty(cfg, { generate: fakeGen(lib(), calls) });
    const roles = r!.best.members.map((m) => m.role);
    expect(roles.filter((x) => x === 'dps').length).toBe(2);
    expect(r!.best.members.every((m) => agiOfBuild(m.build).ok)).toBe(true);
    expect(r!.best.eval.agiShort.length).toBe(0);
    const sup = calls.filter((o) => (o.objective === 'suporte' || o.objective === 'cura') && o.beneficiaries?.length);
    expect(sup.length).toBeGreaterThan(0);
    expect(sup.every((o) => o.beneficiaries!.length === 2 && o.benefMode === 'geo')).toBe(true);
  });

  it('World Boss: o gerador recebe o chefe como alvo; classe travada e função travada são respeitadas', async () => {
    clearCandidateCache();
    const calls: GenOptions[] = [];
    const cfg: SmartCfg = {
      goal: { goal: 'worldBoss', bossId: 'freyja', focus: 'party' }, gender: 'm', limits: LIM, depth: 'rapido',
      members: [{ chave: 'Mage|A|third', role: 'dps' }, { chave: 'auto', role: 'suporte' }, { chave: 'auto', role: 'auto' }],
    };
    const r = await generateSmartParty(cfg, { generate: fakeGen(lib(), calls) });
    expect(calls.every((o) => o.targetOverride?.id === 'wb-freyja')).toBe(true);
    expect(r!.best.members[0].build.chave).toBe('Mage|A|third');
    expect(r!.best.members[0].role).toBe('dps');
    expect(r!.best.members[1].role).toBe('suporte');
    expect(r!.best.eval.windowS).toBe(60);
  });

  it('classe repetida é recusada; cancelamento devolve o melhor encontrado (ou nada) sem erro', async () => {
    const dup: SmartCfg = { goal: { goal: 'dpsParty' }, gender: 'm', limits: LIM, depth: 'rapido', members: [{ chave: 'Mage|A|third', role: 'auto' }, { chave: 'Mage|A|third', role: 'auto' }] };
    await expect(generateSmartParty(dup, { generate: fakeGen({}, []) })).rejects.toThrow(/repetida/);
    clearCandidateCache();
    let n = 0;
    let stop = false;
    const gen = fakeGen(lib(), []);
    const cfg: SmartCfg = { goal: { goal: 'dpsParty' }, gender: 'm', members: [0, 1].map(() => ({ chave: 'auto', role: 'auto' })), limits: LIM, depth: 'completo' };
    const r = await generateSmartParty(cfg, { generate: async (o) => { if (++n > 30) stop = true; return gen(o); }, cancelled: () => stop });
    expect(r).toBeTruthy(); // havia composições completas: devolve a melhor encontrada
    expect(r!.interrupted).toBe(true);
  });

  it('progresso real: etapas na ordem, avaliações crescentes', async () => {
    clearCandidateCache();
    const stages: string[] = [];
    let lastEval = 0, mono = true;
    const cfg: SmartCfg = { goal: { goal: 'dpsPrincipal' }, gender: 'm', members: [0, 1].map(() => ({ chave: 'auto', role: 'auto' })), limits: LIM, depth: 'rapido' };
    await generateSmartParty(cfg, { generate: fakeGen(lib(), []), progress: (p) => { if (stages[stages.length - 1] !== p.stage) stages.push(p.stage); if (p.evaluations < lastEval) mono = false; lastEval = p.evaluations; } });
    expect(stages[0]).toBe('Identificando classes elegíveis');
    expect(stages).toContain('Preparando builds candidatas');
    expect(stages).toContain('Avaliando composições');
    expect(stages).toContain('Otimizando integrantes');
    expect(stages[stages.length - 1]).toBe('Comparando alternativas');
    expect(mono).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('persistência', () => {
  it('JSON da party leva a configuração automática; configuração desconhecida vira aviso', async () => {
    const p = { objective: 'dps' as const, members: party4.map((b) => ({ role: 'dps' as const, build: b })), main: 0, auto: { objetivo: 'worldBoss' as const, chefe: 'morocc', foco: 'principal' as const, tamanho: 4, profundidade: 'completo' as const } };
    const back = await importPartyText(exportPartyJson(p));
    expect(back?.auto).toEqual(p.auto);
    const j = JSON.parse(exportPartyJson(p));
    j.party.automatica = { objetivo: 'pvp' };
    const bad = await importPartyText(JSON.stringify(j));
    expect(bad?.members.length).toBe(4);
    expect(bad?.auto).toBeUndefined();
    expect(bad?.avisos?.join(' ')).toMatch(/não foi reconhecida/);
    // parties antigas (sem a chave) abrem iguais
    delete j.party.automatica;
    const old = await importPartyText(JSON.stringify(j));
    expect(old?.auto).toBeUndefined();
    expect(old?.avisos).toBeUndefined();
  });
});
