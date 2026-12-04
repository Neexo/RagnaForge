// Central de Novidades no navegador real (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/novidades.js
// Cobre: visitante novo sem pendências; quem já usava o app vê a contagem e o popup (uma vez); "não abrir
// automaticamente"; painel do sino; página de atualizações (?novidades) com filtros, selos de suporte e o
// histórico completo; voltar ao simulador mantendo a build (#); endereço direto; temas claro e escuro; console.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const U = 'http://localhost:5173/';
  const count = () => page.locator('.news-count').innerText().catch(() => '');
  try {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hist = await (await page.request.get(U + 'data/novidades.json')).json();
  const total = hist.novidades.length;
  ok(total >= 2 && hist.novidades.some((n) => n.tipo === 'dados') && hist.novidades.some((n) => n.tipo === 'aplicativo'), `histórico com ${total} novidade(s) de dados e do aplicativo`);

  // 1) visitante novo: sem contagem e sem popup
  await page.goto(U); await page.evaluate(() => localStorage.clear()); await page.goto(U);
  await page.waitForSelector('.btn-forge'); await page.waitForTimeout(800);
  ok((await page.locator('.news-count').count()) === 0 && (await page.locator('.modal').count()) === 0, 'visitante novo: sem pendências e sem popup');

  // 2) quem já usava o app: contagem + popup uma vez
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ragnaforge.novidades.')) localStorage.removeItem(k); localStorage.setItem('ragnaforge.prefs.v2', '{}'); });
  await page.goto(U); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(800);
  const c1 = Number(await count());
  ok(c1 >= 1, `usuário antigo: ${c1} novidade(s) não lida(s) no sino`);
  ok((await page.locator('.modal[aria-label="Novidades do RagnaForge"]').count()) === 1, 'popup automático da novidade mais recente');
  const popTitle = await page.locator('.modal .news-entry h3').innerText();
  ok(popTitle === hist.novidades[0].titulo, 'popup mostra a mais recente: ' + popTitle);
  await page.locator('.modal button:has-text("Fechar")').last().click(); await page.waitForTimeout(300);
  ok(Number((await count()) || 0) === c1 - 1, 'fechar o popup marca a novidade como lida');
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(800);
  ok((await page.locator('.modal').count()) === 0, 'o popup não reaparece ao recarregar');

  // 3) painel do sino
  await page.locator('.news-bell .icon-btn').click();
  ok((await page.locator('.news-pop .news-list li').count()) === Math.min(5, total), 'painel do sino lista as últimas novidades');
  await page.locator('.news-pop button:has-text("marcar todas como lidas")').click(); await page.waitForTimeout(200);
  ok((await page.locator('.news-count').count()) === 0, '"marcar todas como lidas" zera a contagem');

  // 4) página de atualizações, mantendo a build
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.selectOption('select >> nth=0', 'Mage|A|third'); await page.waitForTimeout(800);
  const hash = await page.evaluate(() => location.hash);
  await page.locator('.news-bell .icon-btn').click();
  await page.locator('.news-pop button:has-text("Ver todas as atualizações")').click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => location.search === '?novidades'), 'página de atualizações em ?novidades');
  ok((await page.locator('.news-page .news-entry').count()) === total, `histórico completo na página (${total})`);
  ok((await page.locator('.news-page .sup-badge').count()) > 0, 'selos de suporte nos itens');
  await page.locator('.news-page [aria-label="tipo de novidade"] button:has-text("Aplicativo")').click();
  ok((await page.locator('.news-page .news-entry .kind-dados').count()) === 0, 'filtro Aplicativo');
  await page.locator('.news-page [aria-label="tipo de novidade"] button:has-text("Todas")').click();
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Ainda não suportado' }).click();
  const naoSup = await page.locator('.news-page .sup-badge').allInnerTexts();
  ok(naoSup.length > 0 && naoSup.every((t) => t === 'Ainda não suportado'), `filtro de suporte: ${naoSup.length} item(ns) ainda não suportado(s)`);
  for (const theme of ['light', 'dark']) {
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== theme) await page.locator('.theme-btn').last().click();
    await page.waitForTimeout(150);
    ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `página no tema ${theme}: sem rolagem lateral`);
    await page.screenshot({ path: `test-results/novidades-${theme}.png`, fullPage: false });
  }
  await page.locator('.news-page button:has-text("Voltar ao simulador")').click(); await page.waitForTimeout(500);
  ok(await page.evaluate((h) => location.search === '' && location.hash === h, hash), 'voltar ao simulador mantém a build (#)');
  ok((await page.locator('.btn-forge').count()) === 1, 'simulador de volta');
  // 5) endereço direto e botão voltar do navegador
  await page.goto(U + '?novidades' + hash); await page.waitForSelector('.news-page');
  ok((await page.locator('.news-page .news-entry').count()) === total, 'endereço direto abre a página de atualizações');
  // 6) "não abrir automaticamente"
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ragnaforge.novidades.')) localStorage.removeItem(k); });
  await page.goto(U); await page.waitForSelector('.modal[aria-label="Novidades do RagnaForge"]');
  await page.locator('.modal label:has-text("não abrir automaticamente") input').check();
  await page.locator('.modal button:has-text("Fechar")').last().click();
  await page.evaluate(() => { localStorage.removeItem('ragnaforge.novidades.lidas.v1'); localStorage.removeItem('ragnaforge.novidades.popupVisto.v1'); });
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(800);
  ok((await page.locator('.modal').count()) === 0 && Number((await count()) || 0) > 0, '"não abrir automaticamente" respeitado (o sino continua contando)');
  ok(errs.length === 0, 'sem erros no console' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } catch (e) {
    log.push('FALHOU  exceção: ' + String(e).slice(0, 400));
  }
  return log.join('\n');
}
