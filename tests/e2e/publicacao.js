// Verificação do site publicado (ou de qualquer endereço): requisições com erro, erros no console,
// gerador em Web Worker, sprites e ícones, link compartilhável aberto numa página limpa e persistência.
//   RF_URL=https://neexo.github.io/RagnaForge/ npm run test:e2e -- publicacao
async page => {
  const URL = 'http://localhost:5173/';
  const out = [];
  const ok = (c, m) => out.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const bad = [], errs = [], workers = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  // ERR_ABORTED = download cancelado pela própria navegação (recarregar a página), não é recurso quebrado
  page.on('requestfailed', (r) => { if (!/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) bad.push(`falhou ${r.url()} ${r.failure()?.errorText}`); });
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('worker', (w) => workers.push(w.url()));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(URL); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto(URL);
  await page.waitForSelector('.btn-forge');
  // a logo pode terminar de baixar depois de a interface montar (rede do GitHub Pages): espera até 15 s
  const logoOk = await page.waitForFunction(() => { const i = document.querySelector('img.brand-logo'); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }).then(() => true, () => false);
  ok(logoOk, 'logo carregada');
  ok(await page.evaluate(() => [...document.querySelectorAll('link[rel~="icon"]')].every((l) => l.href.includes('/brand/'))), 'favicons no caminho do app');
  ok(await page.evaluate(() => document.fonts.check('600 16px Cinzel')), 'fonte local Cinzel disponível');

  await page.selectOption('select >> nth=0', 'Archer|A|third');
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 });
  await page.waitForTimeout(1500);
  ok(workers.length > 0, `gerador em Web Worker (${workers.length} worker(s))`);
  const filled = await page.locator('.slot img').count();
  ok(filled >= 8, `ícones de equipamentos carregados (${filled})`);
  ok(await page.locator('.skslot img').count() >= 6, 'ícones de habilidades carregados');
  ok(await page.locator('canvas').first().evaluate((c) => c.width > 0), 'sprite do personagem desenhado');
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src).map((i) => i.src));
  ok(broken.length === 0, `nenhuma imagem quebrada ${broken.slice(0, 3).join(' ')}`);
  const dps = await page.locator('.result-main .big, .dps-big, .hero-value').first().innerText().catch(() => '');

  const cls = await page.locator('select >> nth=0').inputValue();
  const hash = await page.evaluate(() => location.hash);
  ok(hash.startsWith('#z='), 'build no link (#z=…)');
  const ctx2 = await page.context().browser().newContext();
  const p2 = await ctx2.newPage();
  await p2.goto(URL + hash); await p2.waitForSelector('.btn-forge'); await p2.waitForTimeout(1500);
  ok((await p2.locator('select >> nth=0').inputValue()) === cls, `link compartilhado abre a mesma classe numa página limpa (${cls})`);
  await ctx2.close();

  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(1000);
  ok((await page.locator('select >> nth=0').inputValue()) === cls, 'persistência local após recarregar');

  const real = bad.filter((b) => !/favicon\.ico$/.test(b));
  ok(real.length === 0, `nenhuma requisição com erro ${real.slice(0, 5).join(' | ')}`);
  ok(errs.length === 0, `nenhum erro no console ${errs.slice(0, 3).join(' | ')}`);
  return out.join('\n') + (dps ? `\n(DPS exibido: ${dps})` : '');
}
