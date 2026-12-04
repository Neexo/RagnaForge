// Teste de interface (navegador real) das funções novas. Com o app em http://localhost:5173:
//   npx playwright cli open about:blank
//   npx playwright cli --raw run-code --filename=tests/e2e/novas-funcoes.js
// Cobre: indicador principal por objetivo, resumo expansível, comparação de peça
// (sem equipar antes de confirmar), alternativas por slot e filtro de raridade próprio,
// comparação de cartas, comparar builds, desfazer/refazer (inclusive uma geração
// inteira) e atalhos, exportação PNG resumida/completa e rolagem da página.
async page => {
  const log = [];
  const ok = (cond, msg) => log.push(`${cond ? 'OK ' : 'FALHOU '} ${msg}`);
  const mainLabel = () => page.locator('.dps-box .lab').innerText();
  const weapon = () => page.evaluate(() => document.querySelectorAll('.slot')[5]?.querySelector('.s-name')?.textContent ?? '');
  const gen = async () => { await page.locator('.btn-forge').first().click(); await page.waitForSelector('.progress', { timeout: 10000 }); await page.waitForSelector('.progress', { state: 'detached', timeout: 180000 }); await page.waitForTimeout(700); };
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Acolyte|A|third');

  // 1) indicador principal muda com o objetivo
  const labels = {};
  for (const o of ['dps', 'suporte', 'cura', 'tanque']) { await page.selectOption('select >> nth=1', o); labels[o] = await mainLabel(); }
  ok(/DPS/i.test(labels.dps) && /Potência/i.test(labels.suporte) && /Cura/i.test(labels.cura) && /Vida efetiva.*físico/i.test(labels.tanque), 'indicador principal por objetivo: ' + JSON.stringify(labels));

  // 2) gerar (suporte) e desfazer a geração inteira de uma vez
  await page.selectOption('select >> nth=1', 'suporte');
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  const w0 = await weapon();
  await gen();
  const w1 = await weapon();
  ok(w1 && w1 !== w0, `gerou build (arma: ${w1})`);
  const summary = await page.locator('.notice .summary').first().locator('li').count();
  ok(summary <= 3 && (await page.locator('details.more').count()) === 1, `resumo mostra ${summary} itens e tem "ver justificativa completa"`);
  await page.locator('details.more > summary').click();
  ok((await page.locator('details.more[open] li').count()) > 0, 'justificativa completa abre');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok((await weapon()) === w0, 'Ctrl+Z desfaz a geração inteira de uma vez');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(300);
  ok((await weapon()) === w1, 'Ctrl+Y refaz');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(300);
  ok((await weapon()) === w1, 'Ctrl+Shift+Z refaz');
  ok(await page.getByRole('button', { name: 'Refazer' }).isDisabled(), 'botão Refazer desabilitado sem nada para refazer');

  // 3) comparação de peça: clicar não equipa; confirmar equipa
  await page.locator('.slot').nth(5).click();
  await page.waitForSelector('.modal .picker-list');
  const cand = page.locator('.modal .picker-list .pick:not(.on)').nth(2);
  const candName = (await cand.locator('.rtext').innerText()).trim();
  await cand.hover(); await page.waitForTimeout(250);
  ok(await page.locator('.tip:has-text("Comparado à atual")').count() > 0, 'tooltip mostra a comparação rápida');
  await cand.click();
  await page.waitForSelector('.cmp-panel');
  ok((await weapon()) === w1, 'clicar na peça NÃO equipa (só compara)');
  const deltas = await page.locator('.cmp-panel .delta-t tbody tr').count();
  const colors = await page.locator('.cmp-panel .delta-t td.up, .cmp-panel .delta-t td.down').count();
  ok(deltas > 0 && colors > 0, `painel de comparação: ${deltas} indicadores, ${colors} coloridos; rel ${await page.locator('.cmp-panel .rel').first().innerText()}`);
  await page.locator('.cmp-panel button:has-text("Equipar esta peça")').click(); await page.waitForTimeout(300);
  ok((await page.locator('.modal .row b.rtext').first().innerText()).trim() === candName, `confirmar equipa ${candName}`);

  // 4) alternativas: top 5, ordenadas, filtro "Até lendários" (filtro próprio da janela, separado da forja)
  await page.locator('.modal button:has-text("Melhores alternativas")').click();
  await page.waitForSelector('.alt-row', { timeout: 20000 });
  const rels = await page.locator('.cmp-panel .alt-row .rel').allInnerTexts();
  const nums = rels.map((r) => parseFloat(r.replace(/[^0-9,]/g, '').replace(',', '.')));
  ok(rels.length === 5 && nums.every((v, i) => i === 0 || nums[i - 1] >= v), 'alternativas (5, ordenadas): ' + rels.join(' '));
  await page.locator('.cmp-panel [aria-label="raridade das alternativas"] button:has-text("Até lendários")').click();
  await page.waitForTimeout(200); await page.waitForSelector('.alt-row', { timeout: 20000 });
  const myth = await page.locator('.cmp-panel .alt-row .rtext.r-mythic').count();
  ok(myth === 0, 'filtro "Até lendários" não mostra míticas');
  const before = await weapon();
  await page.locator('.alt-row').first().locator('button:has-text("Equipar")').click(); await page.waitForTimeout(300);
  ok((await weapon()) !== before, 'equipar pela lista troca a peça');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  ok((await weapon()) === before, 'Ctrl+Z desfaz a troca pela lista');

  // 5) comparação de cartas
  const cmpCards = page.locator('.modal .linkish:has-text("comparar cartas")');
  if (await cmpCards.count()) {
    await cmpCards.first().click();
    await page.waitForSelector('.cmp-panel:has-text("Cartas para o encaixe") .alt-row', { timeout: 20000 });
    ok(true, 'comparação de cartas lista ' + (await page.locator('.cmp-panel:has-text("Cartas para o encaixe") .alt-row').count()) + ' cartas');
  } else ok(true, 'arma sem encaixe de carta (comparação de cartas não se aplica)');
  await page.locator('.modal header button[aria-label="Fechar"]').click();

  // 6) comparar builds: captura referência, muda, compara
  await page.locator('.topbar button:has-text("Comparar")').click();
  await page.locator('.modal button:has-text("Capturar a build atual")').click();
  await page.locator('.modal header button[aria-label="Fechar"]').click();
  await page.selectOption('select >> nth=1', 'dps');
  await gen();
  await page.locator('.topbar button:has-text("Comparar")').click();
  await page.waitForSelector('.cmp-t');
  const diffRows = await page.locator('.cmp-t tr.diff').count();
  const wins = await page.locator('.cmp-t td.win').count();
  ok(diffRows > 0 && wins > 0, `comparar builds: ${diffRows} linhas diferentes destacadas, ${wins} vitórias marcadas; B/A = ${await page.locator('.cmp-mid b').innerText()}`);
  await page.locator('.modal button:has-text("⇄ trocar")').click();
  ok(true, 'trocar ordem: ' + (await page.locator('.cmp-mid b').innerText()));
  await page.locator('.modal header button[aria-label="Fechar"]').click();

  // 7) exportação PNG resumida e completa (com prévia)
  await page.locator('.topbar button:has-text("Exportar")').click();
  await page.getByRole('tab', { name: 'Imagem PNG' }).click();
  await page.waitForSelector('.png-preview', { timeout: 30000 });
  const dimR = await page.locator('.modal .num:has-text("px")').innerText();
  await page.getByRole('radio', { name: 'Completa' }).click();
  await page.waitForTimeout(200); await page.waitForSelector('.png-preview', { timeout: 30000 });
  const dimC = await page.locator('.modal .num:has-text("px")').innerText();
  ok(/^1536 × \d+/.test(dimR) && /^1840 × \d+/.test(dimC) && +dimC.split('×')[1].replace(/\D/g, '') > +dimR.split('×')[1].replace(/\D/g, ''), `PNG resumida ${dimR}, completa ${dimC}`);
  const dl = page.waitForEvent('download', { timeout: 10000 });
  await page.locator('.modal button:has-text("Salvar PNG")').click();
  ok(/\.png$/.test((await dl).suggestedFilename()), 'Salvar PNG baixa o arquivo ' + (await dl).suggestedFilename());
  await page.locator('.modal header button[aria-label="Fechar"]').click();

  // 8) sem rolagem da página
  const scroll = await page.evaluate(() => [document.documentElement.scrollHeight > innerHeight + 1, document.documentElement.scrollWidth > innerWidth + 1]);
  ok(!scroll[0] && !scroll[1], 'sem rolagem da página: ' + JSON.stringify(scroll));
  return log.join('\n');
}
