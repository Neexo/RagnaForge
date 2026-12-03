// Sistema de gemas: dados extraídos, regras do jogo e efeito no motor.
// O simulador oficial (Builder) não tem gemas, então o motor é conferido pelas regras do próprio
// código oficial: uma linha de gema entra pelo MESMO aplicador das cartas (_e), depois do fator de
// teto da soma (y1), e as gemas sobem os tetos de recarga/crítico/perfuração/reflexão (f1).
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import extra from './fixtures/official-builds-extra.json';
import { loadData, useLegacyGemCap } from './helpers';
import { decodeHash } from '../src/utils/share';
import { evaluate, toHero, type BuildState } from '../src/engine/build';
import { combatSheet, computeSheet } from '../src/engine/calculator';
import {
  gemAegis, gemBonus, gemCapExtra, gemLineCount, gemOverCap, gemProblems, gemRarities, gemScale, gemSockets,
  gemStatus, gemStatusFor, gemTypeOfItem, gemValues,
} from '../src/engine/gems';
import type { Gem } from '../src/types/game';

const data = loadData();
const G = data.gems;
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const withGem = (b: BuildState, slot: keyof BuildState['eq'], gem: Gem): BuildState => ({ ...b, eq: { ...b.eq, [slot]: { ...b.eq[slot]!, gemas: [...(b.eq[slot]!.gemas ?? []), gem] } } });

