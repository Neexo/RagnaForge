// Executa os roteiros de navegador (tests/e2e/*.js) de forma reproduzível.
//   npm run test:e2e                      todos os roteiros (sem o de desempenho)
//   npm run test:e2e -- party avancado    só os roteiros escolhidos
//   RF_BROWSER=msedge npm run test:e2e    usa uma instância de TESTE do Edge (perfil temporário)
//   RF_URL=https://neexo.github.io/RagnaForge/ npm run test:e2e   roda os mesmos roteiros no site publicado
// 1) usa o app em http://localhost:5173 se já estiver no ar; senão inicia o Vite e espera;
// 2) abre uma instância própria do navegador pelo Playwright CLI (nunca o seu navegador pessoal);
// 3) roda cada roteiro, detecta "FALHOU"/erros e salva log + captura de tela em test-results/;
// 4) encerra só o que ele mesmo iniciou (o navegador de teste e, se foi ele que subiu, o Vite).
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const LOCAL = 'http://localhost:5173/';
const URL = (process.env.RF_URL ?? LOCAL).replace(/\/?$/, '/');
const PW = 'npx --yes playwright@1.65.1 cli';
const ALL = ['novas-funcoes', 'avancado', 'party', 'party-sim', 'travas-e-persistencia', 'gerar-builds', 'gemas', 'party-dinamica', 'composicao-automatica', 'temas-e-exportacao', 'alternativas-raridade', 'dados-atualizacao', 'novidades', 'visual-desktop', 'publicacao'];
const pick = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const scripts = pick.length ? pick : ALL;
const outDir = 'test-results';
fs.mkdirSync(outDir, { recursive: true });

const up = async () => { try { return (await fetch(URL)).ok; } catch { return false; } };
const sh = (cmd, opts = {}) => execSync(cmd, { encoding: 'utf8', maxBuffer: 64 << 20, ...opts });

let vite = null;
async function ensureServer() {
  if (await up()) return console.log('• app já está no ar em ' + URL);
  if (URL !== LOCAL) throw new Error(URL + ' não respondeu');
  console.log('• iniciando o Vite…');
  vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { shell: true, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    if (await up()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('o Vite não respondeu em 60 s');
}
function stopServer() {
  if (!vite) return;
  try {
    if (process.platform === 'win32') sh(`taskkill /pid ${vite.pid} /T /F`, { stdio: 'ignore' });
    else vite.kill('SIGTERM');
  } catch { /* já encerrado */ }
}

/** critérios de falha por roteiro (alguns roteiros antigos imprimem um relatório em vez de OK/FALHOU) */
function failed(name, out) {
  if (/### Error/.test(out) || /FALHOU/.test(out)) return true;
  if (name === 'travas-e-persistencia' && /\? false/.test(out)) return true;
  if (name === 'gerar-builds' && (/incompleta/.test(out) || !/slots \d+\/10/.test(out))) return true;
  return false;
}

const results = [];
try {
  await ensureServer();
  const browser = process.env.RF_BROWSER ? ` --browser=${process.env.RF_BROWSER}` : '';
  // um navegador de teste NOVO para cada roteiro: uma sessão longa (todos os roteiros na mesma aba) acumula memória
  // e pode derrubar o navegador no meio da lista; assim cada roteiro começa limpo e uma falha não contamina os outros
  const abrir = () => {
    try { sh(`${PW} close`, { stdio: 'ignore' }); } catch { /* nenhum aberto */ }
    sh(`${PW} open${browser} about:blank`, { stdio: 'ignore' });
    sh(`${PW} resize 1600 900`, { stdio: 'ignore' });
  };
  for (const name of scripts) {
    abrir();
    let file = path.join('tests', 'e2e', `${name}.js`);
    if (URL !== LOCAL) {
      // mesma lógica, outro endereço: cópia temporária com o URL trocado
      const tmp = path.join(outDir, `${name}.url.js`);
      fs.writeFileSync(tmp, fs.readFileSync(file, 'utf8').split(LOCAL).join(URL));
      file = tmp;
    }
    const t0 = Date.now();
    let out = '';
    try {
      // tempo-limite por roteiro: um roteiro travado não segura o job inteiro
      out = sh(`${PW} --raw run-code "--filename=${file}"`, { timeout: 12 * 60 * 1000 });
    } catch (e) {
      out = String(e.stdout ?? '') + String(e.stderr ?? e.message);
    }
    const bad = failed(name, out);
    const oks = (out.match(/OK /g) ?? []).length;
    fs.writeFileSync(path.join(outDir, `${name}.log`), out);
    if (bad) {
      try { sh(`${PW} screenshot "--filename=${path.join(outDir, name + '.png')}"`, { stdio: 'ignore' }); } catch { /* sem captura */ }
    }
    results.push({ name, ok: !bad, oks, s: ((Date.now() - t0) / 1000).toFixed(1) });
    console.log(`${bad ? '✗' : '✓'} ${name} (${oks} OK, ${results.at(-1).s} s)${bad ? ' → veja test-results/' + name + '.log' : ''}`);
  }
} finally {
  try { sh(`${PW} close`, { stdio: 'ignore' }); } catch { /* navegador de teste já fechado */ }
  stopServer();
}
const fails = results.filter((r) => !r.ok);
console.log(`\n${results.length - fails.length} de ${results.length} roteiros passaram.`);
process.exit(fails.length ? 1 : 0);
