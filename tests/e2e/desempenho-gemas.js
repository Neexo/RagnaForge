// Desempenho das gemas e da party dinâmica no navegador (Long Tasks, tempo, memória).
//   npx playwright cli --raw run-code --filename=tests/e2e/desempenho-gemas.js
// Long Task = trabalho de mais de 50 ms na thread principal (bloqueia cliques e pintura).
async page => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: false }); });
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
  await page.selectOption('select >> nth=0', 'Mage|A|third');
  await measure('gerar build SEM gemas (worker)', async () => { await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 }); });
  await page.locator('[aria-label="raridade máxima das gemas"] button:has-text("Míticas")').click();
  await measure('gerar build COM gemas Míticas (worker)', async () => { await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 }); });
  await measure('carregar imagens das gemas (slots)', async () => { await page.waitForFunction(() => [...document.querySelectorAll('.slot .b-gems img')].every((i) => i.complete)); });
  await measure('abrir editor da arma (com gemas)', async () => { await page.locator('.slot').nth(5).click(); await page.waitForSelector('.modal .gem-sec'); });
  await measure('mudar valor de uma linha de gema', async () => { await page.locator('.modal .gem-row select.gem-v').first().selectOption({ index: 0 }); await page.waitForTimeout(300); });
  await measure('melhores gemas (casa 1)', async () => { await page.locator('.modal .gem-casa').first().locator('button:has-text("Melhores gemas")').click(); await page.waitForSelector('.modal .cmp-panel:has-text("Melhores gemas") .alt-row', { timeout: 120000 }); });
  await measure('alternativas de uma linha', async () => { await page.locator('.modal .gem-row button:has-text("alternativas")').first().click(); await page.waitForSelector('.modal .cmp-panel:has-text("Alternativas para a linha") .alt-row', { timeout: 120000 }); });
  await close();
  await measure('analisar build (com gemas)', async () => { await page.locator('button:has-text("Analisar build")').click(); await page.waitForSelector('.diag', { timeout: 300000 }); });
  await close();
  await measure('party: abrir e adicionar o 4º', async () => { await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-slots'); await page.locator('.modal button:has-text("+ Adicionar personagem")').click(); });
  await measure('party: gerar 4 heróis com gemas (1 mantido + 3 automáticos)', async () => {
    await page.locator('[aria-label="raridade máxima das gemas da party"] button:has-text("Míticas")').click();
    await page.locator('.modal .btn-forge').click();
    await page.waitForSelector('.modal .progress', { timeout: 10000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 900000 });
  });
  await measure('party: simulação, 4 interruptores', async () => {
    await page.getByRole('tab', { name: 'Simulação ao vivo' }).click(); await page.waitForSelector('.sim');
    const sw = page.locator('.sim-buff [role="switch"]'); const n = Math.min(4, await sw.count());
    for (let k = 0; k < n; k++) { await sw.nth(k).click(); await page.waitForTimeout(100); }
  });
  await measure('party: remover um herói', async () => { await page.getByRole('tab', { name: 'Resumo' }).click(); await page.locator('.party-slot').nth(3).locator('.party-x').click(); await page.waitForTimeout(300); });
  await measure('party: aba Análise (3 heróis com gemas)', async () => { await page.getByRole('tab', { name: 'Análise' }).click(); await page.waitForSelector('.modal .diag'); });
  return JSON.stringify(res, null, 1);
}
