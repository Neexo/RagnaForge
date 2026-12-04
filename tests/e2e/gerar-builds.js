// Teste de interface (navegador real): gera builds partindo de uma build vazia e
// confere o que a tela mostra. Uso, com o app rodando em http://localhost:5173:
//   npx playwright cli open about:blank
//   npx playwright cli --raw run-code --filename=tests/e2e/gerar-builds.js
async page => {
  const cases = [
    { n: 'Guillotine Cross DPS', chave: 'Thief|A|third', obj: 'dps' },
    { n: 'Rune Knight DPS c/ Sopro do Dragão', chave: 'Swordman|A|third', obj: 'dps', core1: 'RK_DRAGONBREATH' },
    { n: 'Arch Bishop Suporte', chave: 'Acolyte|A|third', obj: 'suporte' },
    { n: 'Sorcerer DPS', chave: 'Mage|B|third', obj: 'dps' },
    { n: 'Royal Guard Tanque', chave: 'Swordman|B|third', obj: 'tanque' },
    { n: 'Ranger DPS', chave: 'Archer|A|third', obj: 'dps' },
    { n: 'Warlock DPS', chave: 'Mage|A|third', obj: 'dps' },
    { n: 'Sura Tanque', chave: 'Acolyte|B|third', obj: 'tanque' },
    { n: 'Mechanic Suporte', chave: 'Merchant|A|third', obj: 'suporte' },
    { n: 'Arch Bishop Cura', chave: 'Acolyte|A|third', obj: 'cura' },
  ];
  const out = [];
  for (const c of cases) {
    await page.goto('http://localhost:5173/');
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'); });
    await page.goto('http://localhost:5173/');
    await page.waitForSelector('.btn-forge');
    await page.selectOption('select >> nth=0', c.chave);
    await page.selectOption('select >> nth=1', c.obj);
    if (c.speed) await page.getByRole('button', { name: c.speed, exact: true }).click();
    if (c.core1) {
      await page.locator('details.adv summary').first().click();
      await page.selectOption('select[aria-label="Core 1"]', c.core1);
    }
    const t0 = Date.now();
    await page.locator('.btn-forge').click();
    await page.waitForSelector('.progress', { timeout: 10000 });
    await page.waitForSelector('.progress', { state: 'detached', timeout: 180000 });
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({
      filled: [...document.querySelectorAll('.slot')].filter(s => s.querySelector('.icon:not(.empty)')).length,
      withCards: [...document.querySelectorAll('.slot .b-card')].length,
      groups: [...document.querySelectorAll('.skgroup')].map(g => g.querySelector('h4 span:last-child').textContent + ' ' + [...g.querySelectorAll('.skslot .nm')].map(n => n.textContent).join('/')),
      lv: [...document.querySelectorAll('.skslot .lv')].map(n => n.textContent.split(' ·')[0]).join(','),
      stats: [...document.querySelectorAll('.stat .v')].map(v => v.textContent).join('/'),
      free: document.querySelector('.sub-title small')?.textContent?.split(' ')[0],
      arq: document.querySelector('.arqbar .name')?.textContent + ' ' + document.querySelector('.arqbar .mult')?.textContent,
      dps: document.querySelector('.dps-box .val')?.textContent,
      focus: [...document.querySelectorAll('.hl.focus')].map(h => h.innerText.replace(/\s+/g, ' ')).join(' | '),
      status: document.querySelector('.frame .notice.ok > b, .frame .notice.warn > b')?.textContent,
      notes: [...document.querySelectorAll('.notice .faint')].map(n => n.textContent).filter(t => t.startsWith('•')).join(' '),
      canvas: !!document.querySelector('.char-canvas'),
    }));
    out.push(`## ${c.n} (${((Date.now() - t0) / 1000).toFixed(1)}s) ${r.status}\n  slots ${r.filled}/10 (cartas em ${r.withCards}) · personagem ${r.canvas}\n  ${r.groups.join(' || ')}\n  níveis ${r.lv}\n  atributos ${r.stats} · livres ${r.free} · ${r.arq} · principal ${r.dps}\n  destaque: ${r.focus}\n  ${r.notes}`);
  }
  return out.join('\n');
}
