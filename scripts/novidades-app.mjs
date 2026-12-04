// Novidades do APLICATIVO geradas do CHANGELOG.md (nada é escrito à mão no histórico):
//   node scripts/novidades-app.mjs                 todas as versões do changelog que têm tag no git
//   node scripts/novidades-app.mjs --versao 1.3.0-beta.1 --data <ISO>   inclui uma versão ainda sem tag
// Cada "## vX — Nome" vira uma novidade; cada "### Seção" vira um item com os tópicos daquela seção. A data é a do
// commit da tag (git); sem tag e sem --data, a versão fica de fora. Grava no histórico completo (public/data/novidades/:
// índice + um arquivo por mês), junto com as novidades de dados.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAll, writeAll } from './sync/novidades-store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** seções do changelog: [{ versao, nome, secoes: [{ titulo, topicos }] }] */
export function parseChangelog(md) {
  const out = [];
  let cur = null, sec = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const v = line.match(/^## v(\S+)(?:\s+[—-]\s+(.+))?$/);
    if (v) { cur = { versao: v[1], nome: v[2] ?? '', secoes: [] }; out.push(cur); sec = null; continue; }
    if (!cur) continue;
    const s = line.match(/^### (.+)$/);
    if (s) { sec = { titulo: s[1], topicos: [] }; cur.secoes.push(sec); continue; }
    const t = line.match(/^- (.+)$/);
    if (t) {
      if (!sec) { sec = { titulo: 'Resumo', topicos: [] }; cur.secoes.push(sec); }
      sec.topicos.push(t[1].replace(/\*\*/g, ''));
      continue;
    }
    // parágrafo solto logo abaixo do título da versão (versões antigas): vira o resumo
    if (line.trim() && !line.startsWith('#') && !sec) { sec = { titulo: 'Resumo', topicos: [line.trim()] }; cur.secoes.push(sec); }
  }
  return out;
}

const tagDate = (versao) => {
  // data da tag em UTC (mesmo formato das novidades de dados: a ordenação não depende do fuso do texto)
  try { const d = execSync(`git log -1 --format=%cI v${versao}`, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); return d ? new Date(d).toISOString() : null; } catch { return null; }
};

/** novidade do aplicativo para uma versão do changelog */
export function appNovidade(v, data) {
  // tipo do item pela seção do changelog (filtro por tipo de alteração)
  const tipo = (t) => (/novidade/i.test(t) ? 'novo' : /melhoria/i.test(t) ? 'melhoria' : /corre/i.test(t) ? 'correcao' : /limita/i.test(t) ? 'limitacao' : 'info');
  // o anúncio do RagnaForge é só do aplicativo: a seção sobre o jogo ("Jogo e dados") fica nas novidades do RagnaIdle
  // e as limitações, no CHANGELOG (não são mudanças)
  const secoes = v.secoes.filter((s) => !/jogo|ragnaidle|limita/i.test(s.titulo));
  const itens = secoes.map((s, i) => ({ area: 'aplicativo', tipo: tipo(s.titulo), titulo: s.titulo, detalhes: s.topicos, suporte: 'suportado', chave: `${tipo(s.titulo)}-${i + 1}` }));
  const novos = secoes.reduce((a, s) => a + s.topicos.length, 0);
  return {
    id: `app-${v.versao}`, tipo: 'aplicativo', data, versaoApp: v.versao,
    titulo: `RagnaForge v${v.versao}${v.nome ? ` — ${v.nome}` : ''}`,
    resumo: `${novos} ${novos === 1 ? 'mudança' : 'mudanças'} no aplicativo`,
    itens, origem: 'CHANGELOG.md',
  };
}

export function writeAppNovidades({ dir = path.join(ROOT, 'public', 'data', 'novidades'), extra = null } = {}) {
  const md = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const keep = readAll(dir).filter((n) => n.tipo !== 'aplicativo');
  const apps = [];
  for (const v of parseChangelog(md)) {
    const data = extra && extra.versao === v.versao ? new Date(extra.data).toISOString() : tagDate(v.versao);
    if (data) apps.push(appNovidade(v, data));
  }
  writeAll(dir, [...keep, ...apps]);
  return apps;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--versao'), j = a.indexOf('--data');
  const apps = writeAppNovidades({ extra: i >= 0 ? { versao: a[i + 1], data: j >= 0 ? a[j + 1] : new Date().toISOString() } : null });
  console.log(`novidades do aplicativo: ${apps.map((x) => x.versaoApp).join(', ')}`);
}
