import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { decodeHash, encodeHash, exportJson, importJson, packBuild, unpackBuild } from '../src/utils/share';
import { emptyBuild, evaluate } from '../src/engine/build';
import { skillTree } from '../src/engine/rules';
import { toHero } from '../src/engine/build';

loadData();

function sample() {
  const b = emptyBuild('Swordman|A|third');
  for (const t of skillTree(toHero(b))) b.skillLv[t.id] = t.maxLv;
  b.stats = { str: 120, agi: 90, vit: 60, int: 1, dex: 60, luk: 30 };
  b.eq.rightHand = { aegis: 'Ep172_Bh_Spear_Cobica', refino: 15, estrelas: 9, cards: ['EP18_Demi_Freyja_Card'], marcos: ['atk_pct', 'crit_dmg', 'aspd'] };
  b.asc = { might: 5 };
  b.com = ['Alq_Churrasco'];
  b.lv = 160;
  b.alvo = 'poring';
  return b;
}

describe('importação e exportação', () => {
  it('JSON: exporta e importa sem perder nada', () => {
    const b = sample();
    const r = importJson(exportJson(b, 'teste'))!;
    expect(r.build).toEqual(b);
    expect(evaluate(r.build).fight.dps).toBe(evaluate(b).fight.dps);
  });

  it('link (#z=, formato do simulador oficial): ida e volta', async () => {
    const b = sample();
    const h = await encodeHash(b);
    expect(h.startsWith('#z=')).toBe(true);
    const r = (await decodeHash(h))!;
    expect(r.build).toEqual(b);
  });

  it('item de outra classe é recusado e reportado', () => {
    const p = packBuild({ ...emptyBuild('Mage|A|third'), eq: { rightHand: { aegis: 'Ep172_Bh_Spear_Cobica', refino: 0, estrelas: 0, cards: [] } } });
    const r = unpackBuild(p)!;
    expect(r.build.eq.rightHand).toBeUndefined();
    expect(r.vetados[0].motivo).toMatch(/exclusivo/);
  });

  it('item inexistente e carta na peça errada são removidos', () => {
    const p = packBuild(emptyBuild()) as any;
    p.e = [['rightHand', 'Ep172_Bh_Spear_Cobica', 0, 0, ['Carta_Que_Nao_Existe']], ['armor', 'Item_Inexistente', 0, 0, []]];
    const r = unpackBuild(p)!;
    expect(r.perdidos).toEqual(expect.arrayContaining(['Carta_Que_Nao_Existe', 'Item_Inexistente']));
  });

  it('JSON inválido devolve null', () => {
    expect(importJson('{nada')).toBeNull();
    expect(importJson('{"v":9}')).toBeNull();
  });
});
