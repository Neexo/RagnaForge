// Sincronização automática dos dados do RagnaIdle com FIXTURES controladas: cada cenário é uma cópia isolada
// dos dados atuais com a mudança simulada (nada usa a rede nem a versão atual do jogo como prova).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs sem tipos
import { compareData, readDataDir, summarize } from '../scripts/sync/compare-data.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { validateDataDir } from '../scripts/sync/validate-data.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { classify } from '../scripts/sync/classify.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { runSync, acquireLock, HISTORY_MAX } from '../scripts/sync/sync-data.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { entryScripts, findChunk, discoverBundles } from '../scripts/sync/discover.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { fetchAssets } from '../scripts/sync/assets.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { isValidPng, safeGet } from '../scripts/lib/net.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { functionHashes } from '../scripts/sync/fingerprint.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { bundleSignatures, contextOf, locate } from '../scripts/lib/remap.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { parseBundle } from '../scripts/lib/static-eval.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { readAll } from '../scripts/sync/novidades-store.mjs';

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'public', 'data');
const FILES = ['items', 'skills', 'classes', 'game', 'ascension', 'foods', 'companions', 'targets', 'sprites', 'autocast', 'gems', 'endgame'];
const tmp: string[] = [];
const mk = (p: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); tmp.push(d); return d; };
afterAll(() => { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); });

