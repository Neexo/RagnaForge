// Validação visual em resoluções desktop, temas claro e escuro (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/visual-desktop.js
// Para cada resolução e tema: simulador (com o sino), painel do sino, popup de novidades, página de atualizações
// (abas RagnaIdle e RagnaForge) e o detalhe de um item.
// Verifica sem rolagem lateral, controles do topo sem sobreposição, filtros sem transbordar e textos sem corte;
// salva as capturas em test-results/visual/ para inspeção.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const U = 'http://localhost:5173/';
  const SIZES = [[1366, 768], [1440, 900], [1920, 1080], [2560, 1080], [2560, 1440], [3840, 2160]];
  const dir = 'test-results/visual';
  const semRolagem = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  // elementos visíveis cujo conteúdo transborda horizontalmente (texto cortado) dentro da área informada
  const transbordando = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => {
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || el.closest('details:not([open])')) return false;
    if (st.overflowX === 'auto' || st.overflowX === 'scroll') return false;
    return el.scrollWidth > el.clientWidth + 1;
  }).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}: ${el.textContent.trim().slice(0, 40)}`), sel);
  const cruzam = (a, b) => page.evaluate(([x, y]) => {
    const r1 = document.querySelector(x)?.getBoundingClientRect(), r2 = document.querySelector(y)?.getBoundingClientRect();
    if (!r1 || !r2) return false;
    return !(r1.right <= r2.left || r2.right <= r1.left || r1.bottom <= r2.top || r2.bottom <= r1.top);
  }, [a, b]);
  const dentro = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].every((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }), sel);
  const tema = async (t) => {
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== t) await page.locator('.theme-btn').last().click();
    await page.waitForTimeout(150);
    return (await page.evaluate(() => document.documentElement.dataset.theme)) === t;
  };
  try {
    // quem já usava o app (para o popup aparecer)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(U); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.prefs.v2', '{}'); });
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      for (const t of ['light', 'dark']) {
        const tag = `${w}x${h}-${t === 'light' ? 'claro' : 'escuro'}`;
        // popup (antes de qualquer leitura)
        await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ragnaforge.novidades.')) localStorage.removeItem(k); });
        await page.goto(U); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(700);
        if (!(await tema(t))) { ok(false, `${tag}: tema não aplicado`); continue; }
        const pop = page.locator('.ro-modal[aria-label="Novidades do RagnaIdle"]');
        if (await pop.count()) {
          await page.screenshot({ path: `${dir}/popup-${tag}.png` });
          ok(await dentro('.ro-modal'), `${tag}: popup dentro da tela`);
          const tb = await transbordando('.ro-modal .pn-head h3, .ro-modal .pn-name, .ro-modal .ro-foot .btn, .ro-modal .pn-selo');
          ok(tb.length === 0, `${tag}: popup sem texto cortado${tb.length ? ' — ' + tb.join(' | ') : ''}`);
          await pop.locator('button:has-text("Ler depois")').click(); await page.waitForTimeout(200);
        } else ok(false, `${tag}: popup não apareceu`);
        // simulador com o sino
        ok(await semRolagem(), `${tag}: simulador sem rolagem lateral`);
        ok(!(await cruzam('.news-bell .icon-btn', '.theme-btn')), `${tag}: sino e tema sem sobreposição no topo`);
        await page.screenshot({ path: `${dir}/simulador-${tag}.png` });
        await page.locator('.news-bell .icon-btn').click(); await page.waitForTimeout(200);
        ok(await dentro('.news-pop'), `${tag}: painel do sino dentro da tela`);
        await page.screenshot({ path: `${dir}/sino-${tag}.png` });
        await page.keyboard.press('Escape');
        // página de atualizações
        await page.goto(U + '?novidades'); await page.waitForSelector('.news-month'); await page.waitForTimeout(500);
        ok(await semRolagem(), `${tag}: página de atualizações sem rolagem lateral`);
        ok(await dentro('.news-filters .input, .news-filters .seg'), `${tag}: filtros dentro da tela`);
        const tb = await transbordando('.news-filters .seg button, .news-filters .input, .pn-head h3, .pn-name, .pn-selo, .news-tab, .news-month-h h3, .news-top .btn');
        ok(tb.length === 0, `${tag}: filtros e títulos sem texto cortado${tb.length ? ' — ' + tb.join(' | ') : ''}`);
        await page.screenshot({ path: `${dir}/novidades-${tag}.png` });
        // detalhe de um item
        await page.locator('.news-page .pn-open').first().click(); await page.waitForSelector('.ro-modal'); await page.waitForTimeout(200);
        ok(await dentro('.ro-modal') && (await transbordando('.ro-modal .pn-name, .ro-modal .ro-foot .btn')).length === 0, `${tag}: detalhe do item dentro da tela, sem texto cortado`);
        await page.screenshot({ path: `${dir}/item-${tag}.png` });
        await page.keyboard.press('Escape'); await page.waitForTimeout(200);
        // aba RagnaForge
        await page.locator('.news-tab', { hasText: 'RagnaForge' }).click(); await page.waitForTimeout(500);
        ok(await semRolagem() && (await transbordando('.pn-head h3, .news-tab, .news-filters .input')).length === 0, `${tag}: aba RagnaForge sem rolagem lateral nem texto cortado`);
        await page.screenshot({ path: `${dir}/ragnaforge-${tag}.png` });
      }
    }
    ok(errs.length === 0, 'sem erros no console' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } catch (e) {
    log.push('FALHOU  exceção: ' + String(e).slice(0, 400));
  }
  return log.join('\n');
}
