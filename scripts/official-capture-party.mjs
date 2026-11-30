// Captura de party no modo GRUPO do simulador OFICIAL (navegador de teste do Playwright CLI):
//   node scripts/official-capture-party.mjs tests/fixtures/official-party4-candidates.json tests/fixtures/official-party4.json
// Cada candidata é um link "mesa" com N builds e g = N. Para cada herói (chips "herói 1…N") lê o DPS
// principal e a linha "Com o grupo: X · sozinho seria Y" (quando os buffs do grupo mudam o DPS).
// Espera 2 s entre composições; não usa o seu navegador pessoal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

const [inFile, outFile] = process.argv.slice(2);
if (!inFile || !outFile) {
  console.error('uso: node scripts/official-capture-party.mjs <candidatas.json> <saida.json>');
  process.exit(1);
}
const list = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const version = JSON.parse(fs.readFileSync('public/data/version.json', 'utf8'));
const script = `async page => {
  const L = ${JSON.stringify(list)};
  const out = [];
  for (const p of L) {
    await page.goto('about:blank');
    await page.goto('https://www.ragnaidle.com.br/wiki/builder' + p.hash, { timeout: 60000 });
    await page.waitForTimeout(4000);
    await page.evaluate(() => document.querySelectorAll('.idioma-fundo').forEach((e) => e.remove()));
    const grupoOn = await page.locator('.bld-chip.on', { hasText: p.heroes + ' heróis' }).count();
    const heroes = [];
    const chips = page.locator('.bld-ab button');
    for (let k = 0; k < p.heroes; k++) {
      await chips.nth(k).click();
      await page.waitForTimeout(1500);
      const t = await page.evaluate(() => document.body.innerText);
      const i = t.indexOf('dano/s em alvo');
      const dps = t.slice(Math.max(0, i - 40), i).trim().split('\\n').pop();
      const g = /Com o grupo: ([\\d.]+) · sozinho seria ([\\d.]+)/.exec(t);
      const job = await chips.nth(k).innerText();
      heroes.push({ chip: job.trim(), dps, grupo: g ? g[1] : dps, sozinho: g ? g[2] : dps });
    }
    out.push({ nome: p.nome, hash: p.hash, grupoAtivo: grupoOn > 0, heroes });
    await page.waitForTimeout(2000);
  }
  return JSON.stringify(out);
}`;
const tmp = path.join(os.tmpdir(), `rf-official-party-${Date.now()}.js`);
fs.writeFileSync(tmp, script);
console.log(`• capturando ${list.length} composição(ões) no modo GRUPO do simulador oficial…`);
let raw;
try {
  execSync('npx playwright cli open about:blank', { stdio: 'ignore' });
  raw = execSync(`npx playwright cli --raw run-code "--filename=${tmp}"`, { encoding: 'utf8', maxBuffer: 64 << 20 });
} finally {
  fs.rmSync(tmp, { force: true });
}
let res = JSON.parse(raw.trim());
if (typeof res === 'string') res = JSON.parse(res);
fs.writeFileSync(outFile, JSON.stringify({
  fonte: `https://www.ragnaidle.com.br/wiki/builder (GRUPO: ${list.map((x) => x.heroes).join('/')} heróis)`, capturadoEm: new Date().toISOString(),
  dadosRagnaForge: version.dados.id, bundle: version.dados.bundle, alvo: 'alvo padrão de cada build no link', parties: res,
}, null, 1));
console.log(`✓ ${res.length} composição(ões) → ${outFile}`);
for (const p of res) console.log(`  ${p.nome}: grupo ativo ${p.grupoAtivo} · ${p.heroes.map((h) => `${h.chip} ${h.grupo}/${h.sozinho}`).join(' · ')}`);
