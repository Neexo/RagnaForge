// Central de Novidades: notas geradas das diferenças reais (dados, código de cálculo e changelog), sem frases
// escritas à mão para uma atualização específica. Fixtures sintéticas: não dependem dos bundles baixados.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadData } from './helpers';
// @ts-expect-error módulo .mjs sem tipos
import { codeDiff } from '../scripts/sync/code-diff.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { parseChangelog, appNovidade } from '../scripts/novidades-app.mjs';
import { buildDataNote, engineReads, addNovidade } from '../scripts/sync/patch-notes';
import { naoLidas, popupCandidata, marcarLidas, dataBrasilia, type Novidade } from '../src/utils/novidades';

loadData();
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'public', 'data');
const FILES = ['items', 'skills', 'classes', 'game', 'ascension', 'foods', 'companions', 'targets', 'sprites', 'autocast', 'gems', 'endgame'];
const tmp: string[] = [];
afterAll(() => { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); });
function candidate(mut: (d: Record<string, any>) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-nv-')); tmp.push(dir);
  const d: Record<string, any> = {};
  for (const f of FILES) d[f] = JSON.parse(fs.readFileSync(path.join(DATA, `${f}.json`), 'utf8'));
  mut(d);
  for (const f of FILES) fs.writeFileSync(path.join(dir, `${f}.json`), JSON.stringify(d[f]));
  return dir;
}
const engineSrc = fs.readdirSync(path.join(ROOT, 'src', 'engine')).map((f) => fs.readFileSync(path.join(ROOT, 'src', 'engine', f), 'utf8')).join('\n');

describe('diff semântico do código do jogo', () => {
  // "build anterior" e "build novo" com nomes minificados diferentes e mudanças reais: um campo novo de pet usado
  // na ficha, um elemento passando a ser usado na Core, uma regra global removida e código de interface mudado
  const A = 'function a1(e){return{maxHp:e.vit*10,maxSp:e.int,softDef:1,hpLegado:2}}' +
    'function a2(e){let t=e.core;const x=e.lv*2;const y=x+e.tier;const w=y*3;return{core:t,coreLv:w,coreNodeId:1,consumes_charges:!1}}' +
    'function a3(e){return{regenHpS:e.buffs.regenHpS??0,mvpSpawn:e.buffs.mvpSpawn??0}}' +
    'function a4(e){const a=globalThis.__REGRA_X__;return e.gemas.map(t=>t.motor*a)}' +
    'function a5(e){return{sprite:e.s,robe:e.r,hats:1}}function a6(e){return e.element}function a7(e){return e.pet}';
  const B = 'function Q(e){const h=P(e.pet).novoBonus;return{maxHp:e.vit*10*(1+h),maxSp:e.int,softDef:1,hpLegado:2}}' +
    'function W(e){let t=e.core;const x=e.lv*2;const y=x+e.tier;const w=y*3;const c=Z(e,t.element);c!==t.element&&(t={...t,element:c});return{core:t,coreLv:w,coreNodeId:1,consumes_charges:!1}}' +
    'function R(e){return{regenHpS:e.buffs.regenHpS??0,mvpSpawn:e.buffs.mvpSpawn??0,novoBonus:e.buffs.novoBonus??0}}' +
    'function T(e){return e.gemas.map(t=>t.motor)}' +
    'function U(e){return{sprite:e.s,robe:e.r,hats:2,cena:"natal"}}function V(e){return e.element}function X(e){return e.pet}';
  it('acha só as mudanças reais, por domínio, e ignora renomeação e interface', () => {
    const r = codeDiff(A, B);
    const k = r.mudancas.map((x: { dominio: string; tipo: string; campo: string }) => `${x.dominio}|${x.tipo}|${x.campo}`).sort();
    expect(k).toEqual(['core|passa-a-usar|element', 'gemas|regra-removida|__REGRA_X__', 'pet|campo-novo|novoBonus'].sort());
    const pet = r.mudancas.find((x: { campo: string }) => x.campo === 'novoBonus');
    expect(pet.aplicadoEm).toEqual(['ficha']);
    expect(r.funcoes.ignoradas).toBe(1); // a de interface
  });
  it('mesmo código com outros nomes: nenhuma mudança', () => {
    const r = codeDiff(A, A.replace(/a([1-7])/g, 'z$1'));
    expect(r.mudancas).toEqual([]);
  });
});

