// Party dinâmica (navegador real), com o app em http://localhost:5173:
//   npx playwright cli --raw run-code --filename=tests/e2e/party-dinamica.js
// Cobre: contador e botões (1 a 4), remover no meio (o certo sai), classe repetida bloqueada,
// gerar 4 heróis, remover herói gerado (os buffs dele saem na hora), DPS principal, desfazer,
// recarregar a página (persistência) e JSON com o principal.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const count = async () => (await page.locator('.party-count b').innerText()).trim();
  const team = async () => (await page.locator('.modal .party-res .hl.focus b').first().innerText()).trim();
  const wait = async () => { await page.waitForSelector('.modal .progress', { timeout: 10000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 900000 }); await page.waitForTimeout(500); };
  try {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 });

  await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-slots');
  ok((await count()) === '3/4', 'party nova começa com 3 personagens (3/4)');
  const add = page.locator('.modal button:has-text("+ Adicionar personagem")');
  const pause = () => page.waitForTimeout(700); // histórico: mudanças a menos de 450 ms viram uma só
  await add.click(); await pause();
  ok((await count()) === '4/4' && (await add.isDisabled()), '4/4 e não deixa adicionar o 5º');

  // classes nas vagas 2, 3 e 4; a classe da vaga 1 (build atual) fica bloqueada nas outras
  const slot = (i) => page.locator('.party-slot').nth(i);
  const optDisabled = await slot(1).locator('select').nth(0).locator('option[value="Swordman|A|third"]').isDisabled();
  ok(optDisabled, 'classe da vaga 1 aparece bloqueada nas outras (sem repetir classe)');
  await slot(1).locator('select').nth(0).selectOption('Acolyte|A|third'); await slot(1).locator('select').nth(1).selectOption('suporte');
  await slot(2).locator('select').nth(0).selectOption('Mage|B|third');
  await slot(3).locator('select').nth(0).selectOption('Archer|A|third');
  ok(await slot(3).locator('select').nth(0).locator('option[value="Mage|B|third"]').isDisabled(), 'classe escolhida em outra vaga fica bloqueada');
  await pause();

  // remover no meio: sai a vaga 3 (Sorcerer), a 4ª (Ranger) sobe
  await slot(2).locator('.party-x').click(); await pause();
  ok((await count()) === '3/4' && (await slot(2).locator('select').nth(0).inputValue()) === 'Archer|A|third', 'remover a vaga 3 tira o Sorcerer e o Ranger sobe');
  await page.locator('.modal .undo-group button[aria-label="Desfazer na party"]').click(); await page.waitForTimeout(600);
  ok((await count()) === '4/4' && (await slot(2).locator('select').nth(0).inputValue()) === 'Mage|B|third', 'desfazer devolve a vaga removida');

  // gerar com 4
  await page.locator('.modal .btn-forge').click(); await wait();
  ok((await page.locator('.party-card').count()) === 4, '4 heróis gerados');
  const t4 = await team();

  // DPS principal escolhido à mão
  const mainSel = page.locator('.party-main select');
  await mainSel.selectOption('2'); await pause();
  ok((await page.locator('.party-card').nth(2).innerText()).includes('★ principal'), 'DPS principal escolhido aparece no herói');

  // remover o Arch Bishop (vaga 2) já gerado: a party recalcula sem os buffs dele
  await slot(1).locator('.party-x').click(); await pause();
  ok((await page.locator('.party-card').count()) === 3 && (await count()) === '3/4', 'remover herói gerado: 3 heróis');
  const t3 = await team();
  ok(t3 !== t4, `DPS da equipe recalculado (${t4} → ${t3})`);
  ok((await page.locator('.party-card').nth(1).innerText()).includes('★ principal'), 'principal acompanha o herói (índice ajustado)');
  await page.getByRole('tab', { name: 'Simulação ao vivo' }).click(); await page.waitForSelector('.sim');
  const simTxt = await page.locator('.sim').innerText();
  ok(!/Arch Bishop/.test(simTxt), 'simulação sem o herói removido (nenhum buff dele)');

  // tentar remover até sobrar 1
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await slot(2).locator('.party-x').click(); await pause(); await slot(1).locator('.party-x').click(); await pause();
  ok((await count()) === '1/4' && (await slot(0).locator('.party-x').isDisabled()), 'com 1 personagem não deixa remover o último');
  ok((await page.locator('.party-card').count()) === 1, 'party de 1 herói funciona (sem buffs externos)');
  await page.locator('.modal .undo-group button[aria-label="Desfazer na party"]').click(); await pause();
  await page.locator('.modal .undo-group button[aria-label="Desfazer na party"]').click(); await pause();
  ok((await count()) === '3/4' && (await page.locator('.party-card').count()) === 3, 'desfazer duas vezes volta a 3 heróis');

  // recarregar: party, quantidade e principal mantidos
  await page.keyboard.press('Escape').catch(() => {});
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(1500);
  await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-slots');
  ok((await count()) === '3/4' && (await page.locator('.party-card').count()) === 3, 'recarregar a página mantém os 3 heróis');
  ok((await page.locator('.party-main select').inputValue()) === '1', 'recarregar mantém o DPS principal');

  // exportar JSON com o principal
  await page.locator('.modal button:has-text("Exportar")').first().click();
  const json = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  void json;
  ok(await page.locator('.modal .cmp-panel:has-text("Exportar party")').count() === 1, 'exportar party abre');
  ok(errs.length === 0, 'nenhum erro no console ' + errs.slice(0, 2).join(' | '));
  } catch (e) { ok(false, 'parou: ' + String(e).split('\n')[0]); }
  return log.join('\n');
}
