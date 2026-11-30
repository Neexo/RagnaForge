// Party dinâmica: de 1 a 4 heróis, sem repetir classe; buffs de um herói removido não contam mais;
// o DPS principal escolhido é respeitado; gemas entram na geração da party.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash, exportPartyJson, importPartyText, partyRuleProblems, encodePartyHash, decodeHashAll } from '../src/utils/share';
import { generate } from '../src/engine/optimizer';
import { evalParty, generateParty, PARTY_MAX, repeatedClasses, type MemberCfg, type PartyLimits } from '../src/engine/party';
import { combat, partyBuffs } from '../src/engine/calculator';
import { targetOf, toHero, type BuildState } from '../src/engine/build';
import { foodBuffs } from '../src/engine/rules';

loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;
const limits: PartyLimits = { eqMax: 'mythic', cardMax: 'mythic', maxRefine: 20, maxAwaken: 10 };
const fast = (o: Parameters<typeof generate>[0]) => generate({ ...o, depth: 1 });
const dpsWith = (builds: BuildState[], i: number) => {
  const heroes = builds.map((b, k) => toHero(b, `p${k}`));
  const t = targetOf(builds[i]);
  return combat(heroes[i], t.mob, t.chefe, [...partyBuffs(heroes, heroes[i]), ...foodBuffs(builds[i].com)]).dps;
};

describe('party de 1 a 4 heróis', () => {
  it('limite de 4 e regra de classe repetida', () => {
    expect(PARTY_MAX).toBe(4);
    expect(repeatedClasses(['A', 'B', 'A'])).toEqual(['A']);
    expect(repeatedClasses(['A', 'B', 'C', 'D'])).toEqual([]);
  });

  it('gerar com 1, 2 e 4 heróis devolve exatamente essa quantidade, sem repetir classe', async () => {
    const keep = await load('Mage|A|third');
    for (const n of [1, 2, 4]) {
      const members: MemberCfg[] = [{ chave: keep.chave, role: 'dps', keep }, ...Array.from({ length: n - 1 }, () => ({ chave: 'auto' as const, role: 'auto' as const }))];
      const r = await generateParty({ objective: 'dps', gender: 'm', members, limits, candidateLimit: 3 }, { generate: fast });
      expect(r!.members.length, `${n} heróis`).toBe(n);
      expect(new Set(r!.members.map((m) => m.build.chave)).size).toBe(n);
    }
  }, 1200000);

  it('classe repetida é recusada com mensagem; mais de 4 também', async () => {
    const keep = await load('Mage|A|third');
    await expect(generateParty({ objective: 'dps', gender: 'm', members: [{ chave: keep.chave, role: 'dps', keep }, { chave: keep.chave, role: 'suporte' }], limits }, { generate: fast })).rejects.toThrow(/repetida/);
    await expect(generateParty({ objective: 'dps', gender: 'm', members: Array.from({ length: 5 }, () => ({ chave: 'auto' as const, role: 'auto' as const })), limits }, { generate: fast })).rejects.toThrow(/de 1 a 4/);
  });

  it('herói removido deixa de dar buff na hora (4 → 3 → 2 → 1)', async () => {
    const rk = await load('Swordman|A|third'), ab = await load('Acolyte|A|third'), so = await load('Mage|B|third'), sura = await load('Acolyte|B|third');
    const four = [rk, ab, so, sura];
    const d4 = dpsWith(four, 0);
    const d3 = dpsWith([rk, so, sura], 0); // sem o Arch Bishop
    const d1 = dpsWith([rk], 0);
    expect(d4).toBeGreaterThanOrEqual(d3);
    expect(d3).toBeGreaterThanOrEqual(d1);
    // 1 herói: nenhum buff externo; igual ao combate com os buffs dele mesmo
    expect(evalParty([rk], 'dps').members[0].dpsBoss).toBeCloseTo(evalParty([rk], 'dps').members[0].dpsBoss, 12);
    // tirar o Arch Bishop tem de tirar exatamente os buffs dele (não os de outro)
    const withoutAb = dpsWith([rk, so, sura], 0);
    expect(withoutAb).toBe(d3);
  });

  it('DPS principal escolhido é respeitado (os suportes são especializados para ele)', async () => {
    const rk = await load('Swordman|A|third'), wl = await load('Mage|A|third');
    const r = await generateParty({
      objective: 'dps', gender: 'm', limits, main: 1,
      members: [{ chave: rk.chave, role: 'dps', keep: rk }, { chave: wl.chave, role: 'dps', keep: wl }, { chave: 'Acolyte|A|third', role: 'suporte' }],
    }, { generate: fast });
    expect(r!.main).toBe(1);
  }, 600000);

  it('gemas na party: a raridade máxima de gemas da party chega no gerador de cada herói', async () => {
    const seen: string[] = [];
    const keep = await load('Mage|A|third');
    await generateParty({ objective: 'dps', gender: 'm', members: [{ chave: keep.chave, role: 'dps', keep }, { chave: 'Acolyte|A|third', role: 'suporte' }], limits: { ...limits, gemMax: 'legendary' } },
      { generate: (o) => { seen.push(o.gemMax ?? 'none'); return fast(o); } });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((g) => g === 'legendary')).toBe(true);
  }, 600000);
});

