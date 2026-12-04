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
import { buildDataNote, engineReads, addNovidade, revisarHistorico, atualizarSuporte } from '../scripts/sync/patch-notes';
// @ts-expect-error módulo .mjs sem tipos
import { readAll, periodoDe } from '../scripts/sync/novidades-store.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { lerDescricao, descricoesDoBundle } from '../scripts/sync/descricoes.mjs';
import { naoLidas, popupCandidata, popupMostrado, setPopupDesligado, LEMBRETE_MS, marcarLidas, marcarNaoLida, dataBrasilia, linkNovidade, itemDaUrl, novidadeDaUrl, nomePeriodo, type Novidade, type Indice } from '../src/utils/novidades';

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


  it('carta nova, buff e regra alterada viram itens com texto da interface, classe e suporte', () => {
    const cand = candidate((d) => {
      const base = Object.values(d.items.cards).find((c: any) => c.fx?.atk) as Record<string, unknown>;
      d.items.cards.Carta_Teste = { ...structuredClone(base), name: 'Carta de Teste', fx: { atk: 7 } };
      d.skills.skills.find((x: any) => x.skill_id === 'SW_BASH').base_mod_pct += 50;
      d.gems.somaLinhas = 2; // regra alterada (os dados atuais não têm teto)
    });
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'novo', dadosAnteriores: 'velho', revisado: true, engineSrc, origem: 'teste' })!;
    expect(n).toMatchObject({ id: 'dados-novo', titulo: 'Atualização do RagnaIdle de 10/12/2026', revisao: 'revisada' });
    const nova = n.itens.find((i) => i.tipo === 'novo')!;
    expect(nova).toMatchObject({ titulo: 'Nova carta: Carta de Teste', suporte: 'suportado' });
    expect(nova.detalhes).toContain('ATK +7');
    const bash = n.itens.find((i) => i.tipo === 'alterado')!;
    expect(bash).toMatchObject({ mudanca: 'buff', classe: 'Swordman', nome: 'Bash / Golpe Fumegante', suporte: 'suportado' });
    expect(bash.titulo).toBe('Swordman — Bash / Golpe Fumegante: multiplicador de dano base aumentado de 130% para 180% (+50 p.p.)');
    const regra = n.itens.find((i) => i.tipo === 'regra')!;
    expect(regra).toMatchObject({ titulo: 'Teto da soma por status das gemas: alterado', detalhes: ['nenhum → 2'] });
    expect(n.resumo).toBe('1 novidade de conteúdo · 1 buff · 1 regra do jogo alterada');
    // sem revisão (categoria B): regras ficam "em revisão" e a novidade, pendente
    const b = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'novo', revisado: false, engineSrc, origem: 'teste' })!;
    expect(b.revisao).toBe('pendente');
    expect(b.itens.find((i) => i.tipo === 'regra')!.suporte).toBe('em-revisao');
  });

  it('buffs, nerfs, mistos e reworks: dano, recarga, conjuração, SP, potência, duração, golpes e por nível', () => {
    const cand = candidate((d) => {
      const sk = (id: string) => d.skills.skills.find((x: any) => x.skill_id === id);
      sk('WL_CHAINLIGHTNING').cooldown_s = 5; // 3 → 5 s: nerf
      sk('WL_CHAINLIGHTNING').sp_cost = 60; // 45 → 60: nerf
      Object.assign(sk('RK_IGNITION'), { base_mod_pct: 175, cooldown_s: 6 }); // misto
      sk('AB_CLEMENTIA').effects[0].per_lv = 0.05; // potência do buff 4% → 5% por nível
      sk('AB_CLEMENTIA').duration_s = 60; // duração 50 → 60 s
      sk('MG_BOLT').hits_per_lv = [2, 3, 4, 5, 7]; // golpes por nível
      sk('MG_BOLT').per_level_pct = 13; // multiplicador por nível 11 → 13
      sk('SW_BASH').element = 'FIRE'; // mecânica: rework
      d.items.equip.Erron_Hat_EXE.fx.atk = 12; // equipamento: buff
      d.items.equip.Erron_Hat_EXE.reqLv = 60; // e nerf: misto
    });
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-12T10:00:00Z', dados: 'bal', revisado: true, engineSrc, origem: 'teste' })!;
    const it = (nome: string) => n.itens.find((i) => i.nome === nome)!;
    expect(it('Chain Lightning')).toMatchObject({ mudanca: 'nerf', classe: 'Warlock', titulo: 'Warlock — Chain Lightning' });
    expect(it('Chain Lightning').detalhes).toEqual(['Tempo de recarga aumentado de 3 para 5 segundos (+66,67%)', 'Consumo de SP aumentado de 45 para 60 (+33,33%)']);
    expect(it('Ignition Break')).toMatchObject({ mudanca: 'misto', classe: 'Rune Knight' });
    expect(it('Ignition Break').detalhes).toEqual(['Multiplicador de dano base aumentado de 145% para 175% (+30 p.p.)', 'Tempo de recarga aumentado de 4 para 6 segundos (+50%)']);
    expect(it('Clementia')).toMatchObject({ mudanca: 'buff', classe: 'Arch Bishop' });
    expect(it('Clementia').detalhes).toEqual(['Duração aumentada de 50 para 60 segundos (+20%)', 'Potência de ATK por nível aumentada de 4% para 5% (+1 p.p.)']);
    expect(it('Bolt (Fire/Cold/Lightning)')).toMatchObject({ mudanca: 'buff', classe: 'Mage' });
    expect(it('Bolt (Fire/Cold/Lightning)').detalhes).toEqual(['Multiplicador de dano por nível aumentado de 11% para 13% (+2 p.p.)', 'Golpes por nível: 2/3/4/5/6 → 2/3/4/5/7']);
    expect(it('Bash / Golpe Fumegante')).toMatchObject({ mudanca: 'rework', titulo: 'Swordman — Bash / Golpe Fumegante: elemento: Neutro → Fogo' });
    expect(it('Chapéu de Erron')).toMatchObject({ mudanca: 'misto', area: 'equipamentos' });
    expect(it('Chapéu de Erron').detalhes).toEqual(['Nível exigido aumentado de 50 para 60 (+20%)', 'ATK +10 → ATK +12']);
    // nenhum nome interno quando há descrição amigável; ordem: agrupado por classe
    for (const i of n.itens) expect([i.titulo, ...i.detalhes].join(' ')).not.toMatch(/`/);
    const classes = n.itens.filter((i) => i.tipo === 'alterado' && i.classe).map((i) => i.classe);
    expect(classes).toEqual([...classes].sort((a, b) => a!.localeCompare(b!, 'pt-BR')));
    expect(n.resumo).toBe('2 buffs · 1 nerf · 2 alterações mistas · 1 rework');
  });

  it('conjuração e todas as diferenças: nada é cortado', async () => {
    const { classify } = await import('../scripts/sync/balance');
    const c = classify('habilidades', [{ campo: 'cast_s', antes: 1, depois: 2 }], {}, {});
    expect(c).toMatchObject({ mudanca: 'nerf', linhas: [{ texto: 'Tempo de conjuração aumentado de 1 para 2 segundos (+100%)', dir: -1 }] });
    const cand = candidate((d) => {
      const s = d.skills.skills.find((x: any) => x.skill_id === 'WL_CHAINLIGHTNING');
      Object.assign(s, { base_mod_pct: 210, per_level_pct: 20, cooldown_s: 2, sp_cost: 40, hits: 4, max_lv: 6, cost_per_lv: [1, 1, 2, 3, 4], scaling_stat: 'DEX', archetype: 'NUKER' });
    });
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-12T10:00:00Z', dados: 'tudo', revisado: true, engineSrc, origem: 'teste' })!;
    expect(n.itens[0].detalhes).toHaveLength(9);
    expect(n.itens[0].mudanca).toBe('rework');
  });

  it('propriedade desconhecida e domínio não modelado viram "ainda não suportado"', () => {
    const cand = candidate((d) => { const k = Object.keys(d.items.cards)[0]; d.items.cards.Carta_Nova2 = { ...structuredClone(d.items.cards[k]), name: 'Carta Estranha', fx: { bonusNuncaVisto: 3 } }; });
    const code = { funcoes: {}, mudancas: [{ dominio: 'pet', tipo: 'campo-novo', campo: 'novoPet', aplicadoEm: ['ficha'] }] };
    // motor que ainda não declara o sistema de pets como modelado (o motor atual declara: ver o teste de suporte)
    const semPets = engineSrc.replace(/SISTEMAS_MODELADOS\s*=\s*\[[^\]]*\]/, 'SISTEMAS_MODELADOS = []');
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-11T10:00:00Z', dados: 'x', revisado: true, engineSrc: semPets, code, origem: 'teste' })!;
    expect(n.itens.find((i) => i.titulo.includes('Carta Estranha'))).toMatchObject({ suporte: 'nao-suportado', motivoSuporte: 'o motor ainda não lê: bonusNuncaVisto' });
    const pet = n.itens.find((i) => i.tipo === 'mecanica')!;
    expect(pet).toMatchObject({ suporte: 'nao-suportado', motivoSuporte: 'o RagnaForge ainda não modela este sistema' });
    expect(pet.detalhes[0]).toBe('campo novo: `novoPet`, aplicado em: ficha do personagem');
  });

  it('nada a anunciar: só metadados (nome do arquivo de origem) não geram novidade', () => {
    const cand = candidate((d) => { d.gems.fonte = { arquivo: 'gamedata-NOVO.js' }; d.items._meta = { extraidoEm: '2030-01-01' }; });
    expect(buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-11T10:00:00Z', dados: 'x', revisado: true, engineSrc, origem: 'teste' })).toBeNull();
  });

  it('categoria B aprovada: o suporte é medido de novo no motor validado', () => {
    const cand = candidate((d) => { const k = Object.keys(d.items.cards)[0]; d.items.cards.Carta_B = { ...structuredClone(d.items.cards[k]), name: 'Carta B', fx: { bonusB: 3 } }; });
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-11T10:00:00Z', dados: 'b', revisado: false, engineSrc, origem: 'sincronização (aguardando revisão)' })!;
    expect(n.itens[0]).toMatchObject({ suporte: 'em-revisao', medida: { desconhecidos: ['bonusB'] } });
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-rev-')), dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-rev-'));
    tmp.push(dirA, dirB);
    addNovidade(dirA, n); addNovidade(dirB, n);
    // motor sem suporte ao campo: "ainda não suportado"; motor que passou a ler o campo: "suportado"
    expect(revisarHistorico(dirA, engineSrc)).toEqual(['dados-b']);
    expect(readAll(dirA)[0]).toMatchObject({ revisao: 'revisada', itens: [{ suporte: 'nao-suportado' }] });
    revisarHistorico(dirB, `${engineSrc}\nconst v = fx.bonusB;`);
    const r = readAll(dirB)[0];
    expect(r).toMatchObject({ revisao: 'revisada', origem: 'sincronização · revisada e aprovada', itens: [{ suporte: 'suportado' }] });
    expect(r.resumo).not.toMatch(/em revisão/);
    expect(revisarHistorico(dirB, engineSrc)).toEqual([]); // revisada uma vez só
  });

  it('histórico por mês com índice compacto: substitui pelo id e não duplica conteúdo', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-nvh-')); tmp.push(dir);
    const item = (t: string) => ({ area: 'cartas', tipo: 'novo', nome: t, titulo: `Nova carta: ${t}`, detalhes: [], suporte: 'suportado' });
    const mk = (id: string, data: string, t = id) => ({ id, tipo: 'dados', data, titulo: id, resumo: '', itens: [item(t)], origem: 't' } as Novidade);
    addNovidade(dir, mk('a', '2026-11-20T00:00:00Z'));
    addNovidade(dir, mk('b', '2026-12-05T00:00:00Z'));
    addNovidade(dir, { ...mk('a', '2026-11-20T00:00:00Z'), titulo: 'a2' });
    // recompilação / nomes minificados novos: mesmo conteúdo com outro id não vira outra novidade
    expect(addNovidade(dir, mk('c', '2026-12-06T00:00:00Z', 'b'))).toEqual({ gravada: false, duplicadaDe: 'b' });
    const idx = JSON.parse(fs.readFileSync(path.join(dir, 'indice.json'), 'utf8')) as Indice;
    expect(idx.periodos.map((p) => p.periodo)).toEqual(['2026-12', '2026-11']);
    expect(idx.novidades.map((x) => x.id)).toEqual(['b', 'a']);
    expect(idx.novidades[1]).toMatchObject({ titulo: 'a2', categorias: ['cartas'], mudancas: ['novo'], suportes: { suportado: 1 } });
    expect((idx.novidades[0] as unknown as Record<string, unknown>).itens).toBe(1); // o índice não carrega os itens
    expect(fs.readdirSync(dir).sort()).toEqual(['2026-11.json', '2026-12.json', 'indice.json']);
    expect(periodoDe('2026-12-01T01:00:00Z')).toBe('2026-11'); // fuso de Brasília
  });
});

describe('Patch Notes: conteúdo em cartões, valores e endereço de cada item', () => {
  it('descrição oficial do jogo: efeitos (nomes em português) e forma de obtenção, sem o rodapé técnico', () => {
    const d = lerDescricao('Dano contra chefes +30%. ATQ +15% e ATQM +15%. Dano recebido -10%. Ao atacar: 6% de chance de lançar Nevasca nível 5. Carta do Natal: 1 por domingo do Ktullanux Desperto, sorteada entre todos que lutaram. Tipo: Carta Equipa em: Capa Peso: 1');
    expect(d).toEqual({
      efeitos: ['Dano contra chefes +30%', 'ATQ +15%', 'ATQM +15%', 'Dano recebido −10%', '6% de chance de lançar Nevasca nível 5 ao atacar'],
      obtencao: 'Carta do Natal: 1 por domingo do Ktullanux Desperto, sorteada entre todos que lutaram',
    });
    const m = descricoesDoBundle('const a={X:{name:"Carta X",desc:`Dano +1%. Tipo: Carta`}},b={name:"Y",desc:"y"};');
    expect([...m.keys()]).toEqual(expect.arrayContaining(['Carta X', 'Y']));
  });

  it('carta nova vira cartão: raridade, encaixe, efeitos do jogo, obtenção, sem imagem genérica e com o nome oficial no cálculo', () => {
    const cand = candidate((d) => {
      d.items.cards.Carta_Nova_T = { name: 'Carta Nova T', rarity: 'legendary', cardSlot: 'armor', fx: { bossDmg: 10 }, proc: { autocast: [{ skill: 'MG_COLDBOLT', lv: 5, rate: 50, whenHit: false }] }, icon: 'Poring_Card' };
    });
    const descricoes = new Map([['Carta Nova T', 'Dano contra chefes +10%. Ao atacar: 5% de chance de lançar Lanças de Gelo nível 5. Evento: sorteada entre os participantes. Tipo: Carta Equipa em: Armadura Peso: 1']]);
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'c', revisado: true, engineSrc, origem: 't', descricoes, assetsDir: path.join(ROOT, 'public', 'assets') })!;
    const it = n.itens.find((i) => i.nome === 'Carta Nova T')!;
    expect(it.chave).toBe('novo-Carta-Nova-T');
    expect(it.conteudo).toEqual({
      tipo: 'carta', raridade: 'legendary', slot: 'Armadura', imagem: 'assets/cards/Poring_Card.png', fonteEfeitos: 'descricao-do-jogo',
      efeitos: ['Dano contra chefes +10%', '5% de chance de lançar Lanças de Gelo nível 5 ao atacar'],
      obtencao: 'Evento: sorteada entre os participantes',
      calculo: ['Lanças de Gelo (ao atacar) entra no DPS calculado pelo RagnaForge: +5,0%'],
    });
    // sem descrição oficial: os efeitos saem dos dados (formatação do RagnaForge)
    const semDesc = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'c', revisado: true, engineSrc, origem: 't' })!;
    expect(semDesc.itens.find((i) => i.nome === 'Carta Nova T')!.conteudo).toMatchObject({ fonteEfeitos: 'dados', efeitos: expect.arrayContaining(['Dano vs Chefe +10%']) });
  });

  it('alteração guarda cada valor com antes e depois; regras e mecânicas têm explicação simples; chaves únicas', () => {
    const cand = candidate((d) => {
      Object.assign(d.skills.skills.find((x: any) => x.skill_id === 'WL_CHAINLIGHTNING'), { cooldown_s: 5, base_mod_pct: 230 });
      d.gems.somaLinhas = 2;
    });
    const code = { funcoes: {}, mudancas: [{ dominio: 'core', tipo: 'passa-a-usar', campo: 'element' }] };
    const n = buildDataNote({ oldDir: DATA, newDir: cand, data: '2026-12-10T15:00:00Z', dados: 'v', revisado: true, engineSrc, origem: 't', code })!;
    const cl = n.itens.find((i) => i.nome === 'Chain Lightning')!;
    expect(cl.valores).toEqual([
      { nome: 'Multiplicador de dano base', de: '200%', para: '230%', texto: 'Multiplicador de dano base aumentado de 200% para 230% (+30 p.p.)', dir: 1 },
      { nome: 'Tempo de recarga', de: '3 segundos', para: '5 segundos', texto: 'Tempo de recarga aumentado de 3 para 5 segundos (+66,67%)', dir: -1 },
    ]);
    expect(n.itens.find((i) => i.tipo === 'regra')!.explicacao).toBe('O jogo alterou o teto da soma por status das gemas.');
    expect(n.itens.find((i) => i.tipo === 'mecanica')!.explicacao).toBe('O cálculo do jogo passou a considerar elemento.');
    const chaves = n.itens.map((i) => i.chave);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('a atualização de 03/12/2026 publicada: duas cartas em cartões próprios, ajustes de mecânica, pets e alcance agora calculados', () => {
    const d = (readAll(path.join(DATA, 'novidades')) as Novidade[]).find((n) => n.id === 'dados-4d0d2930209a')!;
    const cartas = d.itens.filter((i) => i.tipo === 'novo');
    // a interface mostra a imagem original pelo identificador (sistema de ícones do app; anúncio original preservado)
    expect(cartas.map((c) => [c.nome, c.conteudo?.raridade, c.conteudo?.slot, c.ids?.[0]])).toEqual(expect.arrayContaining([
      ['Carta Hatii de Inverno', 'legendary', 'Armadura', 'Natal_Hatii_Card'], ['Carta do Ktullanux Desperto', 'mythic', 'Capa', 'Natal_Ktullanux_Card'],
    ]));
    expect(cartas.find((c) => c.nome === 'Carta Hatii de Inverno')!.conteudo!.efeitos).toEqual(['Dano contra chefes +10%', '5% de chance de lançar Lanças de Gelo nível 5 ao atacar', '10% de chance de lançar Nova de Gelo nível 3 ao ser atingido']);
    expect(cartas.every((c) => c.conteudo?.obtencao?.startsWith('Carta do Natal:'))).toBe(true);
    const pet = d.itens.find((i) => i.nome === 'Bônus de pet')!;
    // anunciado como não calculado; o RagnaForge passou a calcular (v1.3.0-beta.1): o anúncio original fica igual
    expect(pet).toMatchObject({ tipo: 'mecanica', suporte: 'suportado', medida: { fora: true }, suportadoDesde: { versao: '1.3.0-beta.1' } });
    expect(pet.titulo).toBe('Bônus de pet: mudança no cálculo do jogo');
    expect(d.data).toBe('2026-12-03T19:45:25.913Z');
    expect(d.itens.find((i) => i.nome === 'Alcance')).toMatchObject({ suporte: 'suportado', suportadoDesde: { versao: '1.3.0-beta.1' } });
    expect(d.itens.filter((i) => i.tipo === 'regra' || i.tipo === 'mecanica').map((i) => i.nome)).toEqual(expect.arrayContaining(['teto da soma por status das gemas', 'teto por família das gemas', 'Core principal']));
  });
});

describe('estado de suporte atualizado quando o RagnaForge passa a calcular', () => {
  const base = { id: 'dados-x', tipo: 'dados' as const, data: '2026-12-03T19:45:25.913Z', titulo: 'Atualização do RagnaIdle de 03/12/2026', resumo: 'r', origem: 't', revisao: 'revisada' as const };
  const pet = { area: 'mecânica', tipo: 'mecanica' as const, nome: 'Bônus de pet', titulo: 'Bônus de pet: mudança no cálculo do jogo', detalhes: ['x'], suporte: 'nao-suportado' as const, medida: { fora: true } };
  const alc = { area: 'mecânica', tipo: 'mecanica' as const, nome: 'Alcance', titulo: 'Alcance: mudança no cálculo do jogo', detalhes: ['y'], suporte: 'nao-suportado' as const, medida: { dominio: 'alcance', campos: ['alcance'] } };
  it('só marca como calculado o que o motor validado calcula; data e textos do anúncio ficam iguais', () => {
    const n = { ...base, itens: [pet, alc] } as Novidade;
    // motor sem pets declarados e sem ler o campo: nada muda
    expect(atualizarSuporte(n, 'const x = 1;', '1.3.0-beta.1', '2026-12-05T00:00:00Z')).toBe(n);
    // motor declara pets e lê o alcance: os dois viram "calculados", com a versão
    const r = atualizarSuporte(n, "export const SISTEMAS_MODELADOS = ['pet'] as const; const a = s.alcance;", '1.3.0-beta.1', '2026-12-05T00:00:00Z');
    expect(r.itens.map((i) => [i.suporte, i.suportadoDesde?.versao, i.titulo, i.detalhes])).toEqual([
      ['suportado', '1.3.0-beta.1', pet.titulo, pet.detalhes], ['suportado', '1.3.0-beta.1', alc.titulo, alc.detalhes],
    ]);
    expect([r.id, r.data, r.titulo]).toEqual([n.id, n.data, n.titulo]);
    // bônus de grupo/economia (XP do passe) não impedem: não fazem parte de uma build
    const bp = { ...alc, medida: { dominio: 'pet', campos: ['dmgRed', 'bpXp'] } };
    expect(atualizarSuporte({ ...base, itens: [bp] } as Novidade, "SISTEMAS_MODELADOS = ['pet']; b.dmgRed", '1.3.0-beta.1', 'd').itens[0].suporte).toBe('suportado');
  });
  it('revisão do histórico: grava uma vez e não cria anúncio novo do jogo', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-sup-')); tmp.push(dir);
    addNovidade(dir, { ...base, itens: [alc] } as Novidade);
    expect(revisarHistorico(dir, 'const a = s.alcance;', '1.3.0-beta.1')).toEqual(['dados-x']);
    expect(revisarHistorico(dir, 'const a = s.alcance;', '1.4.0')).toEqual([]); // já calculado: a versão não muda
    const h = readAll(dir) as Novidade[];
    expect(h).toHaveLength(1);
    expect(h[0].itens[0].suportadoDesde?.versao).toBe('1.3.0-beta.1');
  });
});

describe('notas do aplicativo (CHANGELOG)', () => {
  it('cada versão vira uma novidade com as seções do changelog', () => {
    const v = parseChangelog('# Changelog\n\n## v9.9.9 — Teste\n\n### Novidades\n- **A** coisa\n- outra\n\n### Jogo e dados (build X)\n- carta nova\n\n### Limitações\n- x\n\n## v9.9.8\nResumo curto.\n');
    expect(v.map((x: { versao: string }) => x.versao)).toEqual(['9.9.9', '9.9.8']);
    const n = appNovidade(v[0], '2026-12-20T00:00:00Z');
    expect(n).toMatchObject({ id: 'app-9.9.9', tipo: 'aplicativo', titulo: 'RagnaForge v9.9.9 — Teste', resumo: '2 mudanças no aplicativo' });
    // o anúncio do RagnaForge não leva a seção sobre o jogo nem as limitações
    expect(n.itens.map((i: { tipo: string; titulo: string }) => `${i.tipo}|${i.titulo}`)).toEqual(['novo|Novidades']);
    expect(n.itens[0].detalhes).toEqual(['A coisa', 'outra']);
    expect(appNovidade(v[1], '2026-01-01T00:00:00Z').itens[0].detalhes).toEqual(['Resumo curto.']);
  });
  it('o histórico publicado tem as versões do changelog e a atualização de dados de 03/12/2026', () => {
    const h = readAll(path.join(DATA, 'novidades')) as Novidade[];
    expect(h.filter((n) => n.tipo === 'aplicativo').map((n) => n.versaoApp)).toEqual(expect.arrayContaining(['1.2.1-beta.1', '1.2.0-beta.1', '1.1.0-beta.1', '1.0.0-beta.1']));
    const d = h.find((n) => n.id === 'dados-4d0d2930209a')!;
    expect(d.revisao).toBe('revisada');
    expect(d.itens.map((i) => `${i.suporte}|${i.titulo}`)).toEqual(expect.arrayContaining([
      'suportado|Nova carta: Carta Hatii de Inverno', 'suportado|Nova carta: Carta do Ktullanux Desperto',
      'suportado|Teto da soma por status das gemas: removido pelo jogo', 'suportado|Teto por família das gemas: removido pelo jogo',
      'suportado|Bônus de pet: mudança no cálculo do jogo', 'suportado|Core principal: mudança no cálculo do jogo',
      'suportado|Ficha do personagem: mudança no cálculo do jogo', 'suportado|Alcance: mudança no cálculo do jogo',
    ]));
    expect(d.itens).toHaveLength(8);
  });
});

describe('estado de leitura, popup e endereço próprio (navegador)', () => {
  const mk = (id: string, data: string) => ({ id, data });
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k), key: () => null, get length() { return 0; } };
  const now = Date.parse('2026-12-10T12:00:00Z');
  const list = [mk('n2', '2026-12-09T00:00:00Z'), mk('n1', '2026-12-05T00:00:00Z'), mk('velha', '2026-10-01T00:00:00Z')];
  it('visitante novo: só a atualização mais recente fica pendente e o popup dela aparece uma única vez', () => {
    store.clear();
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n2']);
    const c = popupCandidata(list, now)!;
    expect(c.id).toBe('n2');
    popupMostrado(c, now); // abriu sozinho uma vez; fechar = "ler depois"
    expect(popupCandidata(list, now)).toBeNull();
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n2']); // o histórico anterior não vira notificação
    // continua não lida: um único lembrete depois de 1 dia, e depois só no sino
    expect(popupCandidata(list, now + LEMBRETE_MS - 1)).toBeNull();
    expect(popupCandidata(list, now + LEMBRETE_MS)?.id).toBe('n2');
    popupMostrado(c, now + LEMBRETE_MS);
    expect(popupCandidata(list, now + 10 * LEMBRETE_MS)).toBeNull();
    expect(naoLidas(list, now + 10 * LEMBRETE_MS).map((n) => n.id)).toEqual(['n2']);
  });
  it('quem já usava: as dos últimos 14 dias; fechar o popup não marca como lida', () => {
    store.clear();
    store.set('ragnaforge.novidades.desde.v1', String(now - 14 * 864e5));
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n2', 'n1']);
    expect(popupCandidata(list, now)?.id).toBe('n2');
    popupMostrado({ id: 'n2' }, now); // abriu e foi fechado ("ler depois")
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n2', 'n1']); // continua não lida
    expect(popupCandidata(list, now)).toBeNull(); // não reabre na mesma hora; a mais antiga (n1) nunca abre sozinha
    // uma atualização NOVA do jogo abre na hora
    expect(popupCandidata([mk('n3', '2026-12-10T11:00:00Z'), ...list], now)?.id).toBe('n3');
    // lida: não abre mais; "não abrir automaticamente" desliga tudo
    marcarLidas(['n3']);
    expect(popupCandidata([mk('n3', '2026-12-10T11:00:00Z'), ...list], now + LEMBRETE_MS)?.id).toBeUndefined();
    setPopupDesligado(true);
    expect(popupCandidata([mk('n4', '2026-12-10T11:30:00Z'), ...list], now)).toBeNull();
    setPopupDesligado(false);
    // registro antigo (versão anterior) é descartado e não esconde a atualização do jogo
    expect(store.has('ragnaforge.novidades.popupVisto.v1')).toBe(false);
    marcarLidas(['n2']);
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n1']);
    marcarNaoLida('velha'); // qualquer atualização pode voltar a "não lida", mesmo antiga
    expect(naoLidas(list, now).map((n) => n.id)).toEqual(['n1', 'velha']);
    marcarLidas(['n1', 'velha']);
    expect(naoLidas(list, now)).toEqual([]);
  });
  it('o popup prioriza a atualização do jogo; visitante novo recebe só a mais recente de cada origem', () => {
    const l = [
      { id: 'app2', data: '2026-12-09T10:00:00Z', tipo: 'aplicativo' as const }, { id: 'jogo2', data: '2026-12-08T00:00:00Z', tipo: 'dados' as const },
      // outra nota do aplicativo DEPOIS da última do jogo: não pode virar pendência para o visitante novo
      { id: 'app15', data: '2026-12-08T12:00:00Z', tipo: 'aplicativo' as const },
      { id: 'app1', data: '2026-12-02T00:00:00Z', tipo: 'aplicativo' as const }, { id: 'jogo1', data: '2026-12-01T00:00:00Z', tipo: 'dados' as const },
    ];
    store.clear();
    expect(naoLidas(l, now).map((n) => n.id)).toEqual(['app2', 'jogo2']);
    expect(popupCandidata(l, now)?.id).toBe('jogo2'); // não a do aplicativo, mesmo mais nova
  });
  it('endereço próprio sem o # da build, e datas', () => {
    expect(linkNovidade('dados-abc', null, 'https://x.io')).toBe('https://x.io/?novidades=dados-abc');
    expect(linkNovidade('dados-abc', 'novo-Carta-X', 'https://x.io')).toBe('https://x.io/?novidades=dados-abc&item=novo-Carta-X');
    expect(itemDaUrl('?novidades=dados-abc&item=novo-Carta-X')).toBe('novo-Carta-X');
    expect(novidadeDaUrl('?novidades=dados-abc')).toBe('dados-abc');
    expect(novidadeDaUrl('?novidades')).toBe('');
    expect(novidadeDaUrl('')).toBeNull();
    expect(nomePeriodo('2026-03')).toBe('Março de 2026');
    expect(dataBrasilia('2026-12-03T19:45:25.913Z')).toBe('03/12/2026 às 16h45');
  });
});