describe('notas de atualização dos dados', () => {
  it('suporte medido: o motor lê o campo? (comentário não conta)', () => {
    expect(engineReads(engineSrc, 'rangeLinha')).toBe(true);
    expect(engineReads(engineSrc, 'element')).toBe(true);
    expect(engineReads('// usa alcance aqui\nconst x = 1;', 'alcance')).toBe(false);
    expect(engineReads('const y = s.alcance;', 'alcance')).toBe(true);
  });

  it('carta nova, rebalanceamento e regra removida viram itens com texto da interface e suporte', () => {
    const cand = candidate((d) => {
      const base = Object.values(d.items.cards).find((c: any) => c.fx?.atk) as Record<string, unknown>;
      d.items.cards.Carta_Teste = { ...structuredClone(base), name: 'Carta de Teste', fx: { atk: 7 } };
      const s = d.skills.skills.find((x: any) => x.skill_id === 'SW_BASH');
      s.base_mod_pct += 50;
      d.gems.somaLinhas = 2; // regra alterada (os dados atuais não têm teto)
    });
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'novo', dadosAnteriores: 'velho', revisado: true, engineSrc, origem: 'teste' });
    expect(n.id).toBe('dados-novo');
    expect(n.titulo).toBe('Atualização do RagnaIdle de 10/12/2026');
    const nova = n.itens.find((i) => i.tipo === 'novo')!;
    expect(nova.titulo).toBe('Nova carta: Carta de Teste');
    expect(nova.detalhes).toContain('ATK +7');
    expect(nova.suporte).toBe('suportado');
    const reb = n.itens.find((i) => i.tipo === 'rebalanceado')!;
    expect(reb.detalhes[0]).toMatch(/multiplicador base .*→/);
    const regra = n.itens.find((i) => i.tipo === 'regra')!;
    expect(regra.titulo).toBe('Teto da soma por status das gemas: alterado');
    expect(regra.detalhes[0]).toBe('`gems.somaLinhas`: nenhum → 2');
    expect(n.resumo).toMatch(/1 novo\(s\) · 1 rebalanceamento\(s\) · 1 regra/);
    // sem revisão (categoria B), regras e mecânicas ficam "em revisão"
    expect(buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'novo', revisado: false, engineSrc, origem: 'teste' }).itens.find((i) => i.tipo === 'regra')!.suporte).toBe('em-revisao');
  });

  it('propriedade desconhecida e domínio não modelado viram "ainda não suportado"', () => {
    const cand = candidate((d) => { const k = Object.keys(d.items.cards)[0]; d.items.cards.Carta_Nova2 = { ...structuredClone(d.items.cards[k]), name: 'Carta Estranha', fx: { bonusNuncaVisto: 3 } }; });
    const code = { funcoes: {}, mudancas: [{ dominio: 'pet', tipo: 'campo-novo', campo: 'novoPet', aplicadoEm: ['ficha'] }] };
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-11T10:00:00Z', dados: 'x', revisado: true, engineSrc, code, origem: 'teste' });
    expect(n.itens.find((i) => i.titulo.includes('Carta Estranha'))!.suporte).toBe('nao-suportado');
    const pet = n.itens.find((i) => i.tipo === 'mecanica')!;
    expect(pet).toMatchObject({ suporte: 'nao-suportado', motivoSuporte: 'o RagnaForge ainda não modela este sistema' });
    expect(pet.detalhes[0]).toMatch(/campo novo `novoPet`, aplicado em: ficha do personagem/);
  });

  it('histórico completo: substitui pelo id, mais nova primeiro', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rf-nvh-')), 'novidades.json');
    tmp.push(path.dirname(f));
    const mk = (id: string, data: string) => ({ id, tipo: 'dados', data, titulo: id, resumo: '', itens: [], origem: 't' } as Novidade);
    addNovidade(f, mk('a', '2026-12-01T00:00:00Z'));
    addNovidade(f, mk('b', '2026-12-05T00:00:00Z'));
    addNovidade(f, { ...mk('a', '2026-12-01T00:00:00Z'), titulo: 'a2' });
    const h = JSON.parse(fs.readFileSync(f, 'utf8')).novidades;
    expect(h.map((x: Novidade) => x.id)).toEqual(['b', 'a']);
    expect(h[1].titulo).toBe('a2');
  });
});

