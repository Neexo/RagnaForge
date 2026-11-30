// Captura de referências no simulador OFICIAL (navegador de teste do Playwright CLI).
//   node scripts/official-capture.mjs tests/fixtures/official-candidates.json tests/fixtures/official-builds-extra.json
// Para cada build candidata: abre o link no builder oficial, espera os números, lê a ficha
// ("Ficha"), o bloco "No combate", o DPS/detalhe e os arquétipos (ativo e "se ativo"), e grava
// um fixture com data e versão dos dados. Espera entre builds para não sobrecarregar o site.
// Não usa o seu navegador pessoal: o Playwright CLI abre uma instância própria.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

// 3º argumento opcional: nome do alvo (como aparece no seletor do oficial, ex.: "Ifrit").
const [inFile, outFile, alvo] = process.argv.slice(2);
if (!inFile || !outFile) {
  console.error('uso: node scripts/official-capture.mjs <candidatas.json> <saida.json>');
  process.exit(1);
}
const list = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const version = JSON.parse(fs.readFileSync('public/data/version.json', 'utf8'));
const script = `async page => {
  const L = ${JSON.stringify(list.map((x) => ({ nome: x.nome, hash: x.hash })))};
  const ALVO = ${JSON.stringify(alvo ?? null)};
  const out = [];
  const num = (s) => (s == null ? null : Number(String(s).replace(/\\./g, '').replace(',', '.').replace(/[^0-9.\\-]/g, '')));
  for (const p of L) {
    await page.goto('about:blank');
    await page.goto('https://www.ragnaidle.com.br/wiki/builder' + p.hash, { timeout: 60000 });
    await page.waitForTimeout(4000);
    await page.evaluate(() => document.querySelectorAll('.idioma-fundo').forEach((e) => e.remove()));
    if (ALVO) {
      const sel = page.locator('select').filter({ has: page.locator('option', { hasText: ALVO + ' ·' }) }).first();
      const label = await sel.locator('option', { hasText: ALVO + ' ·' }).first().innerText();
      await sel.selectOption({ label });
      await page.waitForTimeout(1500);
    }
    const t = await page.evaluate(() => document.body.innerText);
    const line = (label) => { const m = new RegExp('\\\\n' + label + '\\\\t([^\\\\t\\\\n]+)').exec(t); return m ? m[1] : null; };
    const i = t.indexOf('dano/s em alvo');
    const dps = t.slice(Math.max(0, i - 40), i).trim().split('\\n').pop();
    const det = /por golpe ([\\d.]+)\\ncrítico ([\\d,]+)% ×([\\d,]+)\\nalvos (\\d+)/.exec(t);
    const arqI = t.indexOf('nunca a soma');
    const arqAtivo = arqI >= 0 ? t.slice(arqI).split('\\n')[1] : null;
    const arqs = {};
    for (const nome of ['Invocador', 'Letalidade', 'Combo', 'Elemental', 'Guardião', 'Regência']) {
      const m = new RegExp(nome + '(ATIVO)?\\\\n[\\\\s\\\\S]*?×([\\\\d,.]+)').exec(t.slice(arqI));
      if (m) arqs[nome] = num(m[2]);
    }
    const ficha = t.indexOf('\\nFicha\\n');
    const ff = t.slice(ficha);
    const get = (label) => { const m = new RegExp('\\\\n' + label + '\\\\t([^\\\\t\\\\n]+)').exec(ff); return m ? m[1] : null; };
    const combate = t.slice(t.indexOf('No combate'));
    const getC = (label) => { const m = new RegExp('\\\\n' + label + '\\\\t([^\\\\t\\\\n]+)').exec(combate); return m ? m[1] : null; };
    const buffs = [...t.matchAll(/\\n([^\\n]+)\\n(dele mesmo|de [^\\n]+) · nível efetivo ([\\d,]+)/g)].map((m) => ({ nome: m[1], nivelEfetivo: num(m[3]) }));
    out.push({ nome: p.nome, oficial: {
      maxHp: num(get('Vida')), maxSp: num(get('SP')), atk: num(get('ATK')), matk: num(get('MATK')), def: num(get('DEF')), mdef: num(get('MDEF')),
      hit: num(get('Acerto')), flee: num(get('Esquiva')), crit: num(get('Crítico')), interval: num(get('Intervalo')),
      dps: num(dps), porGolpe: det ? num(det[1]) : null, critPct: det ? num(det[2]) : null, critMult: det ? num(det[3]) : null, alvos: det ? num(det[4]) : null,
      combate: { crit: getC('Crítico'), critDmg: getC('Dano crítico'), hpDmg: getC('Dano por HP'), summonDmg: getC('Dano de invocação'), comboDmg: getC('Dano de combo'),
        cdr: getC('Recarga \\\\(CDR\\\\)'), red: getC('Dano recebido'), redMag: getC('Dano mágico recebido'), reflexo: getC('Reflexão') },
      arquetipo: arqAtivo, arquetipos: arqs, buffs,
    } });
    await page.waitForTimeout(2000);
  }
  return JSON.stringify(out);
}`;
const tmp = path.join(os.tmpdir(), `rf-official-capture-${Date.now()}.js`);
fs.writeFileSync(tmp, script);
console.log(`• capturando ${list.length} build(s) no simulador oficial…`);
let raw;
try {
  execSync('npx playwright cli open about:blank', { stdio: 'ignore' });
  raw = execSync(`npx playwright cli --raw run-code "--filename=${tmp}"`, { encoding: 'utf8', maxBuffer: 64 << 20 });
} finally {
  fs.rmSync(tmp, { force: true });
}
let res = JSON.parse(raw.trim());
if (typeof res === 'string') res = JSON.parse(res);
const builds = list.map((c, i) => ({ ...c, oficial: res[i]?.oficial ?? null }));
fs.writeFileSync(outFile, JSON.stringify({
  fonte: 'https://www.ragnaidle.com.br/wiki/builder', capturadoEm: new Date().toISOString(),
  dadosRagnaForge: version.dados.id, bundle: version.dados.bundle, alvo: alvo ?? 'padrão do oficial (Poring, boneco de treino)', builds,
}, null, 1));
console.log(`✓ ${builds.filter((b) => b.oficial?.dps != null).length} de ${builds.length} capturadas → ${outFile}`);
