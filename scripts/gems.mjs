// Sistema de gemas do RagnaIdle → public/data/gems.json (+ ícones em public/assets/gems/).
//
// Fontes (lidas como texto/AST; o JavaScript oficial nunca é executado):
//  - gamedata-*.js: tabela de status das gemas (s, nome, un, grupo, tipos, motor, faixa, passo,
//    unico), casas por raridade da peça e limite de rolagens (configuração padrão do cliente),
//    teto extra das gemas (cdr/pierce/reflect/crit), teto da soma por status e por família, mapa
//    posição→tipo e os nomes das 36 gemas (9 posições × 4 raridades).
//  - Game-*.js (tela de gemas do jogo): linhas por raridade da gema ("Guia das gemas").
// Cada tabela é localizada pela FORMA do código (não pelo nome minificado), então continua
// funcionando quando o site publica um build novo; se a forma mudar, o script avisa.
// Não existe no código do cliente: as probabilidades de sorteio (o servidor sorteia).
import fs from 'node:fs';
import path from 'node:path';
import { parseBundle, createEvaluator } from './lib/static-eval.mjs';

/** acha `NOME=<literal que começa com prefixo>` no texto e devolve o NOME */
function declNameBefore(src, re, what) {
  const m = src.match(re);
  if (!m) throw new Error(`gemas: não achei ${what} no bundle (o código mudou?)`);
  return m[1];
}

