// Teste de interface: simulação de party em tempo real e edição vinculada.
//   npx playwright cli --raw run-code --filename=tests/e2e/party-sim.js
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const now = () => page.locator('.sim .hl:has-text("Agora") b').innerText();
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 180000 }); await page.waitForTimeout(500);
  await page.locator('.topbar button:has-text("Party")').click();
  await page.waitForSelector('.party-slots');
  const s2 = page.locator('.party-slot').nth(1), s3 = page.locator('.party-slot').nth(2);
  await s2.locator('select').nth(0).selectOption('Acolyte|A|third'); await s2.locator('select').nth(1).selectOption('suporte');
  await s3.locator('select').nth(0).selectOption('Acolyte|B|third'); await s3.locator('select').nth(1).selectOption('suporte');
  const t0 = Date.now();
  await page.locator('.modal .btn-forge').click();
  await page.waitForSelector('.modal .progress', { timeout: 10000 });
  const stages = new Set();
  while (await page.locator('.modal .progress').count()) { stages.add((await page.locator('.modal .spread .faint').first().innerText().catch(() => '')).replace(/\(\d+\/\d+\)/, '')); await page.waitForTimeout(700); }
  ok(true, `party RK + 2 suportes em ${((Date.now() - t0) / 1000).toFixed(1)} s; etapas: ${[...stages].filter(Boolean).join(' → ')}`);
  ok([...stages].some((x) => /Especializando/.test(x)), 'suportes especializados para o DPS principal');

  await page.getByRole('tab', { name: 'Simulação ao vivo' }).click();
  await page.waitForSelector('.sim');
  ok((await page.locator('.sim .chip.on').first().innerText()) === 'Rune Knight', 'analisa o DPS principal por padrão');
  const rows = await page.locator('.sim .sim-row .spread').allInnerTexts();
  ok(rows.length === 4, 'cenários: ' + rows.map((r) => r.replace(/\n/g, ' ')).join(' | '));
  const a = await now();
  await page.locator('.sim [role="switch"]:has-text("Arch Bishop")').first().click(); await page.waitForTimeout(200);
  const b = await now();
  ok(a !== b, `desligar o Arch Bishop: ${a} → ${b}`);
  await page.locator('.sim [role="switch"]:has-text("Arch Bishop")').first().click(); await page.waitForTimeout(200);
  ok((await now()) === a, 'religar volta ao valor');
  const buffSwitch = page.locator('.sim-buff:not(.na) [role="switch"]').first();
  const marg = await page.locator('.sim-buff:not(.na) b.num').first().innerText();
  await buffSwitch.click(); await page.waitForTimeout(200);
  ok((await now()) !== a, `desligar um buff (contribuição ${marg}) muda o DPS: ${a} → ${await now()}`);
  await buffSwitch.click(); await page.waitForTimeout(200);
  const avg = await page.locator('.sim .hl:has-text("médio") b').innerText();
  ok(true, `máximo ${a} · médio (est.) ${avg}`);
  const changed = await page.locator('.sim .delta-t tbody tr').count();
  ok(changed > 1, `antes/depois mostra ${changed} linhas`);
  await page.locator('.sim select').selectOption({ index: 3 }); await page.waitForTimeout(200);
  ok((await now()) !== a, 'trocar o alvo recalcula: ' + (await now()));

  // edição vinculada: abrir o Arch Bishop, tirar a arma e ver o Rune Knight mudar na party
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await page.locator('.party-card').nth(1).locator('button:has-text("Abrir no simulador")').click();
  await page.locator('.party-card .notice button:has-text("Abrir")').click();
  await page.waitForSelector('.party-link');
  ok(true, 'faixa de vínculo: ' + (await page.locator('.party-link').innerText()).split('\n')[0]);
  await page.locator('.slot').nth(5).click();
  await page.locator('.modal button:has-text("Tirar")').click();
  await page.waitForTimeout(300);
  await page.locator('.party-link button:has-text("Ver a party")').click();
  await page.getByRole('tab', { name: 'Simulação ao vivo' }).click();
  const c = await now();
  ok(c !== a, `sem a arma do Arch Bishop, o Rune Knight recebe menos: ${a} → ${c}`);
  await page.locator('.modal header button[aria-label="Fechar"]').click();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  await page.locator('.party-link button:has-text("Ver a party")').click();
  await page.getByRole('tab', { name: 'Simulação ao vivo' }).click();
  ok((await now()) === a, 'Ctrl+Z devolve a arma e a party volta ao valor anterior');
  const scroll = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1);
  ok(!scroll, 'sem rolagem da página');
  return log.join('\n');
}
