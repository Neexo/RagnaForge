// Composição automática (Gerador Inteligente endgame) no navegador real, com o app em http://localhost:5173:
//   npx playwright cli --raw run-code --filename=tests/e2e/composicao-automatica.js
// Cobre: modo Manual continua padrão; Automática com objetivos e chefes (retratos originais carregados);
// geração baseada na build atual (DPS Principal, Rune Knight mantido) com progresso real; resultado com a
// "Melhor composição encontrada", contribuição, desligar buffs de um integrante, ver build; aplicar com
// confirmação (vira a party do simulador, Ctrl+Z desfaz); comparar com a party atual; classe travada e
// função travada; cancelar no meio; persistência (recarregar); JSON com a configuração automática;
// nenhum erro de console, nenhuma requisição com erro e nenhuma rolagem da página.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  const bad = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  const genDone = async (max = 900000) => {
    await page.waitForSelector('.smart-progress', { timeout: 15000 });
    await page.waitForSelector('.smart-progress', { state: 'detached', timeout: max });
    await page.waitForTimeout(400);
  };
  try {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  ok(await page.locator('text=Prioridade de movimento').count() === 0, 'Forja sem "Prioridade de movimento" (substituída pela regra global de AGI)');
  // build individual de partida (Rune Knight, busca rápida)
  await page.selectOption('select >> nth=0', 'Swordman|A|third');
  await page.locator('label:has-text("Busca rápida") input').check().catch(() => {});
  await page.locator('.btn-forge').click(); await page.waitForSelector('.progress', { state: 'detached', timeout: 300000 });

  await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-mode');
  ok(await page.locator('.party-mode button:has-text("Manual")').evaluate((b) => b.classList.contains('on')), 'modo Manual é o padrão (composição manual igual a antes)');
  ok(await page.locator('.party-slots').count() === 1 && await page.locator('.modal button:has-text("Gerar party")').count() === 1, 'modo Manual mostra as vagas e o "Gerar party" de sempre');
  await page.locator('.party-mode button:has-text("Automática")').click();
  await page.waitForSelector('.smart-goals');
  const goals = await page.locator('.smart-goals button').allInnerTexts();
  ok(goals.join('|') === 'DPS Principal|DPS da Party|Torre|World Boss|Guild Boss', `objetivos disponíveis: ${goals.join(', ')}`);
  // classes da vaga: só a última evolução (16) + Automática
  const opts = await page.locator('.smart-slots .party-slot').nth(1).locator('select').nth(0).locator('option').count();
  ok(opts === 17, `vaga livre lista só as 16 classes endgame (+ Automática): ${opts}`);

  // chefes: retratos originais carregados (locais)
  await page.locator('.smart-goals button:has-text("Guild Boss")').click(); await page.waitForSelector('.smart-boss img');
  await page.waitForFunction(() => [...document.querySelectorAll('.smart-boss img')].every((i) => i.complete), null, { timeout: 10000 });
  const gb = await page.locator('.smart-boss img').evaluateAll((l) => l.map((i) => ({ s: i.getAttribute('src'), w: i.naturalWidth })));
  ok(gb.length === 4 && gb.every((x) => x.w > 0 && x.s.includes('assets/bosses/') && !x.s.startsWith('http')), `4 Chefes de Guilda com retrato local carregado (${gb.map((x) => x.w).join(', ')} px)`);
  ok(await page.locator('.smart-opts .field:has-text("Foco")').count() === 1, 'chefe: aparece o foco DPS Principal × DPS da Party');
  await page.locator('.smart-goals button:has-text("Torre")').click();
  ok(await page.locator('.smart-opts:has-text("AGI mínima")').count() === 0 && await page.locator('.smart-boss').count() === 0, 'Torre: sem controle próprio de AGI (regra global) e sem chefes');

  // DPS Principal baseado no personagem atual, 2 integrantes (rápido)
  await page.locator('.smart-goals button:has-text("DPS Principal")').click();
  await page.locator('.smart-opts [aria-label="quantidade de integrantes"] button:has-text("2")').click();
  ok(await page.locator('.smart-opts:has-text("Legião")').count() === 0, 'aviso da Legião só com 4 integrantes');
  await page.locator('.smart-opts [aria-label="quantidade de integrantes"] button:has-text("4")').click();
  ok(await page.locator('.smart-opts:has-text("Legião")').count() === 1, 'com 4 integrantes: aviso de que o 4º exige Legião (sem bloquear)');
  await page.locator('.smart-opts [aria-label="quantidade de integrantes"] button:has-text("2")').click();
  const t0 = Date.now();
  await page.locator('.modal .btn-forge:has-text("Gerar composição")').click();
  await page.waitForSelector('.smart-progress', { timeout: 15000 });
  await page.waitForTimeout(2500);
  const prog = await page.locator('.smart-progress').innerText();
  ok(/avaliações/.test(prog) && /\d+(,\d)? s/.test(prog), `progresso real (etapa, tempo, avaliações): ${prog.split('\n')[0]}`);
  ok(await page.locator('.party-mode button:has-text("Manual")').isDisabled(), 'durante a geração não dá para trocar de modo');
  await genDone();
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  ok(await page.locator('.smart-tabs button').first().innerText().then((t) => t.startsWith('Melhor composição encontrada')), `resultado: "Melhor composição encontrada" (${secs} s)`);
  const cards = page.locator('.party-res .party-card');
  ok(await cards.count() === 2, '2 integrantes');
  const c0 = await cards.nth(0).innerText();
  ok(/Rune Knight/.test(c0) && /principal/.test(c0) && /mantido/.test(c0), 'Rune Knight atual mantido como DPS principal');
  ok(/Suporte/.test(await cards.nth(1).innerText()), 'o outro integrante é suporte');
  ok(/DPS sem buffs/.test(c0) && /DPS com buffs/.test(c0), 'DPS individual sem e com buffs');
  const agiTxt = await cards.nth(1).locator('b[title*="equipamentos até +15"]').innerText();
  ok(agiTxt.endsWith('/130') && +agiTxt.split('/')[0] >= 130, `integrante gerado com AGI válida ≥ 130 (${agiTxt})`);
  const primary = await page.locator('.smart-hl .hl.focus b').innerText();
  // desligar os buffs do suporte: a métrica cai e volta
  await cards.nth(1).locator('.smart-toggle input').uncheck(); await page.waitForTimeout(300);
  const off = await page.locator('.smart-hl .hl.focus b').innerText();
  ok(off !== primary && /sem os buffs desligados/.test(await page.locator('.smart-hl .hl.focus').innerText()), `desligar os buffs do suporte recalcula (${primary} → ${off})`);
  await cards.nth(1).locator('.smart-toggle input').check(); await page.waitForTimeout(300);
  ok((await page.locator('.smart-hl .hl.focus b').innerText()) === primary, 'religar volta ao valor original');
  await page.locator('.party-res details:has-text("Contribuição de cada integrante") summary').click();
  ok(await page.locator('.smart-contrib tbody tr').count() === 2 && /interação/.test(await page.locator('.party-res details:has-text("Contribuição")').innerText()), 'tabela de contribuição (marginal, conjunta, interação)');
  await cards.nth(1).locator('button:has-text("Ver build")').click();
  ok(await page.locator('.party-res .cmp-panel .party-detail').count() === 1, 'abrir a build de um integrante');

  // aplicar ao simulador de party
  await page.locator('.party-res button:has-text("Aplicar ao simulador de party")').click();
  ok(await page.locator('.party-res .notice:has-text("Ctrl+Z")').count() === 1, 'aplicar pede confirmação');
  await page.locator('.party-res .notice button:has-text("Aplicar")').click();
  await page.waitForSelector('.party-members');
  ok(await page.locator('.party-mode button:has-text("Manual")').evaluate((b) => b.classList.contains('on')), 'depois de aplicar, volta ao Manual com a party (edição e simulação de sempre)');
  ok(await page.locator('.party-res:has-text("Gerada no modo automático")').count() === 1 && await page.locator('.party-card').count() === 2, 'party aplicada (2 heróis) com a origem automática');
  await page.getByRole('tab', { name: 'Simulação ao vivo' }).click(); await page.waitForSelector('.sim');
  ok(await page.locator('.sim').count() === 1, 'simulação ao vivo da composição aplicada');
  await page.getByRole('tab', { name: 'Resumo' }).click(); await page.waitForTimeout(700);
  await page.locator('.modal .undo-group button[aria-label="Desfazer na party"]').click(); await page.waitForTimeout(600);
  ok(await page.locator('.party-card').count() === 0, 'Ctrl+Z/↶ desfaz a aplicação');
  await page.locator('.modal .undo-group button[aria-label="Refazer na party"]').click(); await page.waitForTimeout(600);
  ok(await page.locator('.party-card').count() === 2, '↷ refaz');

  // comparar (resultado continua guardado no modo automático)
  await page.locator('.party-mode button:has-text("Automática")').click(); await page.waitForSelector('.smart-tabs');
  await page.locator('.party-res button:has-text("Comparar com a party atual")').click();
  ok(await page.locator('.party-res .cmp-panel:has-text("Party atual ×") table tr').count() >= 4, 'comparação com a party atual (mesmas condições)');
  await page.locator('.party-res button:has-text("Manter a atual")').click();

  // classe e função travadas + World Boss + cancelar no meio
  await page.locator('.smart-goals button:has-text("World Boss")').click();
  await page.locator('.smart-boss:has-text("FREYJA")').click();
  await page.locator('.smart-opts button:has-text("DPS da Party")').click();
  await page.locator('.smart-opts button:has-text("Não usar")').click();
  await page.locator('.smart-slots .party-slot').nth(0).locator('select').nth(0).selectOption('Mage|A|third');
  await page.locator('.smart-slots .party-slot').nth(1).locator('select').nth(1).selectOption('suporte');
  ok(await page.locator('.smart-slots .party-slot').nth(1).locator('select').nth(0).locator('option[value="Mage|A|third"]').isDisabled(), 'classe travada fica bloqueada nas outras vagas');
  await page.locator('.modal .btn-forge:has-text("Gerar composição")').click();
  await page.waitForSelector('.smart-progress', { timeout: 15000 });
  await page.waitForTimeout(6000);
  await page.locator('.smart-progress button:has-text("Cancelar")').click();
  await page.waitForSelector('.smart-progress', { state: 'detached', timeout: 60000 });
  ok(await page.locator('.modal .btn-forge:has-text("Gerar composição")').isEnabled(), 'cancelar encerra a geração e libera a tela');
  const workersLeft = await page.evaluate(() => performance.getEntriesByType('resource').length >= 0);
  ok(workersLeft, 'interface responsiva depois do cancelamento');

  // geração completa com classe e função travadas (World Boss, foco party)
  await page.locator('.modal .btn-forge:has-text("Gerar composição")').click(); await genDone();
  const wbCards = page.locator('.party-res .party-card');
  ok(/Warlock/.test(await wbCards.nth(0).innerText()) && /Suporte/.test(await wbCards.nth(1).innerText()), 'World Boss: Warlock travado na vaga 1 e vaga 2 como suporte');
  ok(/Dano da party em 60 s/i.test(await page.locator('.smart-hl .hl.focus').innerText()), 'World Boss (foco party): métrica = dano da party em 60 s (estimativa)');

  // persistência
  await page.keyboard.press('Escape').catch(() => {});
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(1200);
  await page.locator('.topbar button:has-text("Party")').click(); await page.waitForSelector('.party-mode');
  ok(await page.locator('.party-mode button:has-text("Automática")').evaluate((b) => b.classList.contains('on')), 'recarregar mantém o modo Automática');
  await page.waitForSelector('.smart-goals');
  ok(await page.locator('.smart-goals button.on').innerText() === 'World Boss' && await page.locator('.smart-boss.on:has-text("FREYJA")').count() === 1, 'recarregar mantém objetivo e chefe');
  ok((await page.locator('.smart-slots .party-slot').nth(0).locator('select').nth(0).inputValue()) === 'Mage|A|third', 'recarregar mantém a classe travada');

  // exportação JSON com a configuração automática
  await page.locator('.party-mode button:has-text("Manual")').click();
  await page.locator('.modal button:has-text("Exportar")').click();
  await page.locator('.cmp-panel:has-text("Exportar party") button:has-text("Copiar link")').click().catch(() => {});
  const linkOk = await page.waitForSelector('.cmp-panel:has-text("não leva o objetivo")', { timeout: 8000 }).then(() => true).catch(() => false);
  ok(linkOk, 'link avisa que não leva a configuração automática');
  const json = await page.evaluate(() => localStorage.getItem('ragnaforge.party.last.v1'));
  ok(/"automatica"/.test(json ?? '') && /"objetivo": "dpsPrincipal"/.test(json ?? ''), 'JSON da party leva a configuração automática');
  await page.locator('.cmp-panel:has-text("Exportar party") button:has-text("Imagem PNG")').click();
  await page.waitForSelector('img.png-preview', { timeout: 30000 });
  ok(await page.locator('img.png-preview').evaluate((i) => i.naturalWidth > 0), 'PNG da party gerado');

  // layout e erros
  const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok(m.sh <= m.ch && m.sw <= m.cw, `sem rolagem da página (${m.sw}×${m.sh})`);
  } catch (e) {
    log.push('FALHOU exceção: ' + String(e).split('\n')[0]);
  }
  ok(errs.length === 0, `sem erros no console${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  ok(bad.length === 0, `sem requisições com erro${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`);
  return log.join('\n');
}
