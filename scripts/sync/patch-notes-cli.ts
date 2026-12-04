// Gera a novidade de uma atualização de dados e grava no histórico (public/data/novidades/: índice + meses).
//   npx vite-node scripts/sync/patch-notes-cli.ts -- --old <pasta> --new <pasta> --dados <id> [--anterior <id>]
//     [--data <ISO>] [--bundle <nome>] [--old-bundle <gamedata antigo.js> --new-bundle <gamedata novo.js>]
//     [--code <code-diff.json>] [--codigo-mudou] [--motor <motor.json>] [--revisado] [--origem <texto>] [--out <pasta do histórico>] [--id <id>]
import fs from 'node:fs';
import path from 'node:path';
import { addNovidade, buildDataNote } from './patch-notes';
// @ts-expect-error módulo .mjs sem tipos
import { codeDiff } from './code-diff.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { descricoesDoBundle } from './descricoes.mjs';

const argv = process.argv.slice(2).filter((x) => x !== '--');
const opt = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const flag = (k: string) => argv.includes(`--${k}`);
const ROOT = path.resolve(__dirname, '..', '..');
const oldDir = opt('old'), newDir = opt('new') ?? path.join(ROOT, 'public', 'data');
if (!oldDir || !opt('dados')) throw new Error('uso: --old <pasta> --new <pasta> --dados <id> (ver o cabeçalho)');
let code = null;
if (opt('code')) code = JSON.parse(fs.readFileSync(opt('code')!, 'utf8'));
else if (opt('old-bundle') && opt('new-bundle') && fs.existsSync(opt('old-bundle')!) && fs.existsSync(opt('new-bundle')!))
  code = codeDiff(fs.readFileSync(opt('old-bundle')!, 'utf8'), fs.readFileSync(opt('new-bundle')!, 'utf8'));
const engineSrc = fs.readdirSync(path.join(ROOT, 'src', 'engine')).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(ROOT, 'src', 'engine', f), 'utf8')).join('\n');
const n = buildDataNote({
  oldDir, newDir, dados: opt('dados')!, dadosAnteriores: opt('anterior') ?? null, data: opt('data') ?? new Date().toISOString(), bundle: opt('bundle') ?? null,
  code, codigoMudou: flag('codigo-mudou'), motor: opt('motor') ? JSON.parse(fs.readFileSync(opt('motor')!, 'utf8')) : null,
  revisado: flag('revisado'), engineSrc, origem: opt('origem') ?? 'sincronização automática',
  // texto oficial do jogo (efeitos e obtenção) lido do bundle de dados novo, quando disponível
  descricoes: opt('new-bundle') && fs.existsSync(opt('new-bundle')!) ? descricoesDoBundle(fs.readFileSync(opt('new-bundle')!, 'utf8')) : null,
  assetsDir: opt('assets') ?? path.join(ROOT, 'public', 'assets'),
});
const out = opt('out') ?? path.join(newDir, 'novidades');
if (!n) {
  // nada a anunciar (só metadados, recompilação sem mudança semântica): nenhuma novidade é criada
  console.log('sem novidade: nenhuma mudança de conteúdo ou de mecânica a anunciar');
} else {
  if (opt('id')) n.id = opt('id')!;
  const r = addNovidade(out, n);
  console.log(r.gravada ? `novidade ${n.id}: ${n.titulo} · ${n.resumo} (${n.itens.length} item(ns)) → ${out}` : `sem novidade: mesmo conteúdo de ${r.duplicadaDe} (não duplicada)`);
}
