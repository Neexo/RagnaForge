// Levantamento das alternativas de equipamento em builds geradas "Até lendários". Só roda com RF_ALT=1:
//   RF_ALT=1 npx vitest run tests/perf/alt-examples.test.ts
// Para cada configuração gera a build sem míticos e, em cada slot, consulta as alternativas de TODAS as
// raridades: melhor mítica × melhor até lendária × peça atual, e o tempo da consulta (frio e com cache).
// Grava tests/perf/alt-examples.json (exemplos reais para a documentação).
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { loadData } from '../helpers';
import { generate, type Objective } from '../../src/engine/optimizer';
import { alternatives } from '../../src/engine/compare';
import type { EquipSlot } from '../../src/types/game';

const CONFIGS: [string, Objective][] = [
  ['Swordman|A|third', 'dps'], ['Mage|A|third', 'dps'], ['Archer|A|third', 'dps'], ['Thief|A|third', 'dps'],
  ['Acolyte|A|third', 'suporte'], ['Acolyte|A|third', 'cura'], ['Swordman|B|third', 'tanque'],
];
const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'armor', 'garment', 'shoes', 'headTop', 'headMid', 'headLow', 'acc1', 'acc2'];

describe.skipIf(!process.env.RF_ALT)('alternativas míticas em builds lendárias', () => {
  it('levanta os exemplos', async () => {
    const data = loadData();
    const out: Record<string, unknown>[] = [];
    for (const [chave, objective] of CONFIGS) {
      const r = await generate({ chave, gender: 'm', objective, allowMythicEquip: false, allowMythicCards: true, maxRefine: 20, maxAwaken: 10, depth: 1, fresh: true });
      const b = r.build;
      const c = { objective, maxRefine: 20, maxAwaken: 10, eqMax: 'legendary' as const };
      for (const slot of SLOTS) {
        const p = b.eq[slot];
        if (!p) continue;
        const t0 = performance.now();
        const all = alternatives(b, slot, c);
        const cold = performance.now() - t0;
        const t1 = performance.now();
        const myth = alternatives(b, slot, { ...c, altRarity: 'mythic' });
        const leg = alternatives(b, slot, { ...c, altRarity: 'upToLegendary' });
        const warm = performance.now() - t1;
        const name = (a?: string) => (a ? data.items.equip[a]?.name : null);
        out.push({
          classe: chave, objetivo: objective, slot, atual: name(p.aegis), refino: p.refino, estrelas: p.estrelas,
          candidatos: all.list.length + 1, miticos: myth.list.length,
          melhorMitico: myth.list[0] ? { nome: name(myth.list[0].aegis), rel: +myth.list[0].rel.toFixed(4), agiOk: myth.list[0].agi.ok, ajustes: myth.list[0].adjust } : null,
          melhorAteLendario: leg.list[0] ? { nome: name(leg.list[0].aegis), rel: +leg.list[0].rel.toFixed(4) } : null,
          top1: all.list[0] ? { nome: name(all.list[0].aegis), raridade: all.list[0].rarity, rel: +all.list[0].rel.toFixed(4) } : null,
          msFrio: +cold.toFixed(1), msFiltrosComCache: +warm.toFixed(2),
        });
      }
    }
    fs.writeFileSync(path.resolve(__dirname, 'alt-examples.json'), JSON.stringify(out, null, 1));
  }, 1_800_000);
});
