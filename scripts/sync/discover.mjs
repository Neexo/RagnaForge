// Descoberta dos bundles atuais do simulador oficial, sem depender de nomes fixos.
//
// 1) Lê a página pública /wiki/builder e lista os scripts que ela carrega (/assets/*.js).
// 2) Em cada script de entrada, procura a referência ao chunk de dados (`gamedata-<hash>.js`) e ao chunk da
//    tela do jogo (`Game-<hash>.js`, regras das gemas e da Torre). O nome tem o hash do conteúdo (Vite): nome
//    igual = conteúdo igual, então só baixa o que mudou; o SHA-256 de cada arquivo baixado vai para o estado.
// 3) Se a página não tiver nenhuma referência reconhecível, é mudança de estrutura (falha, não chuta nomes).
// Nada é executado: os arquivos são lidos como texto.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { safeGet } from '../lib/net.mjs';

export const ORIGIN = 'https://www.ragnaidle.com.br';
export const BUILDER_URL = `${ORIGIN}/wiki/builder`;
const NAME = /^[\w-]{1,80}\.js$/;

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** scripts de entrada da página (ordem da página) */
export function entryScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*\bsrc="\/assets\/([\w-]+\.js)"/g)) if (NAME.test(m[1]) && !out.includes(m[1])) out.push(m[1]);
  for (const m of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="\/assets\/([\w-]+\.js)"/g)) if (NAME.test(m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
}
export const findChunk = (src, prefix) => src.match(new RegExp(`\\b${prefix}-[\\w-]+\\.js\\b`))?.[0] ?? null;

/**
 * Descobre e baixa (para `cacheDir`) os bundles atuais. `known` = { nome → sha256 } já presentes e válidos no
 * cache. Devolve { entry, gamedata, game, baixados, bundles: { papel: { nome, sha256 } } }.
 */
export async function discoverBundles(cacheDir, { get = safeGet, quickEntry = null, keep = [] } = {}) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const html = (await get(BUILDER_URL, { maxBytes: 2 << 20, timeoutMs: 30_000 })).toString('utf8');
  if (!/<html/i.test(html)) throw new Error('a página do simulador oficial não veio em HTML');
  const entries = entryScripts(html);
  if (!entries.length) throw new Error('estrutura da página mudou: nenhum script /assets/*.js encontrado em /wiki/builder');
  // atalho: entrada igual à última verificação → nada mudou (o nome tem o hash do conteúdo)
  if (quickEntry && entries.includes(quickEntry)) return { inalterado: true, entry: quickEntry };
  const baixados = [];
  const have = (name) => fs.existsSync(path.join(cacheDir, name));
  const fetchTo = async (name, maxBytes) => {
    if (!NAME.test(name)) throw new Error(`nome de bundle inválido: ${name}`);
    const file = path.join(cacheDir, name);
    if (!have(name)) {
      const buf = await get(`${ORIGIN}/assets/${name}`, { maxBytes, timeoutMs: 120_000 });
      if (buf.length < 1000) throw new Error(`${name} incompleto (${buf.length} bytes)`);
      fs.writeFileSync(file, buf);
      baixados.push(name);
    }
    return fs.readFileSync(file);
  };
  let entry = null, gamedata = null, game = null, entrySrc = null;
  // scripts de entrada (sem os chunks de dados, que são grandes e não têm referências)
  for (const e of entries.filter((x) => !/^(gamedata|Game)-/.test(x))) {
    const src = (await fetchTo(e, 16 << 20)).toString('utf8');
    const gd = findChunk(src, 'gamedata');
    if (gd) { entry = e; gamedata = gd; entrySrc = src; break; }
  }
  const pre = entries.find((x) => /^gamedata-/.test(x));
  if (entry && pre && pre !== gamedata) throw new Error(`a página pré-carrega ${pre}, mas a entrada ${entry} referencia ${gamedata}`);
  if (!entry) throw new Error(`estrutura dos bundles mudou: nenhum script de entrada (${entries.join(', ')}) referencia um chunk gamedata-*.js`);
  game = findChunk(entrySrc, 'Game');
  const gdBuf = await fetchTo(gamedata, 96 << 20);
  const gmBuf = game ? await fetchTo(game, 32 << 20) : null;
  fs.writeFileSync(path.join(cacheDir, 'builder.html'), html);
  const bundles = {
    entry: { nome: entry, sha256: sha256(Buffer.from(entrySrc)) },
    gamedata: { nome: gamedata, sha256: sha256(gdBuf) },
    ...(game ? { game: { nome: game, sha256: sha256(gmBuf) } } : {}),
  };
  // manifesto no formato do extrator (npm run extract -- --offline)
  fs.writeFileSync(path.join(cacheDir, 'manifest.json'), JSON.stringify({ gamedata, entry, game, downloadedAt: new Date().toISOString() }, null, 2));
  // o extrador de autoconjurações lê todos os jogo-*.js do cache: só o atual fica
  // o bundle de referência anterior (keep) fica no cache: as notas de atualização comparam o código dos dois
  for (const f of fs.readdirSync(cacheDir)) if (/\.js$/.test(f) && ![entry, gamedata, game, ...keep].includes(f)) fs.rmSync(path.join(cacheDir, f), { force: true });
  return { inalterado: false, entry, gamedata, game, baixados, bundles };
}
