<p align="center">
  <img src="public/brand/logo-header.png" alt="RagnaForge" width="420" />
</p>

<p align="center"><b>Simulador e gerador de builds e parties para RagnaIdle</b></p>

<p align="center">Versão <b>v1.3.0-beta.1</b> · beta · <i>Central de Novidades</i></p>

<p align="center">
  <a href="https://neexo.github.io/RagnaForge/"><b>Abrir o RagnaForge</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Neexo/RagnaForge/releases">Versões</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Neexo/RagnaForge/issues">Sugestões e problemas</a>
</p>

---

O RagnaForge monta e analisa builds do RagnaIdle direto no navegador. Você escolhe a classe, o nível e o objetivo. Ele preenche equipamentos, cartas, refino, despertar, atributos, arquétipo e habilidades, e mostra o resultado com o mesmo motor de cálculo do simulador oficial.

É uma ferramenta **não oficial, gratuita e open source**, feita por um jogador para a comunidade do RagnaIdle. Funciona inteiramente no navegador, sem cadastro e sem servidor: suas builds ficam só no seu computador.

> **Beta:** o RagnaForge está em versão beta. Os números do motor são conferidos contra o simulador oficial, mas podem existir erros e mudanças. Se algo não bater com o jogo, avise pelas [Issues](https://github.com/Neexo/RagnaForge/issues).

| Tema claro (padrão) | Tema escuro |
|---|---|
| ![Build gerada para Warlock, com gemas Míticas, no tema claro](docs/screenshots/build.png) | ![A mesma build no tema escuro](docs/screenshots/build-escuro.png) |

## Novidades da v1.3.0-beta.1

- **Patch Notes do RagnaIdle:** cada atualização do jogo aparece numa janela no estilo do Ragnarok:
  - conteúdos novos em cartões (nome, raridade, encaixe, efeitos com o texto do jogo e como obter);
  - buffs e nerfs com os valores antes → depois;
  - ajustes de mecânica em blocos curtos;
  - selos NOVO, BUFF, NERF, MISTO, REWORK e AJUSTE.
- **Popup e sino:** ao abrir, um resumo da atualização mais recente do jogo, uma única vez. Fechar é "ler depois". O sino separa RagnaIdle e RagnaForge.
- **Página de novidades** ([?novidades](https://neexo.github.io/RagnaForge/?novidades)):
  - abas do jogo e do aplicativo;
  - histórico por mês e ano;
  - pesquisa e filtros (data, classe, categoria, tipo de alteração, cálculo no RagnaForge);
  - endereço próprio para cada atualização e cada item.
- **Tudo automático:** gerado das diferenças reais entre versões. O que o RagnaForge ainda não calcula aparece marcado.
- **Pets:** cada herói pode carregar um dos pets do jogo, com os bônus de combate calculados como no jogo. O gerador escolhe o melhor para o objetivo, ou mantém o pet travado.
- **Alcance por habilidade:** a ficha mostra o alcance da arma e da classe e o alcance com habilidades; cada habilidade mostra o seu (só exibição, como no cálculo do jogo).

<details>
<summary>Novidades da v1.2.1-beta.1</summary>


- **Sincronização automática dos dados do RagnaIdle:** o GitHub Actions verifica os arquivos públicos do jogo a cada 6 horas (00h, 06h, 12h e 18h de Brasília) e também pode ser disparado à mão. Ele descobre sozinho os bundles novos do jogo, compara os dados registro a registro e confere no motor que os valores novos entram no cálculo. Atualizações seguras (itens, cartas e gemas novos com estrutura conhecida, balanceamentos numéricos de itens, cartas e habilidades) são publicadas automaticamente depois dos testes. Mudanças de fórmula, mecânica ou estrutura vão para **revisão manual** e não são publicadas sozinhas.
- **Histórico das atualizações dos dados** na janela *Sobre*: data (Brasília), versão dos dados e o que mudou, com os valores anteriores e novos dos rebalanceamentos (as últimas 20).
- **Builds salvas protegidas:** uma build gravada com uma versão anterior dos dados abre normalmente, recalculada com os dados atuais, com um aviso do que mudou nela. Conteúdo removido do jogo é listado, nunca trocado sem aviso.
- **Alternativas de equipamentos:** a raridade da forja ("Até lendários / Até míticos") limita só a geração automática. A janela de alternativas tem filtro próprio (**Todas**, **Até lendários**, **Míticos**), mostra míticos numa build lendária e ordena pelo benefício real (um lendário pode ficar acima de um mítico), com aviso de AGI válida abaixo de 130. Num herói aberto da party, a avaliação usa a função dele na equipe.

</details>

<details>
<summary>Novidades da v1.2.0-beta.1</summary>


- **Gerador Inteligente de Composições endgame:** escolha o objetivo (**DPS Principal**, **DPS da Party**, **Torre**, **World Boss** ou **Guild Boss**) e o RagnaForge monta a party inteira (classes, funções e builds), com as 16 classes da última evolução e os suportes otimizados para quem eles fortalecem.
- **Regra global de AGI:** toda build gerada tem AGI válida ≥ 130 (base + equipamentos com refino contado até +15). Substitui a antiga "Prioridade de movimento".
- **Nova interface** inspirada nas janelas do Ragnarok Online, com **tema claro e escuro** e a preferência salva no navegador.
- **Exportação PNG reformulada:** resumida e completa mais compactas, com a altura do conteúdo e nada cortado; party de 1 a 4 integrantes no mesmo estilo.
- Melhorias de desempenho e cache no gerador e correções de regressões.

</details>

## Funcionalidades

- **Gerador automático de builds** por classe, nível e objetivo (DPS, Suporte, Cura ou Tanque). Respeita a raridade máxima de equipamentos, cartas e gemas, o refino e despertar máximos, e as peças, gemas, habilidades e atributos que você travar.
- **Gemas:** casas de gema por peça (Épica 1, Lendária e Mítica 2), linhas e valores dentro das regras do jogo, ícones originais e os tetos de recarga, crítico, perfuração e reflexão que só a parte das gemas ultrapassa (o teto da soma por status saiu do jogo em 03/12/2026: as linhas valem o valor inteiro). O gerador recomenda gemas **completas** e a configuração **ideal** para a build inteira: os atributos são escolhidos pelo motor considerando classe, habilidades, equipamentos, cartas, tetos e sinergias. Os valores ficam no máximo da faixa. No jogo, as linhas são sorteadas e a chance não é publicada.
  - Cada linha é marcada como **essencial** (tirar reduz o objetivo), **complementar** (melhora sobrevivência, SP, cura ou buffs) ou **flexível** (pode ser trocada por outro atributo válido sem mudar o resultado atual).
  - "Melhores gemas" e "alternativas" comparam gemas e linhas na build inteira, e o tooltip mostra a contribuição de cada gema.
- **Simulador completo:** os 10 equipamentos com cartas, refino, despertar e marcos ★3/★6/★9, atributos, arquétipo, Core, Support e Passivas, e o personagem desenhado com os sprites do jogo.
- **Comparações:** troca de peça, carta ou habilidade simulada na build inteira, melhores alternativas por slot, ordem das Core e duas builds lado a lado.
  - A raridade máxima da forja ("Até lendários / Até míticos") limita só a **geração automática**. As alternativas de equipamento têm filtro próprio (**Todas** · **Até lendários** · **Míticos**) e são ordenadas pelo benefício real para o objetivo (um lendário pode ficar acima de um mítico), com refino e despertar equivalentes, cartas e gemas compatíveis, aviso de AGI válida abaixo de 130 e, num herói da party, a avaliação pela função dele na equipe.
- **Prioridade de aprimoramento:** qual refino ou despertar rende mais para o objetivo, com simulação acumulada.
- **Analisar build:** problemas, oportunidades de melhoria e atributos acima do teto do jogo (recarga, redução de dano, crítico e penetração, com o aumento das gemas), mostrando a contribuição de cada fonte, inclusive gemas.
- **AGI mínima nas builds geradas (regra do RagnaForge, não do jogo):** toda build gerada automaticamente tem AGI válida ≥ 130 (AGI base + AGI dos equipamentos com refino contado até +15; cartas, gemas, despertar, passivas e buffs não contam). A AGI total da ficha continua normal, builds manuais não são alteradas e o Analisar build mostra quanto falta. Substitui a antiga "Prioridade de movimento".
- **Composição automática para o endgame (Gerador Inteligente):** escolha o objetivo (**DPS Principal**, **DPS da Party**, **Torre**, **World Boss** ou **Guild Boss**) e o RagnaForge escolhe classes, funções e builds otimizando a party inteira, com as 16 classes da última evolução. Gera do zero, a partir do personagem atual ou com integrantes, classes e funções travados; mostra a melhor composição encontrada e até 3 alternativas, a contribuição de cada integrante, a comparação com a party atual e aplica a composição no simulador de party. Os chefes aparecem com os retratos originais e os dados lidos do jogo.
- **Party de 1 a 4 personagens, sem repetir classe:** adicionar e remover personagens, DPS principal escolhível, gerador com suportes especializados para o DPS principal (com gemas), simulação ao vivo dos buffs e análise da composição.
- **Importar e exportar:** link compatível com o simulador oficial, JSON, imagem PNG (resumida, completa e de party, com a altura do conteúdo e nada cortado) e builds salvas no navegador. Também tem desfazer e refazer.
- **Temas claro e escuro** inspirados nas janelas do Ragnarok Online, com a preferência salva no navegador.

| Composição automática | Simulação ao vivo dos buffs | Analisar build |
|---|---|---|
| ![Gerador Inteligente de Composições](docs/screenshots/composicao-automatica.png) | ![Simulação da party](docs/screenshots/party-simulacao.png) | ![Análise da build](docs/screenshots/analise.png) |

<details>
<summary>Exportação PNG resumida (exemplo)</summary>

![Imagem exportada da build, versão resumida](docs/screenshots/exportacao-resumida.png)

</details>

## Dados do jogo e sincronização automática

Os dados vêm dos arquivos públicos do simulador oficial do RagnaIdle (<https://www.ragnaidle.com.br/wiki/builder>), lidos por análise estática: o código do jogo nunca é executado. A versão dos dados, a data da última atualização e o histórico ficam na janela *Sobre*.

A sincronização roda no GitHub Actions, sem servidor e sem depender de um computador ligado. Cada verificação é classificada em uma de quatro situações:

- **Sem alterações:** termina sem commit nem publicação.
- **A, segura:** é publicada depois dos testes.
- **B, revisão manual:** abre um Pull Request (ou uma Issue) com os dados candidatos e os motivos. O site continua com a última versão válida.
- **C, falha:** nada muda no site, e uma falha que persiste abre uma Issue única.

Como funciona, como rodar à mão (`npm run sync:check`, com dry-run) e como restaurar uma versão anterior: [docs/SINCRONIZACAO.md](docs/SINCRONIZACAO.md).

## Precisão dos números

O motor de cálculo é um porte do motor que o próprio simulador oficial usa. Ele foi conferido contra o oficial:

- **Builds individuais:** 86 comparações idênticas (ficha, DPS, crítico, arquétipos e buffs) e os 1070 equipamentos e 118 cartas idênticos (as 2 cartas de Natal de 03/12/2026 vieram depois dessa captura).
- **Party:** 23 personagens em 8 composições (de 2, 3 e 4 heróis) com o mesmo DPS do modo grupo do oficial.
- **Elemento da Core principal** (regra do jogo de 03/12/2026): conferido em 4 builds no simulador oficial, com DPS idêntico.
- **Gemas:** o simulador oficial não tem gemas. O efeito delas segue o código do próprio jogo: cada linha entra pelo mesmo caminho das cartas (conferido linha a linha em todas as posições), com o aumento de teto do jogo (desde 03/12/2026 sem o teto da soma por status, que o jogo removeu).

Algumas coisas são **estimativas do RagnaForge**, marcadas como "est." na tela: as notas dos objetivos, a cura por segundo, a sobrevivência da party e o desempenho médio da simulação. O gerador faz uma busca local; ele entrega a melhor combinação que encontrou, sem garantia de ser a melhor possível.

Detalhes em [docs/GUIA.md](docs/GUIA.md) e [docs/RAGNAFORGE_OVERVIEW.md](docs/RAGNAFORGE_OVERVIEW.md).

## Limitações conhecidas

- **Gemas:** as probabilidades de sorteio de linhas e valores não são publicadas pelo jogo, e o simulador oficial não tem gemas. O efeito delas segue o código do próprio jogo.
- **Atributos sem efeito no motor de combate:** alguns atributos de gema não mudam os números do motor e aparecem como flexíveis. Exemplos: redução de dano por raça, resistências, acerto, regeneração, cura causada e recebida, Velocidade no PvP e "Dano de veneno e sangramento" (`dotDmg`, que nenhuma parte do motor oficial lê).
- **Pets:** o simulador oficial não inclui pets, então os bônus de combate dos pets seguem a fórmula do jogo (conferida em testes), sem comparação direta com o simulador. Bônus de grupo e de economia (XP, drop, zeny, MVP, passe, vigor) não entram no simulador.
- **Gerador:** faz uma busca local e não garante o melhor resultado possível.
- **Estimativas:** as notas dos objetivos, a cura por segundo e a sobrevivência da party são estimativas do RagnaForge.
- **Sincronização dos dados:** só sincroniza o que os extratores reconhecem nos arquivos públicos. Mecânicas novas, fórmulas alteradas, reworks e mudanças de estrutura exigem revisão manual (o motor do RagnaForge é atualizado por uma pessoa). Os horários programados do GitHub Actions podem atrasar.
- **Composição automática:** a nota da Torre e o "dano em 60 s" dos chefes são estimativas (os andares da Torre, o tier e a árvore da guilda vêm do servidor; a janela de ruína não é simulada). A AGI mínima é uma regra do RagnaForge, não do jogo (ver acima). PvP, Abismo, Ascensão, Farm e Covil ficaram de fora por dependerem de dados do servidor.

## Tecnologias

React 18, TypeScript e Vite, com Web Workers no gerador e Canvas para sprites e imagens exportadas. Os testes usam Vitest e Playwright, e a publicação é feita no GitHub Pages pelo GitHub Actions. Os dados do jogo são extraídos do simulador oficial por análise estática (acorn), sem executar o código do site.

## Executar localmente

Requer Node.js 18 ou mais novo (testado no 22 e no 24).

```bash
git clone https://github.com/Neexo/RagnaForge.git
cd RagnaForge
npm install
npm run dev            # http://localhost:5173
```

## Build e testes

```bash
npm run build          # verificação do TypeScript + build de produção em dist/
npm run preview        # serve o build em http://localhost:4173/RagnaForge/
npm test               # testes unitários (motor, gerador, gemas, party, referências do oficial)
npm run test:e2e       # testes no navegador (sobe o app se precisar e usa um navegador de teste)
npm run test:all       # unitários + navegador
npm run test:bench     # benchmark do gerador
npm run sync:check     # sincronização dos dados em dry-run: verifica o jogo e gera o relatório, sem alterar nada
```

`RF_BROWSER=msedge npm run test:e2e` usa o Microsoft Edge e `RF_URL=<endereço> npm run test:e2e` roda os mesmos testes em outro endereço, como o site publicado. A cada envio para a `main`, o GitHub Actions roda os testes e publica o site.

## Contribuições

Sugestões, relatos de problemas e correções são bem-vindos:

- **Sugestões e problemas:** abra uma [issue](https://github.com/Neexo/RagnaForge/issues). Se for um número diferente do jogo, inclua o link da build (botão "Copiar link") e o valor que aparece no jogo ou no simulador oficial.
- **Código:** faça um fork, crie uma branch e abra um pull request. Rode `npm test` antes; mudanças no motor precisam continuar batendo com as referências do oficial em `tests/fixtures/`.

## Licença

O código original do RagnaForge está sob a [licença MIT](LICENSE).

A licença **não** cobre imagens, sprites, ícones, nomes, dados e demais recursos do RagnaIdle. Eles pertencem aos seus respectivos proprietários e são usados com autorização da staff do RagnaIdle.

## Créditos

- **RagnaIdle:** o jogo, os dados, as fórmulas, os ícones e os sprites. Site: <https://www.ragnaidle.com.br/> · simulador oficial: <https://www.ragnaidle.com.br/wiki/builder>. Os recursos do jogo são usados com autorização da staff do RagnaIdle e pertencem aos seus respectivos proprietários.

**Matheus Augusto Biazzuz — Matchuska**
- **RagnaIdle:** Matchuska
- **GitHub:** [Neexo](https://github.com/Neexo)

Desenvolvido por um jogador, para a comunidade do RagnaIdle.
