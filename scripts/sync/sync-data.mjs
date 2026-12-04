#!/usr/bin/env node
// =============================================================================
// Sincronização dos dados públicos do RagnaIdle (usada pelo GitHub Actions e à mão).
//
//   npm run sync:check                 dry-run: descobre, extrai, compara, valida e classifica; NÃO altera nada
//   npm run sync:apply                 idem e, se houver dados candidatos usáveis (A ou B), aplica em public/data
//   node scripts/sync/sync-data.mjs --offline           usa os bundles já baixados (sem rede)
//   node scripts/sync/sync-data.mjs --candidate <pasta>  usa uma base candidata pronta (testes com fixtures)
//   opções: --force (ignora o atalho "entrada igual à última verificação"), --report <pasta>, --no-assets
//
// Fluxo: trava → descoberta dos bundles → extração numa área temporária (o extrator de sempre, com RF_DATA_OUT)
// → impressão digital do código de cálculo → validação → comparação registro a registro → imagens novas →
// verificação no motor → classificação (sem-alteracoes / A / B / C) → relatório → (só com --apply) aplicação
// integral: dados, imagens, version.json, histórico e referência (data-sync/baseline.json).
// Os testes unitários e o build rodam depois, no workflow (os dados só chegam à main se passarem).
// =============================================================================
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../lib/paths.mjs';
import { discoverBundles } from './discover.mjs';
import { fingerprintFile, compareFingerprints } from './fingerprint.mjs';
import { compareData, readDataDir, summarize, DATA_FILES } from './compare-data.mjs';
import { validateDataDir } from './validate-data.mjs';
import { plannedAssets, fetchAssets, applyAssets } from './assets.mjs';
import { classify, balanceChanges } from './classify.mjs';
import { buildNamesFile, remapNames } from './names.mjs';

export const HISTORY_MAX = 20;
export const FREQUENCIA = 'a cada 6 horas (00h, 06h, 12h e 18h de Brasília; o GitHub Actions pode atrasar)';
const LOCK_STALE_MS = 2 * 3600 * 1000;

export function parseArgs(argv) {
  const a = { apply: false, offline: false, candidate: null, force: false, report: null, assets: true, fingerprint: null, root: ROOT, cache: null, engine: true };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--apply') a.apply = true;
    else if (x === '--dry-run') a.apply = false;
    else if (x === '--offline') a.offline = true;
    else if (x === '--force') a.force = true;
    else if (x === '--no-assets') a.assets = false;
    else if (x === '--no-engine') a.engine = false;
    else if (x === '--candidate') a.candidate = argv[++i];
    else if (x === '--fingerprint') a.fingerprint = argv[++i];
    else if (x === '--report') a.report = argv[++i];
    else if (x === '--root') a.root = path.resolve(argv[++i]);
    else if (x === '--cache') a.cache = path.resolve(argv[++i]);
  }
  return a;
}

/** trava contra duas sincronizações ao mesmo tempo na mesma cópia do projeto */
export function acquireLock(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, inicio: Date.now() }), { flag: 'wx' });
    return true;
  } catch {
    try {
      const l = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Date.now() - l.inicio > LOCK_STALE_MS) { fs.writeFileSync(file, JSON.stringify({ pid: process.pid, inicio: Date.now() })); return true; }
    } catch { /* trava ilegível: considera ocupada */ }
    return false;
  }
}

const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const brt = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const fmtVal = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v).slice(0, 80) : String(v));

