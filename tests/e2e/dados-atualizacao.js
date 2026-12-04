// Versão e atualização dos dados no navegador real (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/dados-atualizacao.js
// Cobre: janela Sobre (versão da aplicação e dos dados, data em Brasília, frequência sem promessa, última
// atualização e histórico), rodapé compacto, arquivos de dados pedidos com a versão na URL, aviso ao abrir uma
// build salva com dados anteriores (a build abre e é recalculada; nada é apagado), aviso na última build
// restaurada, nos dois temas e sem erros no console.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const U = 'http://localhost:5173/';
  const reqs = [];
  page.on('request', (r) => { if (/\/data\/\w+\.json/.test(r.url())) reqs.push(r.url()); });
  const close = () => page.locator('.modal header button[aria-label="Fechar"]').last().click();
  try {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(U); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto(U);
  await page.waitForSelector('.btn-forge');
  const v = await page.evaluate(async () => (await (await fetch('data/version.json')).json()));
  ok(reqs.some((u) => /items\.json\?v=/.test(u) && u.includes(v.dados.id)), 'dados pedidos com a versão na URL (' + (reqs.find((u) => /items\.json/.test(u)) ?? '-') + ')');
  const foot = await page.locator('.footer').innerText();
  ok(/dados de \d{2}\/\d{2}\/\d{4}/.test(foot), 'rodapé com a data dos dados: ' + foot.match(/dados de [\d/]+/)?.[0]);

  for (const theme of ['light', 'dark']) {
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== theme) await page.locator('.theme-btn').last().click();
    await page.locator('.footer button:has-text("Sobre o RagnaForge")').click(); await page.waitForSelector('.modal');
    const t = await page.locator('.modal').innerText();
    ok(t.includes(v.ragnaforge) && t.includes(v.dados.id), `tema ${theme}: versão da aplicação e dos dados na janela Sobre`);
    ok(/Dados atualizados em\s+\d{2}\/\d{2}\/\d{4} às \d{2}h\d{2}/.test(t), `tema ${theme}: data e hora da atualização (Brasília)`);
    ok(/a cada 6 horas/.test(t) && /pode atrasar/.test(t) && !/sincronizado com o jogo/i.test(t), `tema ${theme}: frequência programada, sem prometer horário nem "sincronizado"`);
    ok(/Última atualização dos dados/.test(t), `tema ${theme}: bloco da última atualização`);
    const of = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    ok(!of, `tema ${theme}: sem rolagem lateral`);
    await page.screenshot({ path: `test-results/sobre-${theme}.png` });
    await close();
  }
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'light') await page.locator('.theme-btn').last().click();

  // build salva com dados anteriores
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.locator('.topbar button:has-text("Salvar / Carregar")').click(); await page.waitForSelector('.modal');
  await page.locator('.modal input[placeholder="Nome da build"]').fill('teste dados');
  await page.locator('.modal button:has-text("Salvar atual")').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ragnaforge.builds.v1'))[0]);
  ok(saved.dados === v.dados.id, 'build salva guarda a versão dos dados (' + saved.dados + ')');
  await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('ragnaforge.builds.v1')); l[0].dados = 'versaoantiga'; localStorage.setItem('ragnaforge.builds.v1', JSON.stringify(l)); });
  await close();
  await page.locator('.topbar button:has-text("Salvar / Carregar")').click(); await page.waitForSelector('.modal');
  await page.locator('.saved-row:has-text("teste dados") button:has-text("Carregar")').click(); await page.waitForTimeout(600);
  const n = await page.locator('.notice.warn').allInnerTexts();
  ok(n.some((x) => /salva com os dados versaoantiga/.test(x) && /recalculados/.test(x)), 'aviso ao abrir build salva com dados anteriores');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('ragnaforge.builds.v1')).length) === 1, 'a build salva não foi apagada');
  // última build restaurada ao recarregar
  await page.evaluate(() => localStorage.setItem('ragnaforge.last.data.v1', 'versaoantiga'));
  await page.goto(U); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(800);
  ok((await page.locator('.notice.warn').allInnerTexts()).some((x) => /salva com os dados versaoantiga/.test(x)), 'aviso também na última build restaurada');
  ok((await page.evaluate(() => localStorage.getItem('ragnaforge.last.data.v1'))) === v.dados.id, 'a última build passa a registrar a versão atual');
  ok(errs.length === 0, 'sem erros no console' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } catch (e) {
    log.push('FALHOU  exceção: ' + String(e).slice(0, 400));
  }
  return log.join('\n');
}
