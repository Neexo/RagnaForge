// Gera public/data/version.json: identifica os dados que o RagnaForge está usando.
// O RagnaIdle não publica um número de versão dos dados, então o identificador é a data
// da extração + o nome do bundle do simulador oficial + um hash (SHA-256, 12 caracteres)
// do conteúdo dos arquivos de dados. Roda sozinho no fim de `npm run extract` e pode ser
// chamado à mão: `node scripts/data-version.mjs`.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.RF_DATA_OUT ? path.resolve(process.env.RF_DATA_OUT) : path.join(ROOT, 'public', 'data');
const FILES = ['items', 'skills', 'classes', 'game', 'ascension', 'foods', 'companions', 'targets', 'sprites', 'autocast', 'gems', 'endgame'];

/**
 * `sincronizacao` (opcional): metadados da última sincronização automática com alterações. Sem ele, o bloco que
 * já existe no version.json é mantido (regravar a versão não muda a data da última atualização).
 */
export function writeDataVersion(sincronizacao, dir = DATA) {
  const hash = crypto.createHash('sha256');
  const files = {};
  let meta = {};
  for (const name of FILES) {
    const file = path.join(dir, `${name}.json`);
    const raw = fs.readFileSync(file, 'utf8');
    const json = JSON.parse(raw);
    if (name === 'items' && json._meta) meta = json._meta;
    // o hash ignora o _meta (a data da extração não muda o conteúdo dos dados)
    const { _meta, ...content } = json;
    void _meta;
    hash.update(name).update(JSON.stringify(content));
    files[name] = fs.statSync(file).size;
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')); } catch { prev = null; }
  const sync = sincronizacao ?? prev?.sincronizacao ?? null;
  const out = {
    ragnaforge: pkg.version,
    dados: {
      fonte: meta.fonte ?? null,
      bundle: meta.bundle ?? null,
      extraidoEm: meta.extraidoEm ?? null,
      id: hash.digest('hex').slice(0, 12),
      arquivos: files,
    },
    geradoEm: new Date().toISOString(),
    ...(sync ? { sincronizacao: sync } : {}),
  };
  fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify(out, null, 2));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const v = writeDataVersion();
  console.log(`✓ public/data/version.json · dados ${v.dados.id} · extraídos em ${v.dados.extraidoEm}`);
}