/** Relatório em Markdown (GitHub Actions, PR e Issue). */
export function reportMarkdown(r) {
  const L = [];
  const titulo = { 'sem-alteracoes': 'Sem alterações nos dados', A: 'Atualização segura (categoria A)', B: 'Atualização que exige revisão manual (categoria B)', C: 'Falha na sincronização (categoria C)', ocupado: 'Outra sincronização em andamento' }[r.categoria];
  L.push(`## Sincronização dos dados do RagnaIdle: ${titulo}`, '');
  L.push(`- Verificado em: ${brt(r.verificadoEm)} (Brasília)`);
  if (r.bundles) L.push(`- Bundles: ${Object.entries(r.bundles).map(([k, v]) => `${k} \`${v.nome}\``).join(' · ')}`);
  // a seta só aparece com mudança real de conteúdo (o id do arquivo candidato também muda com metadados)
  if (r.dadosAntes) L.push(`- Dados: \`${r.dadosAntes}\`${r.dadosDepois && r.dadosDepois !== r.dadosAntes && r.cmp?.mudou ? ` → \`${r.dadosDepois}\`` : ''}`);
  if (r.nomes) L.push(`- Nomes minificados: ${r.nomes.remapeados} de ${r.nomes.total} remapeados pelo contexto (build novo)`);
  for (const f of r.extracao?.falhas ?? []) L.push(`- Extrator de ${f.parte}: não reconheceu o código novo (${f.erro}); ${f.arquivo} mantido como estava`);
  if (r.novidade) L.push(`- Central de Novidades: ${r.novidade}`);
  if (r.impressao) L.push(`- Código de cálculo: ${r.impressao.iguais ? 'igual à referência' : `mudou (${r.impressao.novas} função(ões) nova(s)/alterada(s), ${r.impressao.removidas} removida(s))`}`);
  if (r.razoes?.length) { L.push('', '### Motivos'); for (const x of r.razoes) L.push(`- ${x}`); }
  if (r.resumo?.length) { L.push('', '### Resumo'); for (const x of r.resumo) L.push(`- ${x}`); }
  if (r.cmp) {
    for (const c of r.cmp.colecoes) {
      if (!c.adicionados.length && !c.modificados.length && !c.removidos.length) continue;
      L.push('', `### ${c.area}`);
      if (c.adicionados.length) L.push(`- Adicionados (${c.adicionados.length}): ${c.adicionados.slice(0, 30).map((x) => `${x.nome}${x.raridade ? ` (${x.raridade})` : ''}`).join(', ')}${c.adicionados.length > 30 ? '…' : ''}`);
      if (c.removidos.length) L.push(`- Removidos (${c.removidos.length}): ${c.removidos.slice(0, 30).map((x) => x.nome).join(', ')}`);
      for (const m of c.modificados.slice(0, 25)) L.push(`- ${m.nome}: ${m.campos.slice(0, 5).map((f) => `\`${f.campo}\` ${fmtVal(f.antes)} → ${fmtVal(f.depois)}`).join('; ')}${m.campos.length > 5 ? ` (+${m.campos.length - 5})` : ''}`);
      if (c.modificados.length > 25) L.push(`- … mais ${c.modificados.length - 25} modificado(s)`);
    }
    if (r.cmp.regras.length) { L.push('', '### Regras do jogo'); for (const g of r.cmp.regras) L.push(`- ${g.arquivo}.${g.chave}: ${g.campos.slice(0, 6).map((f) => `\`${f.campo}\` ${fmtVal(f.antes)} → ${fmtVal(f.depois)}`).join('; ')}`); }
    if (r.cmp.desconhecidas.length) { L.push('', '### Propriedades desconhecidas'); for (const u of r.cmp.desconhecidas.slice(0, 30)) L.push(`- ${u.area} · ${u.nome}: \`${u.campo}\` (${u.motivo})`); }
  }
  if (r.motor) L.push('', '### Verificação no motor', `- ${r.motor.classes} classe(s) calculada(s) com os dados novos; ${r.motor.verificados.length} mudança(s) refletida(s) no cálculo; ${r.motor.naoRefletidos.length} sem efeito; ${r.motor.erros.length} erro(s).`);
  if (r.assets) L.push('', '### Imagens', `- Baixadas: ${r.assets.ok.length} · indisponíveis: ${r.assets.faltando.length} · obrigatórias indisponíveis: ${r.assets.obrigatoriosFaltando.length} · corrompidas: ${r.assets.corrompidos.length}`, ...r.assets.faltando.slice(0, 10).map((x) => `  - ${x}`));
  if (r.validacao?.avisos?.length) { L.push('', '### Avisos da validação'); for (const x of r.validacao.avisos.slice(0, 20)) L.push(`- ${x}`); }
  L.push('', `_Modo: ${r.aplicado ? 'aplicado à cópia de trabalho' : r.modo === 'aplicar' ? 'sincronizar (nada a aplicar; nada foi alterado)' : 'dry-run (nada foi alterado)'}._`);
  return L.join('\n');
}

