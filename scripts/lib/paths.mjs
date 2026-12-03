// Caminhos usados pelos extratores. Por padrão: bundles em .cache/official e dados em public/data.
// A sincronização automática (scripts/sync) aponta RF_CACHE e RF_DATA_OUT para uma área temporária:
// a extração nunca escreve direto nos dados oficiais do projeto.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE = process.env.RF_CACHE ? path.resolve(process.env.RF_CACHE) : path.join(ROOT, '.cache', 'official');
export const DATA_OUT = process.env.RF_DATA_OUT ? path.resolve(process.env.RF_DATA_OUT) : path.join(ROOT, 'public', 'data');
/** assets publicados (ícones, retratos): só leitura durante a sincronização */
export const ASSETS = path.join(ROOT, 'public', 'assets');
