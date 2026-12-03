// CLI da verificação no motor (chamado por sync-data.mjs):
//   npx vite-node scripts/sync/engine-check-cli.ts -- <pasta antiga> <pasta candidata> <diff.json> <saída.json>
import fs from 'node:fs';
import { checkEngine } from './engine-check';

const [oldDir, newDir, diffFile, outFile] = process.argv.slice(2).filter((x) => x !== '--');
if (!outFile) throw new Error('uso: engine-check-cli.ts <pasta antiga> <pasta candidata> <diff.json> <saída.json>');
const res = checkEngine(oldDir, newDir, JSON.parse(fs.readFileSync(diffFile, 'utf8')));
fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
console.log(`motor: ${res.classes} classes calculadas · ${res.verificados.length} mudança(s) refletida(s) · ${res.naoRefletidos.length} sem efeito · ${res.erros.length} erro(s)`);
