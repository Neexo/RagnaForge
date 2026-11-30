// Gera as builds candidatas à validação no simulador oficial (só com RF_MAKE_CANDIDATES=1).
// Variedade de classes, raridades, cartas, refino e despertar; sempre no nível máximo da fase
// (o simulador oficial não aceita outro nível).
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, type GenOptions, type Objective } from '../../src/engine/optimizer';
import { classList } from '../../src/engine/rules';
import { encodeHash } from '../../src/utils/share';
import type { BuildState } from '../../src/engine/build';

const REF = [0, 5, 7, 10, 12, 15, 20];
const AWK = [0, 1, 3, 6, 9, 10];
const CARD = ['none', 'epic', 'legendary', 'mythic'] as const;
const OBJ: Objective[] = ['dps', 'suporte', 'cura', 'tanque'];

describe.skipIf(!process.env.RF_MAKE_CANDIDATES)('candidatas para o simulador oficial', () => {
  it('gera', async () => {
    loadData();
    const m = classList('m');
    const third = m.filter((c) => c.fase === 'third');
    const earlier = m.filter((c) => c.fase !== 'third').filter((_, i) => i % 5 === 0).slice(0, 8);
    const out: { nome: string; chave: string; config: string; hash: string }[] = [];
    let k = 0;
    for (const c of [...third, ...earlier]) {
      const ref = REF[k % REF.length], awk = AWK[k % AWK.length], card = CARD[k % CARD.length];
      const o = {
        chave: c.chave, gender: 'm', objective: OBJ[k % 4], allowMythicEquip: k % 2 === 0, allowMythicCards: card === 'mythic',
        useCards: card !== 'none', cardsUpToEpic: card === 'epic', maxRefine: 20, maxAwaken: 10, speedPriority: 1, depth: 1, fresh: true,
      } as GenOptions;
      const r = await generate(o);
      // aplica o refino/despertar da variação em todas as peças (o gerador sempre usa o máximo)
      const b: BuildState = { ...r.build, eq: Object.fromEntries(Object.entries(r.build.eq).map(([s, p]) => [s, p && { ...p, refino: ref, estrelas: awk, marcos: p.marcos?.map((x, i) => (awk >= [3, 6, 9][i] ? x : '')) }])) };
      out.push({ nome: `${c.nome} (${o.objective})`, chave: c.chave, config: `+${ref} ★${awk} cartas=${card} míticos=${o.allowMythicEquip ? 'sim' : 'não'}`, hash: await encodeHash(b) });
      k++;
    }
    fs.writeFileSync(path.join(__dirname, '../fixtures/official-candidates.json'), JSON.stringify(out, null, 1));
    console.log('candidatas:', out.length);
  }, 1800000);
});