/**
 * Gera a novidade (Central de Novidades) da atualização aplicada, pelas diferenças reais: dados anteriores × atuais
 * e, quando os dois bundles estão no cache, o diff semântico do código de cálculo. Revisada só na categoria A.
 */
function makeNote({ work, oldDir, dataDir, cacheDir, baseline, gamedataFile, r, categoria, dados, id }) {
  const bin = path.join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs');
  const oldBundle = baseline.bundles?.gamedata?.nome ? path.join(cacheDir, baseline.bundles.gamedata.nome) : null;
  const args = [bin, path.join(ROOT, 'scripts', 'sync', 'patch-notes-cli.ts'), '--', '--old', oldDir, '--new', dataDir, '--dados', dados ?? 'x',
    '--anterior', r.dadosAntes ?? '', '--data', r.verificadoEm, '--bundle', r.bundles?.gamedata?.nome ?? '', '--out', path.join(dataDir, 'novidades'),
    '--origem', categoria === 'A' ? 'sincronização automática' : 'sincronização (aguardando revisão)'];
  if (id) args.push('--id', id);
  if (categoria === 'A') args.push('--revisado');
  if (r.impressao && !r.impressao.iguais) args.push('--codigo-mudou');
  if (oldBundle && gamedataFile && oldBundle !== gamedataFile && fs.existsSync(oldBundle)) args.push('--old-bundle', oldBundle);
  if (gamedataFile && fs.existsSync(gamedataFile)) args.push('--new-bundle', gamedataFile); // descrições oficiais (e o diff de código, com o anterior)
  if (r.motor) { fs.writeFileSync(path.join(work, 'motor-nota.json'), JSON.stringify(r.motor)); args.push('--motor', path.join(work, 'motor-nota.json')); }
  const p = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: 5 * 60 * 1000, maxBuffer: 16 << 20 });
  const last = (t) => (t || '').trim().split(/\r?\n/).filter(Boolean).pop() ?? '';
  return p.status === 0 ? last(p.stdout) : `nota não gerada: ${last(p.stderr)}`;
}