export function extractGems({ gamedataFile, gameChunkFile }) {
  const src = fs.readFileSync(gamedataFile, 'utf8');
  const bundle = parseBundle(src);
  const ev = createEvaluator(bundle, { identityCalls: [] });
  const val = (name) => ev.evalName(name);

  // tabela de status: [{s:"str",nome:"STR",...,motor:"str",faixa:{...}}, ...]
  const linesName = declNameBefore(src, /([\w$]+)=\[\{s:"str",nome:"STR",un:"",grupo:"atributo"/, 'a tabela de status das gemas');
  const status = val(linesName);
  if (!Array.isArray(status) || !status.every((x) => x.s && 'motor' in x && x.faixa)) throw new Error('gemas: tabela de status com forma inesperada');

  // configuração padrão: {engastes:{epic,legendary,mythic},limite:{...}}
  const cfgName = declNameBefore(src, /([\w$]+)=\{engastes:\{/, 'a configuração de engastes');
  const cfg = val(cfgName);

  // teto extra (f1): const X={cdr:3,pierce:3,reflect:5,crit:5};function ...(e,a){...__GEMA_TETO_EXTRA__
  const tetoName = declNameBefore(src, /([\w$]+)=\{cdr:[\d.]+,pierce:[\d.]+,reflect:[\d.]+,crit:[\d.]+\};function [\w$]+\(e,a\)\{const t=\{\};for/, 'o teto extra das gemas');
  const tetoExtra = val(tetoName);

  // soma por status (y1): t=typeof a=="number"&&Number.isFinite(a)?a:NOME  (dentro da função de __GEMA_SOMA_LINHAS__)
  // Desde o build gamedata-Cy6pI_GL.js (03/12/2026) o jogo NÃO tem mais esse teto: a função que transforma as
  // linhas em bônus deixou de receber o fator (um parâmetro só) e as linhas valem o valor inteiro. A ausência só
  // é aceita com essa prova no código; qualquer outra forma é erro (a mecânica pode ter mudado de outro jeito).
  let somaLinhas = null, familiasLinhas = {}, membros = {};
  if (src.includes('__GEMA_SOMA_LINHAS__')) {
    const ySrc = src.slice(src.indexOf('__GEMA_SOMA_LINHAS__') - 200, src.indexOf('__GEMA_SOMA_LINHAS__') + 2500);
    const somaName = declNameBefore(ySrc, /Number\.isFinite\(a\)\?a:([\w$]+);/, 'o fator de soma por status');
    somaLinhas = val(somaName);
    const famName = declNameBefore(ySrc, /__GEMA_SOMA_FAMILIA__\?\?([\w$]+);/, 'o teto por família');
    familiasLinhas = val(famName);
    const membrosName = declNameBefore(ySrc, /const y=([\w$]+)\[u\]\?\?\[\];/, 'os membros das famílias');
    membros = val(membrosName);
  } else {
    const lineFn = /function [\w$]+\(e\)\{var ([\w$]+);if\(!\(\(\1=e==null\?void 0:e\.l\)!=null&&\1\.length\)\)return null;const ([\w$]+)=\{\};for\(const ([\w$]+) of e\.l\)\{const ([\w$]+)=([\w$]+)\[\3\.s\];if\(!\(\4!=null&&\4\.motor\)\|\|!Number\.isFinite\(\3\.v\)\)continue;/;
    const oldFn = /function [\w$]+\(e,a=null\)\{var [\w$]+;if\(!\(\(([\w$]+)=e==null\?void 0:e\.l\)!=null&&\1\.length\)\)return null;/;
    if (!lineFn.test(src) || oldFn.test(src) || src.includes('__GEMA_SOMA_FAMILIA__'))
      throw new Error('gemas: não achei o fator de soma por status no bundle nem a forma nova sem teto (o código mudou?)');
  }

  // posição do item → tipo de gema: {Right_Hand:"arma",...}
  const locName = declNameBefore(src, /([\w$]+)=\{Right_Hand:"arma",Both_Hand:"arma"/, 'o mapa posição→tipo');
  const locParaTipo = val(locName);
  // nomes dos tipos e das raridades das gemas-item: [["arma","de Arma"],...] e [["rare","Rara"],...]
  const tiposName = declNameBefore(src, /([\w$]+)=\[\["arma","de Arma"\]/, 'os nomes das posições');
  const rarName = declNameBefore(src, /([\w$]+)=\[\["rare","Rara"\]/, 'os nomes das raridades');
  const tiposNomes = val(tiposName);
  const rarNomes = val(rarName);
  const tipoRotuloName = declNameBefore(src, /([\w$]+)=\{arma:"Arma",escudo:"Escudo/, 'os rótulos das posições');
  const tipoRotulo = val(tipoRotuloName);
  const corName = declNameBefore(src, /([\w$]+)=\{rare:"#[0-9a-f]{6}",epic:"#/, 'as cores das raridades');
  const cores = val(corName);

  // linhas por raridade (Guia das gemas, tela do jogo): {linhas:NOME[s],rolagens:...}
  let linhas = null, linhasFonte = null;
  if (gameChunkFile && fs.existsSync(gameChunkFile)) {
    const g = fs.readFileSync(gameChunkFile, 'utf8');
    const name = declNameBefore(g, /\{linhas:([\w$]+)\[s\],rolagens:/, 'as linhas por raridade');
    const m = g.match(new RegExp(`[,;\\s]${name.replace('$', '\\$')}=(\\{[a-z]+:\\d+(?:,[a-z]+:\\d+)*\\})`));
    if (!m) throw new Error('gemas: literal das linhas por raridade não encontrado');
    linhas = JSON.parse(m[1].replace(/([a-z]+):/g, '"$1":'));
    linhasFonte = path.basename(gameChunkFile);
  }

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const rarNome = Object.fromEntries(rarNomes);
  const raridades = rarNomes.map(([id]) => ({
    id, nome: rarNome[id], cor: cores[id] ?? null,
    linhas: linhas?.[id] ?? null,
    rolagens: cfg.limite?.[id] ?? null,
    // o Guia das gemas e os filtros do jogo listam só Épica, Lendária e Mítica; "rare" existe na tabela
    // de faixas, mas nenhuma fonte de obtenção (MVP, Pesadelo/Abismo, Caixas) dá gema Rara
    obtida: !!linhas?.[id],
  }));
  const itens = {};
  for (const [t, nomeT] of tiposNomes) for (const [r, nomeR] of rarNomes) {
    const aegis = `Gema_${cap(t)}_${cap(r)}`;
    itens[aegis] = { nome: `Gema ${nomeT} ${nomeR}`, tipo: t, raridade: r, icone: `gems/${aegis}.png` };
  }
  return {
    fonte: { gamedata: path.basename(gamedataFile), jogo: linhasFonte },
    tipos: tiposNomes.map(([id, de]) => ({ id, nome: tipoRotulo[id] ?? id, de })),
    locParaTipo,
    raridades,
    /** casas de gema por raridade da PEÇA (configuração padrão do cliente; o servidor pode mudar) */
    casasPorRaridadeDaPeca: cfg.engastes,
    status: status.map((x) => ({ ...x, passo: x.passo ?? 1, unico: !!x.unico })),
    /** soma do mesmo status em todas as gemas do herói rende no máximo somaLinhas × máximo da linha Mítica (null = sem teto, como no jogo desde 03/12/2026) */
    somaLinhas,
    familias: Object.entries(familiasLinhas).map(([id, l]) => ({ id, membros: membros[id] ?? [], linhas: l })),
    /** teto extra das gemas, em pontos percentuais (só a parte que vem das gemas passa do teto normal) */
    tetoExtra,
    itens,
    probabilidades: null,
  };
}

export function writeGems({ gamedataFile, gameChunkFile, outDir, meta }) {
  const data = extractGems({ gamedataFile, gameChunkFile });
  fs.writeFileSync(path.join(outDir, 'gems.json'), JSON.stringify({ _meta: meta, ...data }));
  return data;
}

/** Ícones originais das gemas (/item-icons/Gema_<Tipo>_<Raridade>.png no domínio principal). */
export async function downloadGemIcons({ origin, data, destDir, download }) {
  fs.mkdirSync(destDir, { recursive: true });
  let ok = 0;
  const falhas = [];
  for (const aegis of Object.keys(data.itens)) {
    const dest = path.join(destDir, `${aegis}.png`);
    if (fs.existsSync(dest)) { ok++; continue; }
    try { await download(`${origin}/item-icons/${aegis}.png`, dest); ok++; } catch (e) { falhas.push(`${aegis}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 300));
  }
  return { ok, falhas };
}

// uso direto: node scripts/gems.mjs  (lê os bundles em .cache/official)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const cache = path.join(root, '.cache', 'official');
  const man = JSON.parse(fs.readFileSync(path.join(cache, 'manifest.json'), 'utf8'));
  const game = man.game ?? fs.readdirSync(cache).find((f) => /^Game-[\w-]+\.js$/.test(f));
  const items = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'items.json'), 'utf8'));
  const d = writeGems({ gamedataFile: path.join(cache, man.gamedata), gameChunkFile: game ? path.join(cache, game) : null, outDir: path.join(root, 'public', 'data'), meta: items._meta });
  console.log(`gems.json: ${d.status.length} status, ${Object.keys(d.itens).length} gemas, raridades ${d.raridades.map((r) => `${r.id}(${r.linhas ?? '—'} linhas)`).join(' ')}`);
}
