// Composições adicionais de party e o diagnóstico da party (builds reais do simulador oficial).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash } from '../src/utils/share';
import { toHero, type BuildState } from '../src/engine/build';
import { evalParty } from '../src/engine/party';
import { simulate, diagnoseParty } from '../src/engine/partySim';
import { equipped } from '../src/engine/rules';

const data = loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const withSups = (b: BuildState, ids: string[]): BuildState => ({ ...b, skillLv: { ...b.skillLv, ...Object.fromEntries(ids.map((id) => [id, data.skillById[id].max_lv])) }, lo: { ...b.lo, supports: ids } });
const withCores = (b: BuildState, ids: string[]): BuildState => ({ ...b, skillLv: { ...b.skillLv, ...Object.fromEntries(ids.map((id) => [id, data.skillById[id].max_lv])) }, lo: { ...b.lo, cores: ids } });
const OFF = () => ({ providersOff: new Set<number>(), buffsOff: new Set<string>() });

describe('composições', () => {
  it('DPS elemental (Sorcerer, arquétipo Elemental) com dois suportes', async () => {
    const so = await load('Mage|B|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const sura = withSups(await load('Acolyte|B|third'), ['AC_BLESSING', 'AL_INCAGI']);
    const r = simulate([so, ab, sura], 0, OFF());
    expect(r.allProviders).toBeGreaterThan(r.solo.dps);
    expect(r.perProvider.every((p) => p.dps >= r.solo.dps)).toBe(true);
  });

  it('DPS + suporte + cura: a cura da equipe aparece e não muda o DPS do principal por si só', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const healer = withCores(await load('Acolyte|B|third'), ['AC_HEAL']);
    expect(equipped(toHero(healer), 'core')).toContain('AC_HEAL');
    const ev = evalParty([rk, ab, healer], 'dps');
    expect(ev.teamHeal).toBeGreaterThan(0);
    expect(ev.survival).toBeGreaterThan(ev.minEhp);
  });

  it('DPS + suporte + tanque: o tanque tem a maior vida efetiva da equipe', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const rg = await load('Swordman|B|third'); // Supports do fixture: Provocar e Shield Spell, ambos scope "self"
    const ev = evalParty([rk, ab, rg], 'dps');
    const mix = (m: (typeof ev.members)[number]) => 1 / (0.65 / m.ehp + 0.35 / m.ehpMag);
    expect(ev.minEhp).toBeCloseTo(Math.min(...ev.members.map(mix)), 3);
    expect(ev.members[2].gives).toEqual([]);
    const d = diagnoseParty([rk, ab, rg], ['dps', 'suporte', 'tanque'], 0);
    expect(d.some((x) => /só vale para Royal Guard/.test(x.title))).toBe(true);
  });

  it('vários DPS: o total é a soma e o diagnóstico aponta a falta de suporte', async () => {
    const builds = await Promise.all(['Swordman|A|third', 'Mage|A|third', 'Archer|A|third'].map(load));
    const ev = evalParty(builds, 'dps');
    expect(ev.teamDpsBoss).toBeCloseTo(ev.members.reduce((s, m) => s + m.dpsBoss, 0), 0);
    const d = diagnoseParty(builds, ['dps', 'dps', 'dps'], 0);
    expect(d.some((x) => /Só heróis de dano/.test(x.title))).toBe(true);
  });
});

describe('diagnóstico da party', () => {
  it('buffs repetidos entre heróis viram alerta (o motor soma; depende de confirmação no jogo)', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AC_BLESSING', 'AB_EXPIATIO']);
    const sura = withSups(await load('Acolyte|B|third'), ['AC_BLESSING', 'AL_INCAGI']);
    const d = diagnoseParty([rk, ab, sura], ['dps', 'suporte', 'suporte'], 0);
    expect(d.some((x) => x.level === 'oportunidade' && /Buff repetido: Blessing/.test(x.title))).toBe(true);
    expect(d.some((x) => x.level === 'positivo' && /recebe/.test(x.title))).toBe(true);
  });

  it('suporte que contribui aparece como positivo; o que quase não contribui é apontado (sem buff de proteção)', async () => {
    const rk = await load('Swordman|A|third');
    const ab = withSups(await load('Acolyte|A|third'), ['AB_CLEMENTIA', 'AB_EXPIATIO']);
    const sura = withSups(await load('Acolyte|B|third'), ['AC_BLESSING', 'AL_INCAGI']);
    const d = diagnoseParty([rk, ab, sura], ['dps', 'suporte', 'suporte'], 0);
    expect(d.some((x) => x.level === 'positivo' && /Arch Bishop dá \+/.test(x.title))).toBe(true);
    expect(d.some((x) => x.level === 'oportunidade' && /Sura contribui pouco/.test(x.title))).toBe(true);
    expect(d.some((x) => /Aumentar Agilidade .* não aumenta o DPS/.test(x.title))).toBe(true);
  });

  it('buff que exige parceiro sem o parceiro aparece como problema', async () => {
    const rk = await load('Swordman|A|third');
    const sg: BuildState = { chave: 'Taekwon|A|third', gender: 'm', stats: null, eq: {}, skillLv: { SG_FUSION: 1 }, arq: null, asc: {}, lo: { supports: ['SG_FUSION'] }, com: [], cia: {} };
    const d = diagnoseParty([rk, sg], ['dps', 'suporte'], 0);
    expect(d.some((x) => x.level === 'problema' && /inativo/.test(x.title))).toBe(true);
  });
});
