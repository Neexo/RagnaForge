// Teste de interface da party (navegador real). Com o app em http://localhost:5173:
//   npx playwright cli --raw run-code --filename=tests/e2e/party.js
// Cobre: party parcialmente configurada a partir da build atual, travar herói e gerar de
// novo, exportar PNG (com prévia), salvar/recarregar/carregar e abrir um herói no simulador.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const wait = async () => { await page.waitForSelector('.modal .progress', { timeout: 10000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 400000 }); await page.waitForTimeout(400); };
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 180000 }); await page.waitForTimeout(500);
  const mainJob = await page.locator('.stage-job').first().innerText();

  await page.locator('.topbar button:has-text("Party")').click();
  await page.waitForSelector('.party-slots');
  const slot2 = page.locator('.party-slot').nth(1), slot3 = page.locator('.party-slot').nth(2);
  await slot2.locator('select').nth(0).selectOption('Acolyte|A|third'); await slot2.locator('select').nth(1).selectOption('suporte');
  await slot3.locator('select').nth(0).selectOption('Mage|B|third');
  const t0 = Date.now();
  await page.locator('.modal .btn-forge').click(); await wait();
  const jobs = await page.locator('.party-card b.gold-t').allInnerTexts();
  ok(jobs.length === 3 && jobs[1] === 'Arch Bishop', `party parcial em ${((Date.now() - t0) / 1000).toFixed(1)} s: ${jobs.join(' + ')} (principal ${mainJob})`);
  ok(/Suporte/.test(await page.locator('.party-card').nth(1).locator('> .faint').first().innerText()), 'função escolhida (Suporte) respeitada');

  // travar o 3º e gerar de novo: ele continua igual
  const before3 = await page.locator('.party-card').nth(2).locator('.kv-mini').innerText();
  await page.locator('.party-card').nth(2).locator('button:has-text("Travar")').click();
  await page.locator('.modal .btn-forge').click(); await wait();
  ok((await page.locator('.party-card').nth(2).locator('.kv-mini').innerText()) === before3, 'herói travado preservado ao gerar de novo');

  // exportar PNG
  await page.locator('.modal button:has-text("Exportar")').first().click();
  await page.locator('.cmp-panel button:has-text("Imagem PNG")').click();
  await page.waitForSelector('.cmp-panel .png-preview', { timeout: 30000 });
  const size = await page.locator('.cmp-panel .png-preview').evaluate((i) => [i.naturalWidth, i.naturalHeight]);
  ok(size[0] === 1600 && size[1] > 800, 'PNG da party ' + size.join('×'));
  await page.locator('.cmp-panel button:has-text("fechar")').click();

  // salvar, recarregar, carregar
  await page.locator('.modal button:has-text("Salvar / Carregar")').click();
  await page.locator('.cmp-panel input').fill('abismo teste');
  await page.locator('.cmp-panel button:has-text("Salvar atual")').click();
  await page.goto('http://localhost:5173/'); await page.waitForSelector('.btn-forge');
  log.push('   (após recarregar: ' + (await page.locator('.stage-job').first().innerText()).split(/\n/)[0] + ', desfazer ' + ((await page.getByRole('button', { name: 'Desfazer' }).isDisabled()) ? 'desabilitado' : 'habilitado') + ')');
  await page.locator('.topbar button:has-text("Party")').click();
  ok((await page.locator('.party-card b.gold-t').allInnerTexts()).join() === jobs.join(), 'party continua após recarregar a página');
  await page.locator('.modal button:has-text("Salvar / Carregar")').click();
  ok(await page.locator('.saved-row:has-text("abismo teste")').count() === 1, 'party salva aparece na lista');
  await page.locator('.saved-row:has-text("abismo teste") button:has-text("Carregar")').click();

  // abrir herói no simulador (com confirmação) e desfazer
  await page.locator('.party-card').nth(1).locator('button:has-text("Abrir no simulador")').click();
  await page.locator('.party-card .notice button:has-text("Abrir")').click();
  await page.waitForTimeout(400);
  ok((await page.locator('.stage-job').first().innerText()).startsWith('Arch Bishop'), 'herói aberto no simulador');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  const back = (await page.locator('.stage-job').first().innerText()).split(/\n/)[0];
  ok(back === mainJob.split(/\n/)[0], 'Ctrl+Z volta para a build anterior (' + back + ')');
  return log.join('\n');
}
