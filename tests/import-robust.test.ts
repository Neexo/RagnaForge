// Importação robusta: dados inválidos nunca derrubam a aplicação nem viram build quebrada.
import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { decodeHashAll, importJson, importPartyText, unpackBuild } from '../src/utils/share';
import { evaluate } from '../src/engine/build';

loadData();
const GARBAGE: unknown[] = [
  null, undefined, 0, 'x', [], {}, { c: 123 }, { c: 'Nada|Z|third' }, { c: 'Swordman|A|third', e: 'x' },
  { c: 'Swordman|A|third', e: { rightHand: { a: 42, r: 'z', s: -5, c: 'abc' } } }, { c: 'Swordman|A|third', s: [1, 2, 3], k: 'x', a: 5 },
  { c: 'Swordman|A|third', k: { SW_BASH: 999, XX: 1 }, o: { cores: 'x' } }, { c: 'Swordman|A|third', lv: 99999, alvo: {} },
];

describe('importação com dados inválidos', () => {
  it('unpackBuild nunca lança; quando aceita, a build é avaliável', () => {
    for (const g of GARBAGE) {
      let r: ReturnType<typeof unpackBuild> = null;
      expect(() => { r = unpackBuild(g as never); }).not.toThrow();
      if (r) expect(() => evaluate(r!.build)).not.toThrow();
    }
  });
  it('JSON, links e parties malformados devolvem nulo/vazio', async () => {
    for (const t of ['', '{', '{"ragnaforge":1,"build":5}', 'null', '[]', '{"party":{"membros":"x"}}', '{"party":{"membros":[{"build":null}]}}'])
      expect(() => importJson(t)).not.toThrow();
    for (const h of ['#z=', '#z=!!!', '#z=AAAA', '#p=@@', '#p=' + Buffer.from('{"v":2,"b":[1]}').toString('base64url'), '#a=xx', '#q=1'])
      expect(await decodeHashAll(h)).toEqual(expect.any(Array));
    expect(await importPartyText('{"party":{"membros":"x"}}')).toBeNull();
    expect(await importPartyText('https://exemplo#z=lixo')).toBeNull();
  });
});
