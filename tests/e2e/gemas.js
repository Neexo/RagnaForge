// Teste de interface das gemas (navegador real). Com o app em http://localhost:5173:
//   npx playwright cli --raw run-code --filename=tests/e2e/gemas.js
// Cobre: raridade máxima de gemas na forja, geração com gemas, selos e imagens originais nos slots,
// edição de casa/linha/valor, cadeado, melhores gemas e alternativas de linha, desfazer, link com
// gemas e persistência ao recarregar, Analisar build, PNG completa, imagens quebradas e console.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const close = () => page.locator('.modal header button[aria-label="Fechar"]').last().click();
  const dps = async () => (await page.locator('.result-main .num, .hero-value, .big').first().innerText().catch(() => '')) || (await page.evaluate(() => document.querySelector('.frame-body .num')?.textContent ?? ''));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');

  // 1) forja: Gemas (raridade máxima) logo abaixo de Cartas, padrão "Sem"
  const order = await page.evaluate(() => [...document.querySelectorAll('.field')].map((f) => f.textContent.trim().split('\n')[0].slice(0, 40)));
  const iCard = order.findIndex((t) => t.startsWith('Cartas (raridade máxima)')), iGem = order.findIndex((t) => t.startsWith('Gemas (raridade máxima)'));
  ok(iCard >= 0 && iGem === iCard + 1, 'Gemas (raridade máxima) logo abaixo de Cartas');
  ok(await page.locator('[aria-label="raridade máxima das gemas"] button.on').innerText() === 'Sem', 'padrão: Sem');
  ok((await page.locator('[aria-label="raridade máxima das gemas"] button').allInnerTexts()).join('|') === 'Sem|Épicas|Lendárias|Míticas', 'opções: Sem, Épicas, Lendárias, Míticas');

  // 2) gera com gemas Míticas
  await page.selectOption('select >> nth=0', 'Mage|A|third');
  await page.locator('[aria-label="raridade máxima das gemas"] button:has-text("Míticas")').click();
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 }); await page.waitForTimeout(600);
  const badges = await page.locator('.slot .b-gems img').count();
  ok(badges > 0, `selos de gema nos slots (${badges})`);
  const brokenGem = await page.evaluate(() => [...document.querySelectorAll('img[src*="assets/gems/"]')].filter((i) => i.complete && i.naturalWidth === 0).length);
  ok(brokenGem === 0, 'imagens originais das gemas carregadas nos slots');
  // todas as casas consideradas: a nota do gerador diz quantas casas têm gema (vazia só com motivo)
  const cov = (await page.locator('body').innerText()).match(/Gemas: (\d+) de (\d+) casa\(s\) com gema/);
  ok(!!cov && +cov[1] === +cov[2], `todas as casas com gema na nota do gerador (${cov ? cov[1] + '/' + cov[2] : 'sem nota'})`);
  const lin = (await page.locator('body').innerText()).match(/casa\(s\) com gema, (\d+) de (\d+) linha/);
  ok(!!lin && +lin[1] === +lin[2], `todas as linhas das gemas preenchidas (${lin ? lin[1] + '/' + lin[2] : 'sem nota'})`);
  ok(badges >= 12, `selos de gema em quase todas as casas (${badges})`);

  // 3) editor da arma: casas, linhas, valores, cadeado
  await page.locator('.slot').nth(5).click(); await page.waitForSelector('.modal .gem-sec');
  const casas = await page.locator('.modal .gem-casa').count();
  await page.locator('.modal .gem-casa .gem-ico').first().hover(); await page.waitForTimeout(400);
  const tipTxt = await page.locator('.tip').innerText().catch(() => '');
  ok(/Esta gema:/.test(tipTxt) && /sem ela/.test(tipTxt), 'tooltip da gema com a contribuição individual (com × sem a gema)');
  ok(/essencial|complementar|flexível/.test(tipTxt), 'tooltip classifica as linhas (essencial / complementar / flexível)');
  ok(!/Gema incompleta/.test(tipTxt), 'gema gerada completa (sem "Gema incompleta")');
  await page.mouse.move(5, 5);
  ok(casas >= 1, `casas de gema no editor (${casas})`);
  const valSel = page.locator('.modal .gem-row select.gem-v').first();
  const opts = await valSel.locator('option').allInnerTexts();
  const before = await valSel.inputValue();
  await valSel.selectOption({ index: 0 }); await page.waitForTimeout(300);
  ok((await valSel.inputValue()) !== before || opts.length === 1, `valor da linha alterado (${before} → ${await valSel.inputValue()}; ${opts.length} valores possíveis)`);
  // status já usado na gema fica fora das opções da outra linha (sem status repetido)
  const firstStatus = await page.locator('.modal .gem-casa').first().locator('.gem-row select:not(.gem-v)').first().inputValue();
  const second = page.locator('.modal .gem-casa').first().locator('.gem-row select:not(.gem-v)').nth(1);
  const secondOpts = await second.locator('option').evaluateAll((os) => os.map((o) => o.value));
  ok(!secondOpts.includes(firstStatus), 'status da linha 1 não aparece na linha 2 (sem repetir dentro da gema)');
  await page.keyboard.press('Escape').catch(() => {});
  await page.locator('.modal .gem-casa').first().locator('.lock').first().click(); await page.waitForTimeout(200);
  ok(await page.locator('.modal .gem-casa').first().locator('select').first().isDisabled(), 'cadeado da gema trava raridade e linhas');
  await page.locator('.modal .gem-casa').first().locator('.lock').first().click(); await page.waitForTimeout(200);

  // 4) melhores gemas e alternativas de linha
  await page.locator('.modal .gem-casa').first().locator('button:has-text("Melhores gemas")').click();
  await page.waitForSelector('.modal .cmp-panel:has-text("Melhores gemas") .alt-row', { timeout: 60000 });
  const alts = await page.locator('.modal .cmp-panel:has-text("Melhores gemas") .alt-row').count();
  ok(alts >= 1 && alts <= 5, `até 5 melhores gemas (${alts})`);
  ok(await page.locator('.modal .cmp-panel:has-text("Melhores gemas")').innerText().then((t) => /ideais/.test(t) && /não é publicada/.test(t)), 'aviso: configuração ideal e chance não publicada');
  await page.locator('.modal .cmp-panel:has-text("Melhores gemas") .alt-row button:has-text("Comparar")').first().click();
  ok(await page.locator('.modal .delta').count() > 0, 'comparação detalhada da gema');
  await page.locator('.modal .gem-row button:has-text("alternativas")').first().click();
  await page.waitForSelector('.modal .cmp-panel:has-text("Alternativas para a linha") .alt-row', { timeout: 60000 });
  ok(await page.locator('.modal .cmp-panel:has-text("Alternativas para a linha") .alt-row').count() >= 1, 'alternativas de status para a linha');
  const tipOk = await page.locator('.modal .gem-casa .gem-ico img').first().evaluate((i) => i.complete && i.naturalWidth > 0);
  ok(tipOk, 'ícone original na casa da gema');
  await close();

  // 5) desfazer a edição da gema
  const hashA = await page.evaluate(() => location.hash);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(700);
  const hashB = await page.evaluate(() => location.hash);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(700);
  ok(hashA !== hashB && (await page.evaluate(() => location.hash)) === hashA, 'desfazer/refazer a edição de gema');

  // 6) persistência e link: recarregar mantém as gemas
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(1200);
  ok((await page.locator('.slot .b-gems img').count()) === badges, 'gemas mantidas ao recarregar (link/LocalStorage)');

  // 7) Analisar build com gemas
  await page.locator('button:has-text("Analisar build")').click(); await page.waitForSelector('.diag', { timeout: 120000 });
  const diagTxt = await page.locator('.modal').innerText();
  ok(/gema|Gema/.test(diagTxt), 'Analisar build fala das gemas');
  ok(/Contribuição das gemas/.test(diagTxt) && /Todas juntas/.test(diagTxt), 'Analisar build: contribuição conjunta e individual das gemas');
  ok(/Atributos das gemas/.test(diagTxt) && /flexível/.test(diagTxt), 'Analisar build: atributos essenciais, complementares e flexíveis');
  ok(!/Linhas de gema sem efeito no combate/.test(diagTxt), 'Analisar build: linha flexível não aparece como problema');
  await close();

  // 8) PNG completa com gemas
  await page.locator('.topbar button:has-text("Exportar")').click();
  await page.getByRole('tab', { name: 'Imagem PNG' }).click();
  await page.waitForSelector('.png-preview', { timeout: 30000 });
  await page.getByRole('radio', { name: 'Completa' }).click(); await page.waitForTimeout(300); await page.waitForSelector('.png-preview', { timeout: 30000 });
  const dimC = await page.locator('.modal .num:has-text("px")').innerText();
  ok(/1840 × \d+/.test(dimC) && +dimC.split('×')[1].replace(/\D/g, '') > 1500, `PNG completa com as linhas das gemas (${dimC})`);
  await close();

  // 9) sem gemas: build sem gemas continua sem selos
  await page.locator('[aria-label="raridade máxima das gemas"] button:has-text("Sem")').click();
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src).length);
  ok(broken === 0, 'nenhuma imagem quebrada');
  ok(errs.length === 0, 'nenhum erro no console ' + errs.slice(0, 2).join(' | '));
  void dps;
  return log.join('\n');
}