/** Executa a sincronização. Devolve o resultado (também gravado no relatório). Nunca lança: falha vira C. */
export async function runSync(opts) {
  const root = opts.root;
  const dataDir = path.join(root, 'public', 'data');
  const assetsDir = path.join(root, 'public', 'assets');
  const syncDir = path.join(root, 'data-sync');
  const stateDir = path.join(root, '.cache', 'sync');
  const cacheDir = opts.cache ?? path.join(stateDir, 'bundles');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-sync-'));
  const baseline = readJson(path.join(syncDir, 'baseline.json'), {});
  const state = readJson(path.join(stateDir, 'state.json'), {});
  const r = { verificadoEm: new Date().toISOString(), categoria: null, razoes: [], aplicado: false, modo: opts.apply ? 'aplicar' : 'dry-run' };
  const lock = path.join(stateDir, 'lock');
  if (!acquireLock(lock)) return { ...r, categoria: 'ocupado', razoes: ['outra sincronização está em andamento nesta cópia (trava em .cache/sync/lock)'] };
  const finish = (extra) => {
    Object.assign(r, extra);
    if (opts.report) {
      fs.mkdirSync(opts.report, { recursive: true });
      fs.writeFileSync(path.join(opts.report, 'relatorio.md'), reportMarkdown(r));
      const { cmp, nomesNovos, impressaoNova, ...light } = r;
      void nomesNovos; void impressaoNova;
      fs.writeFileSync(path.join(opts.report, 'relatorio.json'), JSON.stringify({ ...light, cmp: cmp ? { totais: cmp.totais, mudou: cmp.mudou } : null }, null, 1));
    }
    // estado local (cache do Actions): atalho da próxima verificação e falhas seguidas
    const ns = { ...state, verificadoEm: r.verificadoEm, ultimaCategoria: r.categoria, falhasSeguidas: r.categoria === 'C' ? (state.falhasSeguidas ?? 0) + 1 : 0 };
    if (r.bundles && (r.categoria === 'sem-alteracoes' || (r.categoria === 'A' && r.aplicado))) ns.entradaVerificada = r.bundles.entry?.nome ?? state.entradaVerificada;
    if (!opts.candidate) { fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify(ns, null, 1)); }
    r.falhasSeguidas = ns.falhasSeguidas;
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(lock, { force: true });
    return r;
  };
  try {
    const oldD = readDataDir(dataDir);
    r.dadosAntes = readJson(path.join(dataDir, 'version.json'))?.dados?.id ?? null;
    let candDir, gamedataFile = null;
    if (opts.candidate) {
      candDir = path.resolve(opts.candidate);
    } else {
      // 1) descoberta (atalho: entrada igual à última verificação sem pendências)
      let disc;
      if (opts.offline) {
        const man = readJson(path.join(cacheDir, 'manifest.json'));
        if (!man) return finish({ categoria: 'C', razoes: [`--offline sem bundles em ${cacheDir}`] });
        disc = { entry: man.entry, gamedata: man.gamedata, game: man.game, bundles: { entry: { nome: man.entry }, gamedata: { nome: man.gamedata }, ...(man.game ? { game: { nome: man.game } } : {}) } };
      } else {
        try {
          disc = await discoverBundles(cacheDir, { quickEntry: opts.force ? null : state.entradaVerificada ?? null, keep: [baseline.bundles?.gamedata?.nome].filter(Boolean), ...(opts.get ? { get: opts.get } : {}) });
        } catch (e) {
          return finish({ categoria: 'C', razoes: [`descoberta dos bundles: ${e.message}`] });
        }
        if (disc.inalterado) return finish({ categoria: 'sem-alteracoes', razoes: ['a página usa o mesmo script de entrada da última verificação'], bundles: { entry: { nome: disc.entry } } });
      }
      r.bundles = disc.bundles;
      gamedataFile = path.join(cacheDir, disc.gamedata);
      // 2) extração numa área temporária, com o extrator de sempre
      candDir = path.join(work, 'data');
      fs.mkdirSync(candDir, { recursive: true });
      // nomes minificados do build novo, pelo contexto do build de referência (data-sync/names.json)
      const ref = readJson(path.join(syncDir, 'names.json'));
      const env = { ...process.env, RF_CACHE: cacheDir, RF_DATA_OUT: candDir, RF_TOLERANT: '1' };
      if (ref && ref.bundle !== disc.gamedata) {
        const rm = remapNames(ref, gamedataFile);
        if (rm.erros.length) return finish({ categoria: 'C', razoes: [`não foi possível localizar todas as tabelas no build novo (${rm.erros.length}): ${rm.erros.slice(0, 6).join('; ')}`] });
        fs.writeFileSync(path.join(work, 'names.json'), JSON.stringify(rm.nomes));
        env.RF_NAMES = path.join(work, 'names.json');
        r.nomes = { remapeados: rm.mudados, total: Object.keys(rm.nomes).length };
        r.nomesNovos = rm.nomes;
      } else if (ref) {
        // mesmo build da referência: os nomes dela (o extrator não usa os padrões antigos)
        fs.writeFileSync(path.join(work, 'names.json'), JSON.stringify(ref.nomes));
        env.RF_NAMES = path.join(work, 'names.json');
        r.nomesNovos = ref.nomes;
      }
      const ex = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'extract-gamedata.mjs'), '--offline'], {
        cwd: ROOT, env, encoding: 'utf8', timeout: 15 * 60 * 1000, maxBuffer: 32 << 20,
      });
      if (ex.status !== 0) return finish({ categoria: 'C', razoes: [`extração falhou: ${(ex.stderr || ex.stdout || '').trim().split('\n').slice(-3).join(' | ')}`] });
    }
    r.extracao = readJson(path.join(candDir, 'extract-report.json'), { falhas: [] });
    // 3) impressão digital do código de cálculo
    if (opts.fingerprint || gamedataFile) {
      const fp = opts.fingerprint ? readJson(opts.fingerprint) : fingerprintFile(gamedataFile);
      r.impressaoNova = fp;
      if (baseline.impressao?.hashes) r.impressao = compareFingerprints(baseline.impressao, fp);
    }
    // 4) validação e comparação
    const validacao = validateDataDir(candDir, { prev: oldD, assetsDir });
    r.validacao = validacao;
    if (validacao.erros.length) { const c = classify({ validacao }); return finish({ ...c }); }
    const newD = readDataDir(candDir);
    const cmp = compareData(oldD, newD);
    r.cmp = cmp;
    r.resumo = summarize(cmp);
    r.dadosDepois = readJson(path.join(candDir, 'version.json'))?.dados?.id ?? null;
    if (!cmp.mudou && (!r.impressao || r.impressao.iguais) && !r.extracao.falhas?.length) return finish({ categoria: 'sem-alteracoes', razoes: [] });
    // 5) imagens novas
    let assets = null;
    const stage = path.join(work, 'assets');
    if (cmp.mudou && opts.assets && !opts.offline) {
      const plan = plannedAssets(newD, assetsDir);
      const { portrait } = await import('../endgame-content.mjs');
      assets = await fetchAssets(plan.jobs, stage, { portraitFn: portrait, ...(opts.get ? { get: opts.get } : {}) });
      assets.corrompidos.push(...plan.invalid);
      r.assets = assets;
    }
    // 6) verificação no motor (o mesmo código do app, com os dados antigos e os novos)
    let motor = null;
    if (cmp.mudou && opts.engine) {
      fs.writeFileSync(path.join(work, 'diff.json'), JSON.stringify(cmp));
      const out = path.join(work, 'motor.json');
      const bin = path.join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs');
      const ec = spawnSync(process.execPath, [bin, path.join(ROOT, 'scripts', 'sync', 'engine-check-cli.ts'), '--', dataDir, candDir, path.join(work, 'diff.json'), out], { cwd: ROOT, encoding: 'utf8', timeout: 10 * 60 * 1000, maxBuffer: 32 << 20 });
      motor = readJson(out) ?? { erros: [`verificação no motor não terminou: ${(ec.stderr || ec.stdout || '').trim().split('\n').slice(-3).join(' | ')}`], naoRefletidos: [], verificados: [], classes: 0 };
      r.motor = motor;
    }
    const c = classify({ validacao, cmp, impressao: r.impressao, motor, assets, extracao: r.extracao });
    Object.assign(r, c);
    // 7) aplicação integral (A ou B com dados candidatos usáveis)
    if (opts.apply && (c.categoria === 'A' || c.categoria === 'B')) {
      if (cmp.mudou) {
        const now = r.verificadoEm;
        const hist = readJson(path.join(dataDir, 'data-history.json'), { atualizacoes: [] });
        // dados anteriores guardados para as notas de atualização (comparação com os novos)
        const oldSnap = path.join(work, 'old-data');
        fs.mkdirSync(oldSnap, { recursive: true });
        for (const f of DATA_FILES) fs.copyFileSync(path.join(dataDir, `${f}.json`), path.join(oldSnap, `${f}.json`));
        // integral: tudo é copiado para nomes temporários primeiro e só então trocado (uma falha no meio da
        // cópia não deixa uma mistura de versões; os temporários são apagados)
        const tmpNames = DATA_FILES.map((f) => [path.join(candDir, `${f}.json`), path.join(dataDir, `.${f}.json.sync-tmp`), path.join(dataDir, `${f}.json`)]);
        try {
          for (const [src, tmp] of tmpNames) fs.copyFileSync(src, tmp);
          for (const [, tmp, dst] of tmpNames) fs.renameSync(tmp, dst);
        } finally {
          for (const [, tmp] of tmpNames) fs.rmSync(tmp, { force: true });
        }
        if (assets) applyAssets(stage, assetsDir);
        const ids = {};
        for (const col of cmp.colecoes) {
          const l = [...col.adicionados, ...col.modificados.filter((m) => !m.texto), ...col.removidos].map((x) => x.id);
          if (l.length) ids[col.area] = [...(ids[col.area] ?? []), ...l].slice(0, 100);
        }
        const entry = {
          data: now, dados: r.dadosDepois, dadosAnteriores: r.dadosAntes, bundle: r.bundles?.gamedata?.nome ?? null, categoria: c.categoria,
          adicionados: cmp.totais.adicionados, modificados: cmp.totais.modificados, removidos: cmp.totais.removidos,
          categorias: [...new Set(cmp.colecoes.filter((x) => x.adicionados.length || x.modificados.length || x.removidos.length).map((x) => x.area))],
          resumo: r.resumo, rebalanceamentos: balanceChanges(cmp), ids,
        };
        const { writeDataVersion } = await import('../data-version.mjs');
        const v = writeDataVersion({ atualizadoEm: now, origem: c.categoria === 'A' ? 'sincronização automática (GitHub Actions)' : 'sincronização com revisão manual', frequencia: FREQUENCIA, resumo: r.resumo }, dataDir);
        r.dadosDepois = v.dados.id;
        entry.dados = v.dados.id;
        hist.atualizacoes = [entry, ...(hist.atualizacoes ?? [])].slice(0, HISTORY_MAX);
        fs.writeFileSync(path.join(dataDir, 'data-history.json'), JSON.stringify(hist, null, 1));
        r.novidade = makeNote({ work, oldDir: oldSnap, dataDir, cacheDir, baseline, gamedataFile, r, categoria: c.categoria, dados: v.dados.id, id: null });
      } else if (r.impressao && !r.impressao.iguais) {
        // só o código de cálculo mudou: a nota (em revisão) acompanha o PR
        r.novidade = makeNote({ work, oldDir: dataDir, dataDir, cacheDir, baseline, gamedataFile, r, categoria: c.categoria, dados: r.dadosAntes, id: `codigo-${r.impressaoNova?.hash ?? 'x'}` });
      }
      fs.mkdirSync(syncDir, { recursive: true });
      // referência de nomes para o próximo build (só quando houve extração de um bundle real)
      if (gamedataFile && r.nomesNovos) fs.writeFileSync(path.join(syncDir, 'names.json'), JSON.stringify(buildNamesFile(gamedataFile, r.nomesNovos)));
      fs.writeFileSync(path.join(syncDir, 'baseline.json'), JSON.stringify({
        atualizadoEm: r.verificadoEm, dados: r.dadosDepois ?? r.dadosAntes, bundles: r.bundles ?? baseline.bundles ?? null,
        impressao: r.impressaoNova ?? baseline.impressao ?? null,
      }, null, 1));
      r.aplicado = true;
    }
    return finish({});
  } catch (e) {
    return finish({ categoria: 'C', razoes: [`erro inesperado: ${e.message}`] });
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const res = await runSync(opts);
  const md = reportMarkdown(res);
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  if (process.env.GITHUB_OUTPUT) {
    const one = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').slice(0, 900);
    fs.appendFileSync(process.env.GITHUB_OUTPUT, [
      `categoria=${res.categoria}`, `aplicado=${res.aplicado}`, `dados=${res.dadosDepois ?? res.dadosAntes ?? ''}`,
      `resumo=${one((res.resumo ?? []).join('; ') || res.razoes.join('; '))}`,
      `chave=${res.dadosDepois && res.dadosDepois !== res.dadosAntes ? res.dadosDepois : 'codigo-' + (res.impressaoNova?.hash ?? res.dadosAntes ?? 'x')}`, `falhas_seguidas=${res.falhasSeguidas ?? 0}`,
    ].join('\n') + '\n');
  }
  process.exit(res.categoria === 'C' ? 2 : 0);
}
