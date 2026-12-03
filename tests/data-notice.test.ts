// Builds salvas com dados antigos: nada é apagado nem trocado sem aviso.
import { describe, expect, it } from 'vitest';
import { loadData } from './helpers';
import { emptyBuild, type BuildState } from '../src/engine/build';
import { exportJson, importJson, packBuild } from '../src/utils/share';
import { dataChangeNotice, type DataHistory } from '../src/utils/dataNotice';

const data = loadData();
const someEquip = (slot: string) => Object.entries(data.items.equip).find(([, it]) => it.builderSlots.includes(slot as never) && !it.jobs && !it.onlyClass && !it.onlyLine && it.reqLv <= 1)?.[0];

describe('compatibilidade com builds antigas', () => {
  it('item removido do jogo: a build abre, o item sai da conta e é listado (não é trocado por outro)', () => {
    const armor = someEquip('armor')!;
    const b: BuildState = { ...emptyBuild('Swordman|A|third'), eq: { armor: { aegis: armor, refino: 5, estrelas: 0, cards: [] } } };
    const packed = packBuild(b) as { e: unknown[][] };
    packed.e.push(['garment', 'Item_Removido_Do_Jogo', 7, 0, []]);
    const r = importJson(JSON.stringify(packed))!;
    expect(r.perdidos).toEqual(['Item_Removido_Do_Jogo']);
    expect(r.build.eq.armor?.aegis).toBe(armor);
    expect(r.build.eq.garment).toBeUndefined();
    // salvar de novo não "conserta" nada sozinho
    expect(importJson(exportJson(r.build))!.build.eq.armor?.aegis).toBe(armor);
  });

  it('aviso de dados atualizados: lista só o que mudou desta build; sem histórico suficiente, diz isso', () => {
    const armor = someEquip('armor')!;
    const b: BuildState = { ...emptyBuild('Swordman|A|third'), eq: { armor: { aegis: armor, refino: 0, estrelas: 0, cards: [] } } };
    expect(dataChangeNotice('aaa', 'aaa', null, b)).toBeNull();
    expect(dataChangeNotice(undefined, 'aaa', null, b)).toBeNull();
    const hist: DataHistory = { atualizacoes: [
      { data: '2026-12-05T12:00:00Z', dados: 'ccc', dadosAnteriores: 'bbb', ids: { cartas: ['X_Card'] } },
      { data: '2026-12-04T12:00:00Z', dados: 'bbb', dadosAnteriores: 'aaa', ids: { equipamentos: [armor] } },
    ] };
    const n = dataChangeNotice('aaa', 'ccc', hist, b)!;
    expect(n).toMatch(/salva com os dados aaa/);
    expect(n).toContain(data.items.equip[armor].name);
    expect(dataChangeNotice('bbb', 'ccc', hist, b)).toMatch(/Nenhum item, carta ou habilidade desta build mudou/);
    expect(dataChangeNotice('zzz', 'ccc', hist, b)).toMatch(/não cobre todas as atualizações/);
  });
});