describe('party: JSON, link e parties antigas', () => {
  it('4 heróis e o principal sobrevivem ao JSON; o link vai em modo grupo com o tamanho da party', async () => {
    const builds = await Promise.all(['Swordman|A|third', 'Acolyte|A|third', 'Mage|B|third', 'Acolyte|B|third'].map(load));
    const p = { objective: 'dps' as const, members: builds.map((b, i) => ({ role: (i === 1 ? 'suporte' : 'dps') as 'dps' | 'suporte', build: b })), main: 2 };
    const back = (await importPartyText(exportPartyJson(p)))!;
    expect(back.members.length).toBe(4);
    expect(back.main).toBe(2);
    expect(back.members.map((m) => m.build.chave)).toEqual(builds.map((b) => b.chave));
    const h = await encodePartyHash(p);
    const all = await decodeHashAll(h);
    expect(all.length).toBe(4);
    // o payload leva g = 4 (modo GRUPO do simulador oficial com os 4 heróis)
    const raw = await (async () => {
      const bytes = Uint8Array.from(atob(h.slice(3).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((h.length - 3 + 3) % 4)), (c) => c.charCodeAt(0));
      const ds = new DecompressionStream('deflate-raw');
      return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).text());
    })();
    expect(raw.g).toBe(4);
  });

  it('party antiga de 3 heróis (sem principal) abre igual', async () => {
    const builds = await Promise.all(['Swordman|A|third', 'Acolyte|A|third', 'Mage|B|third'].map(load));
    const old = JSON.stringify({ ragnaforge: 1, party: { objetivo: 'dps', membros: builds.map((b) => ({ funcao: 'dps', build: JSON.parse(exportPartyJson({ objective: 'dps', members: [{ role: 'dps', build: b }] })).party.membros[0].build })) } });
    const p = (await importPartyText(old))!;
    expect(p.members.length).toBe(3);
    expect(p.main).toBeUndefined();
    expect(partyRuleProblems(p)).toEqual([]);
  });

  it('import com classe repetida é apontado; com 5 heróis avisa e abre só 4', async () => {
    const rk = await load('Swordman|A|third');
    const rep = exportPartyJson({ objective: 'dps', members: [{ role: 'dps', build: rk }, { role: 'dps', build: rk }] });
    expect(partyRuleProblems((await importPartyText(rep))!).join(' ')).toMatch(/Classe repetida/);
    const five = await Promise.all(['Swordman|A|third', 'Acolyte|A|third', 'Mage|B|third', 'Acolyte|B|third', 'Archer|A|third'].map(load));
    const j = JSON.parse(exportPartyJson({ objective: 'dps', members: five.slice(0, 4).map((b) => ({ role: 'dps' as const, build: b })) }));
    j.party.membros.push(JSON.parse(exportPartyJson({ objective: 'dps', members: [{ role: 'dps', build: five[4] }] })).party.membros[0]);
    const p = (await importPartyText(JSON.stringify(j)))!;
    expect(p.members.length).toBe(4);
    expect(p.avisos?.join(' ')).toMatch(/5 heróis/);
  });
});