/** cópia dos dados atuais com `mut` aplicada */
function candidate(mut: (d: Record<string, any>) => void = () => {}) {
  const dir = mk('rf-cand-');
  const d: Record<string, any> = {};
  for (const f of FILES) d[f] = JSON.parse(fs.readFileSync(path.join(DATA, `${f}.json`), 'utf8'));
  mut(d);
  for (const f of FILES) fs.writeFileSync(path.join(dir, `${f}.json`), JSON.stringify(d[f]));
  return dir;
}
/** projeto temporário (dados + manifestos + retratos + referência), para rodar a sincronização inteira */
function project() {
  const r = mk('rf-root-');
  fs.mkdirSync(path.join(r, 'public', 'data'), { recursive: true });
  for (const f of [...FILES.map((x) => `${x}.json`), 'version.json']) fs.copyFileSync(path.join(DATA, f), path.join(r, 'public', 'data', f));
  fs.mkdirSync(path.join(r, 'public', 'assets', 'sprites'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public', 'assets', 'manifest.json'), path.join(r, 'public', 'assets', 'manifest.json'));
  fs.copyFileSync(path.join(ROOT, 'public', 'assets', 'sprites', 'manifest.json'), path.join(r, 'public', 'assets', 'sprites', 'manifest.json'));
  fs.cpSync(path.join(ROOT, 'public', 'assets', 'bosses'), path.join(r, 'public', 'assets', 'bosses'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'data-sync'), path.join(r, 'data-sync'), { recursive: true });
  return r;
}
const dataHash = (dir: string) => FILES.map((f) => fs.readFileSync(path.join(dir, `${f}.json`), 'utf8')).join('').length + ':' + JSON.stringify(readDataDir(dir)).length;
const firstEquip = (d: any, pred: (it: any) => boolean = () => true) => Object.keys(d.items.equip).find((k) => pred(d.items.equip[k]))!;
const old = readDataDir(DATA);
const cmpOf = (dir: string) => compareData(old, readDataDir(dir));

describe('comparação e classificação (fixtures)', () => {
  it('nenhuma alteração; ordem e formatação diferentes também não contam', () => {
    const dir = candidate((d) => {
      d.skills.skills.reverse();
      d.items.equip = Object.fromEntries(Object.entries(d.items.equip).reverse());
      d.items._meta = { ...d.items._meta, bundle: 'gamedata-OUTRO.js', extraidoEm: '2030-01-01T00:00:00Z' };
      // nomes dos arquivos de origem (mudam a cada build do jogo) também não são dados
      d.gems.fonte = { gamedata: 'gamedata-OUTRO.js', jogo: 'Game-OUTRO.js' };
    });
    const c = cmpOf(dir);
    expect(c.mudou).toBe(false);
    expect(classify({ validacao: { erros: [] }, cmp: c }).categoria).toBe('sem-alteracoes');
  });

  it('novo equipamento (e novo mítico) com estrutura conhecida → A', () => {
    const dir = candidate((d) => {
      const base = d.items.equip[firstEquip(d, (it) => it.rarity === 'legendary' && it.fx)];
      d.items.equip.Novo_Item_Teste = { ...structuredClone(base), name: 'Item de Teste', id: 999001 };
      const m = d.items.equip[firstEquip(d, (it) => it.rarity === 'mythic' && it.fx)];
      d.items.equip.Novo_Mitico_Teste = { ...structuredClone(m), name: 'Mítico de Teste', id: 999002 };
    });
    const c = cmpOf(dir);
    const eq = c.colecoes.find((x: any) => x.area === 'equipamentos');
    expect(eq.adicionados.map((x: any) => x.id).sort()).toEqual(['Novo_Item_Teste', 'Novo_Mitico_Teste']);
    expect(eq.adicionados.find((x: any) => x.id === 'Novo_Mitico_Teste').raridade).toBe('mythic');
    expect(c.desconhecidas).toEqual([]);
    expect(classify({ validacao: { erros: [] }, cmp: c, motor: { erros: [], naoRefletidos: [], verificados: [{}], classes: 66 } }).categoria).toBe('A');
    expect(summarize(c)[0]).toMatch(/equipamentos: 2 adicionado/);
  });

  it('equipamento rebalanceado, carta nova, gema nova e habilidade conhecida com valores novos → A, com antes/depois', () => {
    const dir = candidate((d) => {
      const a = firstEquip(d, (it) => it.fx?.atk);
      d.items.equip[a].fx.atk += 25;
      const card = Object.keys(d.items.cards).find((k) => d.items.cards[k].fx?.atk)!;
      d.items.cards.Carta_Teste = { ...structuredClone(d.items.cards[card]), name: 'Carta de Teste' };
      d.gems.itens.Gema_Teste_Mythic = { ...structuredClone(Object.values(d.gems.itens)[3] as object), nome: 'Gema de Teste' };
      const s = d.skills.skills.find((x: any) => x.skill_id === 'SW_BASH');
      s.base_mod_pct += 40; s.cooldown_s = 1.5;
    });
    const c = cmpOf(dir);
    const sk = c.colecoes.find((x: any) => x.area === 'habilidades').modificados[0];
    expect(sk.id).toBe('SW_BASH');
    expect(sk.campos.map((f: any) => f.campo).sort()).toEqual(['base_mod_pct', 'cooldown_s']);
    expect(sk.campos.find((f: any) => f.campo === 'cooldown_s')).toMatchObject({ antes: 2, depois: 1.5 });
    expect(c.desconhecidas).toEqual([]);
    expect(classify({ validacao: { erros: [] }, cmp: c, motor: { erros: [], naoRefletidos: [], verificados: [{}], classes: 66 } }).categoria).toBe('A');
  });

  it('propriedade desconhecida (bônus novo e efeito novo de habilidade) → B', () => {
    const dir = candidate((d) => {
      d.items.equip[firstEquip(d, (it) => it.fx)].fx.bonusNuncaVisto = 5;
      d.skills.skills.find((x: any) => x.effects?.length).effects.push({ stat: 'efeito_novo', per_lv: 1 });
    });
    const c = cmpOf(dir);
    expect(c.desconhecidas.map((u: any) => u.campo)).toEqual(expect.arrayContaining(['fx.bonusNuncaVisto', 'effects[].stat']));
    const k = classify({ validacao: { erros: [] }, cmp: c });
    expect(k.categoria).toBe('B');
    expect(k.razoes.join(' ')).toMatch(/desconhecid/);
  });

  it('nova classe, regra de combate e estrutura nova → B', () => {
    const dir = candidate((d) => {
      d.classes.lines.Novato2 = structuredClone(d.classes.lines.Swordman);
      d.classes.baseStats.Novato2 = structuredClone(d.classes.baseStats.Swordman);
      d.classes.lineSkillClass.Novato2 = 'SWORD';
      d.game.scalars.critCap = d.game.scalars.critCap * 1.1;
      d.game.tabelaNova = { x: 1 };
    });
    const k = classify({ validacao: validateDataDir(dir, { prev: old }), cmp: cmpOf(dir) });
    expect(k.categoria).toBe('B');
    const txt = k.razoes.join(' | ');
    expect(txt).toMatch(/classes\.lines/);
    expect(txt).toMatch(/game\.scalars/);
    expect(txt).toMatch(/tabela nova/);
  });

  it('rework de habilidade (escalonamento) e habilidade nova → B; buff/nerf só numérico → A', () => {
    const rework = candidate((d) => { d.skills.skills.find((x: any) => x.skill_id === 'SW_BASH').scaling_stat = 'DEX'; });
    expect(classify({ validacao: { erros: [] }, cmp: cmpOf(rework) }).razoes.join(' ')).toMatch(/rework/);
    const nova = candidate((d) => { d.skills.skills.push({ ...structuredClone(d.skills.skills[0]), skill_id: 'SW_TESTE', name: 'Teste' }); });
    expect(classify({ validacao: { erros: [] }, cmp: cmpOf(nova) }).razoes.join(' ')).toMatch(/habilidades novas/);
  });

  it('remoção de registros: poucos → B (builds salvas); muitos → C (extração incompleta)', () => {
    const one = candidate((d) => { delete d.items.equip[firstEquip(d)]; });
    expect(classify({ validacao: validateDataDir(one, { prev: old }), cmp: cmpOf(one) }).categoria).toBe('B');
    const many = candidate((d) => { const ks = Object.keys(d.items.equip); for (const k of ks.slice(0, Math.ceil(ks.length * 0.2))) delete d.items.equip[k]; });
    const v = validateDataDir(many, { prev: old });
    expect(v.erros.join(' ')).toMatch(/queda inesperada/);
    expect(classify({ validacao: v }).categoria).toBe('C');
  });

  it('JSON inválido, arquivo ausente, extração incompleta e número inválido → C', () => {
    const bad = candidate();
    fs.writeFileSync(path.join(bad, 'skills.json'), '{"skills": [{"skill_id": "A", "max_lv": 1},');
    expect(validateDataDir(bad).erros.join(' ')).toMatch(/não é JSON válido/);
    const miss = candidate();
    fs.rmSync(path.join(miss, 'gems.json'));
    expect(validateDataDir(miss).erros.join(' ')).toMatch(/gems.json ausente/);
    const few = candidate((d) => { d.items.equip = Object.fromEntries(Object.entries(d.items.equip).slice(0, 30)); });
    expect(validateDataDir(few, { prev: old }).erros.join(' ')).toMatch(/extração incompleta/);
    const nan = candidate((d) => { d.items.equip[firstEquip(d, (it) => it.fx)].fx.atk = 'NaN'; d.skills.skills[0].max_lv = 0; });
    const e = validateDataDir(nan).erros.join(' ');
    expect(e).toMatch(/não numérico/);
    expect(e).toMatch(/nível máximo inválido/);
  });

  it('testes reprovados com dados válidos → B; mudança em massa → B', () => {
    expect(classify({ validacao: { erros: [] }, cmp: cmpOf(candidate((d) => { d.items.equip[firstEquip(d, (it) => it.fx?.atk)].fx.atk++; })), testes: { ok: false, resumo: '1 falha' } }).categoria).toBe('B');
    const mass = candidate((d) => { for (const it of Object.values(d.items.equip) as any[]) it.atk = (it.atk ?? 0) + 1; });
    expect(classify({ validacao: { erros: [] }, cmp: cmpOf(mass) }).razoes.join(' ')).toMatch(/mudança em massa/);
  });
});

describe('descoberta de bundles, nomes minificados e código de cálculo', () => {
  it('descobre os bundles pelo HTML mesmo com nomes novos; não depende de nome fixo', () => {
    const html = '<html><script type="module" crossorigin src="/assets/jogo-NOVO123.js"></script><link rel="modulepreload" href="/assets/gamedata-XYZ_9.js"></html>';
    expect(entryScripts(html)).toEqual(['jogo-NOVO123.js', 'gamedata-XYZ_9.js']);
    expect(findChunk('import("./gamedata-XYZ_9.js");import("./Game-ab_C.js")', 'gamedata')).toBe('gamedata-XYZ_9.js');
  });

  it('falha de download → erro (a sincronização vira C e preserva os dados)', async () => {
    const dir = mk('rf-disc-');
    const get = async () => { throw new Error('falha de rede simulada'); };
    await expect(discoverBundles(dir, { get })).rejects.toThrow(/falha de rede/);
    const root = project();
    const before = dataHash(path.join(root, 'public', 'data'));
    const r = await runSync({ root, apply: true, get, assets: false, engine: false, candidate: null, offline: false, force: true, report: null, fingerprint: null, cache: dir });
    expect(r.categoria).toBe('C');
    expect(r.razoes.join(' ')).toMatch(/descoberta dos bundles/);
    expect(dataHash(path.join(root, 'public', 'data'))).toBe(before);
  });

  it('limite de tamanho vale DURANTE a transferência (sem content-length, o download é abortado no meio)', async () => {
    let lidos = 0;
    const body = new ReadableStream({
      pull(ctrl) { lidos++; if (lidos > 1000) { ctrl.close(); return; } ctrl.enqueue(new Uint8Array(1024)); },
    });
    const fetchImpl = async () => new Response(body, { status: 200 });
    await expect(safeGet('https://www.ragnaidle.com.br/x.js', { maxBytes: 10 * 1024, fetchImpl, tries: 1 })).rejects.toThrow(/durante o download/);
    expect(lidos).toBeLessThan(20); // parou logo depois de passar do limite, não leu os 1000 blocos
    const ok = async () => new Response(new Uint8Array(2048), { status: 200 });
    expect((await safeGet('https://www.ragnaidle.com.br/y.js', { maxBytes: 4096, fetchImpl: ok })).length).toBe(2048);
  });

  it('safeGet recusa origem não autorizada', async () => {
    await expect(safeGet('https://exemplo.com/a.js')).rejects.toThrow(/não autorizada/);
    await expect(safeGet('http://www.ragnaidle.com.br/a.js')).rejects.toThrow(/não autorizada/);
  });

  it('remapeia nomes minificados pelo contexto quando o build muda os nomes', () => {
    const a = 'const aa=1,bb=2;const cc={x:1,y:2};function f1(e){return e*aa+bb}const dd=[1,2,3];const ee={swordman:{str:1}};function g2(t){return t+cc.x}const ff=0.34;';
    // build novo: nomes trocados, uma declaração nova no meio e um valor rebalanceado
    const b = 'const Q=1,W=2;const E={x:1,y:2};function R(t){return t*Q+W}const NOVA="x";const T=[1,2,3];const Y={swordman:{str:2}};function U(n){return n+E.x}const I=0.4;';
    const A = bundleSignatures(parseBundle(a)), B = bundleSignatures(parseBundle(b));
    const ctx = (n: string) => contextOf(A, n, 3);
    expect(locate(ctx('ee'), B, { minScore: 2 }).name).toBe('Y');
    expect(locate(ctx('dd'), B, { minScore: 2 }).name).toBe('T');
    expect(locate(ctx('ff'), B, { minScore: 2 }).name).toBe('I');
  });

  it('impressão digital: renomear variáveis não muda; mudar coeficiente de fórmula muda', () => {
    const f = (s: string) => functionHashes(s).join();
    expect(f('function a(e){return e.luk*0.34}')).toBe(f('function zz(q){return q.luk*0.34}'));
    expect(f('function a(e){return e.luk*0.34}')).not.toBe(f('function a(e){return e.luk*0.4}'));
  });
});

describe('imagens', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c00000000049454e44ae426082', 'hex');
  it('aceita PNG completo; rejeita HTML de erro e PNG truncado', () => {
    expect(isValidPng(png)).toBe(true);
    expect(isValidPng(Buffer.from('<!DOCTYPE html><html>404</html>'))).toBe(false);
    expect(isValidPng(png.subarray(0, png.length - 12))).toBe(false);
  });
  it('imagem corrompida → C; imagem obrigatória ausente → B; opcional ausente → só aviso', async () => {
    const stage = mk('rf-stage-');
    const jobs = [
      { url: 'https://www.ragnaidle.com.br/item-icons/A.png', rel: 'items/A.png', kind: 'png', required: false, label: 'A' },
      { url: 'https://www.ragnaidle.com.br/item-icons/B.png', rel: 'items/B.png', kind: 'png', required: false, label: 'B' },
      { url: 'https://www.ragnaidle.com.br/item-icons/G.png', rel: 'gems/G.png', kind: 'png', required: true, label: 'G' },
      { url: 'https://www.ragnaidle.com.br/item-icons/C.png', rel: 'items/C.png', kind: 'png', required: false, label: 'C' },
    ];
    const get = async (url: string) => {
      if (url.endsWith('A.png')) return png;
      if (url.endsWith('B.png')) return Buffer.from('<html>erro</html>');
      throw new Error('404');
    };
    const r = await fetchAssets(jobs, stage, { get });
    expect(r.ok).toEqual(['items/A.png']);
    expect(r.corrompidos[0]).toMatch(/items\/B.png/);
    expect(r.obrigatoriosFaltando[0]).toMatch(/gems\/G.png/);
    expect(r.faltando[0]).toMatch(/items\/C.png/);
    expect(fs.existsSync(path.join(stage, 'items', 'B.png'))).toBe(false);
    expect(classify({ validacao: { erros: [] }, cmp: { mudou: true, colecoes: [], regras: [], estrutura: [], desconhecidas: [] }, assets: r }).categoria).toBe('C');
    expect(classify({ validacao: { erros: [] }, cmp: { mudou: true, colecoes: [], regras: [], estrutura: [], desconhecidas: [] }, assets: { ...r, corrompidos: [] } }).categoria).toBe('B');
  });
});

describe('sincronização completa (projeto isolado)', () => {
  const base = { apply: true, offline: false, force: false, report: null, fingerprint: null, assets: false, engine: true, cache: null };

  it('atualização segura aprovada: aplica dados, histórico, version.json e referência; o motor confirma os valores novos', async () => {
    const root = project();
    const cand = candidate((d) => { d.items.equip[firstEquip(d, (it) => it.fx?.atk && it.builderSlots?.length)].fx.atk += 60; });
    const rep = mk('rf-rep-');
    const r = await runSync({ ...base, root, candidate: cand, report: rep });
    expect(r.categoria).toBe('A');
    expect(r.aplicado).toBe(true);
    expect(r.motor.verificados.length).toBe(1);
    const dd = path.join(root, 'public', 'data');
    const v = JSON.parse(fs.readFileSync(path.join(dd, 'version.json'), 'utf8'));
    expect(v.dados.id).not.toBe(JSON.parse(fs.readFileSync(path.join(DATA, 'version.json'), 'utf8')).dados.id);
    expect(v.sincronizacao.atualizadoEm).toBe(r.verificadoEm);
    expect(v.sincronizacao.resumo[0]).toMatch(/equipamentos: 1 rebalanceado/);
    const h = JSON.parse(fs.readFileSync(path.join(dd, 'data-history.json'), 'utf8'));
    expect(h.atualizacoes[0]).toMatchObject({ dados: v.dados.id, modificados: 1, adicionados: 0, removidos: 0, categoria: 'A' });
    expect(h.atualizacoes[0].rebalanceamentos[0].campos[0].campo).toBe('fx.atk');
    expect(fs.readFileSync(path.join(rep, 'relatorio.md'), 'utf8')).toMatch(/categoria A/);
    // Central de Novidades: a nota sai da diferença real, revisada (A) e medida no motor
    const nv = readAll(path.join(dd, 'novidades'));
    expect(nv[0]).toMatchObject({ id: `dados-${v.dados.id}`, tipo: 'dados', dados: v.dados.id, revisao: 'revisada' });
    expect(nv[0].itens[0]).toMatchObject({ tipo: 'alterado', mudanca: 'buff', suporte: 'suportado' });
    expect(nv[0].itens[0].titulo).toMatch(/: ATK \+\d+ → ATK \+\d+$/);
    expect(r.novidade).toMatch(/^novidade dados-/);
    // segunda execução com a mesma base: nada muda (data da última atualização preservada)
    const r2 = await runSync({ ...base, root, candidate: cand });
    expect(r2.categoria).toBe('sem-alteracoes');
    expect(JSON.parse(fs.readFileSync(path.join(dd, 'version.json'), 'utf8')).sincronizacao.atualizadoEm).toBe(r.verificadoEm);
  }, 120_000);

  it('atualização encaminhada para revisão (B): aplicada só na cópia de trabalho do PR, com o motivo', async () => {
    const root = project();
    const cand = candidate((d) => { d.items.equip[firstEquip(d, (it) => it.fx)].fx.bonusNuncaVisto = 3; });
    const r = await runSync({ ...base, root, candidate: cand, engine: false });
    expect(r.categoria).toBe('B');
    expect(r.aplicado).toBe(true);
    // a novidade vai no PR como pendente: nada definitivo sem a revisão
    const nv = readAll(path.join(root, 'public', 'data', 'novidades'));
    expect(nv[0]).toMatchObject({ revisao: 'pendente', itens: [{ suporte: 'em-revisao' }] });
    // a publicação da main mede o suporte das pendentes antes do build
    expect(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8')).toMatch(/revisar-novidades\.ts[\s\S]*npm run build/);
    // o workflow só publica categoria A (verificado no arquivo do workflow)
    const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'sync-ragnaidle-data.yml'), 'utf8');
    expect(wf).toMatch(/needs\.sincronizar\.outputs\.categoria == 'A'/);
  }, 120_000);

  it('falha preserva os dados anteriores (dry-run e --apply)', async () => {
    const root = project();
    const dd = path.join(root, 'public', 'data');
    const before = dataHash(dd);
    const bad = candidate();
    fs.writeFileSync(path.join(bad, 'items.json'), '{');
    const r = await runSync({ ...base, root, candidate: bad });
    expect(r.categoria).toBe('C');
    expect(r.aplicado).toBe(false);
    expect(dataHash(dd)).toBe(before);
    expect(fs.existsSync(path.join(dd, 'data-history.json'))).toBe(false);
  }, 60_000);

  it('duas execuções simultâneas: a segunda não roda', async () => {
    const root = project();
    const lock = path.join(root, '.cache', 'sync', 'lock');
    expect(acquireLock(lock)).toBe(true);
    expect(acquireLock(lock)).toBe(false);
    const r = await runSync({ ...base, root, candidate: candidate() });
    expect(r.categoria).toBe('ocupado');
    fs.rmSync(lock);
    expect((await runSync({ ...base, root, candidate: candidate() })).categoria).toBe('sem-alteracoes');
  }, 60_000);

  it(`histórico limitado às últimas ${20} atualizações`, async () => {
    const root = project();
    for (let i = 0; i < HISTORY_MAX + 2; i++) {
      const cand = candidate((d) => { d.items.equip[firstEquip(d, (it) => it.fx?.atk)].fx.atk += i + 1; });
      await runSync({ ...base, root, candidate: cand, engine: false });
    }
    const h = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'data-history.json'), 'utf8'));
    expect(h.atualizacoes.length).toBe(HISTORY_MAX);
  }, 240_000);
});