describe('dados das gemas (extraídos do bundle oficial)', () => {
  it('raridades, linhas, casas e tetos', () => {
    expect(gemRarities()).toEqual(['epic', 'legendary', 'mythic']);
    expect(['epic', 'legendary', 'mythic'].map((r) => gemLineCount(r as Gem['r']))).toEqual([2, 3, 4]);
    expect(G.casasPorRaridadeDaPeca).toEqual({ epic: 1, legendary: 2, mythic: 2 });
    expect(G.tetoExtra).toEqual({ cdr: 3, pierce: 3, reflect: 5, crit: 5 });
    // build de 03/12/2026 (gamedata-C5ZncH-F.js): o jogo removeu o teto da soma por status e por família
    expect(G.somaLinhas).toBeNull();
    expect(G.familias).toEqual([]);
    expect(G.status.length).toBe(70);
    expect(G.tipos.map((t) => t.id)).toEqual(['arma', 'escudo', 'armadura', 'capa', 'calcado', 'topo', 'meio', 'base', 'acessorio']);
  });
  it('as 36 gemas têm ícone original no disco (PNG 48×48 com transparência), todos diferentes', () => {
    const seen = new Set<string>();
    for (const [aegis, it] of Object.entries(G.itens)) {
      const f = path.resolve(__dirname, '../public/assets', it.icone);
      expect(fs.existsSync(f), aegis).toBe(true);
      const b = fs.readFileSync(f);
      expect(b.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect([b.readUInt32BE(16), b.readUInt32BE(20), b[25]]).toEqual([48, 48, 6]); // largura, altura, RGBA
      seen.add(b.toString('base64'));
      expect(gemAegis(it.tipo, it.raridade)).toBe(aegis);
    }
    expect(Object.keys(G.itens).length).toBe(36);
    expect(seen.size).toBe(36);
  });
  it('status só nascem nas raridades e posições da tabela; os "sensíveis" só na Mítica, de 0,1 em 0,1', () => {
    for (const s of ['crit_dmg', 'dano_combo', 'dano_pet', 'dano_hp']) {
      expect(Object.keys(gemStatus(s)!.faixa)).toEqual(['mythic']);
      expect(gemStatus(s)!.passo).toBe(0.1);
    }
    expect(gemValues('crit_dmg', 'mythic')).toEqual([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2]);
    expect(gemValues('str', 'mythic')).toEqual([6, 7, 8, 9, 10, 11, 12]);
    expect(gemStatusFor('arma', 'epic').some((s) => s.s === 'crit_dmg')).toBe(false);
    expect(gemStatusFor('acessorio', 'mythic').some((s) => s.s === 'def_pierce')).toBe(false); // perfuração só na arma
    expect(gemStatus('pvp_spd')!.unico).toBe(true);
  });
  it('casas por raridade da peça e posição da gema', () => {
    const byRar = (r: string) => Object.entries(data.items.equip).find(([, it]) => it.rarity === r && it.loc === 'Armor')![0];
    expect(gemSockets(byRar('epic'))).toBe(1);
    expect(gemSockets(byRar('legendary'))).toBe(2);
    expect(gemSockets(byRar('mythic'))).toBe(2);
    expect(gemSockets(byRar('rare'))).toBe(0);
    expect(gemTypeOfItem(byRar('epic'))).toBe('armadura');
  });
});

describe('regras de uma gema', () => {
  it('aceita gema válida e recusa combinações impossíveis', () => {
    const ok: Gem = { r: 'mythic', l: [{ s: 'str', v: 12 }, { s: 'atk', v: 60 }, { s: 'crit', v: 8 }, { s: 'cdr', v: 7 }] };
    expect(gemProblems(ok, 'acessorio')).toEqual([]);
    expect(gemProblems({ r: 'rare', l: [{ s: 'str', v: 2 }] }, 'arma').length).toBeGreaterThan(0); // Rara não é obtida
    expect(gemProblems({ r: 'epic', l: [{ s: 'str', v: 3 }, { s: 'agi', v: 3 }, { s: 'luk', v: 3 }] }, 'arma').some((p) => /no máximo 2 linhas/.test(p.msg))).toBe(true);
    expect(gemProblems({ r: 'mythic', l: [{ s: 'str', v: 13 }] }, 'arma').some((p) => /fora da faixa/.test(p.msg))).toBe(true);
    expect(gemProblems({ r: 'mythic', l: [{ s: 'crit_dmg', v: 1.25 }] }, 'arma').some((p) => /sobe de/.test(p.msg))).toBe(true);
    expect(gemProblems({ r: 'mythic', l: [{ s: 'str', v: 7 }, { s: 'str', v: 8 }] }, 'arma').some((p) => /repetido/.test(p.msg))).toBe(true);
    expect(gemProblems({ r: 'mythic', l: [{ s: 'def_pierce', v: 5 }] }, 'acessorio').some((p) => /posição/.test(p.msg))).toBe(true);
    expect(gemProblems({ r: 'epic', l: [{ s: 'crit_dmg', v: 1 }] }, 'arma').some((p) => /raridade/.test(p.msg))).toBe(true);
    const pvp: Gem = { r: 'mythic', l: [{ s: 'pvp_spd', v: 2 }] };
    expect(gemProblems(pvp, 'calcado', [pvp]).some((p) => /uma linha por peça/.test(p.msg))).toBe(true);
  });
});

describe('build de 03/12/2026: sem teto da soma (as linhas valem o valor inteiro)', () => {
  it('duas linhas de ATK 60 rendem 120: nenhum fator de redução', async () => {
    const b = await load('Mage|A|third');
    const h = { ...toHero(b), equip: { ...toHero(b).equip, acc1: { ...toHero(b).equip.acc1!, gemas: [{ r: 'mythic' as const, l: [{ s: 'atk', v: 60 }] }, { r: 'mythic' as const, l: [{ s: 'atk', v: 60 }] }] } } };
    expect(gemScale(h)).toBeNull();
    expect(gemOverCap(h)).toEqual([]);
    const one = { ...h, equip: { ...h.equip, acc1: { ...h.equip.acc1!, gemas: [{ r: 'mythic' as const, l: [{ s: 'atk', v: 60 }] }] } } };
    const none = { ...h, equip: { ...h.equip, acc1: { ...h.equip.acc1!, gemas: [] } } };
    const atk = (x: typeof h) => computeSheet(x).atk;
    // a segunda linha soma o mesmo que a primeira (antes rendia 0 por causa do teto)
    expect(Math.abs((atk(h) - atk(one)) - (atk(one) - atk(none)))).toBeLessThanOrEqual(1); // só arredondamento (floor) da ficha
    expect(atk(h) - atk(one)).toBeGreaterThan(50);
  });
});

describe('teto da soma por status e por família (y1) — regra até o build de 30/11/2026 (histórico)', () => {
  let restore: () => void;
  beforeAll(() => { restore = useLegacyGemCap(); });
  afterAll(() => restore());
  const heroWith = (gems: Gem[]) => ({ ...toHero(fixtureBuild), equip: { ...toHero(fixtureBuild).equip, acc1: { ...toHero(fixtureBuild).equip.acc1!, gemas: gems } } });
  let fixtureBuild: BuildState;
  it('prepara', async () => { fixtureBuild = await load('Mage|A|third'); expect(fixtureBuild.eq.acc1).toBeTruthy(); });
  it('mesmo status somado acima de 1 linha Mítica rende proporcionalmente menos', () => {
    const h = heroWith([{ r: 'mythic', l: [{ s: 'atk', v: 60 }] }, { r: 'mythic', l: [{ s: 'atk', v: 60 }] }]);
    expect(gemScale(h)).toEqual({ atk: 0.5 });
    expect(gemOverCap(h)).toEqual([{ s: 'atk', soma: 120, rende: 60 }]);
  });
  it('família dos atributos: até 2 linhas Míticas cheias somadas', () => {
    const h = heroWith([{ r: 'mythic', l: [{ s: 'str', v: 12 }, { s: 'agi', v: 12 }, { s: 'dex', v: 12 }] }]);
    const s = gemScale(h)!;
    for (const k of ['str', 'agi', 'dex']) expect(s[k]).toBeCloseTo(2 / 3, 12);
    expect(gemScale(heroWith([{ r: 'mythic', l: [{ s: 'str', v: 12 }, { s: 'agi', v: 12 }] }]))).toBeNull();
  });
  it('família da vida: HP + HP% + VIT até 1 linha Mítica', () => {
    const h = heroWith([{ r: 'mythic', l: [{ s: 'hp', v: 2000 }, { s: 'hp_pct', v: 12 }] }]);
    const s = gemScale(h)!;
    expect(s.hp).toBeCloseTo(0.5, 12);
    expect(s.hp_pct).toBeCloseTo(0.5, 12);
  });
});

describe('efeito no motor', () => {
  it('build sem gemas: idêntica (nenhum objeto muda)', async () => {
    for (const b of [...fixture.builds, ...extra.builds].slice(0, 12)) {
      const build = (await decodeHash(b.hash))!.build;
      const a = evaluate(build).fight.dps;
      const withEmpty = evaluate({ ...build, eq: Object.fromEntries(Object.entries(build.eq).map(([k, p]) => [k, { ...p!, gemas: [] }])) }).fight.dps;
      expect(withEmpty).toBe(a);
    }
  });

  it('cada linha de gema = uma carta com o mesmo bônus (mesmo aplicador _e do jogo), nas 9 posições', async () => {
    const tested = new Set<string>();
    for (const chave of fixture.builds.map((b) => b.chave)) {
      const h0 = toHero(await load(chave));
      for (const [slot, piece] of Object.entries(h0.equip) as [keyof typeof h0.equip, NonNullable<(typeof h0.equip)['acc1']>][]) {
        const t = gemTypeOfItem(piece.aegis);
        if (!t) continue;
        for (const st of gemStatusFor(t, 'mythic').filter((x) => x.motor)) {
          const gem: Gem = { r: 'mythic', l: [{ s: st.s, v: st.faixa.mythic![1] }] };
          const withGem = { ...h0, equip: { ...h0.equip, [slot]: { ...piece, gemas: [gem] } } };
          const fake = 'TESTE_GEMA_Card';
          data.items.cards[fake] = { name: fake, rarity: 'mythic', cardSlot: null, fx: gemBonus(gem)! } as never;
          const withCard = { ...h0, equip: { ...h0.equip, [slot]: { ...piece, cards: [...piece.cards, fake] } } };
          // o teto extra (f1) só existe para gemas; fora disso a ficha tem de ser idêntica
          if (!['cdr', 'crit', 'def_pierce', 'mdef_pierce', 'refletir'].includes(st.s)) expect(JSON.stringify(combatSheet(withGem).gear), `${t}:${st.s}`).toBe(JSON.stringify(combatSheet(withCard).gear));
          expect(computeSheet(withGem), `${t}:${st.s}`).toEqual(computeSheet(withCard));
          delete data.items.cards[fake];
          tested.add(st.s);
        }
      }
    }
    // todos os status com efeito no motor foram conferidos em alguma posição
    const withMotor = data.gems.status.filter((x) => x.motor && x.faixa.mythic).map((x) => x.s);
    expect(withMotor.filter((x) => !tested.has(x))).toEqual([]);
  });

  it('a linha "Conjuração mais rápida" vira recarga pela metade (motor "-cast" e _e)', async () => {
    const b = await load('Mage|A|third');
    const h = toHero(b);
    const g0 = combatSheet({ ...h, stats: { ...h.stats, int: 1 } }).raw!;
    const hg = { ...h, stats: { ...h.stats, int: 1 }, equip: { ...h.equip, acc1: { ...h.equip.acc1!, gemas: [{ r: 'mythic' as const, l: [{ s: 'cast', v: 6 }] }] } } };
    expect(combatSheet(hg).raw!.cdr - g0.cdr).toBeCloseTo(0.06 * (data.game as unknown as { castToCdr: number }).castToCdr, 12);
  });

  it('as gemas sobem o teto de recarga até +3 p.p.: Warlock acima do teto ganha DPS com Recarga na gema', async () => {
    const wl = await load('Mage|A|third');
    const e0 = evaluate(wl);
    expect(e0.fight.sheet.raw!.cdr).toBeGreaterThan(0.63);
    expect(e0.fight.sheet.gear.cdr).toBeCloseTo(0.6, 12);
    const e1 = evaluate(withGem(wl, 'acc1', { r: 'mythic', l: [{ s: 'cdr', v: 7 }] }));
    expect(e1.fight.sheet.raw!.cdrCap).toBeCloseTo(0.63, 12); // 60% + min(3, 7) p.p.
    expect(e1.fight.sheet.raw!.gemCaps.cdr).toBeCloseTo(0.03, 12);
    expect(e1.fight.sheet.gear.cdr).toBeCloseTo(0.63, 12);
    expect(e1.fight.dps).toBeGreaterThan(e0.fight.dps);
    // 2 p.p. de gema = teto 62%
    const e2 = evaluate(withGem(wl, 'acc1', { r: 'epic', l: [{ s: 'cdr', v: 2 }] }));
    expect(e2.fight.sheet.gear.cdr).toBeCloseTo(0.62, 12);
  });

  it('crítico: teto 95% + gema (÷2 para quem não tem crítico cheio), até +5 p.p.', async () => {
    for (const b of [...fixture.builds, ...extra.builds]) {
      const build = (await decodeHash(b.hash))!.build;
      const h = toHero(build);
      const full = combatSheet(h).gear.crit_full;
      const c = gemCapExtra({ ...h, equip: { ...h.equip, acc1: { aegis: h.equip.acc1?.aegis ?? '', refine: 0, awaken: 0, cards: [], gemas: [{ r: 'mythic', l: [{ s: 'crit', v: 8 }] }] } } }, !!full);
      expect(c.crit).toBeCloseTo(full ? 0.05 : 0.04, 12);
    }
  });

  it('perfuração: teto 70% + perfuração das gemas (até +3 p.p.); mágica soma DEF e MDEF', async () => {
    const wl = await load('Mage|A|third');
    const h = toHero(withGem(wl, 'rightHand', { r: 'mythic', l: [{ s: 'def_pierce', v: 2 }, { s: 'mdef_pierce', v: 4 }] }));
    const c = gemCapExtra(h, false);
    expect(c.pierce).toBeCloseTo(0.02, 12);
    expect(c.pierceMag).toBeCloseTo(0.03, 12); // min(3, 2 + 4)
    const raw = combatSheet(h).raw!;
    for (const p of raw.pierce) expect(p.cap).toBeCloseTo(0.7 + (p.magic ? 0.03 : 0.02), 12);
  });
});