describe('notas do aplicativo (CHANGELOG)', () => {
  it('cada versão vira uma novidade com as seções do changelog', () => {
    const v = parseChangelog('# Changelog\n\n## v9.9.9 — Teste\n\n### Novidades\n- **A** coisa\n- outra\n\n### Limitações\n- x\n\n## v9.9.8\nResumo curto.\n');
    expect(v.map((x: { versao: string }) => x.versao)).toEqual(['9.9.9', '9.9.8']);
    const n = appNovidade(v[0], '2026-12-20T00:00:00Z');
    expect(n).toMatchObject({ id: 'app-9.9.9', tipo: 'aplicativo', titulo: 'RagnaForge v9.9.9 — Teste', resumo: '2 novidade(s) e melhoria(s) · limitações descritas' });
    expect(n.itens[0].detalhes).toEqual(['A coisa', 'outra']);
    expect(appNovidade(v[1], '2026-01-01T00:00:00Z').itens[0].detalhes).toEqual(['Resumo curto.']);
  });
  it('o histórico publicado tem as versões do changelog e a atualização de dados de 03/12/2026', () => {
    const h = JSON.parse(fs.readFileSync(path.join(DATA, 'novidades.json'), 'utf8')).novidades as Novidade[];
    expect(h.some((n) => n.id === 'dados-4d0d2930209a')).toBe(true);
    expect(h.filter((n) => n.tipo === 'aplicativo').map((n) => n.versaoApp)).toEqual(expect.arrayContaining(['1.2.1-beta.1', '1.2.0-beta.1', '1.1.0-beta.1', '1.0.0-beta.1']));
    const d = h.find((n) => n.id === 'dados-4d0d2930209a')!;
    const t = d.itens.map((i) => `${i.suporte}|${i.titulo}`);
    expect(t).toEqual(expect.arrayContaining([
      'suportado|Nova carta: Carta Hatii de Inverno', 'suportado|Nova carta: Carta do Ktullanux Desperto',
      'suportado|Teto da soma por status das gemas: removido pelo jogo', 'suportado|Teto por família das gemas: removido pelo jogo',
      'nao-suportado|Bônus de pet: mudança no cálculo do jogo', 'suportado|Core principal: mudança no cálculo do jogo',
      'suportado|Ficha do personagem: mudança no cálculo do jogo',
    ]));
  });
});

describe('estado de leitura e popup (navegador)', () => {
  const mk = (id: string, data: string) => ({ id, tipo: 'dados', data, titulo: id, resumo: '', itens: [], origem: 't' } as Novidade);
  it('não lidas, popup só para a mais recente ainda não mostrada, e data em Brasília', () => {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k), key: () => null, length: 0 };
    const now = Date.parse('2026-12-10T12:00:00Z');
    store.set('ragnaforge.novidades.desde.v1', String(now - 14 * 864e5));
    const list = [mk('n2', '2026-12-09T00:00:00Z'), mk('n1', '2026-12-05T00:00:00Z'), mk('velha', '2026-10-01T00:00:00Z')];
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n2', 'n1']);
    expect(popupCandidata(list, now)?.id).toBe('n2');
    store.set('ragnaforge.novidades.popupVisto.v1', '2026-12-09T00:00:00Z');
    marcarLidas(['n2']);
    expect(popupCandidata(list, now)).toBeNull(); // n1 é mais antiga que a já mostrada: fica só no sino
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n1']);
    expect(dataBrasilia('2026-12-03T19:45:25.913Z')).toBe('03/12/2026 às 16h45');
  });
});
