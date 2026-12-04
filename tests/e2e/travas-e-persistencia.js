// Teste de interface (navegador real): gera builds partindo de uma build vazia e
// confere o que a tela mostra. Uso, com o app rodando em http://localhost:5173:
//   npx playwright cli open about:blank
//   npx playwright cli --raw run-code --filename=tests/e2e/travas-e-persistencia.js
// Cobre: cadeados, limites de refino/despertar/míticos,
// recarregar a página, exportar/importar, gerações seguidas e troca de classe.
async page => {
  const log = [];
  page.on('dialog', (dl) => dl.accept());
  const snap = () => page.evaluate(() => ({
    weapon: document.querySelectorAll('.slot')[5]?.querySelector('.s-name')?.textContent,
    core1: document.querySelector('.skslot .nm')?.textContent,
    str: document.querySelector('.stat .v')?.textContent,
    refs: [...document.querySelectorAll('.slot .b-ref')].map(x => x.textContent),
    stars: [...document.querySelectorAll('.slot .b-star')].map(x => x.textContent),
    mythic: document.querySelectorAll('.slot .icon.r-mythic').length,
    groups: [...document.querySelectorAll('.skgroup h4 span:last-child')].map(x => x.textContent).join(' '),
    atk: [...document.querySelectorAll('.kv tr')].find(r => r.querySelector('th')?.textContent === 'ATK')?.querySelector('td')?.textContent,
    hp: [...document.querySelectorAll('.kv tr')].find(r => r.querySelector('th')?.textContent === 'HP máximo')?.querySelector('td')?.textContent,
    status: document.querySelector('.frame .notice.ok > b, .frame .notice.warn > b')?.textContent,
    job: document.querySelector('.stage-job')?.childNodes[0]?.textContent,
    locks: document.querySelectorAll('.lock.on').length,
  }));
  const gen = async (btn = '.btn-forge') => { await page.locator(btn).first().click(); await page.waitForSelector('.progress', { timeout: 10000 }); await page.waitForSelector('.progress', { state: 'detached', timeout: 180000 }); await page.waitForTimeout(400); };
  await page.goto('http://localhost:5173/'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); }); await page.goto('http://localhost:5173/');
  await page.waitForSelector('.btn-forge');
  await page.selectOption('select >> nth=0', 'Swordman|A|third'); await page.selectOption('select >> nth=1', 'dps');
  await gen(); const a = await snap(); log.push('1 gerar RK DPS: ' + JSON.stringify(a));
  // travar arma, core 1 e FOR
  await page.locator('.slot').nth(5).locator('.lock').click();
  await page.locator('.skslot').first().locator('.lock').click();
  await page.locator('.stat').first().locator('.lock').click();
  await page.selectOption('select >> nth=1', 'tanque');
  await page.evaluate(() => { window.__t = performance.now(); });
  await gen(); const b = await snap(); log.push('2 gerar Tanque c/ travas: ' + JSON.stringify(b));
  log.push('   arma mantida? ' + (a.weapon === b.weapon) + ' · core1 mantida? ' + (a.core1 === b.core1) + ' · FOR mantida? ' + (a.str === b.str));
  // limites sem míticos, +7, ★3 (soltando as travas)
  while (await page.locator('.lock.on').count()) await page.locator('.lock.on').first().click();
  await page.getByRole('radio', { name: 'Até lendários' }).click(); await page.getByRole('radiogroup', { name: 'raridade máxima das cartas' }).getByRole('radio', { name: 'Lendárias' }).click();
  await page.getByLabel('Refino máximo').selectOption('7'); await page.getByLabel('Despertar máximo').selectOption('3');
  await gen(); const d = await snap(); log.push('4 sem míticos, +7, ★3: ' + JSON.stringify({ refs: d.refs, stars: d.stars, mythic: d.mythic, groups: d.groups, status: d.status }));
  // persistência
  await page.reload(); await page.waitForSelector('.btn-forge'); await page.waitForTimeout(600); const e = await snap();
  log.push('5 após recarregar: mesma arma? ' + (e.weapon === d.weapon) + ' · mesmo ATK? ' + (e.atk === d.atk));
  // exportar → importar
  await page.getByRole('button', { name: 'Exportar' }).click(); const json = await page.locator('.modal textarea').inputValue(); await page.getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('button', { name: 'Limpar' }).click(); await page.getByRole('button', { name: 'Confirmar limpeza' }).click(); await page.waitForTimeout(300);
  const cleared = await snap();
  await page.getByRole('button', { name: 'Importar' }).click(); await page.locator('.modal textarea').fill(json); await page.getByRole('button', { name: 'Abrir' }).click(); await page.waitForTimeout(500);
  const f = await snap(); log.push('6 limpar → importar JSON: limpa tinha arma? ' + cleared.weapon + ' · importada igual? ' + (f.atk === d.atk && f.weapon === d.weapon));
  const hash = await page.evaluate(() => location.hash);
  // geração consecutiva + troca de classe
  await gen(); await gen(); const g = await snap(); log.push('7 duas gerações seguidas: ' + g.status + ' ' + g.groups);
  await page.selectOption('select >> nth=0', 'Mage|B|third'); await page.waitForTimeout(300); const h = await snap();
  log.push('8 trocar para Sorcerer: ' + JSON.stringify({ job: h.job, weapon: h.weapon, groups: h.groups, locks: h.locks }));
  return JSON.stringify({ log, hash, atk: d.atk, hp: d.hp });
}
