// Mapa de nomes minificados por build (data-sync/names.json): nomes + contexto de cada tabela no build de
// referência. A sincronização usa o contexto para achar os nomes no build novo (remapNames) e, quando a
// atualização é aceita, grava o mapa novo como referência (buildNamesFile) para o próximo build.
import fs from 'node:fs';
import path from 'node:path';
import { parseBundle } from '../lib/static-eval.mjs';
import { bundleSignatures, contextOf, locate } from '../lib/remap.mjs';
import { flatNames } from '../lib/official-names.mjs';

/** contextos das tabelas `nomes` no bundle `file` */
export function buildNamesFile(file, nomes = flatNames()) {
  const bs = bundleSignatures(parseBundle(fs.readFileSync(file, 'utf8')));
  const contexto = {};
  const faltando = [];
  for (const [k, n] of Object.entries(nomes)) {
    const c = contextOf(bs, n);
    if (c) contexto[k] = c; else faltando.push(`${k} (${n})`);
  }
  if (faltando.length) throw new Error(`nomes inexistentes no bundle ${path.basename(file)}: ${faltando.join(', ')}`);
  return { bundle: path.basename(file), nomes, contexto };
}

/**
 * Remapeia os nomes do arquivo de referência `ref` para o bundle `file`. Devolve { nomes, mudados, erros }.
 * Com erro, a extração não deve continuar (nome incerto pode ler a tabela errada).
 */
export function remapNames(ref, file) {
  const bs = bundleSignatures(parseBundle(fs.readFileSync(file, 'utf8')));
  const nomes = {}, erros = [];
  let mudados = 0;
  const usados = new Map();
  for (const [k, ctx] of Object.entries(ref.contexto)) {
    const r = locate(ctx, bs);
    if (r.erro) { erros.push(`${k}: ${r.erro}`); continue; }
    nomes[k] = r.name;
    if (r.name !== ref.nomes[k]) mudados++;
    if (usados.has(r.name) && ref.nomes[usados.get(r.name)] !== ref.nomes[k]) erros.push(`${k} e ${usados.get(r.name)} apontam para a mesma tabela ${r.name}`);
    usados.set(r.name, k);
  }
  return { nomes, mudados, erros };
}
