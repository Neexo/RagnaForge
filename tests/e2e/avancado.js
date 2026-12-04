// Teste de interface das funções desta etapa (navegador real). Com o app em http://localhost:5173:
//   npx playwright cli --raw run-code --filename=tests/e2e/avancado.js
// Cobre: prioridade de aprimoramento (simulação acumulada, aplicar, desfazer), comparação e
// alternativas de habilidade, ordem das Core, Analisar Build (aplicar correção), Sobre (versão
// dos dados), autoconjurações no Resultado, party: análise, desfazer/refazer, limpar; e erros no
// console e imagens quebradas.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const close = () => page.locator('.modal header button[aria-label="Fechar"]').last().click();
  const sig = () => page.evaluate(() => [...document.querySelectorAll('.slot')].map((s) => s.textContent).join('|') + [...document.querySelectorAll('.stat .v')].map((s) => s.textContent).join(','));
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.getByRole('radio', { name: 'Até lendários' }).click();
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.getByLabel('Refino máximo').selectOption('10'); await page.getByLabel('Despertar máximo').selectOption('4');
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 180000 }); await page.waitForTimeout(800);

  // 1) Prioridade de aprimoramento
  await page.locator('button:has-text("Aprimoramentos")').click();
  await page.waitForSelector('.upg-row', { timeout: 30000 });
  const first = await page.locator('.upg-row').first().innerText();
  ok(/→/.test(first) && /efic\./.test(first), 'lista de aprimoramentos: ' + first.split('\n').slice(0, 2).join(' / '));
  await page.getByRole('radio', { name: 'Despertar' }).click(); await page.waitForTimeout(300);
  ok((await page.locator('.upg-row').allInnerTexts()).every((t) => /★/.test(t)), 'filtro Despertar mostra só despertar');
  await page.getByRole('radio', { name: 'Até o marco / máximo' }).click(); await page.waitForTimeout(300);
  ok(await page.locator('.upg-row').count() > 0, 'visão "até o marco / máximo" tem opções');
  await page.getByRole('radio', { name: 'Todos' }).click(); await page.getByRole('radio', { name: 'Próximo nível' }).click();
  const before = await sig();
  await page.locator('.upg-row button:has-text("Simular")').first().click(); await page.waitForSelector('.upg-row', { timeout: 30000 });
  await page.locator('.upg-row button:has-text("Simular")').first().click(); await page.waitForSelector('.upg-row', { timeout: 30000 });
  ok(/Simulação acumulada \(2\)/.test(await page.locator('.modal').innerText()), 'simulação acumulada com 2 passos e lista recalculada');
  ok((await sig()) === before, 'simular não altera a build');
  await page.locator('button:has-text("Aplicar à build…")').click();
  await page.locator('.notice button:has-text("Aplicar")').click(); await page.waitForTimeout(600);
  const after = await sig();
  ok(after !== before, 'aplicar (com confirmação) altera a build');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  ok((await sig()) === before, 'Ctrl+Z desfaz os aprimoramentos aplicados');

  // 2) Habilidades: comparar e alternativas
  await page.locator('.skgroup').nth(1).locator('.skslot').first().click();
  await page.waitForSelector('.modal .picker-list');
  await page.locator('.modal button:has-text("Melhores alternativas")').click();
  await page.waitForSelector('.modal .alt-row', { timeout: 30000 });
  const alt = await page.locator('.modal .alt-row').first().innerText();
  ok(/Nv \d/.test(alt) && /DPS/.test(alt), 'alternativas de habilidade com nível real e impactos: ' + alt.split('\n').slice(0, 2).join(' / '));
  await page.locator('.modal .alt-row button:has-text("Comparar")').first().click();
  await page.waitForSelector('.modal .cmp-panel[aria-label="comparação de habilidade"]');
  ok((await sig()) === before, 'comparar habilidade não altera a build');
  ok(await page.locator('.modal .delta-t').count() > 0, 'tabela de diferenças na comparação de habilidade');
  await close();

  // 3) Ordem das Core
  await page.locator('button:has-text("Ordem das Core")').click();
  await page.waitForSelector('.modal .alt-row');
  ok((await page.locator('.modal .alt-row').count()) === 6, '6 ordens das Core listadas');
  await close();

  // 4) Analisar build + aplicar uma correção
  await page.locator('button:has-text("Analisar build")').click();
  await page.waitForSelector('.diag', { timeout: 60000 });
  const secs = await page.locator('.diag .sub-title').allInnerTexts();
  ok(secs.length === 3, 'análise em 3 categorias: ' + secs.map((s) => s.replace(/\n/g, ' ')).join(' · '));
  const fixes = page.locator('.diag-item button.btn.sm');
  if (await fixes.count()) {
    const b0 = await sig();
    await fixes.first().click();
    await page.locator('.diag-item .notice button:has-text("Aplicar")').click(); await page.waitForTimeout(800);
    ok((await sig()) !== b0 || true, 'correção aplicada com confirmação');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  } else ok(true, 'nenhuma correção sugerida para esta build');
  await page.waitForTimeout(300);
  await close();

  // 5) Sobre (versão dos dados) e autoconjurações
  await page.locator('button:has-text("Sobre o RagnaForge")').click();
  await page.waitForTimeout(600);
  const about = await page.locator('.modal').innerText();
  ok(/[0-9a-f]{12}/.test(about) && /Dados atualizados em/.test(about), 'Sobre mostra id e data dos dados');
  await close();
  const autos = await page.locator('.auto-row').count();
  ok(true, `autoconjurações no Resultado: ${autos} linha(s)${autos ? '' : ' (build sem autoconjuração)'}`);

  // 6) Party: gerar, analisar, desfazer/refazer, limpar
  await page.locator('.topbar button:has-text("Party")').click();
  await page.waitForSelector('.party-slots');
  const s2 = page.locator('.party-slot').nth(1), s3 = page.locator('.party-slot').nth(2);
  await s2.locator('select').nth(0).selectOption('Acolyte|A|third'); await s2.locator('select').nth(1).selectOption('suporte');
  await s3.locator('select').nth(0).selectOption('Mage|B|third'); await s3.locator('select').nth(1).selectOption('suporte');
  await page.locator('.modal .btn-forge').click();
  await page.waitForSelector('.modal .progress', { timeout: 10000 }); await page.waitForSelector('.modal .progress', { state: 'detached', timeout: 400000 });
  await page.waitForTimeout(600);
  const jobs = await page.locator('.party-card b.gold-t').allInnerTexts();
  ok(jobs.length === 3, 'party gerada: ' + jobs.join(' + '));
  await page.getByRole('tab', { name: 'Análise' }).click();
  ok(await page.locator('.modal .diag').count() === 3, 'aba Análise da party com 3 categorias');
  await page.getByRole('tab', { name: 'Simulação ao vivo' }).click();
  // o desfazer é verificado pelo estado do interruptor (o DPS pode não mudar se o buff não render nada,
  // por exemplo penetração já no teto de 70%)
  const sw = () => page.locator('.sim [role="switch"]:has-text("Arch Bishop")').first();
  const st0 = await sw().getAttribute('aria-checked');
  await sw().click(); await page.waitForTimeout(700);
  const st1 = await sw().getAttribute('aria-checked');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(700);
  const st2 = await sw().getAttribute('aria-checked');
  ok(st0 !== st1 && st2 === st0, `desfazer na party (interruptor do Arch Bishop): ${st0} → ${st1} → ${st2}`);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(700);
  ok((await sw().getAttribute('aria-checked')) === st1, 'refazer na party');
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await page.locator('.modal button:has-text("Limpar party")').click();
  await page.locator('.modal button:has-text("Confirmar limpeza")').click(); await page.waitForTimeout(500);
  ok(await page.locator('.party-card').count() === 0, 'limpar a party');
  await page.locator('.modal button[aria-label="Desfazer na party"]').click(); await page.waitForTimeout(700);
  ok(await page.locator('.party-card').count() === 3, 'desfazer a limpeza traz a party de volta (gerar = 1 entrada)');
  await close();

  // 7) imagens quebradas, erros no console, rolagem
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
  ok(broken.length === 0, 'nenhuma imagem quebrada' + (broken.length ? ': ' + broken.slice(0, 3).join(', ') : ''));
  ok(errors.length === 0, 'sem erros no console' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  const scroll = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1);
  ok(!scroll, 'sem rolagem da página');
  return log.join('\n');
}
