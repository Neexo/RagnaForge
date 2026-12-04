// Central de Novidades no navegador real (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/novidades.js
// Parte 1 (histórico publicado): ao abrir o gerador só o índice compacto é baixado; visitante novo vê só a atualização
// mais recente, com o popup dela uma única vez; quem já usava vê a contagem e o popup uma vez; "ler depois" (fechar) não marca como lida;
// "marcar como lida" (popup, sino e página), "marcar todas"; "não abrir automaticamente"; endereço próprio
// (?novidades=<id>) sem mexer no # da build; meses anteriores carregados sob demanda.
// Parte 2 (histórico de TESTE servido só a este navegador por interceptação de rede; nada é gravado no projeto):
// três meses com buffs, nerfs, mistos, rework, classes e itens com muitas diferenças, para os filtros e a busca.
async page => {
  const log = [];
  const ok = (c, m) => log.push(`${c ? 'OK ' : 'FALHOU '} ${m}`);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  const U = 'http://localhost:5173/';
  const reqs = [];
  page.on('request', (r) => { const m = /\/data\/novidades\/([^?]+)/.exec(r.url()); if (m) reqs.push(m[1]); });
  const count = async () => Number((await page.locator('.news-count').innerText().catch(() => '0')) || 0);
  const settle = async () => { await page.waitForSelector('.btn-forge'); await page.waitForTimeout(900); };
  const popup = '.modal[aria-label="Novidades do RagnaForge"]';
  const limpaNovidades = () => page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ragnaforge.novidades.')) localStorage.removeItem(k); });
  try {
  await page.setViewportSize({ width: 1440, height: 900 });
  const idx = await (await page.request.get(U + 'data/novidades/indice.json')).json();
  const total = idx.novidades.length;
  const recente = idx.novidades[0];
  const ha14 = Date.now() - 14 * 864e5;
  const recentes = idx.novidades.filter((n) => Date.parse(n.data) >= ha14).length;
  ok(total >= 2 && idx.periodos.length >= 1 && idx.novidades.every((n) => typeof n.itens === 'number'), `índice compacto: ${total} novidade(s) em ${idx.periodos.length} mês(es), sem os itens`);

  // ---------- Parte 1: histórico publicado ----------
  // 1) visitante novo: só a mais recente pendente; popup dela uma única vez; só o índice e o mês dela baixados
  await page.goto(U); await page.evaluate(() => localStorage.clear());
  reqs.length = 0;
  await page.goto(U); await settle();
  ok((await count()) === 1, 'visitante novo: só a atualização mais recente aparece como não lida');
  ok((await page.locator(popup).count()) === 1 && (await page.locator(`${popup} .news-entry h3`).innerText()) === recente.titulo, 'visitante novo: popup da atualização mais recente');
  ok(reqs.filter((r) => r !== 'indice.json').length === 1, `ao abrir o gerador: só o índice e o mês da novidade do popup (${reqs.join(', ')})`);
  await page.locator(`${popup} button:has-text("Ler depois")`).click(); await page.waitForTimeout(300);
  await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 0 && (await count()) === 1, 'visitante novo: o popup não volta; continua 1 não lida (sem acumular o histórico)');
  await page.evaluate(() => localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'));
  reqs.length = 0;
  await page.reload(); await settle();
  ok(reqs.length === 1 && reqs[0] === 'indice.json', `sem popup, ao abrir o gerador só o índice é baixado (${reqs.join(', ')})`);

  // 2) quem já usava: contagem e popup da mais recente (baixa só o mês dela)
  await limpaNovidades(); await page.evaluate(() => localStorage.setItem('ragnaforge.prefs.v2', '{}'));
  reqs.length = 0;
  await page.goto(U); await settle();
  const c1 = await count();
  ok(c1 === recentes, `quem já usava: ${c1} não lida(s) no sino (últimos 14 dias: ${recentes})`);
  ok((await page.locator(popup).count()) === 1, 'popup automático da novidade mais recente');
  ok((await page.locator(`${popup} .news-entry h3`).innerText()) === recente.titulo, 'popup mostra: ' + recente.titulo);
  ok(reqs.filter((r) => r !== 'indice.json').length === 1, `popup baixa só o mês da novidade (${reqs.join(', ')})`);
  await page.locator(`${popup} button:has-text("Ler depois")`).click(); await page.waitForTimeout(300);
  ok((await count()) === c1, '"ler depois" (fechar o popup) não marca como lida');
  await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 0 && (await count()) === c1, 'o popup não reaparece para a mesma novidade; continua não lida');

  // 3) popup "marcar como lida"
  await page.evaluate(() => localStorage.removeItem('ragnaforge.novidades.popupVisto.v1'));
  await page.reload(); await page.waitForSelector(popup);
  await page.locator(`${popup} button:has-text("Marcar como lida")`).click(); await page.waitForTimeout(300);
  ok((await count()) === c1 - 1 && (await page.locator(popup).count()) === 0, 'popup: "marcar como lida" fecha e desconta');

  // 4) sino: marcar uma, abrir uma (endereço próprio), marcar todas
  await page.locator('.news-bell .icon-btn').click();
  const rows = await page.locator('.news-pop .news-list li').count();
  ok(rows >= Math.min(5, total), `painel do sino: ${rows} novidade(s), as não lidas primeiro`);
  if (c1 > 2) {
    await page.locator('.news-pop .news-mark').first().click(); await page.waitForTimeout(200);
    ok((await count()) === c1 - 2, 'sino: "marcar como lida" numa novidade');
  }
  await page.keyboard.press('Escape');
  await page.selectOption('select >> nth=0', 'Mage|A|third'); await page.waitForTimeout(800);
  const hash = await page.evaluate(() => location.hash);
  const antes = await count();
  await page.locator('.news-bell .icon-btn').click();
  const alvoT = await page.locator('.news-pop li.unread .news-t').first().innerText();
  const alvo = idx.novidades.find((n) => n.titulo === alvoT);
  await page.locator('.news-pop li.unread .news-link').first().click();
  await page.waitForSelector('.news-focus'); await page.waitForTimeout(400);
  ok(await page.evaluate((id) => location.search === `?novidades=${id}`, alvo.id), 'abrir uma novidade do sino usa o endereço próprio ?novidades=' + alvo.id);
  ok(await page.evaluate((h) => location.hash === h, hash), 'o # da build fica intacto no endereço');
  ok((await page.locator('.news-page .news-entry').count()) === 1, 'endereço próprio mostra só aquela atualização');
  await page.locator('.news-page button:has-text("Voltar ao simulador")').click(); await page.waitForTimeout(500);
  ok(await page.evaluate((h) => location.search === '' && location.hash === h, hash) && (await page.locator('.btn-forge').count()) === 1, 'voltar ao simulador mantém a build (#)');
  ok((await count()) <= Math.max(0, antes - 1), 'abrir a atualização conta como lida');
  await page.locator('.news-bell .icon-btn').click();
  const todas = page.locator('.news-pop button:has-text("marcar todas como lidas")');
  if (await todas.count()) await todas.click();
  await page.waitForTimeout(200);
  ok((await page.locator('.news-count').count()) === 0, '"marcar todas como lidas" zera a contagem');
  await page.keyboard.press('Escape');

  // 5) "não abrir automaticamente" é preservado
  await limpaNovidades();
  await page.reload(); await page.waitForSelector(popup);
  await page.locator(`${popup} label:has-text("não abrir automaticamente") input`).check();
  await page.locator(`${popup} button:has-text("Ler depois")`).click();
  await page.evaluate(() => localStorage.removeItem('ragnaforge.novidades.popupVisto.v1'));
  await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 0 && (await count()) > 0, '"não abrir automaticamente" respeitado (o sino continua contando)');

  // 6) página: meses, carregamento sob demanda, busca e marcar como não lida
  reqs.length = 0;
  await page.goto(U + '?novidades'); await page.waitForSelector('.news-month'); await page.waitForTimeout(500);
  const meses = await page.locator('.news-month-h h3').allInnerTexts();
  ok(meses.length === idx.periodos.length, `página organizada por mês: ${meses.join(', ')}`);
  ok(reqs.filter((r) => /^\d{4}-\d{2}\.json$/.test(r)).length === 1, `só o mês mais recente é baixado ao abrir (${reqs.join(', ')})`);
  if (idx.periodos.length > 1) {
    const btn = page.locator('.news-month').last().locator('button:has-text("Carregar detalhes do mês")');
    ok((await btn.count()) === 1, 'meses anteriores aparecem resumidos, com "Carregar detalhes do mês"');
    await btn.click(); await page.waitForTimeout(500);
    ok(reqs.includes(`${idx.periodos.at(-1).periodo}.json`) && (await page.locator('.news-month').last().locator('.news-entry').count()) > 0, 'mês anterior carregado sob demanda');
  }
  await page.fill('.news-filters input[type="search"]', 'hatii');
  await page.waitForTimeout(500);
  const achados = await page.locator('.news-page .news-item').allInnerTexts();
  ok(achados.length === 1 && /Carta Hatii de Inverno/.test(achados[0]), 'pesquisa por carta (sem acento/maiúscula): ' + achados.length + ' item');
  await page.locator('.news-page button:has-text("Limpar filtros")').click(); await page.waitForTimeout(300);
  const primeira = page.locator('.news-page .news-entry').first();
  const estava = (await primeira.locator('.news-unread').count()) === 1;
  await primeira.locator('.news-actions button').first().click(); await page.waitForTimeout(200);
  ok((await primeira.locator('.news-unread').count()) === (estava ? 0 : 1), `página: "${estava ? 'marcar como lida' : 'marcar como não lida'}" numa atualização`);
  await primeira.locator('.news-actions button').first().click(); await page.waitForTimeout(200);
  ok((await primeira.locator('.news-unread').count()) === (estava ? 1 : 0), 'e o inverso: qualquer atualização volta a "não lida" ou "lida"');

  // ---------- Parte 2: histórico de TESTE (só neste navegador) ----------
  const per = (iso) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date(iso)); return `${p.find((x) => x.type === 'year').value}-${p.find((x) => x.type === 'month').value}`; };
  const it = (o) => ({ detalhes: [], suporte: 'suportado', ...o });
  const muitas = ['Multiplicador de dano base aumentado de 200% para 210% (+10 p.p.)', 'Multiplicador de dano por nível aumentado de 19% para 20% (+1 p.p.)', 'Tempo de recarga reduzido de 3 para 2 segundos (−33,33%)', 'Consumo de SP aumentado de 45 para 60 (+33,33%)', 'Quantidade de golpes aumentada de 3 para 4 (+33,33%)', 'Nível máximo aumentado de 5 para 6 (+20%)', 'Duração aumentada de 10 para 12 segundos (+20%)', 'Custo em pontos por nível: 1/2/3/4/5 → 1/1/2/3/4'];
  const fx = [
    { id: 'teste-dez', tipo: 'dados', data: '2026-12-02T15:00:00.000Z', titulo: '[TESTE] Atualização de dezembro', resumo: 'teste', revisao: 'revisada', origem: 'teste', itens: [
      it({ area: 'cartas', tipo: 'novo', nome: 'Carta de Teste', titulo: 'Nova carta: Carta de Teste', detalhes: ['ATK +7'] }),
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'buff', classe: 'Rune Knight', nome: 'Sopro do Dragão', titulo: 'Rune Knight — Sopro do Dragão: multiplicador de dano base aumentado de 200% para 230% (+30 p.p.)' }),
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'nerf', classe: 'Warlock', nome: 'Cometa', titulo: 'Warlock — Cometa: tempo de recarga aumentado de 8 para 10 segundos (+25%)' }),
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'misto', classe: 'Warlock', nome: 'Chain Lightning', titulo: 'Warlock — Chain Lightning', detalhes: muitas }),
      it({ area: 'mecânica', tipo: 'mecanica', nome: 'Bônus de pet', titulo: 'Bônus de pet: mudança no cálculo do jogo', detalhes: ['campo novo: HP máximo (%)'], suporte: 'nao-suportado', motivoSuporte: 'o RagnaForge ainda não modela este sistema' }),
    ] },
    { id: 'teste-nov', tipo: 'dados', data: '2026-11-15T15:00:00.000Z', titulo: '[TESTE] Atualização de novembro', resumo: 'teste', revisao: 'pendente', origem: 'teste', itens: [
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'rework', classe: 'Arch Bishop', nome: 'Clementia', titulo: 'Arch Bishop — Clementia', detalhes: ['Efeito trocado: ATK → MATK', 'Duração aumentada de 50 para 60 segundos (+20%)'], suporte: 'em-revisao', motivoSuporte: 'mudança de mecânica aguarda conferência' }),
    ] },
    { id: 'teste-out', tipo: 'aplicativo', data: '2026-10-10T15:00:00.000Z', titulo: 'RagnaForge v9.9.9 — Teste', resumo: 'teste', versaoApp: '9.9.9', origem: 'teste', itens: [
      it({ area: 'aplicativo', tipo: 'novo', titulo: 'Novidades', detalhes: ['coisa nova de teste'] }),
    ] },
  ];
  const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
  const fIdx = {
    versao: 1, total: fx.length,
    periodos: [...new Set(fx.map((n) => per(n.data)))].map((p) => ({ periodo: p, arquivo: `${p}.json`, total: fx.filter((n) => per(n.data) === p).length })),
    novidades: fx.map((n) => ({ id: n.id, tipo: n.tipo, data: n.data, periodo: per(n.data), titulo: n.titulo, resumo: n.resumo, revisao: n.revisao, versaoApp: n.versaoApp,
      itens: n.itens.length, suportes: n.itens.reduce((a, i) => ({ ...a, [i.suporte]: (a[i.suporte] ?? 0) + 1 }), {}), categorias: uniq(n.itens.map((i) => i.area)),
      mudancas: uniq(n.itens.map((i) => i.mudanca ?? i.tipo)), classes: uniq(n.itens.map((i) => i.classe)), termos: uniq([n.titulo, ...n.itens.flatMap((i) => [i.nome, i.classe, i.titulo])]).join(' | ') })),
  };
  await page.route('**/data/novidades/*.json', (route) => {
    const f = route.request().url().split('/').pop().split('?')[0];
    if (f === 'indice.json') return route.fulfill({ json: fIdx });
    const p = f.replace('.json', '');
    return route.fulfill({ json: { periodo: p, novidades: fx.filter((n) => per(n.data) === p) } });
  });
  reqs.length = 0;
  await page.goto(U + '?novidades'); await page.waitForSelector('.news-month'); await page.waitForTimeout(500);
  ok((await page.locator('.news-month-h h3').allInnerTexts()).join('|') === 'Dezembro de 2026|Novembro de 2026|Outubro de 2026', 'teste: três meses, do mais recente ao mais antigo');
  const ent = page.locator('.news-entry', { hasText: '[TESTE] Atualização de dezembro' });
  ok((await ent.locator('.news-group-h').allInnerTexts()).join('|') === 'CARTAS|RUNE KNIGHT|WARLOCK|MECÂNICAS', 'itens agrupados por classe: ' + (await ent.locator('.news-group-h').allInnerTexts()).join(', '));
  ok((await ent.locator('.chg-buff').innerText()) === '(BUFF)' && (await ent.locator('.chg-nerf').innerText()) === '(NERF)' && (await ent.locator('.chg-misto').count()) === 1, 'etiquetas (BUFF), (NERF) e (MISTO)');
  ok(/\(BUFF\)\s*Rune Knight — Sopro do Dragão: multiplicador de dano base aumentado de 200% para 230%/.test(await ent.locator('.news-item', { hasText: 'Sopro do Dragão' }).innerText()), 'buff com descrição amigável e valores reais');
  const cl = ent.locator('.news-item', { hasText: 'Chain Lightning' });
  ok((await cl.locator('details summary').innerText()) === 'Ver todas as 8 diferenças', 'lista longa: "Ver todas as 8 diferenças" (nada cortado em silêncio)');
  await cl.locator('details summary').click();
  ok((await cl.locator('.news-det li').count()) === 8, 'todas as 8 diferenças consultáveis');
  const sel = (label, v) => page.selectOption(`.news-filters select[aria-label="${label}"]`, v);
  const itens = () => page.locator('.news-page .news-item').allInnerTexts();
  await sel('Filtrar por classe', 'Warlock'); await page.waitForTimeout(300);
  let v = await itens();
  ok(v.length === 2 && v.every((t) => /Warlock/.test(t)), 'filtro por classe (Warlock): ' + v.length + ' itens');
  await sel('Filtrar por classe', '');
  await sel('Filtrar por tipo de alteração', 'nerf'); await page.waitForTimeout(300);
  v = await itens();
  ok(v.length === 1 && /Cometa/.test(v[0]), 'filtro por tipo de alteração (Nerf)');
  await sel('Filtrar por tipo de alteração', 'rework'); await page.waitForTimeout(600);
  v = await itens();
  ok(v.length === 1 && /Clementia/.test(v[0]) && reqs.includes('2026-11.json'), 'filtro (Rework) carrega o mês anterior necessário');
  await sel('Filtrar por tipo de alteração', '');
  await sel('Filtrar por categoria', 'cartas'); await page.waitForTimeout(300);
  v = await itens();
  ok(v.length === 1 && /Carta de Teste/.test(v[0]), 'filtro por categoria (Cartas)');
  await sel('Filtrar por categoria', '');
  await sel('Filtrar por data', '2026-10'); await page.waitForTimeout(600);
  ok((await page.locator('.news-page .news-entry h3').allInnerTexts()).join('|') === 'RagnaForge v9.9.9 — Teste', 'filtro por data (outubro de 2026)');
  await sel('Filtrar por data', '2026'); await page.waitForTimeout(300);
  ok((await page.locator('.news-month').count()) === 3, 'filtro por ano (2026)');
  await sel('Filtrar por data', '');
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Ainda não suportado' }).click(); await page.waitForTimeout(300);
  v = await itens();
  ok(v.length === 1 && /Bônus de pet/.test(v[0]), 'filtro por suporte do motor (ainda não suportado)');
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Em revisão' }).click(); await page.waitForTimeout(300);
  ok((await page.locator('.news-page .news-entry', { hasText: 'Aguardando revisão' }).count()) === 1, 'filtro "em revisão" e novidade pendente identificada');
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Todos' }).click();
  await page.locator('.news-page [aria-label="tipo de novidade"] button:has-text("Aplicativo")').click(); await page.waitForTimeout(300);
  ok((await page.locator('.news-page .kind-dados').count()) === 0 && (await page.locator('.news-page .kind-aplicativo').count()) >= 1, 'filtro jogo × aplicativo (Aplicativo)');
  await page.locator('.news-page [aria-label="tipo de novidade"] button:has-text("Jogo e dados")').click(); await page.waitForTimeout(300);
  ok((await page.locator('.news-page .kind-aplicativo').count()) === 0, 'filtro jogo × aplicativo (Jogo e dados)');
  await page.locator('.news-page [aria-label="tipo de novidade"] button:has-text("Todas")').click();
  for (const [q, re, n] of [['sopro do dragao', /Sopro do Dragão/, 1], ['warlock', /Warlock/, 2], ['CLEMENTIA', /Clementia/, 1], ['carta de teste', /Carta de Teste/, 1]]) {
    await page.fill('.news-filters input[type="search"]', q); await page.waitForTimeout(400);
    v = await itens();
    ok(v.length === n && v.every((t) => re.test(t)), `pesquisa "${q}": ${v.length} item(ns)`);
  }
  await page.fill('.news-filters input[type="search"]', 'nada-disso-existe'); await page.waitForTimeout(300);
  ok((await page.locator('.news-page').innerText()).includes('Nada com esses filtros'), 'pesquisa sem resultado avisa');
  await page.locator('.news-page button:has-text("Limpar filtros")').click(); await page.waitForTimeout(300);
  // compartilhar: endereço próprio (área de transferência ou campo para copiar)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await ent.locator('button:has-text("Copiar link")').click(); await page.waitForTimeout(300);
  const copiado = (await ent.locator('button:has-text("Link copiado")').count()) === 1;
  const link = copiado ? await page.evaluate(() => navigator.clipboard.readText()).catch(() => '') : await ent.locator('.news-link-box input').inputValue();
  ok(link === U + '?novidades=teste-dez', `compartilhar: endereço próprio ${link} (${copiado ? 'copiado' : 'campo para copiar'}), sem # de build`);
  await page.goto(link); await page.waitForSelector('.news-focus'); await page.waitForTimeout(400);
  ok((await page.locator('.news-page .news-entry h3').allInnerTexts()).join('|') === '[TESTE] Atualização de dezembro', 'o endereço abre exatamente aquela atualização');
  await page.locator('.news-focus button:has-text("Ver todas as atualizações")').click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => location.search === '?novidades') && (await page.locator('.news-month').count()) === 3, '"Ver todas as atualizações" volta ao histórico');
  await page.goBack(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => location.search === '?novidades=teste-dez') && (await page.locator('.news-focus').count()) === 1, 'botão voltar do navegador volta à atualização');
  await page.goto(U + '?novidades=nao-existe'); await page.waitForSelector('.news-page'); await page.waitForTimeout(300);
  ok((await page.locator('.news-page').innerText()).includes('Atualização não encontrada'), 'endereço de atualização inexistente avisa');
  await page.unroute('**/data/novidades/*.json');
  ok(errs.length === 0, 'sem erros no console' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } catch (e) {
    log.push('FALHOU  exceção: ' + String(e).slice(0, 400));
  }
  return log.join('\n');
}
