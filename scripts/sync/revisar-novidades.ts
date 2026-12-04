// Revisão das novidades pendentes (atualização de categoria B aprovada = merge na main): mede de novo o suporte de
// cada item "em revisão" no motor que está sendo publicado. Roda na publicação do GitHub Pages, antes do build, e
// pode ser rodado à mão:  npx vite-node scripts/sync/revisar-novidades.ts [-- --dir public/data/novidades]
// Só a main é publicada e uma atualização B só chega à main pelo merge do PR de revisão: o que está pendente aqui
// já foi aprovado. O arquivo publicado leva o resultado; nada do histórico é apagado.
import fs from 'node:fs';
import path from 'node:path';
import { revisarHistorico } from './patch-notes';

const argv = process.argv.slice(2).filter((x) => x !== '--');
const i = argv.indexOf('--dir');
const ROOT = path.resolve(__dirname, '..', '..');
const dir = i >= 0 ? argv[i + 1] : path.join(ROOT, 'public', 'data', 'novidades');
const engineSrc = fs.readdirSync(path.join(ROOT, 'src', 'engine')).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(ROOT, 'src', 'engine', f), 'utf8')).join('\n');
const ids = revisarHistorico(dir, engineSrc);
console.log(ids.length ? `novidades revisadas: ${ids.join(', ')}` : 'nenhuma novidade pendente de revisão');
