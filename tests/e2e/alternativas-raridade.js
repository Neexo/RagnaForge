// Raridade da geração × filtro das alternativas de equipamento, no navegador real (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/alternativas-raridade.js
// Cobre: geração "Até lendários" sem míticos; alternativas míticas visíveis na build lendária com o filtro
// "Todas" como padrão; filtros "Até lendários" e "Míticos"; equipar um mítico pela janela sem mudar a forja;
// desfazer/refazer; mítico travado com aviso de conflito (cadeado mantido); nova geração sem cadeado volta a
// não usar mítico; o filtro nos temas claro e escuro; alternativas de um herói aberto da party (função na
// equipe e impacto na party); sem erros no console.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const U = 'http://localhost:5173/';
  const close = () => page.locator('.modal header button[aria-label="Fechar"]').last().click();
  const forge = async () => { await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 }); await page.waitForTimeout(600); };
  const mythSlots = () => page.locator('.slot .s-name.r-mythic').count();
  const armor = () => page.locator('.slot[aria-label^="Armadura:"]');
  const openAlt = async () => {
    await armor().click(); await page.waitForSelector('.modal');
    await page.locator('.modal button:has-text("Melhores alternativas")').click();
    await page.waitForSelector('.modal .alt-row', { timeout: 60000 });
  };
  const filter = async (name) => { await page.locator(`.modal [aria-label="raridade das alternativas"] button:has-text("${name}")`).click(); await page.waitForSelector('.modal .alt-row', { timeout: 60000 }); await page.waitForTimeout(150); };
  const rowRarities = () => page.locator('.modal .alt-row .alt-main > .spread .faint').allInnerTexts();
  try {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(U); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto(U);
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.getByRole('radio', { name: 'Até lendários' }).click();
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await forge();
  ok((await mythSlots()) === 0, 'geração "Até lendários": nenhum equipamento mítico');

  // alternativas: "Todas" por padrão, com míticos
  await openAlt();
  ok((await page.locator('.modal [aria-label="raridade das alternativas"] button[aria-checked="true"]').innerText()) === 'Todas', 'filtro das alternativas começa em "Todas"');
  const all = await rowRarities();
  ok(all.some((t) => t.startsWith('Mítica')), 'build lendária: alternativas míticas aparecem (' + all.map((t) => t.split(' ·')[0]).join(', ') + ')');
  ok(/\+\d+ ★\d+/.test(all[0]), 'refino e despertar considerados aparecem na linha: ' + all[0]);
  ok(/A geração está em "Até lendários"/.test(await page.locator('.modal .cmp-panel').first().innerText()), 'aviso de que o filtro vale só para a consulta');
  await filter('Até lendários');
  const lo = await rowRarities();
  ok(lo.length > 0 && lo.every((t) => !t.startsWith('Mítica')), `"Até lendários": ${lo.length} linha(s), sem míticos`);
  await filter('Míticos');
  const my = await rowRarities();
  ok(my.length > 0 && my.every((t) => t.startsWith('Mítica')), `"Míticos": ${my.length} linha(s), só míticos`);
  ok((await page.locator('.modal .alt-row').count()) <= 5, 'mesma quantidade de alternativas por página (5)');

  // equipar o melhor mítico
  const mythName = (await page.locator('.modal .alt-row b').first().innerText()).trim();
  await page.locator('.modal .alt-row button:has-text("Equipar")').first().click(); await page.waitForTimeout(400);
  await close(); await page.waitForTimeout(300);
  ok((await armor().getAttribute('aria-label')) === `Armadura: ${mythName}`, 'mítico equipado manualmente: ' + mythName);
  ok((await page.getByRole('radio', { name: 'Até lendários' }).getAttribute('aria-checked')) === 'true', 'a forja continua em "Até lendários"');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  ok((await armor().getAttribute('aria-label')) !== `Armadura: ${mythName}`, 'Ctrl+Z desfaz a troca');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(500);
  ok((await armor().getAttribute('aria-label')) === `Armadura: ${mythName}`, 'Ctrl+Y refaz a troca');

  // cadeado no mítico: aviso, geração mantém a peça; sem cadeado, nova geração sem mítico
  await armor().click(); await page.waitForSelector('.modal');
  await page.locator('.modal label:has-text("travar peça") input').check(); await close();
  ok(/mítico e está travado/.test(await page.locator('.notice.warn').first().innerText().catch(() => '')), 'conflito cadeado × "Até lendários" informado na forja');
  await forge();
  ok((await armor().getAttribute('aria-label')) === `Armadura: ${mythName}`, 'nova geração mantém o mítico travado (cadeado não removido)');
  ok(/mítico e está travado/.test(await page.locator('body').innerText()), 'resultado da geração avisa o conflito');
  await armor().click(); await page.waitForSelector('.modal');
  ok(await page.locator('.modal label:has-text("travar peça") input').isChecked(), 'cadeado continua ligado');
  await page.locator('.modal label:has-text("travar peça") input').uncheck(); await close();
  await forge();
  ok((await mythSlots()) === 0, 'sem o cadeado, a nova geração "Até lendários" não usa míticos');

  // temas: o filtro funciona e tem contraste nos dois
  for (const theme of ['light', 'dark']) {
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== theme) await page.locator('.theme-btn').last().click();
    await page.waitForTimeout(200);
    await openAlt();
    await filter('Míticos');
    const st = await page.evaluate(() => {
      const bs = [...document.querySelectorAll('.modal [aria-label="raridade das alternativas"] button')];
      const cs = bs.map((b) => getComputedStyle(b));
      const look = (c) => c.backgroundColor + " " + c.backgroundImage + " " + c.color;
      return { on: look(cs[2]), off: look(cs[0]), overflow: document.documentElement.scrollWidth > innerWidth };
    });
    ok(st.on !== st.off && !st.overflow, `tema ${theme}: botão ativo destacado (${st.off} → ${st.on}), sem rolagem lateral`);
    await page.screenshot({ path: `test-results/alternativas-${theme}.png` });
    for (const w of [768, 375]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(250);
      const of = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      ok(!of, `tema ${theme} em ${w}px: sem rolagem lateral`);
      await page.screenshot({ path: `test-results/alternativas-${theme}-${w}.png` });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await close();
  }
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'light') await page.locator('.theme-btn').last().click();

  // party: herói de suporte aberto no simulador
  await page.locator('.topbar button:has-text("Party")').click();
  await page.waitForSelector('.party-slots');
  const s2 = page.locator('.party-slot').nth(1);
  await s2.locator('select').nth(0).selectOption('Acolyte|A|third'); await s2.locator('select').nth(1).selectOption('suporte');
  await page.locator('.modal .btn-forge').click();
  await page.waitForSelector('.modal .progress', { timeout: 10000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 400000 });
  await page.waitForTimeout(600);
  const others = await page.locator('.party-card').nth(0).innerText();
  await page.locator('.party-card').nth(1).locator('button:has-text("Abrir no simulador")').click();
  await page.locator('.party-card .notice button:has-text("Abrir")').click(); await page.waitForTimeout(600);
  await page.locator('.slot[aria-label^="Arma:"]').click(); await page.waitForSelector('.modal');
  await page.locator('.modal button:has-text("Melhores alternativas")').click();
  await page.waitForSelector('.modal .alt-row', { timeout: 60000 });
  const txt = await page.locator('.modal .cmp-panel').first().innerText();
  ok(/Herói da party \(Suporte\)/.test(txt), 'alternativas do suporte avaliadas pela função na party');
  ok(/Na party: DPS da equipe contra o chefe/.test(txt), 'impacto na party mostrado em cada alternativa');
  await close();
  await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-card');
  ok((await page.locator('.party-card').nth(0).innerText()) === others, 'consultar alternativas não muda os outros heróis');
  await close();

  ok(errs.length === 0, 'sem erros no console' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } catch (e) {
    log.push('FALHOU  exceção: ' + String(e).slice(0, 400));
  }
  return log.join('\n');
}
