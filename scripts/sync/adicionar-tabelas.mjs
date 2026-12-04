// Acrescenta tabelas novas ao mapa de nomes de referência (data-sync/names.json), a partir dos nomes no build atual,
// e mostra os nomes no build antigo (gamedata-31piAdbb.js, padrão do extrator sem RF_NAMES). Sem executar o jogo.
//   node scripts/sync/adicionar-tabelas.mjs <gamedata atual.js> chave=nome [chave=nome ...]
import fs from 'node:fs';
import path from 'node:path';
import { buildNamesFile, remapNames } from './names.mjs';

const [file, ...pares] = process.argv.slice(2);
if (!file || !pares.length) throw new Error('uso: adicionar-tabelas.mjs <gamedata.js> chave=nome ...');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..', '..');
const refFile = path.join(ROOT, 'data-sync', 'names.json');
const ref = JSON.parse(fs.readFileSync(refFile, 'utf8'));
// 1) nomes de todas as tabelas conhecidas no build atual (pelo contexto da referência)
const rm = ref.bundle === path.basename(file) ? { nomes: ref.nomes, erros: [] } : remapNames(ref, file);
if (rm.erros.length) throw new Error(`remapeamento falhou: ${rm.erros.join('; ')}`);
// 2) as tabelas novas, com os nomes no build atual
const nomes = { ...rm.nomes };
for (const p of pares) { const [k, n] = p.split('='); nomes[k] = n; }
// 3) contexto de todas no build atual = nova referência
const novo = buildNamesFile(file, nomes);
fs.writeFileSync(refFile, JSON.stringify(novo));
console.log(`referência: ${novo.bundle} · ${Object.keys(novo.nomes).length} tabelas`);
// 4) nomes das tabelas novas no build antigo (padrão do extrator)
const antigo = path.join(ROOT, '.cache', 'official', 'gamedata-31piAdbb.js');
if (fs.existsSync(antigo)) {
  const r2 = remapNames({ ...novo, contexto: Object.fromEntries(pares.map((p) => p.split('=')[0]).map((k) => [k, novo.contexto[k]])) }, antigo);
  console.log('no build antigo:', JSON.stringify(r2.nomes), r2.erros.length ? `erros: ${r2.erros.join('; ')}` : '');
}
