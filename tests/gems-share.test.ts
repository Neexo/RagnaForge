// Gemas em links, JSON e builds salvas (extensão "gm" do RagnaForge; o oficial ignora).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-builds.json';
import { loadData } from './helpers';
import { decodeHash, encodeHash, exportJson, hasGems, importJson, packBuild, unpackBuild } from '../src/utils/share';
import { evaluate, type BuildState } from '../src/engine/build';

loadData();
const load = async (chave: string) => (await decodeHash(fixture.builds.find((b) => b.chave === chave)!.hash))!.build;

describe('gemas em links e JSON', () => {
  it('build sem gemas: o formato não muda (sem campo gm)', async () => {
    const b = await load('Mage|A|third');
    expect('gm' in packBuild(b)).toBe(false);
    expect(hasGems(b)).toBe(false);
  });

  it('link e JSON levam as gemas e o DPS volta idêntico', async () => {
    const b0 = await load('Mage|A|third');
    const b: BuildState = { ...b0, eq: { ...b0.eq, acc1: { ...b0.eq.acc1!, gemas: [{ r: 'mythic', l: [{ s: 'cdr', v: 7 }, { s: 'crit_dmg', v: 1.4 }, { s: 'matk_pct', v: 12 }] }] } } };
    expect(hasGems(b)).toBe(true);
    const viaLink = (await decodeHash(await encodeHash(b)))!;
    expect(viaLink.desencaixadas).toEqual([]);
    expect(viaLink.build.eq.acc1!.gemas).toEqual(b.eq.acc1!.gemas);
    expect(evaluate(viaLink.build).fight.dps).toBe(evaluate(b).fight.dps);
    const viaJson = importJson(exportJson(b))!;
    expect(viaJson.build.eq.acc1!.gemas).toEqual(b.eq.acc1!.gemas);
  });

  it('gema impossível no jogo é recusada e avisada (nunca descartada em silêncio)', async () => {
    const b0 = await load('Mage|A|third');
    const packed = packBuild(b0) as Record<string, unknown>;
    packed.gm = {
      acc1: [['mythic', [['def_pierce', 7]]], ['mythic', [['str', 12]]], ['mythic', [['str', 12]]], ['mythic', [['luk', 12]]]], // perfuração não nasce em acessório; a 4ª gema não tem casa
      armor: [['epic', [['str', 99]]]], // fora da faixa
    };
    const r = unpackBuild(packed)!;
    const motivos = r.desencaixadas.map((d) => `${d.nome}: ${d.motivo}`).join(' | ');
    expect(motivos).toMatch(/não nasce em gema dessa posição/);
    expect(motivos).toMatch(/fora da faixa/);
    expect(motivos).toMatch(/casa/);
    expect(r.build.eq.acc1!.gemas).toEqual([{ r: 'mythic', l: [{ s: 'str', v: 12 }] }, { r: 'mythic', l: [{ s: 'str', v: 12 }] }]);
  });
});
