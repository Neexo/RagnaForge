// Medição de desempenho no navegador (Long Tasks, tempo por operação, memória). Com o app em
// http://localhost:5173 e uma instância de teste (ex.: npx playwright cli open --browser=msedge):
//   npx playwright cli --raw run-code --filename=tests/e2e/desempenho.js
// Long Task = trabalho de mais de 50 ms na thread principal (bloqueia cliques e pintura).
async page => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.evaluate(() => {
    window.__lt = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: false });
  });
  const res = [];
  const measure = async (nome, fn) => {
    await page.evaluate(() => { window.__lt = []; });
    const t0 = Date.now();
    await fn();
    const ms = Date.now() - t0;
    await page.waitForTimeout(150);
    const lt = await page.evaluate(() => window.__lt.slice());
    const mem = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    res.push({ nome, ms, longTasks: lt.length, maiorMs: Math.round(Math.max(0, ...lt)), somaMs: Math.round(lt.reduce((a, b) => a + b, 0)), heapMB: mem });
  };
  const close = () => page.locator('.modal header button[aria-label="Fechar"]').last().click();

  await measure('gerar build (Arch Bishop +12 ★6, busca normal, worker)', async () => {
    await page.selectOption('select >> nth=0', 'Acolyte|A|third'); await page.selectOption('select >> nth=1', 'suporte');
    await page.getByLabel('Refino máximo').selectOption('12'); await page.getByLabel('Despertar máximo').selectOption('6');
    await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 });
  });
  await measure('abrir editor da arma', async () => { await page.locator('.slot').nth(5).click(); await page.waitForSelector('.modal .picker-list'); });
  await measure('passar o mouse em 15 peças (comparação rápida)', async () => {
    const picks = page.locator('.modal .picker-list .pick:not(.on)');
    const n = Math.min(15, await picks.count());
    for (let i = 0; i < n; i++) { await picks.nth(i).hover(); await page.waitForTimeout(30); }
  });
  await measure('melhores alternativas da arma (todas as peças)', async () => {
    await page.locator('.modal button:has-text("Melhores alternativas")').click(); await page.waitForSelector('.modal .alt-row', { timeout: 60000 });
  });
  await measure('comparar cartas do encaixe 1', async () => {
    const b = page.locator('.modal .linkish:has-text("comparar cartas")');
    if (await b.count()) { await b.first().click(); await page.waitForSelector('.cmp-panel:has-text("Cartas para o encaixe") .alt-row', { timeout: 60000 }); }
  });
  await close();
  await measure('alternativas de habilidade (Core 1)', async () => {
    await page.locator('.skgroup').first().locator('.skslot').first().click(); await page.waitForSelector('.modal .picker-list');
    await page.locator('.modal button:has-text("Melhores alternativas")').click(); await page.waitForSelector('.modal .alt-row', { timeout: 60000 });
  });
  await close();
  await measure('prioridade de aprimoramento + 3 passos simulados', async () => {
    await page.locator('button:has-text("Aprimoramentos")').click(); await page.waitForSelector('.upg-row', { timeout: 60000 });
    for (let k = 0; k < 3; k++) { await page.locator('.upg-row button:has-text("Simular")').first().click(); await page.waitForSelector('.upg-row', { timeout: 60000 }); }
  });
  await close();
  await measure('analisar build (completo)', async () => {
    await page.locator('button:has-text("Analisar build")').click(); await page.waitForSelector('.diag', { timeout: 120000 });
  });
  await close();
  await measure('10 alterações rápidas de atributo (−1)', async () => {
    for (let k = 0; k < 10; k++) { const b = page.locator('.stat button[aria-label$="−1"]:not([disabled])').first(); if (await b.count()) await b.click({ timeout: 2000 }); }
    await page.waitForTimeout(500);
  });
  await measure('party: gerar (Arch Bishop + 2 automáticos)', async () => {
    await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-slots');
    await page.locator('.modal .btn-forge').click();
    await page.waitForSelector('.modal .progress', { timeout: 10000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 600000 });
  });
  await measure('party: abrir simulação e alternar 4 interruptores', async () => {
    await page.getByRole('tab', { name: 'Simulação ao vivo' }).click(); await page.waitForSelector('.sim');
    const sw = page.locator('.sim-buff [role="switch"]');
    const n = Math.min(4, await sw.count());
    for (let k = 0; k < n; k++) { await sw.nth(k).click(); await page.waitForTimeout(100); }
  });
  await measure('party: aba Análise', async () => { await page.getByRole('tab', { name: 'Análise' }).click(); await page.waitForSelector('.modal .diag'); });
  await close();
  return JSON.stringify(res, null, 1);
}
