// Temas (claro/escuro) e exportação PNG reformulada, no navegador real (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/temas-e-exportacao.js
// Cobre: tema claro no 1º acesso e aplicado antes do React montar (sem flash), troca instantânea sem perder a
// build, persistência ao recarregar, troca com janela aberta, cores realmente diferentes nos dois temas,
// PNG idêntico nos dois temas (a exportação não depende do tema), resumida bem menor que a completa,
// exportação sem gemas e com gemas Épicas/Lendárias/Míticas (todas as casas), party de 1 a 4 integrantes,
// imagens carregadas, sem erros no console e sem rolagem da página nos dois temas.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const U = 'http://localhost:5173/';
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('.frame')).backgroundColor);
  const toggle = () => page.locator('.theme-btn').last().click();
  try {
  await page.setViewportSize({ width: 1600, height: 900 });
  // o que o <html> tinha ANTES do React montar (script do index.html)
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      window.__early = { theme: document.documentElement.dataset.theme, root: document.getElementById('root')?.childElementCount ?? -1 };
    });
  });
  await page.goto(U); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto(U);
  await page.waitForSelector('.btn-forge');
  const early = await page.evaluate(() => window.__early);
  ok(early.theme === 'light' && early.root === 0, `1º acesso: tema claro aplicado antes do React montar (${JSON.stringify(early)})`);
  ok((await theme()) === 'light', 'tema claro é o padrão');

  // build com gemas Míticas em todas as casas (busca rápida)
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.locator('.field:has-text("Gemas (raridade máxima)") button:has-text("Míticas")').first().click();
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 });
  const dpsLight = await page.locator('.dps-box .val').innerText();
  const lightBg = await bg();
  await toggle(); await page.waitForTimeout(150);
  ok((await theme()) === 'dark' && (await bg()) !== lightBg, `troca instantânea para o escuro (painel ${lightBg} → ${await bg()})`);
  ok((await page.locator('.dps-box .val').innerText()) === dpsLight, 'a build continua igual depois de trocar o tema (mesmo DPS, sem nova geração)');
  ok(await page.locator('.progress').count() === 0, 'trocar o tema não dispara geração');
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(500);
  const early2 = await page.evaluate(() => window.__early);
  ok(early2.theme === 'dark' && (await theme()) === 'dark', 'recarregar mantém o tema escuro (aplicado antes do React, sem flash)');
  ok((await page.locator('.dps-box .val').innerText()) === dpsLight, 'recarregar mantém a build');

  // janela aberta: trocar o tema pela barra da janela
  await page.locator('.topbar button:has-text("Exportar")').click(); await page.waitForSelector('.modal');
  await page.locator('.modal .theme-btn').click(); await page.waitForTimeout(150);
  ok((await theme()) === 'light' && (await page.locator('.modal').count()) === 1, 'troca de tema com a janela aberta (a janela continua aberta)');
  ok((await page.locator('.topbar .theme-btn').getAttribute('aria-pressed')) === 'false', 'os botões de tema ficam em sintonia');

  // PNG: mesma imagem nos dois temas; resumida menor que a completa
  await page.locator('.modal .seg button:has-text("Imagem PNG")').click();
  const png = async (mode) => {
    await page.locator(`.modal .seg button:has-text("${mode}")`).click();
    await page.waitForFunction((m) => { const i = document.querySelector('img.png-preview'); return i && i.complete && i.naturalWidth > 0 && document.querySelector('.modal')?.textContent?.includes(m === 'Completa' ? 'Tudo da resumida' : 'Personagem, equipamentos'); }, mode, { timeout: 60000 });
    await page.waitForTimeout(300);
    return page.evaluate(() => { const i = document.querySelector('img.png-preview'); return { w: i.naturalWidth, h: i.naturalHeight, src: i.getAttribute('src') }; });
  };
  const rL = await png('Resumida');
  const cL = await png('Completa');
  await page.locator('.modal .theme-btn').click(); await page.waitForTimeout(150);
  const cD = await png('Completa');
  const rD = await png('Resumida');
  ok(rL.src === rD.src && cL.src === cD.src, 'PNG idêntico no tema claro e no escuro (a exportação tem identidade própria)');
  ok(rL.h < cL.h * 0.7, `resumida bem menor que a completa (${rL.w}×${rL.h} × ${cL.w}×${cL.h})`);
  log.push(`   dimensões com gemas Míticas: resumida ${rL.w}×${rL.h}, completa ${cL.w}×${cL.h}`);
  await page.locator('.modal header button[aria-label="Fechar"]').click();

  // outras raridades de gema e sem gemas
  for (const g of ['Sem', 'Épicas', 'Lendárias']) {
    await page.locator(`.field:has-text("Gemas (raridade máxima)") button:has-text("${g}")`).first().click();
    await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 });
    await page.locator('.topbar button:has-text("Exportar")').click(); await page.waitForSelector('.modal');
    await page.locator('.modal .seg button:has-text("Imagem PNG")').click();
    const r = await png('Resumida');
    const c = await png('Completa');
    ok(r.w > 0 && c.h > r.h, `gemas ${g}: resumida ${r.w}×${r.h}, completa ${c.w}×${c.h}`);
    await page.locator('.modal header button[aria-label="Fechar"]').click();
  }

  // party de 1 a 4 integrantes: exportação PNG
  await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-mode');
  await page.locator('.party-mode button:has-text("Manual")').click();
  await page.locator('.modal .btn-forge:has-text("Gerar party")').click();
  await page.waitForSelector('.modal .progress', { timeout: 15000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 900000 });
  for (let n = 3; n >= 1; n--) {
    const cards = await page.locator('.party-card').count();
    await page.locator('.modal button:has-text("Exportar")').click();
    await page.locator('.cmp-panel:has-text("Exportar party") button:has-text("Imagem PNG")').click();
    await page.waitForFunction(() => { const i = document.querySelector('img.png-preview'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 60000 });
    const d = await page.evaluate(() => { const i = document.querySelector('img.png-preview'); return `${i.naturalWidth}×${i.naturalHeight}`; });
    ok(cards === n, `party de ${n} integrante(s) exportada: ${d}`);
    await page.locator('.cmp-panel:has-text("Exportar party") button:has-text("fechar")').click();
    if (n > 1) { await page.locator('.party-slot').last().locator('.party-x').click(); await page.waitForTimeout(700); }
  }
  await page.locator('.modal header button[aria-label="Fechar"]').click();

  // layout: sem rolagem da página nos dois temas
  for (const t of ['light', 'dark']) {
    if ((await theme()) !== t) await toggle();
    const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    ok(m.sh <= m.ch && m.sw <= m.cw, `tema ${t}: sem rolagem da página`);
  }
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).length);
  ok(broken === 0, 'nenhuma imagem quebrada');
  } catch (e) {
    log.push('FALHOU exceção: ' + String(e).split('\n')[0]);
  }
  ok(errs.length === 0, `sem erros no console${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  return log.join('\n');
}
