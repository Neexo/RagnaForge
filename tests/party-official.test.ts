// Party contra o simulador OFICIAL: no modo GRUPO (2, 3 e 4 heróis) o builder oficial mostra o DPS de
// cada herói "com o grupo" e "sozinho seria". Valores capturados em fixtures/official-party.json.
// Regra do oficial (Builder-*.js): com o grupo = combat(herói, alvo, [...m6l(grupo, herói), ...comidas]),
// sem party_size; "sozinho seria" = mesmo combate sem buff de Support nenhum (nem os próprios).
//
// Resultado: 9 de 9 heróis IDÊNTICOS (inclusive Blessing repetido de dois heróis, o que confirma que
// buffs iguais de heróis diferentes somam). As divergências antigas (Arch Bishop +0,17%, Warlock +1,31%)
// vinham do teto de penetração de COMBATE: o extrator gravava 30 (teto por item) em vez de 0,7 (Fe).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/official-party.json';
import fixture4 from './fixtures/official-party4.json';
import { loadData } from './helpers';
import { decodeHashAll } from '../src/utils/share';
import { evaluate, targetOf, toHero } from '../src/engine/build';
import { combat, partyBuffs } from '../src/engine/calculator';
import { foodBuffs } from '../src/engine/rules';

loadData();
const num = (s: string) => Number(s.replace(/\./g, ''));

describe('party = simulador oficial (DPS com o grupo e sozinho)', () => {
  // 3 heróis (e pares) e 4 heróis (modo GRUPO do oficial vai até 4)
  for (const p of [...fixture.parties, ...fixture4.parties]) {
    it(p.nome, async () => {
      const builds = (await decodeHashAll(p.hash)).map((r) => r.build);
      expect(builds.length).toBe(p.heroes.length);
      const heroes = builds.map((b, i) => toHero(b, `p${i}`));
      heroes.forEach((hero, i) => {
        const t = targetOf(builds[i]);
        const grupo = combat(hero, t.mob, t.chefe, [...partyBuffs(heroes, hero), ...foodBuffs(builds[i].com)]).dps;
        const sozinho = evaluate(builds[i]).solo.dps;
        expect(Math.round(sozinho), `herói ${i + 1} sozinho`).toBe(num(p.heroes[i].sozinho!));
        const off = num(p.heroes[i].grupo!);
        expect(Math.round(grupo), `herói ${i + 1} (${hero.job}) com o grupo`).toBe(off);
      });
    });
  }
});
