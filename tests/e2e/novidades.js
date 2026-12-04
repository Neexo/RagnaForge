// Central de Novidades no navegador real (app em http://localhost:5173):
//   npx playwright cli --raw run-code --filename=tests/e2e/novidades.js
// Parte 1 (histórico publicado, atualização real de 03/12/2026): popup com o resumo da atualização DO JOGO (cartas em
// cartões próprios, ajustes de mecânica, pets não calculados), sem termos técnicos; visitante novo recebe só a mais
// recente de cada origem, popup uma única vez; "ler depois" não marca como lida; sino por origem; abas RagnaIdle e
// RagnaForge (o aplicativo separado do jogo); detalhe de cada item com endereço próprio; meses sob demanda.
// Parte 2 (histórico de TESTE servido só a este navegador por interceptação de rede; nada é gravado no projeto):
// buffs, nerfs, misto, rework, classes, valores antes → depois e todos os filtros.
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
  const popup = '.ro-modal[aria-label="Novidades do RagnaIdle"]';
  const limpaNovidades = () => page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ragnaforge.novidades.')) localStorage.removeItem(k); });
  try {
  await page.setViewportSize({ width: 1440, height: 900 });
  const idx = await (await page.request.get(U + 'data/novidades/indice.json')).json();
  const total = idx.novidades.length;
  const jogo = idx.novidades.filter((n) => n.tipo === 'dados');
  const recenteJogo = jogo[0];
  const ha14 = Date.now() - 14 * 864e5;
  const recentes = idx.novidades.filter((n) => Date.parse(n.data) >= ha14).length;
  ok(total >= 2 && jogo.length >= 1 && idx.novidades.every((n) => typeof n.itens === 'number'), `índice compacto: ${total} novidade(s), sem os itens`);

  // ---------- Parte 1: histórico publicado ----------
  // 1) visitante novo: só a mais recente de cada origem pendente; popup da atualização do jogo uma única vez
  await page.goto(U); await page.evaluate(() => localStorage.clear());
  reqs.length = 0;
  await page.goto(U); await settle();
  const origens = new Set(idx.novidades.map((n) => n.tipo)).size;
  ok((await count()) === origens, `visitante novo: só a atualização mais recente de cada origem (${origens}) como não lida`);
  ok((await page.locator(popup).count()) === 1 && (await page.locator(`${popup} .pn-head h3`).innerText()) === recenteJogo.titulo, 'popup mostra a atualização mais recente DO JOGO: ' + recenteJogo.titulo);
  ok(reqs.filter((r) => r !== 'indice.json').length === 1, `ao abrir: só o índice e o mês da novidade do popup (${reqs.join(', ')})`);
  const txtPopup = await page.locator(popup).innerText();
  ok(!/bundle|gamedata|hash|extrator|workflow|cache|\.js\b|4d0d2930209a|e57e52368523/i.test(txtPopup), 'popup sem informações técnicas (bundles, hashes, arquivos, extratores, workflows, caches)');
  ok(!/RagnaForge v\d/.test(txtPopup), 'popup não mistura o changelog do aplicativo com a atualização do jogo');
  // conferência da atualização real de 03/12/2026
  const cards = page.locator(`${popup} .pn-card`);
  ok((await cards.count()) === 2, 'as duas cartas aparecem em cartões separados');
  const hatii = page.locator(`${popup} .pn-card`, { hasText: 'Carta Hatii de Inverno' });
  const ktu = page.locator(`${popup} .pn-card`, { hasText: 'Carta do Ktullanux Desperto' });
  const th = await hatii.innerText(), tk = await ktu.innerText();
  ok(/Lendária/.test(th) && /Encaixe: Armadura/.test(th) && /Dano contra chefes \+10%/.test(th) && /5% de chance de lançar Lanças de Gelo nível 5 ao atacar/.test(th) && /10% de chance de lançar Nova de Gelo nível 3 ao ser atingido/.test(th), 'Carta Hatii de Inverno: lendária, armadura, efeitos do jogo');
  ok(/Mítica/.test(tk) && /Encaixe: Capa/.test(tk) && /Dano contra chefes \+30%/.test(tk) && /ATQ \+15%/.test(tk) && /ATQM \+15%/.test(tk) && /Dano recebido −10%/.test(tk) && /6% de chance de lançar Nevasca nível 5 ao atacar/.test(tk), 'Carta do Ktullanux Desperto: mítica, capa, efeitos do jogo');
  ok(/Como obter:/.test(th) && /Como obter:/.test(tk), 'forma de obtenção informada pelo jogo nas duas cartas');
  ok((await hatii.locator('.pn-art img[src*="/assets/cards/"]').count()) === 1 && (await ktu.locator('.pn-art img[src*="/assets/cards/"]').count()) === 1 && (await page.locator(`${popup} .pn-noimg`).count()) === 0, 'imagem original do jogo nas duas cartas (imagem padrão de carta, sem ícone criado)');
  ok((await page.locator(`${popup} .pn-card .selo-novo`).count()) === 2, 'selo NOVO nas duas cartas');
  const mec = page.locator(`${popup} section[aria-label="Mecânicas e ajustes"]`);
  const tm = await mec.innerText();
  ok(/Teto da soma por status das gemas/.test(tm) && /Teto por família das gemas/.test(tm) && /Core principal/.test(tm), 'regras das gemas e Core principal como ajustes de mecânica');
  ok((await mec.locator('.selo-ajuste').count()) >= 3, 'selo AJUSTE nas mecânicas');
  const pet = mec.locator('.pn-row', { hasText: 'Bônus de pet' });
  ok(/Agora calculado/.test(await pet.innerText()) && /desde a v1\.3\.0-beta\.1/.test(await pet.innerText()) && /mudança no cálculo|Bônus de pet/.test(await pet.innerText()), 'bônus de pets: anunciados como não calculados e agora calculados pelo RagnaForge (anúncio preservado)');
  ok(/Agora calculado/.test(await mec.locator('.pn-row').filter({ has: page.getByText('Alcance', { exact: true }) }).innerText()), 'alcance por habilidade agora calculado (exibição)');
  await page.locator(`${popup} button:has-text("Ler depois")`).click(); await page.waitForTimeout(300);
  await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 0 && (await count()) === origens, 'o popup não volta; continua não lida (sem acumular o histórico)');
  // continua não lida: um único lembrete depois de 1 dia; depois disso só no sino
  const voltaUmDia = () => page.evaluate((id) => { const a = JSON.parse(localStorage.getItem('ragnaforge.novidades.popup.v2') || '{}'); if (a[id]) a[id].t -= 25 * 3600 * 1000; localStorage.setItem('ragnaforge.novidades.popup.v2', JSON.stringify(a)); }, recenteJogo.id);
  await voltaUmDia(); await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 1, 'depois de 1 dia, ainda não lida: o popup abre mais uma vez');
  await page.locator(`${popup} button:has-text("Ler depois")`).click(); await page.waitForTimeout(200);
  await voltaUmDia(); await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 0 && (await count()) === origens, 'depois do lembrete, não abre mais sozinho (fica no sino)');
  await page.evaluate(() => localStorage.setItem('ragnaforge.novidades.semPopup.v1', '1'));
  reqs.length = 0;
  await page.reload(); await settle();
  ok(reqs.length === 1 && reqs[0] === 'indice.json', `sem popup, ao abrir o gerador só o índice é baixado (${reqs.join(', ')})`);

  // 2) quem já usava: contagem, popup, "ler depois" e "marcar como lida"
  await limpaNovidades(); await page.evaluate(() => localStorage.setItem('ragnaforge.prefs.v2', '{}'));
  await page.goto(U); await settle();
  const c1 = await count();
  ok(c1 === recentes, `quem já usava: ${c1} não lida(s) (últimos 14 dias: ${recentes})`);
  ok((await page.locator(popup).count()) === 1, 'popup automático para quem já usava');
  await page.locator(`${popup} button:has-text("Ler depois")`).click(); await page.waitForTimeout(300);
  ok((await count()) === c1, '"ler depois" não marca como lida');
  await page.evaluate(() => localStorage.removeItem('ragnaforge.novidades.popup.v2'));
  await page.reload(); await page.waitForSelector(popup);
  await page.locator(`${popup} button:has-text("Marcar como lida")`).click(); await page.waitForTimeout(300);
  ok((await count()) === c1 - 1 && (await page.locator(popup).count()) === 0, 'popup: "marcar como lida" fecha e desconta');

  // 3) sino por origem
  await page.locator('.news-bell .icon-btn').click();
  const secs = await page.locator('.news-pop .news-pop-h').allInnerTexts();
  ok(secs.map((s) => s.toLowerCase()).join('|') === 'ragnaidle|ragnaforge', 'sino separa RagnaIdle e RagnaForge: ' + secs.join(', '));
  if (c1 > 2) {
    await page.locator('.news-pop .news-mark').first().click(); await page.waitForTimeout(200);
    ok((await count()) === c1 - 2, 'sino: "marcar como lida" numa novidade');
  }
  await page.keyboard.press('Escape');
  await page.selectOption('select >> nth=0', 'Mage|A|third'); await page.waitForTimeout(800);
  const hash = await page.evaluate(() => location.hash);
  await page.locator('.news-bell .icon-btn').click();
  await page.locator('.news-pop .news-pop-sec').first().locator('.news-link').first().click();
  await page.waitForSelector('.news-focus'); await page.waitForTimeout(500);
  ok(await page.evaluate((id) => location.search === `?novidades=${id}`, recenteJogo.id) && await page.evaluate((h) => location.hash === h, hash), 'abrir do sino: endereço próprio, # da build intacto');
  // detalhe de um item com endereço próprio
  await page.locator('.news-page .pn-card', { hasText: 'Carta Hatii de Inverno' }).locator('.pn-open').click(); await page.waitForTimeout(400);
  const det = page.locator('.ro-modal[aria-label="Carta Hatii de Inverno"]');
  ok((await det.count()) === 1 && /item=novo-Natal-Hatii-Card/.test(await page.evaluate(() => location.search)), 'detalhe do item abre com endereço próprio (&item=)');
  const td = await det.innerText();
  ok(/No simulador/i.test(td) && /Lanças de Gelo \(ao atacar\) entra no DPS calculado/.test(td) && /Nova de Gelo \(ao ser atingido\) não entra no DPS/.test(td), 'detalhe mostra o que o RagnaForge calcula, com os nomes do jogo');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await det.count()) === 0 && await page.evaluate((id) => location.search === `?novidades=${id}`, recenteJogo.id), 'fechar o detalhe volta à atualização');
  await page.goto(U + `?novidades=${recenteJogo.id}&item=mecanica-Bonus-de-pet`); await page.waitForSelector('.ro-modal[aria-label="Bônus de pet"]'); await page.waitForTimeout(300);
  ok(/Agora calculado/.test(await page.locator('.ro-modal').innerText()), 'endereço direto de um item abre o detalhe dele');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.locator('.news-page button:has-text("Voltar ao simulador")').click(); await page.waitForTimeout(500);
  ok((await page.locator('.btn-forge').count()) === 1, 'voltar ao simulador');

  // 4) "não abrir automaticamente"
  await limpaNovidades(); await page.evaluate(() => localStorage.setItem('ragnaforge.prefs.v2', '{}'));
  await page.reload(); await page.waitForSelector(popup);
  await page.locator(`${popup} label:has-text("não abrir automaticamente") input`).check();
  await page.locator(`${popup} button:has-text("Ler depois")`).click();
  await page.evaluate(() => localStorage.removeItem('ragnaforge.novidades.popup.v2'));
  await page.reload(); await settle();
  ok((await page.locator(popup).count()) === 0 && (await count()) > 0, '"não abrir automaticamente" respeitado (o sino continua contando)');

  // 5) página: abas por origem, meses sob demanda, pesquisa, lida/não lida
  await page.goto(U + '?novidades'); await page.waitForSelector('.news-month'); await page.waitForTimeout(500);
  ok((await page.locator('.news-tab[aria-selected="true"]').innerText()).startsWith('RagnaIdle'), 'página abre na aba RagnaIdle');
  ok((await page.locator('.news-page .ro-app').count()) === 0 && (await page.locator('.news-page .pn-head h3').allInnerTexts()).every((t) => !/^RagnaForge v/.test(t)), 'aba RagnaIdle sem as notas do aplicativo');
  await page.fill('.news-filters input[type="search"]', 'hatii'); await page.waitForTimeout(500);
  const achados = await page.locator('.news-page .pn-card, .news-page .pn-row').allInnerTexts();
  ok(achados.length === 1 && /Carta Hatii de Inverno/.test(achados[0]), 'pesquisa por carta (sem acento/maiúscula): ' + achados.length + ' resultado');
  await page.locator('.news-page button:has-text("Limpar filtros")').click(); await page.waitForTimeout(300);
  const ac = page.locator('.news-page .pn-actions').first();
  const estava = (await ac.locator('.news-unread').count()) === 1;
  await ac.locator('button').first().click(); await page.waitForTimeout(200);
  ok((await ac.locator('.news-unread').count()) === (estava ? 0 : 1), `página: "${estava ? 'marcar como lida' : 'marcar como não lida'}"`);
  await ac.locator('button').first().click(); await page.waitForTimeout(200);
  ok((await ac.locator('.news-unread').count()) === (estava ? 1 : 0), 'e o inverso');
  await page.locator('.news-tab', { hasText: 'RagnaForge' }).click(); await page.waitForTimeout(600);
  const apps = await page.locator('.news-page .ro-app .pn-head h3').allInnerTexts();
  ok(apps.length >= 1 && apps.every((t) => /^RagnaForge v/.test(t)) && (await page.locator('.news-page .pn-card').count()) === 0, `aba RagnaForge: só as notas do aplicativo (${apps.length})`);
  ok(!/Jogo e dados|Limitações/i.test(await page.locator('.news-page .news-main').innerText()), 'notas do aplicativo sem a seção do jogo e sem limitações');
  const mesesApp = idx.novidades.filter((n) => n.tipo === 'aplicativo').map((n) => n.periodo);
  if (new Set(mesesApp).size > 1) {
    const btn = page.locator('.news-month').last().locator('button:has-text("Carregar detalhes do mês")');
    ok((await btn.count()) === 1, 'meses anteriores resumidos, com "Carregar detalhes do mês"');
    await btn.click(); await page.waitForTimeout(500);
    ok((await page.locator('.news-month').last().locator('.ro-win').count()) > 0, 'mês anterior carregado sob demanda');
  }

  // 6) rolagem da página de novidades (o gerador trava a rolagem do documento no desktop; aqui ela é liberada)
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(U + '?novidades'); await page.waitForSelector('.news-month'); await page.waitForTimeout(500);
  const rolagem = () => page.evaluate(() => ({ h: document.documentElement.scrollHeight, v: innerHeight, y: scrollY, w: document.documentElement.scrollWidth > innerWidth }));
  let rl = await rolagem();
  ok(rl.h > rl.v, `página mais alta que a tela (${rl.h} > ${rl.v}): há o que rolar`);
  await page.mouse.move(683, 400);
  for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, 1500); await page.waitForTimeout(60); }
  await page.waitForTimeout(800);
  rl = await rolagem();
  ok(rl.y + rl.v >= rl.h - 2 && !rl.w, `rolagem com a roda do mouse chega ao fim, sem rolagem lateral (${rl.y + rl.v}/${rl.h})`);
  await page.keyboard.press('Home'); await page.waitForTimeout(300);
  ok((await rolagem()).y === 0, 'tecla Home volta ao topo');
  await page.keyboard.press('End'); await page.waitForTimeout(400);
  rl = await rolagem();
  ok(rl.y + rl.v >= rl.h - 2, 'tecla End chega ao fim');
  await page.locator('.news-tab', { hasText: 'RagnaForge' }).click(); await page.waitForTimeout(400);
  const mais = page.locator('.news-month').last().locator('button:has-text("Carregar detalhes do mês")');
  if (await mais.count()) { await mais.click(); await page.waitForTimeout(400); }
  for (const d of await page.locator('.news-page details').all()) await d.evaluate((el) => { el.open = true; });
  await page.keyboard.press('End'); await page.waitForTimeout(400);
  rl = await rolagem();
  const ultimo = await page.locator('.news-page .ro-win').last().evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1);
  ok(rl.y + rl.v >= rl.h - 2 && ultimo, 'depois de expandir detalhes e carregar mês anterior, o último anúncio fica acessível');
  await page.goto(U + `?novidades=${recenteJogo.id}&item=novo-Natal-Hatii-Card`); await page.waitForSelector('.ro-modal'); await page.waitForTimeout(300);
  ok(await page.locator('.ro-modal .ro-body').evaluate((el) => getComputedStyle(el).overflowY === 'auto'), 'janela de detalhes rola por dentro quando o conteúdo é longo');
  await page.keyboard.press('Escape');
  await page.goto(U); await settle();
  ok(await page.evaluate(() => !document.documentElement.classList.contains('pagina-novidades') && getComputedStyle(document.body).overflow === 'hidden'), 'de volta ao gerador: a rolagem dele continua como era (por painéis)');
  await page.setViewportSize({ width: 1440, height: 900 });

  // ---------- Parte 2: histórico de TESTE (só neste navegador) ----------
  const per = (iso) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date(iso)); return `${p.find((x) => x.type === 'year').value}-${p.find((x) => x.type === 'month').value}`; };
  const it = (o) => ({ detalhes: [], suporte: 'suportado', ...o });
  const v = (nome, de, para, dir) => ({ nome, de, para, dir, texto: `${nome}: ${de} → ${para}` });
  const oito = [v('Multiplicador de dano base', '200%', '210%', 1), v('Multiplicador de dano por nível', '19%', '20%', 1), v('Tempo de recarga', '3 segundos', '2 segundos', 1), v('Consumo de SP', '45', '60', -1),
    v('Quantidade de golpes', '3', '4', 1), v('Nível máximo', '5', '6', 1), v('Duração', '10 segundos', '12 segundos', 1), v('Custo em pontos por nível', '1/2/3/4/5', '1/1/2/3/4', 1)];
  const fx = [
    { id: 'teste-dez', tipo: 'dados', data: '2026-12-02T15:00:00.000Z', titulo: '[TESTE] Atualização de dezembro', resumo: 'teste', revisao: 'revisada', origem: 'teste', itens: [
      it({ area: 'cartas', tipo: 'novo', chave: 'novo-Carta-Teste', nome: 'Carta de Teste', titulo: 'Nova carta: Carta de Teste', conteudo: { tipo: 'carta', raridade: 'epic', slot: 'Arma', imagem: null, efeitos: ['ATQ +7'], fonteEfeitos: 'dados' } }),
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'buff', classe: 'Rune Knight', chave: 'alterado-Sopro', nome: 'Sopro do Dragão', titulo: 'Rune Knight — Sopro do Dragão', valores: [v('Multiplicador de dano base', '200%', '230%', 1)] }),
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'nerf', classe: 'Warlock', chave: 'alterado-Cometa', nome: 'Cometa', titulo: 'Warlock — Cometa', valores: [v('Tempo de recarga', '8 segundos', '10 segundos', -1)] }),
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'misto', classe: 'Warlock', chave: 'alterado-Chain', nome: 'Chain Lightning', titulo: 'Warlock — Chain Lightning', valores: oito }),
      it({ area: 'mecânica', tipo: 'mecanica', chave: 'mecanica-pet', nome: 'Bônus de pet', titulo: 'Bônus de pet: mudança no cálculo do jogo', explicacao: 'O cálculo do jogo ganhou HP máximo (%).', detalhes: ['campo novo: HP máximo (%)'], suporte: 'nao-suportado', medida: { fora: true } }),
    ] },
    { id: 'teste-nov', tipo: 'dados', data: '2026-11-15T15:00:00.000Z', titulo: '[TESTE] Atualização de novembro', resumo: 'teste', revisao: 'pendente', origem: 'teste', itens: [
      it({ area: 'habilidades', tipo: 'alterado', mudanca: 'rework', classe: 'Arch Bishop', chave: 'alterado-Clementia', nome: 'Clementia', titulo: 'Arch Bishop — Clementia', valores: [v('Efeito', 'ATK', 'MATK', 0), v('Duração', '50 segundos', '60 segundos', 1), v('Recarga', '62 segundos', '60 segundos', 1)], suporte: 'em-revisao' }),
    ] },
    { id: 'teste-out', tipo: 'aplicativo', data: '2026-10-10T15:00:00.000Z', titulo: 'RagnaForge v9.9.9 — Teste', resumo: 'teste', versaoApp: '9.9.9', origem: 'teste', itens: [
      it({ area: 'aplicativo', tipo: 'novo', chave: 'novo-1', titulo: 'Novidades', detalhes: ['coisa nova de teste'] }),
      it({ area: 'aplicativo', tipo: 'correcao', chave: 'correcao-2', titulo: 'Correções', detalhes: ['correção de teste'] }),
    ] },
  ];
  // histórico grande: 60 anúncios do jogo espalhados de jan a out de 2026
  for (let i = 0; i < 60; i++) {
    const mes = String(1 + (i % 10)).padStart(2, '0'), dia = String(1 + Math.floor(i / 10) * 4).padStart(2, '0');
    fx.push({ id: `teste-massa-${i}`, tipo: 'dados', data: `2026-${mes}-${dia}T15:00:00.000Z`, titulo: `[TESTE] Atualização em massa ${i}`, resumo: 'teste', revisao: 'revisada', origem: 'teste', itens: [
      it({ area: 'equipamentos', tipo: 'novo', chave: `novo-massa-${i}`, nome: `Equipamento em massa ${i}`, titulo: `Novo equipamento: Equipamento em massa ${i}`, conteudo: { tipo: 'equipamento', raridade: 'rare', slot: 'Arma', imagem: null, efeitos: ['ATQ +1'], fonteEfeitos: 'dados' } }),
    ] });
  }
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
  ok((await page.locator('.news-month-h h3').allInnerTexts()).slice(0, 2).join('|') === 'Dezembro de 2026|Novembro de 2026', 'teste: meses do jogo, do mais recente ao mais antigo');
  const ent = page.locator('.news-entry', { hasText: '[TESTE] Atualização de dezembro' });
  ok((await ent.locator('.selo-buff').innerText()) === 'BUFF' && (await ent.locator('.selo-nerf').innerText()) === 'NERF' && (await ent.locator('.selo-misto').count()) === 1 && (await ent.locator('.selo-novo').count()) === 1, 'selos NOVO, BUFF, NERF e MISTO');
  const sopro = await ent.locator('.pn-bal', { hasText: 'Sopro do Dragão' }).innerText();
  ok(/Rune Knight/i.test(sopro) && /Multiplicador de dano base\s*200%\s*→\s*(para\s*)?230%/.test(sopro), 'buff com classe, nome e valores antes → depois');
  ok((await ent.locator('.pn-bal', { hasText: 'Cometa' }).locator('li.down').count()) === 1, 'nerf destacado como piora');
  const cl = ent.locator('.pn-bal', { hasText: 'Chain Lightning' });
  ok((await cl.locator('details summary').innerText()) === 'Ver todas as 8 mudanças', 'alteração longa: "Ver todas as 8 mudanças"');
  await cl.locator('details summary').click();
  ok((await cl.locator('.pn-vals li').count()) === 8, 'todas as 8 mudanças consultáveis');
  const sel = (label, val) => page.selectOption(`.news-filters select[aria-label="${label}"]`, val);
  const linhas = () => page.locator('.news-page .pn-card, .news-page .pn-row').allInnerTexts();
  await sel('Filtrar por classe', 'Warlock'); await page.waitForTimeout(300);
  let r = await linhas();
  ok(r.length === 2 && r.every((t) => /Warlock/i.test(t)), 'filtro por classe (Warlock): ' + r.length);
  await sel('Filtrar por classe', '');
  await sel('Filtrar por tipo de alteração', 'nerf'); await page.waitForTimeout(300);
  r = await linhas();
  ok(r.length === 1 && /Cometa/.test(r[0]), 'filtro por tipo de alteração (Nerf)');
  await sel('Filtrar por tipo de alteração', 'rework'); await page.waitForTimeout(600);
  r = await linhas();
  ok(r.length === 1 && /Clementia/.test(r[0]) && reqs.includes('2026-11.json'), 'filtro (Rework) carrega o mês anterior necessário');
  ok((await page.locator('.news-page .pn-bal', { hasText: 'Clementia' }).locator('details summary').count()) === 1, 'rework com detalhes expansíveis');
  await sel('Filtrar por tipo de alteração', '');
  await sel('Filtrar por categoria', 'cartas'); await page.waitForTimeout(300);
  r = await linhas();
  ok(r.length === 1 && /Carta de Teste/.test(r[0]), 'filtro por categoria (Cartas)');
  await sel('Filtrar por categoria', '');
  await sel('Filtrar por data', '2026-11'); await page.waitForTimeout(500);
  ok((await page.locator('.news-page .pn-head h3').allInnerTexts()).join('|') === '[TESTE] Atualização de novembro', 'filtro por data (novembro de 2026)');
  await sel('Filtrar por data', '');
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Ainda não calculado' }).click(); await page.waitForTimeout(300);
  r = await linhas();
  ok(r.length === 1 && /Bônus de pet/.test(r[0]), 'filtro por suporte do motor (ainda não calculado)');
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Em análise' }).click(); await page.waitForTimeout(300);
  ok((await page.locator('.news-page .news-entry', { hasText: '[TESTE] Atualização de novembro' }).locator('.pn-head .em-revisao').count()) === 1, 'filtro "em análise" e atualização pendente identificada');
  await page.locator('.news-page [aria-label="suporte no RagnaForge"] button', { hasText: 'Todos' }).click();
  for (const [q, re, n] of [['sopro do dragao', /Sopro do Dragão/, 1], ['warlock', /Warlock/i, 2], ['CLEMENTIA', /Clementia/, 1], ['carta de teste', /Carta de Teste/, 1]]) {
    await page.fill('.news-filters input[type="search"]', q); await page.waitForTimeout(400);
    r = await linhas();
    ok(r.length === n && r.every((t) => re.test(t)), `pesquisa "${q}": ${r.length}`);
  }
  await page.fill('.news-filters input[type="search"]', 'nada-disso-existe'); await page.waitForTimeout(300);
  ok((await page.locator('.news-page').innerText()).includes('Nada com esses filtros'), 'pesquisa sem resultado avisa');
  await page.locator('.news-page button:has-text("Limpar filtros")').click(); await page.waitForTimeout(300);
  await page.locator('.news-tab', { hasText: 'RagnaForge' }).click(); await page.waitForTimeout(500);
  await page.selectOption('.news-filters select[aria-label="Filtrar por tipo de alteração"]', 'correcao'); await page.waitForTimeout(500);
  const tApp = await page.locator('.news-page .news-main').innerText();
  ok(/correção de teste/.test(tApp) && !/coisa nova de teste/.test(tApp), 'aba RagnaForge: filtro por tipo (Correção)');
  await page.locator('.news-tab', { hasText: 'RagnaIdle' }).click(); await page.waitForTimeout(400);
  await sel('Filtrar por data', '2026'); await page.waitForTimeout(1500);
  const nMeses = await page.locator('.news-month').count();
  await page.keyboard.press('End'); await page.waitForTimeout(500);
  const fim = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, v: innerHeight, y: scrollY }));
  const ultimoAnuncio = await page.locator('.news-page .ro-win').last().evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight + 1);
  ok(nMeses >= 11 && fim.y + fim.v >= fim.h - 2 && ultimoAnuncio, `histórico grande (${nMeses} meses, 60+ anúncios): rolagem até o último`);
  await sel('Filtrar por data', ''); await page.keyboard.press('Home');
  // compartilhar: endereço próprio da atualização e do item
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const ent2 = page.locator('.news-entry', { hasText: '[TESTE] Atualização de dezembro' });
  await ent2.locator('button:has-text("Copiar link")').click(); await page.waitForTimeout(300);
  const copiado = (await ent2.locator('button:has-text("Link copiado")').count()) === 1;
  const link = copiado ? await page.evaluate(() => navigator.clipboard.readText()).catch(() => '') : await ent2.locator('.news-link-box input').inputValue();
  ok(link === U + '?novidades=teste-dez', `compartilhar: ${link} (sem # de build)`);
  await page.goto(U + '?novidades=teste-dez&item=alterado-Cometa'); await page.waitForSelector('.ro-modal[aria-label="Cometa"]'); await page.waitForTimeout(300);
  const tc = await page.locator('.ro-modal').innerText();
  ok(/8 segundos/.test(tc) && /10 segundos/.test(tc), 'endereço de um item abre o detalhe com os valores');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.goto(U + '?novidades=nao-existe'); await page.waitForSelector('.news-page'); await page.waitForTimeout(300);
  ok((await page.locator('.news-page').innerText()).includes('Atualização não encontrada'), 'endereço inexistente avisa');
  await page.unroute('**/data/novidades/*.json');
  ok(errs.length === 0, 'sem erros no console' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } catch (e) {
    log.push('FALHOU  exceção: ' + String(e).slice(0, 400));
  }
  return log.join('\n');
}
