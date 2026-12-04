# RagnaForge: visão geral do estado atual

Documento escrito a partir do código-fonte em `src/`, `scripts/` e `tests/` e dos testes executados.

**Organização do repositório:** `src/` (aplicação), `public/` (dados, ícones, sprites e marca servidos pelo app), `scripts/` (extração, versão dos dados, captura no oficial, testes de navegador, benchmark), `tests/` (unitários; `fixtures/` com as referências do oficial e os itens raspados em `fixtures/ragnaidle-itens/`; `e2e/` com os roteiros de navegador; `perf/` com o benchmark), `assets/originais/` (arte original da logo e do ícone; não é servida pelo app) e `docs/` (este documento e as capturas do README).
Última atualização: 04/12/2026. Versão atual: **v1.3.0-beta.1** ("Central de Novidades", §N), publicada em 04/12/2026 sobre a v1.2.1-beta.1 ("Alternativas de Equipamentos e Sincronização Automática": §S e §R). A v1.2.0-beta.1 está em §E e §V, a v1.1.0-beta.1 em §G e a v1.0.0-beta.1 em §0. Resultados de etapas anteriores ficam identificados com a versão correspondente.

**Estado atual (v1.2.1-beta.1):**
- **Dados:** sincronização automática pelo GitHub Actions a cada 6 horas, com descoberta dos bundles, remapeamento dos nomes minificados, verificação no motor e classificação A/B/C (§S, detalhes em [SINCRONIZACAO.md](SINCRONIZACAO.md)). Dados publicados: id `4d0d2930209a`, bundle `gamedata-C5ZncH-F.js` (build do jogo de 03/12/2026: 2 cartas de Natal e gemas sem teto da soma; §S.5).
- **Alternativas de equipamento:** filtro próprio de raridade, independente da geração (§R).
- **Gerador Inteligente:** DPS Principal, DPS da Party, Torre, World Boss e Guild Boss, com as 16 classes da última evolução (§E); regra global de AGI válida ≥ 130 em toda build gerada (§E.0).
- **Interface:** temas claro (padrão) e escuro; exportação PNG resumida, completa e de party (§V); janela Sobre com a versão dos dados, a última atualização em Brasília e o histórico (§S).
- **Otimizador de gemas:** v4, ou seja, gemas completas com linhas flexíveis (§G.10).
- **Testes:** ver §S.6.
- **Publicação:** §S.7 (v1.2.1-beta.1); versões anteriores em §V.5, §G.11 e §0.

Legenda: **✅ completo** · **◐ parcial** (funciona, com lacunas descritas) · **✗ não implementado**.
Nada aqui está marcado como testado sem ter sido executado; as seções 22 e 23 dizem o que foi e o que não foi.

---

## N. Central de Novidades (v1.3.0-beta.1, publicada em 04/12/2026)

### N.1 O que é
Patch Notes de jogo, para quem não programa: o que foi adicionado, o que melhorou, o que piorou e o que mudou.

**Duas origens separadas:**
- **RagnaIdle** (jogo): Patch Notes de cada atualização.
- **RagnaForge** (aplicativo): funcionalidades, correções e melhorias.

Cada origem tem aba própria na página e seção própria no sino; o popup só mostra o jogo.

**Janela no estilo do Ragnarok** (barra de título em degradê, azul para o jogo e dourado para o aplicativo; temas claro e
escuro), com:
- conteúdos novos em cartões: imagem original do jogo (pelo sistema de ícones do app, inclusive a imagem padrão de carta), nome, raridade com a cor da raridade, encaixe, efeitos com o
  texto do jogo e "Como obter";
- buffs e nerfs com antes → depois em verde ou vermelho;
- mecânicas e ajustes em blocos compactos;
- reworks e listas longas expansíveis;
- selos NOVO, BUFF, NERF, MISTO, REWORK e AJUSTE;
- "Ainda não calculado" ou "Em análise" quando o RagnaForge não calcula a mudança.

Nenhuma informação técnica (bundles, hashes, arquivos, extratores, workflows, caches) aparece nas notas.

**Popup:** resumo da atualização mais recente do jogo (título, data, quantidades, conteúdos novos, até 5 buffs e nerfs,
até 6 ajustes, "Ver todos os detalhes"). Abre sozinho na primeira visita e, se continuar não lida, mais uma vez depois de
1 dia; uma atualização nova do jogo abre na hora; espera uma geração em andamento terminar:
- "Ler depois" não marca como lida;
- há "Marcar como lida" e "não abrir automaticamente";
- visitante novo recebe só a mais recente de cada origem.

**Página** (`?novidades`):
- histórico completo por mês e ano;
- pesquisa e filtros (data, classe, categoria, tipo de alteração, cálculo no RagnaForge);
- lida e não lida por atualização;
- endereço próprio por atualização (`?novidades=<id>`) e por item (`&item=<chave>`), que abre a janela de detalhes com tudo
  o que mudou e o que o simulador calcula.

**Código:** `src/components/News.tsx`, `src/utils/novidades.ts`, tipos em `src/types/novidades.ts`.

### N.2 Geração a partir das diferenças reais
- **Histórico:**
  - `public/data/novidades/indice.json` (índice compacto) e `AAAA-MM.json` por mês, gravados por
    `scripts/sync/novidades-store.mjs`.
  - Ao abrir o gerador, só o índice é baixado, mais o mês da novidade do popup quando há popup.
  - Deduplicação pela assinatura do conteúdo.
- **Conteúdo novo:** cartão gerado dos dados.
  - Efeitos e obtenção vêm da descrição oficial do jogo (`scripts/sync/descricoes.mjs`, análise estática do bundle de
    dados).
  - A interface usa a imagem original pelo identificador (ItemIcon/SkillIcon e manifestos).
  - O cálculo das autoconjurações usa o nome oficial.
- **Buffs e nerfs** (`scripts/sync/balance.ts`): valores antes e depois, direção por vocabulário de campos e classificação
  buff, nerf, misto, rework ou ajuste.
- **Mecânicas** (`scripts/sync/code-diff.mjs`): diff semântico do código de cálculo do jogo, com uma frase simples por
  domínio.
- **Aplicativo** (`scripts/novidades-app.mjs`): seções do `CHANGELOG.md`, sem a seção do jogo nem as limitações.
- **Suporte medido:** o motor lê o campo? o sistema é modelado? Na categoria B a novidade fica pendente e é medida no motor
  publicado depois do merge.

### N.3 Exemplo real: a atualização de 03/12/2026 (gerada, não escrita)

| Bloco | Item | Apresentação |
|---|---|---|
| Conteúdos novos | Carta Hatii de Inverno | NOVO · Lendária · Encaixe: Armadura · Dano contra chefes +10% · 5% de chance de lançar Lanças de Gelo nível 5 ao atacar · 10% de chance de lançar Nova de Gelo nível 3 ao ser atingido · Como obter: Carta do Natal, sorteada em cada sala que derruba o Hatii |
| Conteúdos novos | Carta do Ktullanux Desperto | NOVO · Mítica · Encaixe: Capa · Dano contra chefes +30% · ATQ +15% · ATQM +15% · Dano recebido −10% · 6% de chance de lançar Nevasca nível 5 ao atacar · Como obter: Carta do Natal, 1 por domingo do Ktullanux Desperto |
| Mecânicas e ajustes | Teto da soma por status das gemas | AJUSTE · "O jogo removeu o teto da soma por status das gemas." |
| Mecânicas e ajustes | Teto por família das gemas | AJUSTE · "O jogo removeu o teto por família das gemas." |
| Mecânicas e ajustes | Core principal | AJUSTE · "O cálculo do jogo passou a considerar elemento." |
| Mecânicas e ajustes | Ficha do personagem | AJUSTE · alcance da linha |
| Mecânicas e ajustes | Alcance | AJUSTE · anunciado como não calculado; agora calculado desde a v1.3.0-beta.1 (§N.5) |
| Mecânicas e ajustes | Bônus de pet | AJUSTE · anunciado como não calculado; agora calculado desde a v1.3.0-beta.1 (§N.5) |

Sobre as cartas:
- As duas usam a imagem padrão de carta do próprio jogo (o mesmo ícone das demais cartas).
- No detalhe, o simulador informa que Lanças de Gelo (+5,0%) e Nevasca (+6,0%) entram no DPS e Nova de Gelo não.

A v1.2.1-beta.1 do RagnaForge aparece só na aba RagnaForge.

### N.4 Otimizador de gemas sem os tetos antigos
`tests/gems-nocap.test.ts`, em Mage DPS, Swordman DPS e Acolyte Cura:
- nenhum fator de redução e todas as linhas no máximo da faixa;
- o que rende de um status passa de 1 linha Mítica (acumulação), o que nunca acontecia na regra antiga;
- a escolha nova é sempre pelo menos tão boa quanto as gemas escolhidas sob a regra antiga, avaliadas nas condições novas;
- o gerador completo com gemas Míticas também acumula.

### N.5 Pets e alcance por habilidade (antes "ainda não calculados")
**Pets.** A tabela pública do jogo tem 11 pets, cada um com nome, `mobId`, bônus e descrição oficial. Ela é extraída para
`companions.json` → `pets`, por análise estática. Um pet não é companheiro de classe. No jogo, o pet é um item do inventário
e cada herói carrega no máximo um.

O motor soma os bônus de quem carrega nos mesmos pontos da fórmula oficial:
- SOR nos atributos;
- crítico, inteiro nas classes de crítico e pela metade nas outras, como nos itens;
- dano crítico;
- velocidade de ataque (%) na ficha e no combate;
- redução de dano, antes do teto;
- HP máximo (%) nos dois ramos da fórmula de HP, inclusive a tabela de HP por classe;
- potência de buff;
- maestria em todos os arquétipos (`archetype.ref`);
- velocidade de movimento.

Bônus de grupo e de economia (XP, drop, zeny, MVP, passe, vigor) e a regeneração fora de combate aparecem, mas ficam fora do
simulador.

O pet passa a fazer parte da build: seleção manual com trava, gerador (escolhe o melhor pet de combate para o objetivo),
parties, comparações, builds salvas, links (`pt`), importação e exportação. Um pet removido do jogo vira aviso.

O simulador oficial não inclui pets ("O que não entra é o pet"). Por isso a validação é pela fórmula oficial reproduzida em
`tests/pets-alcance.test.ts`.

**Alcance por habilidade.** Regra do jogo (`H6l`):
- alcance próprio da habilidade, se existir;
- aliado ou si mesmo: sem limite;
- Basílica: alcance da ficha;
- mágicas e de longo alcance (`rangedSkills` + `skillRangeLong`, extraídos): no mínimo 190;
- as demais: alcance da ficha.

No cálculo de dano oficial, o bônus de curto ou longo alcance segue o atributo de escala, então o alcance não muda o DPS. O
RagnaForge o exibe na ficha (arma e classe; com habilidades) e no detalhe de cada habilidade.

**Estado de suporte.** Os dois anúncios de 03/12/2026 passaram de "ainda não calculado" para "Agora calculado desde a
v1.3.0-beta.1". A data e o texto do anúncio ficaram iguais, e nenhum anúncio novo do jogo foi criado.

### N.6 Validação (04/12/2026, máquina local, Microsoft Edge)
Cada teste é contado uma vez, pela última execução.

| Etapa | Resultado |
|---|---|
| TypeScript (`tsc --noEmit`) | sem erros |
| Suíte unitária (38 arquivos, 1 processo, lotes de 1 a 3 arquivos) | **421 testes aprovados**, 0 falhas (inclui os 13 de pets e alcance) |
| Roteiros no Edge (17 roteiros) | 17 aprovados: **433 verificações** (13 roteiros com OK) + 4 roteiros de relatório (travas e persistência, gerar builds, desempenho, desempenho das gemas) sem falha |
| Central de Novidades no Edge | 74 verificações (detalhadas abaixo da tabela) |
| Validação visual | 121 verificações e 72 capturas em 1366×768, 1440×900, 1920×1080, 2560×1080, 2560×1440 e 3840×2160, temas claro e escuro |
| Build de produção | concluído (aviso já existente de pacote acima de 500 kB) |
| Prévia em `/RagnaForge/` | publicação (13), novidades (74) e dados (18) aprovados; pets e estado de suporte publicados |
| Sincronização forçada (dry-run, build atual do jogo) | "sem alterações nos dados": a extração com as tabelas novas reproduz os dados aplicados |
| PR automático (categoria B, cenário controlado) | PR #1 aberto pelo GitHub Actions contra a branch de teste, fechado sem merge; branches temporárias apagadas |

O roteiro da Central de Novidades confere:
- popup na primeira visita, um lembrete depois de 1 dia e nenhum outro depois;
- "ler depois", não lidas e "não abrir automaticamente";
- imagens originais das duas cartas;
- rolagem com a roda do mouse, teclado e após expandir detalhes;
- histórico de teste com 60+ anúncios em 12 meses.

Total consolidado: **854 verificações automatizadas distintas** (421 unitárias + 433 de navegador), além dos 4 roteiros de
relatório, do TypeScript, do build e do dry-run. As execuções repetidas na prévia não entram de novo na conta. A interface
mobile está fora do escopo (o app é para desktop).

### N.7 Publicação (04/12/2026)
- Merge da `dev/v1.3.0-beta.1` na `main` por avanço direto (sem reescrever histórico).
- **GitHub Actions** ("Publicar no GitHub Pages"):
  - testes unitários: aprovados;
  - testes de navegador: 15 de 15 roteiros aprovados, incluindo Central de Novidades (74) e validação visual (121);
  - build e deploy: concluídos.
  - A primeira execução travou porque os 15 roteiros rodavam numa única sessão do navegador de teste. O executor passou a
    abrir um navegador novo por roteiro, com tempo-limite por roteiro.
- **Site publicado validado no Microsoft Edge:**
  - publicação (13): logo, fontes, worker, ícones, sprites, links e persistência;
  - dados (18): versão e janela Sobre;
  - Central de Novidades (74);
  - temas e exportação (21);
  - geração de builds (10 gerações);
  - composição automática de parties (43) e party dinâmica (19);
  - validação visual (121).
  - Duas imagens de itens deram erro 503 do GitHub Pages logo após o deploy; responderam 200 em seguida e a nova execução
    passou (13 de 13).
- **Sincronização no GitHub** (dry-run com extração forçada): "sem alterações nos dados" com as tabelas novas (pets e
  alcance). Nenhum commit, anúncio ou deploy foi criado.

**Defeitos encontrados e corrigidos nesta etapa:**
- **Popup:** não abria porque o registro antigo guardava só a data da última novidade mostrada. A nota do aplicativo, mais
  nova, escondia a atualização do jogo. O registro antigo é descartado.
- **Rolagem:** o layout do gerador trava a rolagem do documento no desktop. Além disso, o corpo das janelas da página
  segurava a roda do mouse.
- **HP do pet:** o bônus de HP máximo também precisa entrar no ramo da tabela de HP por classe, como no jogo.

---

## S. Sincronização automática dos dados do RagnaIdle (v1.2.1-beta.1)

Documentação completa, com fluxo, critérios, segurança, execução manual e recuperação: [SINCRONIZACAO.md](SINCRONIZACAO.md).

### S.1 Arquitetura
GitHub Actions (`sync-ragnaidle-data.yml`), sem servidor. Executa a cada 6 horas (`0 3,9,15,21 * * *` UTC = 00h, 06h, 12h e 18h de Brasília) e por `workflow_dispatch` (sincronizar ou dry-run), com `concurrency` sem execuções simultâneas.

**Jobs:**
- **verificar** (só leitura): descobre os bundles, extrai numa área temporária, compara, valida, verifica no motor e classifica. Com dados candidatos seguros, roda TypeScript e os testes unitários.
- **publicar** (categoria A): commit dos dados na `main` (só pastas de dados) e chamada explícita de `pages.yml` com o commit exato.
- **revisão** (categoria B): branch `sync/dados-<id>`, Pull Request ou Issue.
- **falha** (categoria C): Issue única se a falha persistir.
- **recuperada:** fecha a Issue de falha quando a sincronização volta a funcionar.

O código fica em `scripts/sync/` e `scripts/lib/`. Os extratores são os de sempre, agora com saída configurável (`RF_DATA_OUT`), nomes por override (`RF_NAMES`) e modo tolerante.

### S.2 Descoberta e nomes minificados
- **Bundles:** saem dos scripts da página pública. O nome tem o hash do conteúdo, e só o que mudou é baixado.
- **Nomes minificados:** remapeados pelo **contexto** de cada tabela no build de referência (assinatura própria e das 8 declarações vizinhas de cada lado). Só resultado único é aceito.
- **Auto-teste:** no build de referência, 174 de 174 tabelas localizadas.
- **Build novo publicado pelo jogo em 03/12/2026** (`gamedata-Cy6pI_GL.js`): 174 de 174 localizadas, 163 com nome novo. Os dados extraídos bateram com os anteriores, exceto 2 cartas novas, o que confirma o mapeamento.
- **Impressão digital do código de cálculo:** cada função do bundle com os identificadores mascarados (1.023 funções no build de referência). Detecta mudança de fórmula ou coeficiente embutido.

### S.3 Classificação, validação e verificação no motor
Veja SINCRONIZACAO.md. Na dúvida, B.
- **Verificação no motor:** cada registro alterado ou novo é calculado com a base antiga e a candidata. Se um valor numérico mudou e o resultado não, vai para B.
- **Balanceamento ponta a ponta** (`tests/balance.test.ts`): nerfs e buffs de habilidade, escalonamento, item, carta, gema, arquétipo e composição mudam as escolhas do gerador individual e do gerador de party na direção esperada.

### S.4 Auditoria de valores fixos no motor
- **Agora vêm dos dados:** os conjuntos fixos do código oficial (`Ops`, `Gps`, `Ips`, `qps`, `p3s`, `k5`, `N4s`), extraídos para `game.json → conjuntos`. Os valores atuais ficam no código só como reserva.
- **Continuam transcritos:** os coeficientes embutidos nas fórmulas, que estão dentro das funções e não são tabelas. A impressão digital do código os vigia, e qualquer mudança vai para B.
- **Todo o resto já vinha dos dados:** números de itens, cartas, gemas, habilidades, classes, monstros, arquétipos, tetos e escalares.

### S.5 Atualização real do RagnaIdle (03/12/2026)

O jogo publicou dois builds novos no mesmo dia: `gamedata-Cy6pI_GL.js` e, cerca de uma hora depois, `gamedata-C5ZncH-F.js`. Os dois têm o mesmo conjunto de mudanças; entre eles só houve recompilação. O primeiro dry-run deu **B**: código de cálculo alterado, extratores de gemas e da janela de ruína sem reconhecer o código novo, e 2 cartas novas.

**Como as mudanças foram separadas:**
- As funções foram pareadas por similaridade.
- Depois, um diff por instrução com os identificadores mascarados (`stmtdiff`) mostrou só o que mudou de fato, separado de renomeação e de reorganização da minificação.

**O que mudou no jogo:**

| Mudança | Real? | O que foi feito |
|---|---|---|
| 26 funções novas ou alteradas, 16 removidas | Em maioria **não**: são renomeação e código novo de interface (traje/fantasia, evento de Natal, sprites, XP de pet) | Diff por instrução: só 4 mudanças tocam o cálculo (abaixo) |
| **Gemas:** a função de soma por status (`f1`) e o teto por família saíram; as linhas entram com o valor inteiro (`K5(L, f1(e))` → `Q5(E)` no combate, na ficha e no bônus do equipamento) | **Sim** | Extrator aceita a forma nova só com prova no código (`somaLinhas: null`, `familias: []`); o motor já tratava "sem teto"; textos da interface dependem dos dados |
| **Elemento da Core principal:** a Core recebe o elemento escolhido (brisa, talismã, espírito do Ventus) — `y9s` chama `i2` | **Sim** | Portado em `anchor` (`calculator.ts`); **validado no simulador oficial**: 4 builds de Sorcerer contra o Ifrit, DPS idêntico ao oficial (sem o ajuste, 3 das 4 davam outro número) — `tests/official-elemento.test.ts` |
| **Alcance:** a ficha separa `range` (arma/classe) de `rangeLinha` (com habilidades à distância) | Sim, só exibição | Portado na ficha; nenhum cálculo de dano usa o alcance |
| **Pets:** novos bônus de pet `dmgRed` e `maxHpPct` (pet de Natal "Anjo de Helheim") | Sim | O RagnaForge não modelava pets na v1.2.1-beta.1; modelados na v1.3.0-beta.1 (§N.5) |
| **Janela de ruína dos chefes** | **Não**: mesma lógica, nomes minificados trocados (`wt`→`Ft`, `le`→`me`...) | Regex do extrator sem nomes fixos; arena, Torre e chefes idênticos aos anteriores |
| **2 cartas de Natal:** Carta Hatii de Inverno (lendária, armadura: dano em chefe +10%, Lanças de Gelo Nv 5 a 5% ao atacar, Nova de Gelo Nv 3 a 10% ao ser atingido) e Carta do Ktullanux Desperto (mítica, capa: dano em chefe +30%, ATQ/ATQM +15%, dano recebido −10%, Nevasca Nv 5 a 6% ao atacar) | Sim | Efeitos já suportados; verificadas no motor e no gerador (`tests/natal-cards.test.ts`). Não há ícone próprio no servidor; o jogo e o RagnaForge usam o ícone padrão de carta. Os IDs são herdados das cartas de origem (4324 e 4419) |
| Habilidades, classes, buffs, nerfs, itens, monstros e regras | **Nenhuma mudança** | Comparação registro a registro |

**Resultado:**
- Dados publicados: `4d0d2930209a` (bundle `gamedata-C5ZncH-F.js`). A atualização é a primeira do histórico, aplicada como "sincronização com revisão manual".
- A referência (`data-sync/`) passou ao build novo só depois de o motor interpretar e validar as mudanças.
- O remapeamento foi conferido nas duas direções: do build novo para o antigo, ele reproduz exatamente os dados anteriores (`e57e52368523`).

**Correções da sincronização encontradas no processo:**
- o mapa de nomes não era passado ao extrator quando o build era o da referência;
- o limite de tamanho do download agora vale durante a transferência (leitura em fluxo);
- a aplicação dos 12 arquivos é integral (temporários e troca);
- os manifestos de imagem não são regravados sem imagem nova;
- os nomes dos arquivos de origem guardados em `gems.fonte` passaram a ser metadado. Isso foi encontrado na primeira execução real no GitHub: um build novo do jogo (`gamedata-D1v6I2GY.js`), sem nenhuma mudança de conteúdo, foi classificado como "A" só por esse nome. A execução foi cancelada antes de publicar, e agora o mesmo caso dá "sem alterações";
- o resumo da janela Sobre tem rótulos legíveis e a origem por categoria.

### S.6 Testes (03/12/2026, depois das últimas alterações; execução sequencial, 2 processos)
- **TypeScript:** sem erros.
- **Unitários:** **381 aprovados** em 39 arquivos, nenhuma falha. As suítes sob demanda (benchmarks e captura) ficam de fora. Os novos e alterados:
  - sincronização: 23;
  - extratores com trechos sintéticos: 5;
  - balanceamento: 10, preservados;
  - cartas de Natal: 4;
  - referência oficial do elemento: 4;
  - gemas: teto da soma como referência histórica (regra até 30/11/2026, com `useLegacyGemCap`) e testes da regra nova.

  As 94 referências anteriores do simulador oficial continuam idênticas. A captura oficial de itens (118 cartas) continua valendo: as únicas cartas a mais são as 2 de Natal.
- **Dry-runs:**
  - offline: sem alterações;
  - online: sem alterações (com e sem o atalho);
  - remapeamento ao contrário: reproduz os dados antigos.
- **Microsoft Edge:** 13 de 13 roteiros aprovados:
  - `dados-atualizacao` (18 de 18, versão 1.2.1-beta.1);
  - `alternativas-raridade` (27);
  - `gemas` (29);
  - `composicao-automatica` (43);
  - `temas-e-exportacao` (21);
  - `avancado` (24; o texto da janela Sobre foi atualizado);
  - e os demais.
- **Build de produção:** concluído. Servido localmente em `/RagnaForge/`, passou nos roteiros `dados-atualizacao`, `publicacao` e `gerar-builds` (com Web Workers).

### S.7 Publicação (03/12/2026)
- **Versão:** v1.2.1-beta.1, tag `v1.2.1-beta.1` no commit `f79c0e9` (main), release de pré-lançamento: https://github.com/Neexo/RagnaForge/releases/tag/v1.2.1-beta.1
- **Commits:** `72e4da6` (versão), `4bd480b` (aspas na expressão do YAML: o GitHub recusava o arquivo do workflow), `5363924` (nome de arquivo de origem das gemas como metadado) e `f79c0e9` (texto do modo no relatório). Avanço direto na main, sem force push. Depois da tag, só commits de documentação.
- **GitHub Actions:**
  - publicação de `f79c0e9`: testes unitários, testes no navegador, build e deploy aprovados;
  - as execuções de `72e4da6` e `5363924` passaram nos testes e no build, mas **não publicaram** (proteção contra deploy desatualizado, conferida na prática).
- **Sincronização no GitHub:**
  - dry-run manual: sem alterações;
  - 1ª execução real: um build novo do jogo (`gamedata-D1v6I2GY.js`), sem mudança de conteúdo, foi classificado como A por causa do nome de arquivo em `gems.fonte`. A execução foi cancelada antes de publicar e o erro corrigido (§S.5);
  - execução real com a correção: sem alterações, sem commit e sem deploy.
- **Agendamento:** `0 3,9,15,21 * * *` UTC (00h, 06h, 12h e 18h de Brasília).
- **Página pública no Edge:** 8 roteiros aprovados contra https://neexo.github.io/RagnaForge/:
  - `publicacao`, `dados-atualizacao` (18/18), `alternativas-raridade` e `gerar-builds`;
  - `gemas`, `temas-e-exportacao`, `composicao-automatica` e `party`.
- **Pendência de configuração:** "Allow GitHub Actions to create and approve pull requests" está desligado. Enquanto isso, a categoria B cria a branch e abre uma Issue com o link do PR.

---

## R. Raridade da geração × alternativas de equipamento (v1.2.1-beta.1)

Ajuste feito antes da atualização automática dos dados do RagnaIdle (ainda não implementada). Nenhuma fórmula do motor, estratégia de otimização ou dado do jogo mudou.

### R.1 O problema
"Até lendários" na forja também filtrava a janela **Melhores alternativas** (`equipCandidates` aplicava o `eqMax` da forja). Uma build gerada sem míticos não mostrava nenhum mítico como alternativa, mesmo quando ele era uma melhoria clara.

### R.2 O que mudou
- **Duas restrições separadas:**
  - **Raridade da geração** (forja, gerador de party e Gerador Inteligente): continua igual. "Até lendários" não escolhe míticos; "Até míticos" escolhe pela eficiência.
  - **Filtro das alternativas** (`AltRarity` em `compare.ts`): **Todas** (padrão), **Até lendários** ou **Míticos**. Fica só na janela de alternativas e não muda a forja.
- **Cálculo único e recorte:** `alternatives` calcula a lista completa (todas as raridades que a classe pode usar) e o filtro só recorta essa lista. O filtro é aplicado antes de escolher as primeiras, então continuam aparecendo 5 por vez ("mostrar mais 5").
- **Ordem só pelo benefício:** a raridade deixou de desempatar (antes, num empate exato de nota, o mítico vinha primeiro). Agora o desempate é pelo nome. "Míticos" mostra os melhores míticos mesmo quando nenhum supera a peça atual, e a linha diz "Rende menos que a peça atual".
- **Mesmas condições:** refino e despertar da peça atual, dentro dos limites da forja, aparecem na linha (`+20 ★10`). Cartas, gemas e marcos só são mantidos quando a nova peça os aceita (`swapPiece`, sem mudança de regra). A troca que perde algo, deixa encaixe livre, tira a outra mão ou derruba a AGI aparece como **"requer ajustes"**.
- **Regra global de AGI:** cada alternativa recalcula a AGI válida (base + equipamentos, refino contado até +15). Se a troca deixar a build abaixo de 130, a linha avisa em vermelho quanto falta. A peça continua na lista e os atributos não são redistribuídos. O mesmo aviso aparece na comparação direta (clicar na peça ou "Comparar").
- **Substituição manual:** "Equipar" na janela troca a peça (entra no desfazer/refazer, os cadeados não mudam, a ficha é recalculada). A forja continua no que estava. Uma nova geração "Até lendários" volta a não usar míticos.
- **Mítico travado com "Até lendários":** o cadeado manda e a peça é mantida, sem remover o cadeado. O conflito aparece na forja (aviso abaixo do seletor de raridade) e nas notas do resultado da geração.
- **Party:** num herói aberto da party ("Abrir no simulador"), as alternativas de peça usam a **função dele na equipe**, com os aliados reais e, para suporte, cura e híbrido, o DPS principal como beneficiário. É a mesma nota do gerador de party (`measure` com `allies`/`beneficiary`): o suporte vale pelo dano que o DPS tira dos buffs, não pelo próprio DPS. Cada linha também mostra o impacto na party (DPS da equipe contra o chefe da faixa e sobrevivência, por `evalParty`). Nenhum outro herói muda.
- **Fica como estava, de propósito:** cartas, gemas, habilidades, aprimoramentos e "Analisar build" continuam individuais. A análise continua sugerindo trocas **dentro** do limite da forja.

### R.3 Exemplos reais (builds geradas "Até lendários", busca rápida, +20 ★10, cartas até míticas)
Levantados por `tests/perf/alt-examples.test.ts` (`RF_ALT=1`). Os dados completos estão em `tests/perf/alt-examples.json`. "Relativo" é a eficiência para o objetivo com a peça atual = 100% (no objetivo DPS, é a razão de DPS). As classes aparecem pela chave do teste: classe base e ramo (A ou B), terceira classe.

**Míticos que melhoram uma build lendária:**

| Classe · objetivo | Slot | Peça atual (lendária ou inferior) | Melhor mítico | Relativo |
|---|---|---|---|---|
| Swordman A · DPS | Armadura | Cota de Batalha | Escamas do Dragão Rúnico | 339% |
| Archer A · DPS | Arma | Balestra Colossal | Arco da Soberba | 380% |
| Mage A · DPS | Arma | Cajado Sinistro | Cajado do Orgulho | 294% |
| Thief A · DPS | Arma | Katar Guilhotina | Katar da Avareza | 336% |
| Acolyte A · Suporte | Escudo | Égide do Guardião | Escrituras Sagradas | 188% |
| Swordman B · Tanque | Armadura | Cota de Batalha | Couraça do Guardião | 137% |

**Lendários que continuam melhores que qualquer mítico:**

| Classe · objetivo | Slot | Peça atual | Melhor mítico | Melhor lendário alternativo |
|---|---|---|---|---|
| Acolyte A · Cura | Botas | Botas da Gratidão (100%) | Botas da Justiça, 87% | Botas do Rumo Certo, 93% |
| Acolyte A · Cura | Meio | Arauto da Esperança (100%) | Sombra da Temperança, 94% | Chifres da Têmpera, 94% |
| Swordman B · Tanque | Baixo | Mordaça da Humildade (100%) | Máscara da Justiça Ardente, 81% | Máscara do Ânimo, 92% |
| Swordman B · Tanque | Botas | Botas da Gratidão (100%) | Botas da Prudência, 96% | Botas do Rumo Certo, 93% |

**Mítico melhor, mas que quebra a AGI mínima:** em 5 dos 67 slots levantados, o melhor mítico deixa a build abaixo de 130 de AGI válida (por exemplo, Archer DPS: Botas do Caçador, 351%; Mage DPS: Botas da Prudência, 166%). A janela mostra a peça com o aviso e não muda os atributos.

Nos 67 slots, 42 têm um mítico melhor que a peça atual, 4 têm míticos que só pioram e em 21 a classe não tem mítico para aquele slot (acessórios, por exemplo).

### R.4 Desempenho
- **Lista completa por slot (frio, Node):** mediana de 19 ms e máximo de 97 ms (Topo do Swordman, 179 candidatas). São as mesmas candidatas que a janela já calculava com a forja em "Até míticos". Com "Até lendários", agora entram também os míticos.
- **Trocar o filtro ou reabrir a janela:** ≤ 0,1 ms. A lista fica em cache por build, contexto de party, slot, objetivo e limites de refino/despertar; o alvo vem da própria build. `altEvaluationCount` permite verificar isso nos testes.
- **Gerador:** nenhuma candidata a mais. O filtro de míticos do gerador (`allowMythicEquip`) não mudou.
- **Party:** o contexto (DPS principal e builds) é montado uma vez por alteração da build aberta. As linhas da janela calculam o impacto na party só para as alternativas mostradas.

### R.5 Testes executados (03/12/2026)
- **TypeScript:** `tsc --noEmit` sem erros.
- **Unitários:** **331 aprovados** em 33 arquivos (+9 suítes sob demanda puladas, como antes), incluindo as referências do simulador oficial (`official-builds`, `official-extra`, `party-official`), que continuam iguais. Antes eram 316. Testes novos em `tests/alt-rarity.test.ts`:
  - geração "Até lendários" sem míticos; "Até míticos" escolhendo mítico;
  - build lendária com alternativas míticas;
  - Todas = Até lendários ∪ Míticos, na mesma ordem e com a mesma contagem;
  - lendário acima de mítico (Cura); "Míticos" mostrando míticos piores que a peça atual, com a relação exata;
  - refino, despertar, cartas e encaixes equivalentes; peça com menos encaixes pede ajuste;
  - AGI válida abaixo de 130 avisada, sem esconder a peça e sem mexer nos atributos;
  - mítico equipado à mão, nova geração sem mítico, mítico travado mantido com aviso;
  - Suporte, Cura e Tanque;
  - suporte na party avaliado pelo beneficiário (diferente da avaliação individual), sem alterar os outros;
  - cache: repetir e trocar o filtro não reavalia; outro objetivo, outra party ou outra build recalcula;
  - "Analisar build" dentro do limite da forja.
  - Em `compare.test.ts`, o teste antigo ("até lendários exclui míticos das alternativas") virou o oposto: o limite da geração não filtra as alternativas, e o filtro próprio sim.
- **Navegador (Microsoft Edge, instância de teste):** **12 de 12 roteiros aprovados**. O roteiro novo `alternativas-raridade.js` teve 27 verificações:
  - geração lendária; filtro "Todas" por padrão com míticos; "Até lendários" e "Míticos"; refino e despertar na linha;
  - equipar mítico sem mudar a forja; Ctrl+Z/Ctrl+Y;
  - mítico travado com aviso na forja e no resultado, cadeado mantido; nova geração sem cadeado volta sem mítico;
  - filtro nos temas claro e escuro, sem rolagem lateral em 1440, 768 e 375 px;
  - suporte da party com avaliação pela função e impacto na party, sem mudar os outros heróis;
  - sem erros no console.
  - O roteiro `novas-funcoes.js` passou a usar o filtro novo no lugar do chip "sem míticas".
- **Build de produção local:** `npm run build` concluído.
- **Limitação conhecida (anterior a esta etapa):** em larguras de celular, a janela do slot corta o cabeçalho e os botões das linhas. O app não tem interface mobile por decisão do projeto (§20).

### R.6 Arquivos
```
src/engine/compare.ts          AltRarity/altRarityOk, equipCandidates sem eqMax, alternatives com cache (lista completa + recorte),
                               AGI por alternativa (agiSwapNote), "requer ajustes", contexto de party (measureOpts, compareScore,
                               partyImpact), snapshot(withParty)
src/engine/optimizer.ts        aviso de mítico travado com "Até lendários" (cadeado mantido)
src/engine/diagnose.ts         análise continua dentro do limite da forja
src/components/SlotEditor.tsx  filtro Todas / Até lendários / Míticos, refino e despertar na linha, AGI, impacto na party
src/components/ForgePanel.tsx  aviso de conflito cadeado × "Até lendários"
src/App.tsx                    contexto de party do herói aberto
tests/alt-rarity.test.ts, tests/e2e/alternativas-raridade.js, tests/perf/alt-examples.test.ts (+ .json)
```


---

## V. Identidade visual, temas e exportação PNG (v1.2.0-beta.1)

Desenvolvido na branch `feature/smart-party-compositions`, depois do Gerador Inteligente (§E), e publicado na v1.2.0-beta.1 (§V.5). Nenhuma fórmula, estratégia de otimização ou dado do jogo mudou nesta etapa.

### V.1 Identidade visual
- **Referência:** as janelas do próprio Ragnarok Online (configuração, seleção de personagem, atributos, equipamentos, habilidades): faixa de título azul-clara, corpo claro, bordas finas, cantos levemente arredondados, sombra discreta, botões contornados e abas com a opção ativa preenchida de azul. Adaptado às funções do RagnaForge, sem copiar o cliente.
- **Saiu:** o estilo "forja medieval" (pedra, bronze, molduras rebitadas, runas, paisagem de fundo, títulos em Cinzel). **Ficou:** a logo dourada, o favicon, o ícone, os créditos, os sprites e todos os ícones originais (itens, cartas, gemas, habilidades, chefes, interface). A Cinzel agora é usada só na marca (logo e imagens exportadas).
- **Componentes:** janela (`.frame` + `.frame-title` como faixa de título; os modais usam a mesma faixa, fixa no topo), botões (normal, hover, pressionado, selecionado `on`, desativado, foco), botão principal azul de confirmação (`.btn-forge`), abas/segmentos (`.seg`, ativa em azul), chips, campos, selects, checkboxes, sliders, cadeados, avisos com faixa lateral de cor semântica, tabelas compactas com números alinhados (`tabular-nums`), tooltips como janela de informação.
- **Personagem:** o palco lembra a seleção de personagem do jogo (placa com o nome da classe no topo e a plataforma de seleção sob os pés); a seleção de classe continua sendo a lista rápida de sempre (sem carrossel).
- **Equipamentos:** slots no estilo da janela de equipamentos; a raridade aparece **também por escrito** no rótulo do slot ("ARMA · MÍTICA"), não só pela cor; cores de raridade com contraste próprio em cada tema (mais escuras no claro).
- **Layout:** as mesmas três colunas, medidas, rolagens localizadas e regras de resolução de antes (§20); nada foi escondido nem reduzido para caber.

### V.2 Temas
- **Claro (padrão no primeiro acesso)** e **escuro** (azul-marinho, azul acinzentado e roxo escuro, sem preto absoluto nem marrom), com os mesmos componentes, medidas e hierarquia. Tudo vem de **tokens CSS** em `src/styles.css` (`:root[data-theme='light']` e `[data-theme='dark']`: fundo, superfícies, faixa de título, bordas, texto, cor de destaque, botões, foco, sombras, trilhas, palco, cores semânticas e de raridade). Nenhum componente tem cor fixa; não há componente duplicado por tema.
- **Paleta base:** claro — fundo `#F5F7FC`, painéis `#FFFFFF`, títulos `#CBDAF1`, bordas `#B8C7DF`, destaque `#5076C9`, botão secundário `#E6ECF8`, texto `#263C64`/`#4F5F7E`; escuro — fundo `#171B2D`, painéis `#20253A`, títulos `#2C3655`, bordas `#414A6C`, destaque `#566BC0`, botão secundário `#2D344E`, texto `#D8E2FF`/`#A7B6DC`. Os tons secundários foram escurecidos/clareados onde preciso para contraste de leitura.
- **Troca:** botão compacto de sol/lua (ícones originais `sol` e `lua` da interface do jogo) no cabeçalho **e na barra de cada janela** (o fundo escurecido de uma janela cobre o cabeçalho; assim dá para trocar com uma janela aberta, inclusive durante uma geração). A troca muda só o atributo `data-theme` do `<html>` (`src/utils/theme.ts`): instantânea, sem recarregar, sem reavaliar a build e sem disparar geração; os botões ficam em sintonia por um evento.
- **Persistência e sem flash:** a preferência fica em `localStorage` (`ragnaforge.theme`); um script inline no `index.html` aplica o tema salvo **antes** do React montar (conferido no navegador: o `<html>` já tem o tema quando o `DOMContentLoaded` dispara e o `#root` ainda está vazio).

### V.3 Exportação PNG (referência: uma imagem-modelo do autor, mantida só localmente)
- **Estrutura** (`src/utils/exportImage.ts`): cabeçalho com logo, classe em Cinzel e selos (nível, objetivo); três colunas — personagem/arquétipo/desempenho · equipamentos · atributos/habilidades/ficha; rodapé com o aviso de ferramenta não oficial e valores estimados.
- **Altura pelo conteúdo:** cada bloco mede as próprias linhas; a imagem tem a altura da coluna mais alta e o último bloco de cada coluna se estende até ela (sem buracos). Nomes, cartas e linhas de gema **quebram linha** em vez de ganhar reticências; a coluna do rótulo do slot é medida. Nada tem altura fixa.
- **Resumida (1536 px de largura):** classe, sprite, nível, objetivo, arquétipo, os 10 equipamentos (refino/despertar no título quando são iguais em todas as peças, por peça quando não), cartas por nome curto, quantidade e raridade das gemas (selos com os ícones originais no canto do item), atributos, Core/Suporte/Passivas com ícone e nível, desempenho (6 indicadores do objetivo) e a ficha principal (12 linhas).
- **Completa (1840 px):** tudo da resumida mais gênero e configuração (comidas, Ascensão, companheiro, ramo), arquétipo e outros válidos, raridade, marcos de despertar, cartas com ícone e nome completo, **todas as gemas com ícone, raridade e todas as linhas com valores**, ficha completa, DPS por habilidade e o bloco **AGI** (AGI base, equipamentos até +15, AGI válida da regra, AGI total da ficha e velocidade, separando a regra de geração dos atributos reais).
- **Party (1–4 integrantes; 900/1200/1600 px):** cartões com sprite, classe, função, nível, indicadores, os 10 equipamentos com selos de gema, ícones das habilidades e os buffs dados à equipe; bloco da equipe; sinergias; objetivo inteiro (com o chefe, quando a composição é automática) — se não couber no selo, vai em texto, nunca cortado.
- **Identidade própria e independente do tema:** a imagem é escura e dourada (como a referência) e usa cores e fontes próprias; o PNG gerado no tema claro é **idêntico, byte a byte**, ao gerado no escuro (conferido no navegador). Tudo carrega antes de desenhar (logo, sprites, ícones, fontes).

**Antes × depois (mesma build: Rune Knight, Mítico +20 ★10, cartas Míticas, gemas Míticas em todas as casas):**

| Imagem | Antes | Depois | Observação |
|---|---|---|---|
| Resumida | 1600×1018 px, 1,13 MB | **1536×1060 px, 0,80 MB** | −29% no arquivo; sem nomes cortados, sem buraco do escudo vazio, sem coluna esquerda meio vazia; gemas descritas por extenso ("2 gemas míticas") |
| Completa | 1600×1696 px, 1,90 MB | **1840×1869 px, 1,40 MB** | −26% no arquivo; a antiga cortava com reticências as linhas das gemas Míticas e nomes de habilidade; a nova mostra tudo (por isso um pouco maior em pixels) e ganha o bloco de AGI, a configuração e o arquétipo |
| Party de 4 | 1600×1194 px (calculado pela fórmula do código antigo) | **1600×1168 px** | altura pelo conteúdo; ícones das habilidades e selos de gema |

Outras medidas da completa (mesma classe): sem gemas 1840×1366, gemas Épicas 1840×1616, Lendárias 1840×1662, Míticas 1840×1869; a resumida fica entre 1536×1060 e 1536×1066. Parties: 1 integrante 900 px, 2 integrantes 1200 px, 3 e 4 integrantes 1600 px de largura.

### V.4 Testes desta etapa
- **TypeScript:** `tsc --noEmit` sem erros.
- **Unitários (Vitest, 2 workers):** 32 arquivos aprovados, 8 pulados (benchmarks, só sob demanda); **316 testes aprovados**, 14 min 23 s, incluindo referências oficiais, regra de AGI, gemas, cache de beneficiários e o Gerador Inteligente com o gerador real. O motor não mudou nesta etapa, então os benchmarks A/B/C (§E) não foram repetidos.
- **Novo roteiro de navegador** `tests/e2e/temas-e-exportacao.js` (Edge, 21 verificações, todas aprovadas): tema claro no 1º acesso aplicado antes do React montar; troca instantânea sem mudar a build nem disparar geração; tema e build mantidos ao recarregar; troca com janela aberta; botões em sintonia; PNG idêntico nos dois temas; resumida × completa com gemas Míticas, Lendárias, Épicas e sem gemas; party de 1, 2 e 3 integrantes (a de 4 foi exportada no roteiro de capturas); sem rolagem da página nos dois temas; nenhuma imagem quebrada; sem erros no console.
- **Troca de tema durante a geração** (roteiro de capturas, composição automática de 4 integrantes): o tema foi trocado duas vezes enquanto a busca rodava; a geração terminou normalmente ("Melhor composição encontrada"), aplicou ao simulador e exportou o PNG da party; sem erros no console.
- **Suíte de navegador completa (Edge, 11 roteiros, 11 min 44 s):** 9 passaram na primeira rodada; os 2 que falharam (`novas-funcoes` e `gemas`) conferiam a largura fixa de 1600 px da exportação antiga. As asserções foram atualizadas para as larguras novas (1536 resumida, 1840 completa), mantendo a mesma intenção (completa mais alta que a resumida; completa com gemas > 1500 px de altura), e os dois passaram ao rodar de novo (22 e 29 verificações).
- **Build de produção** (`npm run build`, base `/RagnaForge/`) servido localmente em `http://localhost:4173/RagnaForge/`: `temas-e-exportacao`, `composicao-automatica`, `publicacao` e `novas-funcoes` passaram (4 de 4). O `index.html` do build traz o tema claro e o script sem flash.
- **Resoluções** (Edge, os dois temas, com uma janela aberta): 1366×768, 1600×900, 1920×1080, 2560×1080, 2560×1440 e 3840×2160 — sem rolagem da página em nenhuma; a janela de Party aparece inteira em todas; em 1366 e 1600 parte do conteúdo fica nas colunas com rolagem própria, como antes (§20); em 4K o layout mantém a largura máxima, centralizado; sem erros no console.
- **Antes da publicação** (revisão da v1.2.0-beta.1): no detalhe de cada integrante da party e na comparação de builds, os selos de gema (no canto do ícone, saindo 5 px para fora) cobriam a primeira letra do texto ao lado ("opo" em vez de "Topo"); o CSS era o mesmo da v1.1.0-beta.1, então o defeito já existia. O espaço entre ícone e texto passou de 6 para 12 px (folga de 9 px medida no navegador).

### V.5 Publicação (v1.2.0-beta.1)
- **Versão:** `1.2.0-beta.1` no `package.json`, no `package-lock.json` e no `public/data/version.json` (gerado por `scripts/data-version.mjs`); a janela "Sobre o RagnaForge" mostra a versão e a data do build injetadas pelo Vite.
- **Dados:** id `8801a61aea35` (hash do conteúdo). O `version.json` que estava na branch tinha `28a1cd836696`, calculado antes de uma atualização posterior do `endgame.json`; foi regenerado pelo script, sem editar o hash à mão.
- **Git:** a branch `feature/smart-party-compositions` foi integrada à `main` (avanço direto, já que a `main` remota não tinha commits novos), sem reescrever histórico publicado e sem force push. Tag `v1.2.0-beta.1` e GitHub Release marcada como pré-lançamento.
- **Publicação:** o mesmo fluxo das versões anteriores: `tests.yml` (TypeScript, unitários e navegador) e `pages.yml` (publica no GitHub Pages depois que os testes passam).
- **GitHub Actions:** a execução da v1.1.0-beta.1 avisava que o Node.js 20 das actions está descontinuado. Cada action passou para a menor versão principal que já roda em Node.js 24 (conferido no `action.yml` de cada uma): `checkout@v5`, `setup-node@v5`, `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5` e `upload-artifact@v6`. O fluxo e as condições não mudaram.
- **Mantido só localmente:** a imagem-modelo da exportação (`assets/originais/exemplo.png`, no `.gitignore`), as evidências de teste em `test-results/` e o `dist/`.
- **README:** capturas novas da interface (tema claro e escuro, composição automática, simulação da party, análise e exportação resumida); a captura antiga `party.png` saiu por não ser mais usada.

## E. Gerador Inteligente de Composições endgame (v1.2.0-beta.1)

Desenvolvido na branch `feature/smart-party-compositions`, sobre a v1.1.0-beta.1, e publicado na v1.2.0-beta.1 (§V.5).

### E.0 Regra global de AGI mínima (regra do RagnaForge, não do jogo)

**Regra:** toda build gerada automaticamente (gerador individual nos 4 objetivos, gerador de party do modo Manual e Gerador Inteligente em todos os objetivos) tem

`AGI válida = AGI base + AGI dos equipamentos (natural + trilha de refino limitada a +15) ≥ 130`

É uma regra de **geração** do RagnaForge, informada pelo jogador (movimentação até os monstros). **Não é uma exigência confirmada do jogo** e não muda nenhum cálculo de combate: a AGI total da ficha continua sendo a do motor.

| Conta para a AGI válida | Não conta |
|---|---|
| AGI base (base da classe + pontos distribuídos) | cartas |
| AGI natural do equipamento (`fx`, versão Ninjutsu quando o ramo é NIN) | gemas |
| trilha de refino do equipamento **no refino real, limitada a +15** (a trilha é acumulada: um +10 conta o valor do +10, nunca o do +15) | marcos de despertar e o multiplicador de despertar (decisão conservadora: o despertar é outra progressão e não deve contornar o limite de refino) |
| | autobônus condicional de item (ativa só em combate) |
| | passivas, buffs próprios e de aliados, comidas |
| | o que a trilha de refino dá acima de +15 |

Exemplo medido (`Siege_Boots_Virtude`, Mítica, trilha de AGI 3/6/9/12 em +5/+10/+15/+20): no +20 conta **9** para a regra e a ficha usa os **12**.

**Onde está:** `src/engine/agiRule.ts` (`AGI_MIN`, `pieceEligibleAgi`, `equipEligibleAgi`, `agiOfHero`/`agiOfBuild`, `agiImpossibleReason`), usado por todos os geradores através do `generate` de `optimizer.ts` (um só lugar):
- **atributos de partida** reservam só a AGI que os equipamentos atuais não dão (não 130 cheios);
- **toda candidata avaliada** (troca de peça, de atributos, de carta, de gema, rotação…) passa por `ensureAgi`: se ficou abaixo, compra os pontos que faltam — primeiro dos livres, depois do atributo cuja retirada menos piora a nota (medido pelo motor). Assim as comparações de equipamento e de atributos já acontecem com a regra cumprida, e uma peça com AGI só ganha se render mais que pôr os pontos direto em AGI;
- AGI acima de 130 é permitida quando ajuda o objetivo;
- **conferência final obrigatória**: a build que não cumpre sai marcada **incompleta**, com o motivo — impossibilidade comprovada (AGI travada abaixo, ou nem com todos os pontos do nível em AGI) ou "a busca não encontrou dentro das travas e do orçamento". Nada é destravado nem inventado.
- Builds **mantidas/travadas** na party nunca são alteradas: o gerador de party informa, e o Gerador Inteligente marca a composição como **inválida** (perde de qualquer composição válida).
- **Builds manuais, importadas e salvas** não são alteradas; o **Analisar build** mostra AGI base, equipamentos até +15, AGI válida, AGI total, velocidade e o que falta (item informativo, sem correção automática).
- **Gemas:** a AGI de gema não conta para a regra, então o otimizador não ganha nada pondo AGI em gema para cumprir; ela continua escolhida quando rende para o objetivo.

**Prioridade de movimento (removida):** o controle "Prioridade de movimento (AGI)" da Forja, o peso de velocidade na nota dos objetivos (`speedW`), o controle de AGI mínima exclusivo da Torre e o `minAgi` saíram. `GenOptions.speedPriority` continua aceito e é ignorado (preferências, builds e configurações antigas abrem normalmente). Continuam: o atributo AGI, a velocidade de movimento da ficha e todos os efeitos reais de AGI no motor.

**Classes endgame (validação):** a árvore do jogo (`lines` em `classes.json`, lida do bundle) é 1ª → transcendental 1 → 2ª → transcendental 2 → 3ª, com nível base máximo 175 só na 3ª. Os nomes de classes de 4ª do Ragnarok que aparecem no bundle (Dragon Knight, Inquisitor, Windhawk, Hyper Novice…) são **trajes, itens e o banco de itens herdado** (ex.: "Costume Dragon Knight Eyepatch", o machado "Windhawk", "4th_Q_Necklace" de nível 200), não classes jogáveis. Regra da conta no jogo (`Mol`): até 2 heróis por linha com ramos A/B e 1 para Gunslinger e Ninja — por isso **Kagerou e Oboro nunca coexistem** (equivalência confirmada); Minstrel e Wanderer só coexistiriam com dois Arqueiros do ramo B. O RagnaForge trata cada par como a mesma classe (mesma árvore). "Não repetir classe na party" **não aparece no `setParty` do jogo** (só o limite de heróis com Legião); continua aplicada como regra pedida.

### E.1 O que é
Um modo **Automática** dentro da janela de party (ao lado do **Manual**, que continua igual). O jogador escolhe o objetivo e o RagnaForge escolhe classes, funções e builds otimizando a **composição inteira**: cada integrante é refeito pelo gerador de builds já com os outros presentes e com quem ele deve beneficiar, e uma troca só fica se a nota do objetivo **da party** subir. Não há segundo motor de combate nem fórmula nova: todos os danos saem do motor validado (`combatSheet` + `partyBuffs`, o mesmo caminho do modo GRUPO do oficial, sem `party_size`).

### E.2 Arquitetura

| Peça | Arquivo | Papel |
|---|---|---|
| Dados endgame | `scripts/endgame-content.mjs` → `public/data/endgame.json` | Chefes Mundiais e de Guilda, arena (duração, marcos, janela de ruína, Ruína) e regras da Torre, lidos do cliente pela forma do código; entra no `npm run extract` e na versão dos dados (`version.json`, id novo `28a1cd836696`) |
| Retratos | `scripts/lib/png.mjs` (PNG mínimo com `zlib`, sem dependência) → `public/assets/bosses/` | 1º quadro da ação parada de cada chefe, com todas as camadas compostas como o jogo desenha |
| Alvos de Guild Boss | `src/engine/data.ts` | os 4 chefes de guilda viram alvos `gb-<id>` (tipo `guilda`), montados como o jogo monta o monstro da arena (catálogo + status da arena). Os Chefes Mundiais já existiam (`wb-*`) |
| Extensões do gerador de builds | `src/engine/optimizer.ts` (`GenOptions`) | `targetOverride` (alvo explícito: o chefe), `beneficiaries` + `benefMode` (vários beneficiários, soma ou média geométrica). Opcionais. A regra global de AGI (§E.0) vale para todo o gerador |
| Objetivos e avaliação | `src/engine/endgame.ts` | classes elegíveis, objetivos, alvo de cada objetivo, `evalGoal` (uma nota por objetivo), `contributions` (marginal, conjunta, interação) |
| Busca | `src/engine/smartParty.ts` | candidatas, feixe por distribuição de funções, otimização conjunta, substituição de classes, alternativas, comparação com a party atual |
| Interface | `src/components/SmartPartyPanel.tsx` (carregado sob demanda, 46 KB) + `PartyModal.tsx` | modo Automática, objetivos, chefes, cadeados, progresso, resultados, contribuição, comparação, aplicar |
| Persistência | `src/utils/share.ts` | campo `automatica` no JSON da party (validado; desconhecido vira aviso) |

### E.3 Classes endgame
- **Regra:** só a fase `third` dos dados do jogo (a última evolução). No RagnaIdle a cadeia é 1ª classe → 2ª classe → transcendental → 3ª classe (ex.: Espadachim → Cavaleiro → Lorde → Rune Knight); **o jogo chama essa fase de "3ª classe"** (o PvP do jogo diz "só para heróis de 3ª classe"). Ela é a 4ª evolução da cadeia, que é o que o pedido chama de "4ª classe". Não existe no cliente nenhuma fase acima dela.
- **Antes × depois do filtro:** 66 classes por gênero → **16 por gênero** (18 nomes, porque Minstrel/Wanderer e Kagerou/Oboro são a mesma vaga com nome por gênero).
- **Elegíveis:** Rune Knight, Royal Guard, Warlock, Sorcerer, Ranger, Minstrel/Wanderer, Arch Bishop, Sura, Guillotine Cross, Shadow Chaser, Mechanic, Genetic, **Rebellion, Star Emperor, Soul Reaper, Kagerou/Oboro** (as quatro últimas são as classes expandidas; não seguem a árvore 2ª/transcendental tradicional e entram).
- **Excluídas do gerador automático:** as 50 de 1ª, transcendental 1, 2ª e transcendental 2 (Swordman, High Swordman, Knight, Lord Knight… Ninja, High Ninja). Elas continuam no gerador individual, no simulador e no modo Manual.
- **Funções por classe (lidas da árvore real, não rótulo fixo):** DPS para todas; Suporte para quem tem buff de grupo (`ENGINE` com `scope: party`); Cura (só Torre) para quem tem cura aliada. A função final é a que a nota escolhe. Buffs de grupo por classe: Arch Bishop 11, Minstrel 6, Soul Reaper 6, Sorcerer 4, Royal Guard 3, Mechanic 3, Sura 2, Shadow Chaser 1, Genetic 1, Kagerou 1; Rune Knight, Warlock, Ranger, Guillotine Cross, Rebellion e Star Emperor não têm (não podem ser suporte).

### E.4 Conteúdos investigados
Fontes: bundles públicos `gamedata-31piAdbb.js`, `jogo-CFNlp7hV.js` e `Game-R12Fux3Q.js` (os mesmos dos dados atuais), lidos como texto; nenhum código executado e nenhuma ação no servidor ou em contas.

| Conteúdo | Situação | O que foi confirmado | Por que (não) entrou |
|---|---|---|---|
| **World Boss** (Chefe Mundial) | ✅ implementado | Satan Morocc (mob 1916) e Twisted God Freyja (21315): nível, ATK, MATK, DEF, MDEF e ASPD da arena; raça, tamanho e elemento do catálogo; kit de 3 habilidades (elemento, conjuração, recarga); lacaios de Morocc; luta de **60 s** (`endsAt = início + 6e4`); HP da arena 9×10¹⁵ (não acaba: conta o dano); marcos F…SSS (0 a 8×10¹⁰); janela de ruína (a partir do marco C, 7 s, recarga 12 s, multiplicador 1,5 na DEF do chefe); Ruína conjurada com 45 s e 25 s restantes (5 s de conjuração) | dados suficientes para o dano no chefe; janela e Ruína **não simuladas** (E.7) |
| **Guild Boss** (Chefe de Guilda) | ✅ implementado | Pyuriel (Fogo), Daehyun (Terra), Kades (Sombrio), Gioia (Vento): mesmos campos, elemento da arena, apelido e lacaio; mesma arena de 60 s | o mesmo avaliador com outro conjunto de dados. **Diferenças reais:** HP global da guilda, tier e árvore da guilda vêm do servidor (não entram); mecânicas próprias (ex.: Gioia se cura em ciclos e invoca Elvira) não simuladas |
| **Torre** | ✅ implementado (estimativa) | vencer = matar a **quota** de comuns **e** derrubar o chefe **no tempo** (padrão do cliente 30 s); Guardião a cada 10 andares; Thanatos a cada 50 (muito mais vida e dano, corta a cura); explicações de falha do próprio jogo: quota = dano em área, tempo = dano em alvo único, derrota = sobrevivência | os andares (quota, tempo, chefe, mapa) vêm do servidor por contrato: a nota usa o chefe e o comum da faixa de nível |
| **AGI 130** | ✅ virou a regra **global** do gerador (§E.0) | **não está no código do cliente.** A velocidade é `(60 + AGI × 1,5) × (1 + mov%)` (ficha do motor); há um passo de formação limitado a 80 × 0,5 | primeira versão (02/12): só Torre, sobre a AGI total da ficha; substituída pela regra global (AGI base + equipamentos até +15) |
| **PvP (Coliseu)** | ✗ descartado | luta 3 × 3 por turnos no servidor; "só para heróis de 3ª classe"; coeficientes por classe (`coefClasse`), fatores de PvP, cargas e regras por habilidade vêm da configuração `pvp` do servidor | sem os coeficientes qualquer nota seria inventada |
| **Abismo / Pesadelo** | ✗ descartado | ao abrir o mapa o servidor devolve dificuldade, multiplicador de cura, "sem poção" e o veredito ("vence") | progressão decidida no servidor |
| **Ascensão** | ✗ descartado | XP e progresso no servidor | não há como medir progressão por tempo sem inventar taxas |
| **Farm** | ✗ descartado | movimentação, respawn e drops dependem do mapa e do servidor; o "Farm" antigo foi removido na v1.0 por isso | seria só DPS com outro nome |
| **Covil (expedições)** | ✗ descartado | fases de 2 a 3 heróis com decks; tiers com HP/ATK por volta no cliente; regras de fase e escala no servidor | fora do formato de party de 1 a 4 e com dados parciais |
| **GvG (guerra de guildas)** | ✗ não investigado a fundo | torres e emperium em rodadas suíças; força dos registros travados na segunda-feira (servidor) | sem simulação local possível |

**Debuffs:** no motor validado o único debuff no inimigo é pessoal (Eske, `inimigo_def_red_per_lv`, scope `self`): reduz a DEF do alvo **só para o próprio herói**. Não existe debuff de party no motor; a interface mostra esse debuff como "Debuff (pessoal)" e ele nunca é contado para os outros.

### E.5 Funções de avaliação (`evalGoal`; L = logaritmo natural)
Números do motor: DPS de cada herói com os buffs que chegam nele (scope, `requer_na_party`, potência de quem lança, aplicada uma vez; buffs iguais de heróis diferentes somam — regra conferida no oficial); DPS "sem buffs" = "sozinho seria" do oficial (sem Support nenhum, só comidas); vida efetiva; recarga. **Heurísticas do RagnaForge** (rotuladas "est."/"heur." na tela): pesos, logaritmos, sobrevivência = vida efetiva do mais frágil × (1 + cura da equipe em 10 s ÷ HP médio), cura/s.

| Objetivo | Métrica principal | Nota usada na busca |
|---|---|---|
| DPS Principal | DPS do principal com a party | `L(DPS do principal) + 0,02·L(sobrevivência)` |
| DPS da Party | soma do DPS de todos com a party (não a soma dos DPS individuais sem buffs) | `L(Σ DPS) + 0,02·L(sobrevivência)` |
| World/Guild Boss | dano em 60 s = DPS sustentado × 60 (principal ou party, conforme o foco) | `L(DPS do foco) + 0,02·L(sobrevivência)` |
| Torre | nota (heurística) | `0,4·L(Σ DPS no chefe da faixa) + 0,4·L(Σ DPS em área no comum da faixa, 7 alvos) + 0,2·L(sobrevivência) + 0,05·L(SP)` |

Em **todos** os objetivos, uma composição com integrante abaixo da AGI válida mínima (só acontece com integrante mantido/travado) perde `1000 + falta` na nota e aparece como **inválida**.

- **7 alvos** = `TARGET_CAPS.AOE`, o teto de alvos de área do motor do jogo (o tamanho real do grupo na Torre não é conhecido).
- **Builds de cada integrante** (gerador de builds): DPS = nota DPS de sempre contra o alvo do objetivo (`targetOverride` nos chefes); Suporte = `L(dano dos beneficiários) + 0,25·vida efetiva + 0,15·L(SP) + …` (a nota de suporte com beneficiário que já existia), com **beneficiários** = o principal (DPS Principal / foco principal), os dois DPS (Torre, **média geométrica**: um suporte que só ajuda um DPS perde para um que ajuda os dois) ou os aliados de dano (DPS da Party, soma). DPS com buff de grupo no DPS da Party = "híbrido" (dano próprio + dano dado aos outros DPS).

### E.6 Busca e otimização conjunta
1. **Classes elegíveis** (E.3) menos as mantidas e as travadas.
2. **Funções necessárias:** só as que alguma vaga livre pode ocupar (ex.: DPS Principal com o principal mantido não gera candidatas de DPS para as outras classes).
3. **Builds candidatas** por (classe, função) no Web Worker (até 4 em paralelo), com **cache** entre gerações da sessão (chave = classe, gênero, nível, função, limites, profundidade, alvo, versão da regra de AGI, arquétipo, build de partida; só candidatas genéricas — builds refeitas para uma composição nunca vão para o cache).
4. **Feixe por distribuição de funções:** para cada distribuição permitida (DPS Principal 1+3; Torre 2+2, com suporte de buff ou de cura; DPS da Party e foco party de 4 DPS a 1+3), as vagas são preenchidas DPS antes de suportes e cada composição parcial é avaliada **com os buffs da party** (`evalGoal`). O feixe guarda as K melhores por passo; classe nunca é descartada pelo DPS individual (um suporte entra pelo que soma).
5. **Otimização conjunta** das melhores composições distintas, em paralelo: primeiro os DPS, um a um; depois **todos os suportes ao mesmo tempo** (um por worker no navegador), cada um refeito com os outros como aliados e com os beneficiários do objetivo já ajustados; cada build nova é testada na composição corrente e fica **só se a nota da composição subir** (a próxima volta reajusta quando mais de um suporte mudou). O modo anterior (suportes um a um) ficou como opção de benchmark para comparar a qualidade. A melhor composição já vista é guardada à parte (um refinamento nunca troca o melhor por um pior).
6. **Completo:** para cada vaga livre, as substitutas são ordenadas pela nota da composição com a candidata crua e otimizadas com a party **uma a uma**, sempre contra a melhor composição atual. Uma substituta que fica mais de 5% (escala log) abaixo da classe atual também crua é pulada; a busca naquela vaga **para na primeira substituta que não supera a melhor** (parada antecipada). Depois, uma volta final com o gerador completo (profundidade 2). Medido em 3 cenários: mesma qualidade que testar sempre 3 substitutas, com 35% a 48% menos tempo (E.8).
   - **DPS com buffs de grupo no DPS da Party:** refeito como híbrido E como "DPS com os aliados" (caminho do gerador anterior); fica a melhor para a party.
7. **Alternativas:** até 3, com conjunto de classes ou distribuição de funções diferente (mudança só de equipamento não conta como outra composição).

| Parâmetro | Rápido | Completo |
|---|---|---|
| Largura do feixe | 6 | 14 |
| Suportes candidatos | classes com 2+ buffs de grupo (7) | classes com 1+ (10) |
| Composições em otimização conjunta | 2 | 4 |
| Voltas | 1 | 2 |
| Substituição de classes | não | até 3 substitutas por vaga, em ordem de promessa; pula a que fica >5% (log) abaixo da classe atual crua e para na primeira que não melhora |
| Volta final | — | gerador completo (profundidade 2) |

- **Progresso real** (etapas: Identificando classes elegíveis → Preparando builds candidatas → Analisando sinergias → Avaliando composições → Otimizando integrantes → Refinando resultados → Comparando alternativas), com tempo, avaliações, composições completas e a melhor até agora. Sem porcentagem.
- **Cancelar** encerra os workers (pool terminado) e devolve a melhor composição completa já encontrada, marcada "busca interrompida".
- **Thread principal:** a busca em feixe devolve o controle ao navegador a cada ~30 ms.

### E.7 Limitações
- **Dano em 60 s** = DPS sustentado × 60: a janela de ruína (+50%), a Ruína, o começo da rotação (SP cheio) e as mecânicas próprias de cada chefe não são simulados. O dano do simulador de builds está em **outra escala** que a pontuação da arena do jogo (ex.: 10¹³–10¹⁵ no simulador × marco SSS = 8×10¹⁰ na arena), então o RagnaForge **não converte** dano em marco/nota.
- **Guild Boss:** tier, árvore da guilda e HP global vêm do servidor.
- **Torre:** andares do servidor; nota com o chefe e o comum da faixa; o grupo de 7 é o teto de área do motor; o corte de cura de Thanatos não é aplicado (valor não está no cliente).
- **AGI 130:** regra do RagnaForge (informada pelo jogador), não confirmada no código do jogo; ver §E.0.
- **Arquétipo por vaga:** só com a classe da vaga travada (com classe automática o gerador escolhe).
- **Rápido** não considera como suporte as classes com um único buff de grupo (Shadow Chaser, Genetic, Kagerou/Oboro); o Completo considera.
- **Busca local:** "melhor composição encontrada", sem garantia de ótimo global.
- **Cadeados da Forja** (peças, cartas, atributos travados na build individual) não são passados para o integrante "Só a classe"; o "Manter build" preserva a build inteira.

### E.8 Benchmarks (Node, gerações em fila de 1, um processo pesado por vez)

`tests/perf/bench-smart.test.ts` (`RF_BENCH_SMART=…`). Condições iguais em todos: Homem, nível 175, equipamentos e cartas até Míticos, sem gemas (salvo indicado), +20, ★10, alvo da faixa ou o chefe escolhido. **Node sem paralelismo**: no navegador o gerador usa até 4 Web Workers (tempos reais em E.9). Arquivos: `bench-smart-C.json` (atual), `bench-smart-C-antes-do-cache.json` e `bench-smart-C-antes-da-correcao-hibrido.json` (etapas intermediárias), `bench-smart-B-*.json` (antes da regra de AGI).

- **A** = gerador de party anterior **sem** a regra de AGI (medido na primeira rodada, com concorrência de processos: tempos não comparáveis).
- **A'** = gerador anterior **com** a regra global de AGI (mesmo código de geração de builds do C).
- **B** = Gerador Inteligente antes da regra de AGI (com concorrência e pressão de memória: tempos não comparáveis).
- **C** = Gerador Inteligente atual (regra de AGI, sem prioridade de movimento, cache de beneficiários, Completo com parada antecipada, DPS com buffs de grupo testado como híbrido e como DPS).

**Qualidade (métrica principal do objetivo):**

| Cenário | A | A' | B Rápido | C Rápido | C Completo |
|---|---|---|---|---|---|
| Rune Knight de Sopro do Dragão mantido (DPS do principal) | 3,94×10¹³ | 2,62×10¹³ | 6,40×10¹³ | **6,43×10¹³** | 6,43×10¹³ |
| O mesmo, gemas Míticas | — | 4,77×10¹³ | — | **1,19×10¹⁴** | — |
| DPS da Party do zero | 3,21×10¹⁴ | 3,19×10¹⁴ | 3,41×10¹⁴ | **3,37×10¹⁴** | 3,39×10¹⁴ |
| DPS da Party, refino +10 ★5 | — | 1,064×10¹³ | — | **1,064×10¹³** (igual) | — |
| DPS da Party com RK e Arch Bishop mantidos | — | 2,62×10¹⁴ | — | **2,62×10¹⁴** (igual) | — |
| DPS mágico (Warlock principal) | — | — | 1,061×10¹⁴ | 1,060×10¹⁴ | — |
| DPS físico (Ranger principal) | — | — | — | 7,03×10¹³ | — |
| Torre (nota, heurística) | — | — | 28,96 | **29,02** | 29,02 |
| World Boss Morocc, principal (dano em 60 s, est.) | — | — | — | 5,06×10¹⁶ | — |
| World Boss Freyja, party (dano em 60 s, est.) | — | — | — | 1,07×10¹⁷ | — |
| Guild Boss Kades, principal | — | — | — | 1,68×10¹⁶ | — |
| Guild Boss Gioia, party | — | — | — | 2,53×10¹⁶ | — |

Leitura:
- **Com a mesma regra (A' × C):** o C é **+145%** no DPS do principal (RK), **+150%** com gemas Míticas, **+5,6%** no DPS da Party e **igual** com refino +10 e com integrantes mantidos. Nenhum cenário ficou abaixo do anterior.
- **Impacto da regra de AGI:** no gerador anterior, o RK principal caiu 33% (A → A'; a build individual do RK passou a ter 130 de AGI válida). No Gerador Inteligente, o RK ficou igual (B → C: 6,40 → 6,43×10¹³, os suportes compensam) e o DPS da Party caiu 1,1% (3,41 → 3,37×10¹⁴). Essas perdas vêm da restrição, não do otimizador (mesmas classes e funções).
- **Regressão encontrada e corrigida:** com refino +10 o C ficava 3,4% abaixo do A' (mesmas classes; a build do Soul Reaper refeita como "híbrido" não chegava à build "DPS com aliados" do gerador anterior). Agora o DPS com buffs de grupo é refeito das duas formas e fica a melhor: empatou com o A'.
- **Busca exaustiva de referência** (5 classes, 3 vagas, 114 composições, todas as distribuições): o feixe achou **a mesma melhor composição** da enumeração completa no Rápido e no Completo; a otimização conjunta depois ainda subiu o resultado.
- **Rápido × Completo:** o Completo empatou com o Rápido no RK e na Torre e ganhou 0,6% no DPS da Party e 0,03% na exaustiva reduzida.

**Tempo, avaliações e memória (C, Node, sem paralelismo):**

| Cenário | Tempo | Gerações | Avaliações | Composições completas | Pico de memória |
|---|---|---|---|---|---|
| RK principal · Rápido / com cache | 102 s / **64 s** | 13 / 6 | 82 | 12 | 255 / 174 MB |
| RK principal · Completo / substituição anterior | **362 s** / 559 s | 40 / 64 | 231 / 284 | 44 / 68 | 228 / 271 MB |
| RK principal · gemas Míticas · Rápido | 218 s | 13 | 82 | 12 | 292 MB |
| Ranger / Warlock principal · Rápido | 123 / 145 s | 16 | 86–92 | 14 | 212 / 257 MB |
| DPS da Party · Rápido / com cache | 217 s / **134 s** | 33 / 10 | 721 | 34 | 213 / 210 MB |
| DPS da Party · Completo / substituição anterior | **648 s** / 1.256 s | 76 / 128 | 1.585 / 1.688 | 106 / 158 | 241 / 257 MB |
| DPS da Party · cache + alvo trocado (Ifrit) | 256 s | 33 (candidatas refeitas) | 726 | 34 | 260 MB |
| DPS da Party · cache + classe travada | 120 s | 10 | 449 | 34 | 285 MB |
| Torre · Rápido / Completo / substituição anterior | 182 / **412** / 660 s | 34 / 73 / 109 | 465 / 1.008 | 26 / 86 / 122 | 227 / 221 / 323 MB |
| World / Guild Boss · Rápido | 188–217 s | 31–33 | 138–737 | 14–34 | 195–285 MB |
| Gerador anterior (A'), RK / party / mantidos / refino +10 | 145 / 140 / 122 / 114 s | 22–27 | 111–421 | — | 200–257 MB |

- **Média do Rápido (C, 4 integrantes, sem cache de candidatas, 14 cenários):** 194 s; máximo 276 s (party com classe e função travadas). Com cache de candidatas: 64–134 s.
- **Melhorias de desempenho e efeito medido:**
  1. **Cache exato do dano do beneficiário:** mesma build e mesma nota em 5 cenários (`tests/ben-cache.test.ts`), **45% a 65% menos tempo por geração de suporte**; RK Rápido 160 → 102 s, com gemas 517 → 218 s.
  2. **Chave do cache de avaliações por hash de 53 bits:** pico de memória do processo de **1,6 GB → ~250 MB** (antes as chaves eram o JSON inteiro da build).
  3. **Completo com parada antecipada na substituição de classes:** mesma qualidade nos 3 cenários comparados (RK, DPS da Party, Torre), com **35% a 48% menos tempo**; o Completo passou de ~7× para ~3,5× o tempo do Rápido.
  4. **Suportes refeitos em paralelo:** mesmo resultado que um a um (RK: 6,43×10¹³ nos dois); em Node o tempo é igual (sem paralelismo), no navegador usa os workers.
- **Gargalo restante:** a otimização conjunta (refazer cada integrante com a party) é 70–80% do tempo e não pode usar o cache de candidatas (cada build é feita para aquela composição). No DPS da Party, a variante extra do DPS com buffs de grupo (que corrigiu a regressão) custa ~+30% de tempo no Rápido.
- **Responsividade e memória no navegador:** ver E.9.

### E.9 Navegador, testes e validação (02/12/2026)

**Tempos reais no Microsoft Edge** (build de produção em `/RagnaForge/`, até 4 Web Workers, instância de teste, 1600×900):

| Geração | Tempo | Gerações (cache) | Long Tasks | Heap |
|---|---|---|---|---|
| Gerador individual (Rune Knight, busca normal) | 7,2 s | — | nenhuma | — |
| DPS Principal, RK mantido, Rápido · 1ª | **23,5 s** | 13 (0) | 2 (máx. 96 ms) | 21 → 15 MB |
| o mesmo, com cache | **15,7 s** | 6 (7) | 1 (85 ms) | 15 → 14 MB |
| o mesmo, Completo | 83,0 s | 33 (7) | 2 (111 ms) | 15 → 12 MB |
| DPS da Party do zero, Rápido · 1ª / com cache | **44,0 / 30,7 s** | 26 (7) / 10 (23) | 1 (89 ms) | 14 → 12 MB |
| Torre, Rápido (candidatas reaproveitadas) | 15,8 s | 11 (23) | 1 (69 ms) | 12 → 16 MB |
| Guild Boss Gioia, Rápido, logo depois de cancelar um World Boss | 35,8 s | 31 (0) | 1 (75 ms) | 14 → 12 MB |

- **Cancelar** libera a tela em 0,1 s (workers encerrados); a geração seguinte, sem recarregar, mostra o resultado certo (nenhum resultado antigo sobrescreve o novo).
- **Memória:** heap entre 12 e 21 MB ao longo de 8 gerações seguidas (sem crescimento progressivo; os workers são encerrados no fim de cada geração).
- **Responsividade:** a maior tarefa longa foi 111 ms; sem travamentos.

**Testes (execuções separadas, um processo pesado por vez):**
- `npm run typecheck`: sem erros. `npm run build`: JS principal 471 KB (157 KB gzip), composição automática 47 KB sob demanda, worker 94 KB.
- **Unitários: 316 aprovados, 0 reprovados, em 32 arquivos** (+8 suítes sob demanda). Novos nesta etapa: `agi-rule.test.ts` (17: os 15 casos pedidos — só base, base + equipamento, insuficiente, cartas, gemas, passivas, buffs, refino abaixo/igual/acima de +15, bônus só depois de +15, acima de 130, impossível, build manual preservada, configuração antiga — e os 4 objetivos do gerador individual, AGI travada e nível sem pontos), `ben-cache.test.ts` (5 cenários: mesma build com e sem o cache), `smart-party.test.ts` (23) e `smart-party-gen.test.ts` (2, gerador real). A varredura das **66 classes** do gerador individual agora confere a regra de AGI em todas as gerações (cumprida ou impossibilidade comprovada).
- **Regressão:** as 86 comparações individuais, os 23 heróis de party e os 1070 itens conferidos com o oficial continuam idênticos (nenhuma fórmula mudou). Testes ajustados por mudança de API (sem mudar valores esperados): o campo `speedPriority` saiu das chamadas de comparação em `compare`, `gems-diagnose`, `gems-optimizer` e `advanced`; o teste de cancelamento do gerador inteligente passou a cancelar depois de 30 gerações (o Completo termina antes de 40 com a parada antecipada).
- **Regressão encontrada e corrigida:** a penalidade da regra de AGI estava na nota usada também por comparações de builds manuais (a eficiência de uma troca de arma numa build manual com AGI < 130 saía 22,4 em vez de 1,12). A regra passou a valer só dentro do gerador.
- **Navegador (Edge, `RF_BROWSER=msedge npm run test:e2e`): 10 de 10 roteiros** — novas-funções 22, avançado 24, party 8, party-sim 14, travas e persistência, gerar builds (10 gerações, todas com AGI válida ≥ 130), gemas 29, party dinâmica 19, **composição automática 43** (sem "Prioridade de movimento", AGI válida nos integrantes, objetivos, chefes com retratos, foco, Legião, geração baseada na build atual, progresso, desligar buffs, contribuição, ver build, aplicar com confirmação, desfazer/refazer, comparar, travas de classe/função, cancelar, persistência, JSON, aviso do link, PNG, sem rolagem, sem erros) e publicação 13. Na primeira rodada a composição automática teve 1 falha de tempo de espera no próprio roteiro (a mensagem do link aparece depois de montar o link); o roteiro passou a esperar a mensagem e passou.
- **Build de produção servido em `/RagnaForge/`:** composição automática, publicação, gemas e party dinâmica passaram (4 de 4); retratos dos chefes carregam de `/RagnaForge/assets/bosses/`; 6 resoluções (1366×768 a 3840×2160) sem rolagem da página, sem transbordo, sem imagem quebrada e sem erro de console.
- **Não executado:** comparação nova com o simulador oficial (as fórmulas não mudaram; as referências do oficial seguem idênticas nos testes).

### E.10 Arquivos

- **Adicionados:** `src/engine/agiRule.ts`, `src/engine/endgame.ts`, `src/engine/smartParty.ts`, `src/components/SmartPartyPanel.tsx`, `scripts/endgame-content.mjs`, `scripts/lib/png.mjs`, `public/data/endgame.json`, `public/assets/bosses/` (6 retratos + ícone da Torre), `tests/agi-rule.test.ts`, `tests/ben-cache.test.ts`, `tests/smart-party.test.ts`, `tests/smart-party-gen.test.ts`, `tests/perf/bench-smart.test.ts`, `tests/perf/smart-smoke.test.ts`, `tests/perf/bench-smart-*.json`, `tests/e2e/composicao-automatica.js`.
- **Modificados:** `src/engine/optimizer.ts` (regra de AGI, alvo explícito, beneficiários, hash do cache, cache do beneficiário, prioridade de movimento ignorada), `src/engine/data.ts` (alvos de Guild Boss), `src/engine/party.ts`, `src/engine/diagnose.ts` (AGI na análise), `src/engine/compare.ts`, `src/engine/upgrades.ts`, `src/types/game.ts`, `src/utils/share.ts` (campo `automatica`), `src/components/PartyModal.tsx`, `ForgePanel.tsx`, `ResultPanel.tsx`, `CompareModal.tsx`, `CoreOrderModal.tsx`, `src/App.tsx`, `src/styles.css`, `scripts/extract-gamedata.mjs`, `scripts/data-version.mjs`, `scripts/run-e2e.mjs`, `public/data/version.json`, testes antigos (só a API de `speedPriority`), `tests/classes/run.ts` (checagem de AGI), README e documentação.
- **Removidos:** nenhum arquivo. **Dependências novas:** nenhuma.


---

## G. Gemas e party dinâmica (v1.1.0-beta.1)

Desenvolvido na branch `feature/gems-and-dynamic-party` e integrado à `main` na publicação da v1.1.0-beta.1 (§G.11). As subseções G.6 a G.9 registram etapas intermediárias; os números atuais estão em §G.10.

### G.1 Origem dos dados e das imagens
- **Código lido (estático, nunca executado):**
  - `gamedata-31piAdbb.js`, o mesmo bundle dos dados atuais, e `Game-R12Fux3Q.js`, a tela de gemas do jogo, com o "Guia das gemas".
  - O site tem uma versão mais nova (`gamedata-UlOtmGF4.js`). Comparando as duas com os nomes curtos normalizados, a única diferença real é um item consumível novo (`Martelo_Ferreiro_Mitico_20`). **O sistema de gemas e as fórmulas são idênticos**, então a extração segue no bundle validado.
- **Extração:** `scripts/gems.mjs` → `public/data/gems.json`. Roda junto com `npm run extract`, e os ícones vêm com `--icons`. Cada tabela é localizada pela forma do código, não pelo nome minificado. `gems.json` entra na versão dos dados (`version.json`).
- **Imagens:**
  - 36 ícones originais, um por posição × raridade (`Gema_<Posição>_<Raridade>`), em `public/assets/gems/`.
  - Origem: `www.ragnaidle.com.br/item-icons/…`, o mesmo caminho que o jogo usa (no CDN de arquivos dão 404).
  - Formato: PNG 48×48 com transparência, e os 36 são diferentes entre si.
  - **Cobertura visual: 36 de 36 (100%).** As Raras (9 ícones) existem, mas não aparecem na interface porque não são obtidas no jogo (G.2).

### G.2 Regras confirmadas no código do jogo
| Regra | Valor | Origem |
|---|---|---|
| Posições | arma, escudo, armadura, capa, calçado, topo, meio, base, acessório (a gema só entra numa peça da mesma posição) | `i4s`, tela de engastar |
| Casas por raridade da **peça** | Épica 1, Lendária 2, Mítica 2 (Rara e abaixo: 0) | `W0.engastes` (padrão do cliente) |
| Linhas por raridade da **gema** | Épica 2, Lendária 3, Mítica 4 | Guia das gemas (`Oie`) |
| Rolagens de Transmutar | Épica 12, Lendária 15, Mítica 20 (+50% uma vez com "Mais rolagens") | `W0.limite` |
| Raridades obtidas | Épica, Lendária, Mítica (Rara existe na tabela de faixas, mas nenhuma fonte dá gema Rara) | Guia, filtros e fontes de obtenção do jogo |
| Status | 70; cada um com posições, faixa [mín., máx.] por raridade e passo | tabela de status (`X6s`) |
| Passo | inteiro; Dano crítico, Dano de combo, Dano de invocação/pet e Dano por HP só na Mítica, de 0,1 em 0,1 | campo `passo`, Guia |
| Repetição | um status não se repete dentro da gema; duas gemas da mesma peça podem repetir (somam); Velocidade no PvP: uma linha por peça | Guia, tela de engastar (`unico`) |
| Teto da soma no herói | o mesmo status, somado em todas as gemas, rende no máximo 1 linha Mítica cheia; os 6 atributos juntos, 2 linhas; HP, HP% e VIT juntos, 1 linha; passou disso, cada linha rende proporcionalmente menos | `y1`, Guia |
| Quebra de teto | recarga +3 p.p. (60% → 63%), perfuração +3 p.p. (70% → 73%; a mágica soma DEF e MDEF), reflexão +5 p.p., crítico +5 p.p. (÷2 para quem não tem crítico cheio). **Só a parte que vem das gemas passa do teto**; carta, item, atributo e buff param no teto normal | `f1`, `n4s`, Guia |
| Efeito no combate | cada linha vira um bônus pelo campo `motor` e entra pelo **mesmo aplicador das cartas** (`_e`), na ficha (`zps`) e em `b1` | `a4s`, `z5`, D0 |
| Linhas sem efeito no motor | 10 de motor nulo (redução por raça/tamanho/chefe, resistência a elemento, acerto, HP/SP por segundo, resistência e duração de status, cura causada e recebida), "Dano de veneno e sangramento" (`dotDmg`: nenhuma parte do motor lê essa chave; a carta Poison Toad também não rende nada) e "Velocidade no PvP" (só PvP) | leitura do motor |
| "Conjuração mais rápida" | vira **recarga pela metade** (motor `-cast`; `_e` soma `cast × 0,5` à recarga) | `a4s`, `_e` |

- **Não confirmado (não existe no cliente):** as **probabilidades** de sortear raridade, status e valor. O sorteio é no servidor (`gema_caixa_abrir`, `gema_transmutar`, `gema_destravar_linha`). O RagnaForge **não calcula chance de obtenção** e diz isso em toda sugestão.
- **Gema que nasce com uma linha a menos** (`b`) e **linha fixa** do Destravar (`f`): existem no jogo. O RagnaForge aceita gemas com menos linhas, mas não simula esses sorteios.
- **Casas e rolagens** são a configuração padrão do cliente; o servidor pode mandar outra (`Pil(cfg)`), e isso não dá para conferir de fora.

### G.3 Motor (`src/engine/gems.ts` e `calculator.ts`)
- **Porte fiel** de `a4s` (linha → bônus), `z5` (bônus da peça), `y1` (teto da soma), `f1` (aumento de teto) e `Ril` (status no teto).
- **Ficha (`zps`):** atributos, HP, SP, ATK, MATK, DEF, MDEF, crítico, esquiva, velocidade.
- **`b1`:** potência de buff, dano de invocação, reflexão.
- **Ficha de combate (D0):** depois das cartas, como no jogo.
- **Tetos:** `teto_gema` (recarga e crítico) e o teto de perfuração por Core (rotação e skill fora da rotação), reflexão, e o corte final de recarga.
- **Valores brutos (`raw`):** `cdrCap` e `critCap` já incluem a parte das gemas; `gemCaps` dá o aumento e `baseCaps` dá o teto padrão. Isso aparece na Ficha ("⇡" com explicação) e no Analisar build ("63,0% (60,0% do jogo + 3,0 p.p. das gemas)").
- **Build sem gemas: idêntica.** As 86 comparações individuais e as referências de party continuam iguais. Um caminho rápido pula todo o sistema de gemas quando não há gema; o custo medido é o mesmo do `main` (dentro da variação).
- **Conferência:** o simulador oficial **não tem gemas**, então não dá para comparar com ele. O teste mais forte é a equivalência com cartas: as **60 linhas com efeito, nas 9 posições, em 14 builds de referência**, dão ficha idêntica à de uma carta com o mesmo bônus (mesmo caminho `_e` do jogo). Além disso:
  - teto da soma e das famílias;
  - aumento de teto (recarga, crítico com ÷2, perfuração física e mágica);
  - "Conjuração mais rápida" → recarga ×0,5.

### G.4 Gerador, comparações e análise
- **Forja:** "Gemas (raridade máxima)" logo abaixo de Cartas, com Sem / Épicas / Lendárias / Míticas, cumulativo e "Sem" por padrão. Com "Sem", o gerador se comporta como antes: mesma nota nas 18 configurações do benchmark.
- **Escolha das gemas:**
  - **Raridade e valor:** a raridade máxima permitida e o **valor máximo** da faixa, ou o menor que já chega ao teto da soma. É a **configuração ideal**: mais raridade nunca é pior (mais linhas e faixas maiores).
  - **Status das linhas:** otimização no **herói inteiro** (`src/engine/gemOpt.ts`, §G.9). Escolhe o conjunto de linhas pelo motor na build completa e distribui nas casas por fluxo máximo (posição, raridade, sem repetir na gema). O objetivo vem primeiro e uma nota secundária só desempata.
  - **Linha que não melhora nada** (nem o objetivo nem a nota secundária): recebe um status válido **flexível** que não piora a build; o gerador recomenda gemas **completas** (§G.10).
  - **Junto com o resto:** na troca de peça, as casas novas recebem os status úteis sem vaga. Depois das gemas: atributos → peças → gemas → habilidades/ordem das Core (só se melhorar) → polimento final.
- **Cadeados:** gema inteira (`slot:casa`) e linha (`slot:casa:linha`). O gerador não troca gema nem linha travada, e "Sem" tira só as não travadas.
- **Edição (editor de peça):**
  - casas com o ícone original, raridade, linhas e valores **só dentro das regras** (status já usado sai da lista, valores de passo em passo);
  - cadeado da gema e de cada linha;
  - "Melhores gemas": até 5 gemas ideais diferentes, com comparação completa;
  - "alternativas" de cada linha;
  - avisos de teto da soma.
- **Analisar build:**
  - gemas impossíveis e gemas a mais;
  - casa livre (só com ganho confirmado ≥ 1%);
  - gema pouco eficiente (≥ 2%);
  - status acima do teto da soma;
  - linhas sem efeito;
  - aumento de teto não aproveitado;
  - gemas como fonte no desperdício por teto.
- **Comparação de builds e PNG:** gemas na diferença de peças. A PNG resumida mostra selos; a completa tem uma linha por gema com ícone, raridade e valores. As imagens carregam antes de desenhar.
- **Link e JSON:** campo `gm` (extensão do RagnaForge que o oficial ignora). Na importação, cada gema passa pelas regras do jogo e gemas inválidas são **avisadas**, nunca descartadas em silêncio. Ao copiar o link, o RagnaForge avisa que o simulador oficial abre a build sem as gemas.
- **Prioridade de aprimoramento:** **não** inclui gemas. Transmutar, Mais rolagens e Destravar existem no jogo, mas todos são sorteios com chance não publicada; não dá para avaliar o resultado sem inventar probabilidade.

### G.5 Party dinâmica (de 1 a 4 heróis)
- **Regra:** até 4 personagens (no jogo o 4º exige o nó "Legião" da Ascensão), sem repetir classe; funções podem repetir.
- **Confirmado no código oficial:** o modo GRUPO do simulador oficial vai até `ho = 4`.
- **Interface:**
  - contador "3/4", "+ Adicionar personagem" (desativado no 4º) e "×" em cada vaga (desativado com 1);
  - **remover tira aquele herói**: a party, os interruptores de buff e o principal são renumerados, e os buffs dele saem na hora;
  - classe já usada aparece bloqueada nas outras vagas;
  - "★ principal" e "DPS principal" no resultado (automático = o de maior DPS);
  - colunas se adaptam à quantidade (variável `--cols`);
  - adicionar e remover entra no desfazer/refazer da party.
- **Gerador:**
  - gera exatamente a quantidade configurada e respeita o principal escolhido;
  - recusa classe repetida com mensagem;
  - pré-seleção de candidatas proporcional ao número de vagas automáticas (1 → todas; 2 → 38; 3 → 14, como antes; 4 → 6), para não explodir a busca;
  - gemas da party com raridade máxima própria.
- **Persistência e formatos:**
  - vagas, principal e interruptores ficam no LocalStorage e voltam ao recarregar;
  - o JSON da party leva o `principal`, e parties antigas de 3 abrem iguais;
  - a importação avisa quando há mais de 4 heróis (abre os 4 primeiros) e recusa classe repetida;
  - o link da party vai em **modo GRUPO** com o tamanho da party (`g` = número de heróis, até 4).
- **Conferência contra o oficial (modo GRUPO):**
  - 2 composições novas de **4 heróis**: Rune Knight + Arch Bishop + Sorcerer + Sura, e Ranger + Warlock + Arch Bishop + Genetic. **8 de 8 heróis idênticos** ("com o grupo" e "sozinho seria").
  - Somadas às anteriores: **23 heróis em 8 composições, todos idênticos.**
  - `party_size` continua fora do combate, como no modo GRUPO do oficial.

### G.6 Desempenho
- **Benchmark do gerador** (18 configurações, Node):

  | | Nota | Avaliações | Tempo |
  |---|---|---|---|
  | Sem gemas contra `main` | igual em 18 de 18 | 189.038 em ambos | 103,0 → 100,6 s (com o caminho rápido; antes dele, 111,1 s) |
  | Com gemas Míticas contra sem | +11% a +13% (suporte, cura, tanque); DPS das classes de dano +66% a +168% | +18% | +18% |

- **Party** (Node, sem paralelismo, Rune Knight mantido e classes fixas):

  | Heróis | Sem gemas | Com gemas Míticas |
  |---|---|---|
  | 1 | 0,01 s | 0,003 s |
  | 2 | 24 s | 28 s |
  | 3 | 46 s | 59 s |
  | 4 | 75 s | 101 s |

  O tempo cresce com o número de heróis gerados (2, 5 e 8 gerações), sem explosão combinatória.
- **Edge (instância de teste, Long Tasks), depois das correções:**

  | Operação | Tempo | Long Tasks (maior) |
  |---|---|---|
  | Gerar sem / com gemas (worker) | 6,0 / 6,5 s | nenhuma |
  | Imagens das gemas nos slots | 1 ms | nenhuma |
  | Melhores gemas (casa 1) | 252 ms | 1 (123 ms) |
  | Alternativas de uma linha | 141 ms | nenhuma |
  | Analisar build com gemas | 2,1 s | **11 (167 ms) → 6 (72 ms)** |
  | Party de 4 com gemas (1 mantido + 3 automáticos) | 47 s | **15 (157 ms) → 2 (63 ms)** |
  | Simulação da party, 4 interruptores | 0,9 s | 5 (80 ms) |

  Correção: a busca de composições e o Analisar build devolvem o controle ao navegador a cada ~30 ms (por tempo). "Melhores gemas" ainda roda uma tarefa de ~120 ms ao clicar, com "Calculando…" na tela.
- **Layout:** nas 6 resoluções desktop não há rolagem da página, painel transbordando nem imagem quebrada (igual ao publicado). A linha de gemas na Forja aumenta em 58 px a rolagem **interna** do painel da Forja a 1366×768 (207 → 265 px) e 1600×900 (10 → 68 px).

### G.7 Testes desta etapa
- **Unitários:** **270 aprovados em 28 arquivos** na versão publicada (§G.10.5), +6 suítes sob demanda: benchmarks, varredura das gemas e geração de candidatas. Histórico: 244 em 26 antes da revisão das gemas; 269 depois da §G.9.
  - **Novos:**
    - `gems.test.ts` (dados, 36 ícones, regras, teto da soma e famílias, equivalência com cartas em todas as posições, tetos);
    - `gems-generator.test.ts` (4 objetivos, Épica, cadeados, "Sem");
    - `gems-share.test.ts` (link, JSON, gemas inválidas avisadas);
    - `gems-diagnose.test.ts`;
    - `party-dynamic.test.ts` (1, 2 e 4 heróis, classe repetida, 5 heróis, buffs do removido, principal, gemas na party, JSON e link em grupo, parties antigas);
    - `party-official.test.ts` com as composições de 4.
  - **Regressão:** 86 comparações individuais, 23 heróis de party e 1070 itens, todos idênticos.
- **Navegador (Edge, instância de teste):** **9 de 9 roteiros** em `npm run test:e2e`. Novos: `gemas` (20 verificações) e `party-dinamica` (19). `gemas`, `party-dinamica` e `publicacao` também passam no **build de produção servido em `/RagnaForge/`** (simulação local do GitHub Pages).
- **Correções que os testes de navegador acharam:**
  - cadeados das gemas sobrepostos (posição absoluta herdada);
  - seletor de raridade das cartas ambíguo num roteiro antigo, porque as gemas usam os mesmos rótulos.

### G.8 Limitações
- Probabilidades de sorteio desconhecidas (servidor): sem chance de obtenção nem integração com a Prioridade de aprimoramento.
- Gemas não conferidas no simulador oficial, porque ele não tem gemas. A conferência é pelo código do jogo (G.3).
- Casas e rolagens: configuração padrão do cliente; o servidor pode mudar.
- "Melhores gemas": ~170 a 200 ms ao clicar, sem tarefa longa acima de 60 ms (§G.9.7).
- Limitações da otimização das gemas: §G.9.9.
- Uma gema que nasce com uma linha a menos e as linhas fixas do Destravar não são simuladas como sorteio; a gema pode ser montada à mão com menos linhas.

### G.9 Revisão da otimização das gemas (encaixes vazios e qualidade)

Relato dos testes manuais: peças sem gema, peças com 2 casas e 1 gema, e nenhuma forma de saber se as gemas escolhidas eram boas. Tudo abaixo foi medido; nada foi publicado.

#### G.9.1 Causa dos encaixes não preenchidos
Reproduzido no gerador antigo (Mago DPS, gemas Míticas): 16 casas, **7 gemas**, 15 de 64 linhas; Capa, Calçado e um Acessório vazios. Causas confirmadas no código:

1. **O preenchimento parava no primeiro status sem ganho estrito.** Como o mesmo status rende no máximo **uma linha Mítica somando todas as gemas** (e os 6 atributos juntos, 2 linhas; HP, HP% e VIT juntos, 1), os status úteis acabavam cedo e as peças processadas depois ficavam vazias.
2. **Ordem fixa das peças** (Arma → … → Acessório 2): a Arma gastava linhas com status que cabem em outras peças e perdia os que só nascem nela. Exemplo medido (Acólito Suporte): a Arma ficou com "Dano contra chefes", que também nasce no Topo, e perdeu "Perfuração de MDEF", que só nasce na Arma.
3. **Busca limitada** aos 12 status com maior ganho medido sozinho na primeira casa livre.
4. **Gemas que não existem no jogo**: Míticas de 1 linha. O código do jogo diz "Esta gema nasceu com uma linha a menos. Destravar sorteia uma linha nova": a gema tem as linhas da raridade (Épica 2, Lendária 3, Mítica 4), ou uma a menos até destravar.
5. **Troca de peça sem enxergar casas novas**: a casa extra recebia uma cópia da 1ª gema, que o teto da soma anulava. Peça com mais casas não ganhava nada na avaliação.
6. **Mesma parada nas "Melhores gemas" e no Analisar build** (`completeGem`).

Nenhuma regra artificial foi criada para preencher casas: uma linha só entra se melhora a build, e a casa fica vazia, com motivo, quando nada melhora.

#### G.9.2 Estratégia anterior × nova
- **Antes:** guloso peça a peça, em ordem fixa, linha a linha, com o pool dos 12 melhores; depois, troca de cada linha pela melhor alternativa.
- **Agora (`src/engine/gemOpt.ts`): otimização no herói inteiro.**
  - **Por que no herói inteiro:** no motor a linha de gema não é multiplicada por refino/despertar e os bônus são somados (`applyItemBonus`); o teto da soma, as famílias e o aumento de teto também usam a soma do herói. Então o que importa é **quais linhas** o herói tem, desde que caibam.
  - **Exceção real:** a maestria elemental soma o maior "Dano contra elemento" de **cada gema**. A distribuição põe elementos em gemas diferentes e o motor confere a troca.
  - **Guloso global:** adiciona, uma por vez, a linha que mais melhora a build completa. O objetivo vem primeiro; a **nota secundária** (vida efetiva física e mágica, SP, velocidade, DPS contra chefe, cura, potência) só desempata linhas que não mudam o objetivo. Um status no teto só sai da disputa: a busca continua com os outros.
  - **Viabilidade por fluxo máximo:** status → casas elegíveis (posição, raridade, sem repetir dentro da gema) → linhas da gema. Status exclusivos de uma posição nunca perdem a vaga. A distribuição também espalha linhas para cada casa ter gema.
  - **Refino:** troca 1 linha por outra, ou retira uma linha que atrapalha (ex.: família de atributos cheia), aceitando só melhora, até parar.
  - **Partidas:** do zero e a partir das gemas atuais (2ª passada e polimento final); fica a melhor.
  - **Valores:** o máximo da faixa, ou o **menor valor que já chega ao teto da soma** (o excedente não rende; a linha fica mais fácil de conseguir). Status que quebram teto ficam no máximo, porque o aumento de teto usa a soma bruta.
  - **Integração com a build (§6):** depois das gemas vêm atributos → rodada de peças → gemas de novo → habilidades e ordem das Core (só se melhorar) → polimento final com os níveis reais. Na troca de peça, a casa nova recebe os status úteis que **ficaram sem vaga**, então peças com mais casas passam a ser valorizadas. Cadeados de peça, carta, gema e linha são respeitados, e a linha travada fica no mesmo índice.
  - **Ablação** (18 configurações, Épica e Lendária): a rodada de peças melhora 9 configurações e a de habilidades 2 (~2% de DPS no Espadachim). A variante "peças com cartas e marcos em conjunto" não melhorou nenhuma a mais e custava ~22% do tempo, por isso **foi descartada**.
- **Não é ótimo global garantido.** É busca local com viabilidade exata.
- **Busca exaustiva em cenário reduzido** (só a Arma, gemas Épicas, 19.874 combinações): o otimizador encontrou exatamente o melhor resultado nos 2 casos testados (Mago DPS e Espadachim Tanque).

#### G.9.3 Resultados comparativos (`tests/perf/bench-gems.test.ts`, mesmas 36 configurações)
9 classes/objetivos × {Épica, Lendária, Mítica} com profundidade 1, + Mítica com profundidade 2. Versões: **v1** = gerador anterior; **v2** = só a correção do preenchimento no algoritmo antigo; **v3** = otimizador do herói inteiro. Arquivos `bench-gems-v1/v2/v3.json` (e `bench-gems-v3a.json`: a v3 com cartas e marcos em conjunto, descartada na ablação); comparação com `node tests/perf/compare-gems.mjs v1 v2 v3`.

| Versão | Casas com gema (de 612) | Vazias | Linhas | Desperdício* | Tempo | Avaliações | Nota contra v1 |
|---|---|---|---|---|---|---|---|
| v1 | 336 | 276 | 698 | 51,9 | 237,6 s | 393.423 | — |
| v2 | 369 | 243 | 820 | 9,8 | 240,5 s | 424.985 | 32 iguais, **4 piores** (Acólito Suporte) |
| v3 | **576** | **36** | 874 | 16,4 | 301,1 s (+27%) | 526.482 | **18 melhores, 18 iguais, 0 piores** |

\* Em "linhas Míticas cheias": a soma acima do que rende. Na v3, o desperdício que resta vem da última linha que só chega ao teto **com o mínimo da faixa**, já que o jogo não sorteia menos que o mínimo. Exemplo: Dano contra grandes Lendária 9 + 5 = 14 para teto 12; a 2ª linha ainda acrescenta 3. Não custa nada na nota.

| Raridade | v1: gemas / linhas | v3: gemas / linhas |
|---|---|---|
| Épica | 125/153 / 221 | **153/153** / 281 |
| Lendária | 97/153 / 206 | **153/153** / 263 |
| Mítica | 57/153 / 135 | **135/153** / 165 |

- **Regressão da v2 investigada:** é a causa 2 (ordem das peças). A v3 elimina, e o Acólito Suporte volta à nota da v1 ou melhor.
- **Ganhos da v3 sobre a v1:** até +3,4% de eficiência no objetivo. DPS +0,3% a +3,3% nas classes de dano; no tanque, o DPS sobe +22,6% (Épica) com a mesma vida efetiva.
- **Vida efetiva das builds de DPS:** sobe 9% a 21% nas configurações em que o DPS empata (linhas que antes ficavam vazias). No Espadachim DPS cai até 25%, porque o DPS subiu 2% a 3% (o objetivo vem primeiro).
- **Tempo:** +27% no total. Por raridade: Épica 50 → 66 s, Lendária 50 → 76 s, Mítica 51 → 69 s, Mítica com profundidade 2 86 → 91 s. Sem gemas, o caminho rápido continua igual: o sistema de gemas não roda.

#### G.9.4 Qualidade e cobertura nas 66 classes (`tests/perf/gems-sweep.test.ts`)
66 classes × 4 objetivos × {Mítica, Épica} = **528 casos, 0 falhas**, sobre a build gerada sem gemas.

| | Casas com gema | Linhas | Motivo das linhas livres |
|---|---|---|---|
| Mítica | 1.933/2.117 (**91,3%**) | 4.517/8.468 | todas "nenhum status com espaço muda o objetivo nem a nota secundária" |
| Épica | 2.117/2.117 (**100%**) | 3.972/4.234 | idem |

- **Por objetivo (Mítica):** DPS 93,9%, tanque 93,5%, suporte 89,4%, cura 88,8% das casas com gema.
- **Em todos os 528 casos:** a nota com gemas é maior que sem; nenhuma linha "sem efeito no combate" é escolhida; toda linha livre tem motivo.
- **Tempo do otimizador por build:** mediana 0,6 s (Mítica) e 0,25 s (Épica), p95 ~1,1 s.
- **Atributos que não ajudam as habilidades usadas:** só entram se não mudam o objetivo **e** melhoram a sobrevivência ou outra métrica secundária. O motivo aparece no tooltip.
- **Gemas na Mítica:** linhas úteis são poucas, porque cada status rende uma linha no herói todo. *(Superado pela §G.10: as linhas restantes agora recebem atributos flexíveis e as gemas saem completas.)*

#### G.9.5 Party
Mesmo otimizador, com a nota da party: o suporte é avaliado pelo DPS que o principal tira dos buffs, com os buffs dos aliados. As gemas da build solo **não são copiadas**: as não travadas saem e são refeitas no contexto. Teste: as gemas escolhidas na party rendem ≥ as gemas da build solo nas mesmas peças. Parties de 2, 3 e 4 heróis com gemas Míticas: gemas válidas e mais da metade das casas preenchidas (`tests/gems-party.test.ts`).

#### G.9.6 Transparência (sem painel novo)
- **Tooltip da gema no editor:** contribuição **individual** (build com × sem a gema, resto igual) no objetivo, DPS, cura, potência e vida efetiva física/mágica; linhas que rendem menos por causa do teto da soma; motivo das linhas livres.
- **Casa vazia no editor:** uma frase com o motivo, calculada depois do desenho.
- **Analisar build:** "Contribuição das gemas", com a conjunta (todas × nenhuma) e as maiores individuais, explicando por que a soma das individuais difere da conjunta; "Casas de gema vazias com motivo"; "casa livre" e "gema pouco eficiente" com o novo critério.
- **Nota do gerador:** "Gemas: X de Y casa(s) com gema, Z de W linha(s)" e o motivo das linhas livres.
- **Melhores gemas e alternativas:** já existiam; agora usam todos os status com algum efeito medido, o desempate e o valor ideal.

#### G.9.7 Desempenho no navegador (Edge, instância de teste, `tests/e2e/desempenho-gemas.js`, 2 medições)

| Operação | Antes | Agora |
|---|---|---|
| Gerar com gemas Míticas (worker) | 6,5 s | 7,0 a 7,5 s, nenhuma Long Task |
| Melhores gemas (casa 1) | 252 ms, 1 LT (123 ms) | 170 a 200 ms, 0 a 2 LT (máx. 60 ms) |
| Analisar build com gemas | 2,1 s, 6 LT (72 ms) | 1,6 a 2,3 s, 3 a 5 LT (máx. 70 a 90 ms) |
| Party de 4 com gemas | 47 s | 68 a 90 s (o otimizador roda em cada herói gerado) |
| Simulação da party, 4 interruptores | 0,9 s, 5 LT (80 ms) | 1,0 s, 5 LT (85 ms); uma medição teve um pico isolado de 275 ms |

Uma primeira versão das alternativas (todos os status a cada linha) levou "Melhores gemas" a 397 ms com uma tarefa de 230 ms. Foi corrigida completando a gema só com status que mudam algo.

#### G.9.8 Testes desta revisão
- `tests/gems-optimizer.test.ts` (21):
  - casas Épicas, Lendárias e Míticas preenchidas ou com motivo, nos 3 objetivos × 3 raridades;
  - peça Épica com 1 gema e Lendária/Mítica com 2;
  - exclusivos de posição (fluxo); elementos em gemas diferentes;
  - status repetido só quando rende (Épica até o teto; Mítica não repete);
  - 1º status no teto e os outros continuam;
  - gema e linha travadas no mesmo índice;
  - nenhuma linha sem efeito; partir das gemas atuais nunca piora;
  - busca exaustiva; peça trocada (casa nova com status sem vaga; posição diferente não leva gemas).
- `tests/gems-party.test.ts` (4) e a varredura `tests/perf/gems-sweep.test.ts` (sob demanda, em blocos: `RF_GEMS_SWEEP=0-16`, …).
- **Unitários (na época da §G.9):** 269 aprovados em 28 arquivos (+6 suítes sob demanda). Atual: §G.10.5.
- **Navegador:** 9 de 9 roteiros. `gemas` passou de 20 para 24 verificações: cobertura das casas na nota do gerador, tooltip com contribuição, contribuição no Analisar build, PNG, link, persistência e desfazer.
- **Build de produção:** ok.

#### G.9.9 Limitações restantes
- **Não é ótimo global garantido:** busca local, conferida contra busca exaustiva só em cenários reduzidos.
- **Nota secundária:** heurística do RagnaForge, só para desempate; os números que entram nela são do motor.
- **Valores:** a configuração é **ideal** (máximo da faixa ou o necessário para o teto). As chances de sorteio continuam desconhecidas.
- ~~Linhas sem efeito no objetivo nem na sobrevivência ficam livres~~ **substituído pela §G.10:** recebem um atributo flexível válido.
- **Distribuição em gemas Míticas:** as linhas úteis são espalhadas para cada casa ter gema e o resto é completado com flexíveis (§G.10).
- **Raridade:** a raridade das gemas é a máxima permitida na Forja; o otimizador não avalia gemas de raridade menor misturadas.
- **Tempo:** +27% por geração com gemas, e a party com gemas leva mais (cada herói gerado passa pelo otimizador).

### G.10 Gemas completas: linhas flexíveis (substitui o comportamento de "linha livre" da §G.9)

Pedido após os testes manuais: o gerador recomendava gemas com linhas vazias, principalmente nas Míticas. A §G.9 documentava isso como intencional ("linha livre: qualquer status serve"). **Mudou:** o gerador de builds ideais agora recomenda **gemas completas** (Épica 2, Lendária 3, Mítica 4 linhas). Gemas incompletas continuam permitidas na edição manual (gema real que nasceu com uma linha a menos), e a interface mostra "Gema incompleta: X de N linhas".

#### G.10.1 Causa
- **Nenhum status era tratado como exclusivo pelo fluxo máximo.** A ligação status → casa tem capacidade 1 só para o status não se repetir **dentro** da gema (regra do jogo); o mesmo status pode ir para quantas gemas houver, inclusive as duas da mesma peça. Teste: INT e Dano contra grandes nas duas gemas da Arma.
- **As linhas vazias vinham de duas decisões da §G.9:**
  1. a fase de ganho não considera adicionar um status que já está no teto da soma (a linha não renderia nada);
  2. a otimização parava quando nenhuma linha melhorava a nota.

  Ou seja, "sem ganho" era tratado como "não preencher". O teste "Mítica não repete" refletia isso e foi substituído: repetição sem ganho não é repetição inválida.
- **Regras de repetição do jogo, conferidas em `gemProblems`:**
  - não repete dentro da gema;
  - repete entre gemas e entre as duas gemas da mesma peça;
  - exceção "Velocidade no PvP": uma linha por peça.

  Os tetos (soma por status, famílias) agem no **efeito**, não na escolha.

#### G.10.2 Correções
- **Fase de linhas flexíveis** (`gemOpt.ts`): depois da otimização (que continua igual: herói inteiro, fluxo máximo, refino), cada linha restante recebe um status **válido da posição e da raridade** que **não piora** o objetivo nem a nota secundária. Preferência, para a linha flexível ser útil ou ao menos neutra:
  1. com efeito no motor e ainda abaixo do teto (ex.: dano contra outra raça, que rende se o alvo mudar);
  2. sem efeito no combate do motor (ex.: resistências, Acerto);
  3. repetição acima do teto de um status que **não rende** nesta build;
  4. por último, repetição de um status que rende.
- **Valores:** os das flexíveis são calculados **depois** dos das essenciais, então não tiram o teto da soma delas.
- **Problema encontrado durante a implementação:** sem a ordem 3 → 4, a fase repetia INT 6 em várias gemas. Cada linha de INT, isolada, parecia dispensável, porque as outras cobriam o teto, e a linha "INT 12" aparecia como flexível. Corrigido na escolha (ordem 3 → 4) e na classificação (remoção cumulativa, abaixo).
- **Classificação das linhas** (`classifyGemLines`, `compare.ts`), por remoção **cumulativa** pelo motor:
  - **essencial:** tirar a linha reduz o objetivo;
  - **complementar:** só reduz a nota secundária (sobrevivência, SP, velocidade, cura, buffs);
  - **flexível:** não muda nada.

  O conjunto marcado como flexível pode sair **inteiro** sem mudar objetivo nem nota secundária; há teste para isso. A ordem de teste é: sem efeito → acima do teto → menor valor.
- **Desempenho do gerador:** as etapas intermediárias (atributos, peças, habilidades depois das gemas) usam só as linhas essenciais. As flexíveis entram no **polimento final**, porque não mudam nenhuma nota e só deixariam cada avaliação mais cara. Se o polimento não for aceito, a build que ficou é completada com as linhas atuais travadas, o que nunca piora o resultado.
- **Melhores gemas:** sugerem gemas completas, com o mesmo critério.
- **Tooltip da gema:**
  - cada linha marcada como *essencial*, *complementar* ou *flexível*;
  - se houver flexível: "Atributo flexível — pode ser substituído por outro atributo válido sem comprometer o objetivo atual da build.";
  - o aviso de teto da soma deixou de ser alerta: o excedente não rende, mas não é erro.
- **Analisar build:**
  - "Atributos das gemas" com a contagem de essenciais, complementares e flexíveis;
  - linhas sem efeito no combate viraram informação ("Linhas flexíveis sem efeito no combate"), não oportunidade;
  - "Gemas acima do teto da soma" só é **oportunidade** quando trocar uma linha desse status por outra rende de fato (≥ 0,1%); senão aparece como "Excedente no teto em linhas flexíveis";
  - gemas impossíveis continuam como **problema**.
- **Nota do gerador:** "Gemas: X de Y casa(s) com gema, Z de W linha(s), N flexível(is)…".
- **Party:** o mesmo gerador. Os suportes otimizam para o DPS principal e completam as linhas restantes da mesma forma.
- **Sem mudança em fórmulas, regras do jogo, dados, link/JSON, PNG, histórico ou persistência:** as gemas só ficam completas. Os testes de link, JSON, PNG, desfazer/refazer e recarregar passaram.

#### G.10.3 Resultados (v4 = gemas completas × v3 da §G.9, mesmas 36 configurações, `bench-gems-v4.json`)

| | v3 | v4 |
|---|---|---|
| Casas com gema | 576/612 | **612/612** |
| Linhas preenchidas | 874 de 1.845 possíveis | **1.989/1.989** (1.115 flexíveis) |
| Nota, DPS, DPS contra chefe, vida efetiva física/mágica, cura, potência e buffs de grupo | — | **idênticos nas 36 configurações** |
| Avaliações do motor | 526.482 | 533.820 (+1,4%) |
| Tempo | 301 s | 373 s nesta rodada; **pareado: v3 114,6 s × v4 106,5 s** |
| "Desperdício" (soma acima do teto, em linhas Míticas) | 16,4 | 249,6 |

- **Tempo:** a máquina estava com pouca memória durante as rodadas, e configurações com exatamente as mesmas avaliações em v3 e v4 variaram de +7% a +34% entre as duas. Por isso a medição **pareada** (as duas versões alternadas no mesmo processo, 6 configurações × 2 repetições) é a referência: completar as gemas não deixou o gerador mais lento.
- **Desperdício:** sobe porque linhas flexíveis repetem status acima do teto quando nada melhor cabe. Isso não custa nada: nenhuma linha que renderia mais foi trocada, e a nota é idêntica.
- **Primeira tentativa:** com as flexíveis em todas as etapas, o tempo foi 401 s, e 4 configurações tiveram +0,3% a +0,5% de DPS por acaso (linhas flexíveis que rendiam algo nas etapas intermediárias). Ao adiar as flexíveis para o fim, essas 4 voltaram a empatar com a v3. Ficou a versão mais leve.

#### G.10.4 Varredura (66 classes × 4 objetivos × 3 raridades = 792 configurações, `tests/perf/gems-sweep.test.ts`)

| Raridade | Casas com gema | Linhas | Flexíveis | Tempo do otimizador (mediana / p95) |
|---|---|---|---|---|
| Épica | 2.117/2.117 | 4.234/4.234 | 6,2% | 0,26 / 1,1 s |
| Lendária | 2.117/2.117 | 6.351/6.351 | 27,1% | 0,48 / 1,6 s |
| Mítica | 2.117/2.117 | 8.468/8.468 | 46,7% | 0,65 / 1,5 s |

- **0 falhas.** Em todas as 792: gemas válidas no jogo, nota com gemas maior que sem, 100% das casas e das linhas.
- **Nenhuma impossibilidade real encontrada.** Toda posição tem mais status válidos do que linhas, então o motivo "sem-status" (regra do jogo que impediria) nunca apareceu.
- **Por que tantas flexíveis na Mítica:** cada status rende no máximo uma linha Mítica no herói inteiro, e os 6 atributos juntos, 2 linhas. Há mais linhas do que status úteis para a build.

#### G.10.5 Outras validações
- **Sem gemas:** o benchmark do gerador (18 configurações) é **idêntico** à referência de antes desta revisão, em nota e em número de avaliações (`bench-sem-gemas-revisao.json` × `bench-ramo-sem-gemas-final.json`).
- **Gerador completo:**
  - `gems-generator.test.ts`: 4 objetivos, Épica, cadeados, "Sem";
  - `gems-party.test.ts`: suporte com DPS principal; parties de 2, 3 e 4 heróis com **todas as casas e linhas** preenchidas e gemas válidas;
  - `party-dynamic.test.ts`: 1, 2 e 4 heróis.
- **Cadeados:** gema e linha travadas ficam iguais e no mesmo índice; uma linha travada com o status no teto não impede o resto de ser escolhido.
- **Unitários:** **270 aprovados em 28 arquivos** (+6 suítes sob demanda).
- **Navegador:** **9 de 9 roteiros**. `gemas` tem 29 verificações:
  - todas as casas e linhas preenchidas;
  - classificação no tooltip, sem "Gema incompleta";
  - "Atributos das gemas" no Analisar build, sem tratar linha flexível como problema;
  - PNG, link, persistência e desfazer/refazer.
- **Build de produção:** ok.
- **Desempenho no navegador** (Edge, 1 medição):

  | Operação | Resultado |
  |---|---|
  | Gerar com gemas Míticas | 7,5 s, nenhuma Long Task |
  | Melhores gemas | 253 ms, 1 LT de 75 ms |
  | Analisar build | 2,7 s, 7 LT, máx. 82 ms (antes 1,6 a 2,3 s: agora classifica cada linha e confere o excedente no teto) |
  | Party de 4 | 82 s |
  | Simulação da party | 1,0 s, máx. 97 ms |

#### G.10.6 Limitações
- **Flexível não é "inútil":** é a linha que não muda **nada** no motor desta build e deste alvo. Status de efeito situacional (raça, elemento, resistências) podem valer em outro alvo ou em situações que o motor não simula.
- **A escolha entre flexíveis segue a ordem de preferência acima**, não um ganho medido, porque não há ganho a medir. Qualquer outro status válido no lugar dá o mesmo resultado atual.
- Continuam valendo as limitações da §G.9.9, **exceto** a de "linhas sem efeito ficam livres", substituída por esta seção.

### G.11 Publicação (v1.1.0-beta.1)
- **Versão:** `1.1.0-beta.1` no `package.json`, no `package-lock.json` e no `public/data/version.json`. A janela "Sobre o RagnaForge" mostra a versão e a data do build injetadas pelo Vite.
- **Dados:** a identificação não muda: id `6b02af464c7b` (hash do conteúdo), extraídos em 2026-11-30.
- **Git:** a branch `feature/gems-and-dynamic-party` foi integrada à `main` por merge, com o histórico preservado, sem force push. Tag `v1.1.0-beta.1` e GitHub Release marcada como pré-lançamento.
- **Publicação:** o mesmo fluxo da v1.0: `tests.yml` (TypeScript, unitários e navegador) e `pages.yml` (publica no GitHub Pages depois que os testes passam).
- **Tamanhos do build:** JS principal 458 KB (152 KB com gzip), worker do gerador 90 KB e CSS 36 KB (8 KB com gzip).
- **Validação antes do envio:** TypeScript, 270 testes unitários, 9 roteiros de navegador e build de produção, todos aprovados.

---

## 0. Revisão final de precisão, validação e desempenho (etapa anterior)

| Tema | Antes | Agora | Como foi validado |
|---|---|---|---|
| Party contra o oficial | 5/9 heróis exatos; Arch Bishop +0,17% e Warlock +1,31% aceitos por tolerância | **15/15 heróis exatos em 6 composições, sem tolerância** | modo GRUPO do simulador oficial (navegador) |
| Builds individuais contra o oficial | 14 builds | **14 + 24 builds × 3 alvos = 86 comparações idênticas** em todos os campos exibidos | captura automatizada no simulador oficial |
| Teto de penetração | dado errado (30, sem efeito) | **0,7 (70%), confirmado no código oficial** | §0.1 |
| Atributos desperdiçados | só crítico | **recarga, redução de dano, crítico e penetração por Core**, com contribuição de cada fonte | valores brutos do motor (§0.3) |
| Autoconjurações | 76/102 nomes; DPS separado por aproximação | **101/102 nomes; separação exata** | §0.4 |
| Aprimoramentos (Edge) | até 301 ms de travamento por recálculo | **maior tarefa 73 ms** | Long Tasks medidas no Edge (§0.5) |
| Testes de navegador | roteiros manuais | **`npm run test:e2e`** (inicia o app, navegador de teste, evidências) + workflow de CI | 6/6 roteiros no Edge |

### 0.1 Causa das divergências de party (corrigida)
- **Isolamento no oficial.** Pares de heróis no modo GRUPO: Warlock + Sorcerer bate exato, Warlock + Arch Bishop diverge, e o Arch Bishop diverge até só com os próprios buffs. A diferença vinha dos buffs **do Arch Bishop**.
- **Isolamento no motor.** Variando cada buff: sem o **Expiatio** (penetração de DEF), o Warlock bate **exatamente** com o oficial; no Arch Bishop, o Expiatio só rende em parte.
- **Hipóteses descartadas:**
  - nível do Striking (não reproduz em nenhum nível inteiro);
  - potência geral (o fator necessário difere por alvo);
  - `janelaFx/yr` (é da conta do jogador, não do simulador);
  - versão do bundle (o site serve o mesmo `gamedata-31piAdbb.js`);
  - diferenças em `D0`, `Ve`, `n9s.apply` e na rotação (código idêntico ao porte).
- **Causa real (bug de extração):** no código oficial, o teto de penetração de **combate** é `Fe = 0.7` (70%), aplicado à penetração total de cada Core (`Math.min(Fe + gemas, …)`, físico e mágico). O extrator usava a mesma chave `pierceCap` para dois valores diferentes: `Sa = 30` (teto de penetração **por item**, em %) e `Fe`. Por isso o 30 ia para `game.json → scalars.pierceCap`, e na prática não havia teto.
- **Correção:**
  - o limite por item ganhou chave própria (`itemPierceCap`) em `scripts/extract-gamedata.mjs`;
  - os dados foram reextraídos do bundle em cache;
  - comparando todos os arquivos, **só `scalars.pierceCap` mudou (30 → 0,7)**;
  - **nenhuma fórmula foi alterada** e não há ajuste por classe.
- **Por que passou antes:** nenhuma das 14 builds individuais (nem das 24 novas) passa de 70% de penetração. O teto só é atingido com Expiatio de potência alta vindo de outro herói.
- **`party_size`:**
  - O simulador oficial (Builder, modo grupo) calcula `combat(herói, alvo, [m6l(grupo) + comidas])` **sem** `party_size`. A conferência dá 15/15 exatos.
  - No jogo, `party_size` existe na simulação de masmorra (`U5`, `party_size: e.length`), que afeta "dano contra chefe por membro" e as Core de cura aliada.
  - O RagnaForge segue o simulador de builds, a referência que dá para validar. A mecânica de masmorra fica fora, documentada.
- **Efeito na qualidade:**
  - **Contra a etapa anterior:** o DPS de builds de dano caiu de 30% a 47% (Ranger, Guillotine Cross, Rune Knight). É correção de cálculo: elas passavam de 70% de penetração, e esse excedente não existe no jogo.
  - **Mesmo motor corrigido:** o gerador atual contra o algoritmo antigo dá **13 configurações melhores, 5 iguais, 0 piores**.

### 0.2 Novas referências do simulador oficial
- **Script:** `scripts/official-capture.mjs` (`npm run capture:official`) roda uma instância de teste do Playwright, com 2 s entre builds.
- **O que lê:**
  - ficha, intervalo, DPS, dano por golpe, crítico e multiplicador;
  - os 9 valores de "No combate";
  - o arquétipo ativo e o multiplicador de **cada** arquétipo;
  - o nível efetivo de cada buff (potência).
- **Alvo:** pode ser escolhido pelo seletor do oficial.
- **Fixtures:**
  - `official-candidates.json`: 24 builds geradas: as 16 classes de 3ª e 8 de fases anteriores; refino +0/+5/+7/+10/+12/+15/+20; despertar ★0/★1/★3/★6/★9/★10; cartas sem/épicas/lendárias/míticas; com e sem míticos; armas de uma e duas mãos, escudos, vários encaixes.
  - `official-builds-extra.json` (alvo padrão, Poring), `-ifrit.json` (chefe Nv 175) e `-comum.json` (Rigid Sky Deleter).
  - Cada fixture guarda data, bundle e id dos dados.
- **Resultado: 72/72 idênticos** (`tests/official-extra.test.ts`), mais as 14 antigas.
- **Achado de método:** o oficial ignora a extensão `alvo` do link e usa o alvo escolhido na tela. Comparar com alvos diferentes era a causa das diferenças da primeira tentativa.

### 0.3 Valores brutos e tetos confirmados
- **Tetos lidos no código oficial e conferidos nos dados:**

  | Atributo | Teto | Origem |
  |---|---|---|
  | Recarga | 60% | `CDR_MAX` |
  | Redução de dano | 60% | `DMG_RED_MAX` |
  | Penetração (por Core, físico e mágico) | 70% | `Fe` |
  | Crítico | 95% | `j5` |

  As gemas do jogo podem aumentar os tetos (`teto_gema`), mas não existem no simulador.
- **`CombatSheet.raw`** (`calculator.ts`): bruto e teto de recarga, redução de dano e crítico, e penetração bruta por Core. Recarga e redução de dano também são limitadas **dentro** da aplicação dos buffs (`cdr_pct`, `dmg_red`); o excedente cortado ali é somado ao bruto (`cdr_lost`, `dmg_red_lost`). **O combate continua usando os efetivos** e todas as referências oficiais seguem idênticas.
- **Analisar Build** (`capWaste` em `diagnose.ts`):
  - **Por atributo acima do teto:** bruto, teto, usado, excesso, e cada fonte (peça, carta, Support, passiva) com a contribuição medida tirando só ela.
  - **Classificação de cada fonte:** "totalmente desperdiçado" (sem ela ainda fica no teto) ou parcialmente.
  - **Nunca sugere tirar a peça por isso:** a troca só aparece se a simulação de alternativas mostrar ganho.
  - **Exemplo real:** o Warlock de referência tem **176% de recarga bruta para 60%**.
- **Party** (`partyCapWaste` em `partySim.ts`): quanto de cada buff externo é desperdiçado no DPS principal. Separa o desperdício **permanente** (passa do teto só com os buffs de 100% de tempo ativo) do que só acontece **na sobreposição**. Exemplo testado: Sacramento num Warlock já no teto de recarga = totalmente desperdiçado para ele.

### 0.4 Autoconjurações
- **Regra do motor, conferida no código oficial (`D0`):**
  - cada autoconjuração ao atacar soma `max(2%, chance) × (0,4 + 0,12 × nível)` a `autocast_pct`;
  - as de `autocastSkills` viram atributo (ATK fixo ou crítico) em vez de dano;
  - excluídas e "ao ser atingido" não entram;
  - o dano de cada Core é `(golpes + automático) × (1 + autocast_pct) + DoT + invocação`.
- **Separação exata** (`autocastSplit`): o motor recalcula o DPS com `autocast_pct = 0`.
  - Como o DPS é **linear** nesse multiplicador (verificado numericamente nas 38 builds de referência), "total − sem autoconjuração" é a parcela exata.
  - A divisão por fonte é proporcional à contribuição de cada uma.
  - A parte de bônus de item sem habilidade própria aparece separada.
  - Total = habilidades + autoconjurações, verificado.
- **Nomes: 101 de 102** (eram 76).
  - **42 em português**, do mapa de nomes do próprio bundle do RagnaIdle (ex.: `NPC_HELLJUDGEMENT` → "Julgamento Infernal"), lido por AST em `scripts/autocast-names.mjs`.
  - **Ordem de preferência:** árvore → id legado → `autocastSkills` → nome em português → tabela clássica.
  - **`AS_VENOM` continua sem associação confiável:** tem só a categoria, sem nome no bundle. A tela mantém a descrição neutra.

### 0.5 Desempenho (Edge, instância de teste, `tests/e2e/desempenho.js`)
| Operação | Tempo | Long Tasks (maior) |
|---|---|---|
| Gerar build (worker) | 4,0 s | nenhuma |
| Comparação ao passar o mouse (15 peças) | 1,3 s | nenhuma |
| Alternativas da arma / cartas / habilidade | 157 / 117 / 156 ms | nenhuma |
| Prioridade de aprimoramento + 3 passos | **1.518 → 873 ms** | **4 (301 ms) → 1 (73 ms)** |
| Analisar build completo | 1,0 s | 1 (61 ms) |
| 10 alterações rápidas de atributo | 1,1 s | nenhuma |
| Gerar party | 28,6 s | 2 (88 ms) |
| Simulação: 4 interruptores | 0,8 s | nenhuma |
| Aba Análise da party | 111 ms | 2 (76 ms) |

- **Memória:** heap entre 19 e 36 MB.
- **Otimização feita:** a lista de aprimoramentos é calculada em etapas, devolvendo o controle ao navegador a cada ~30 ms (`upgradeOptionsAsync`), e a escolha de traço usa só a nota do objetivo. O resultado é idêntico.
- **Sem Web Worker novo:** nenhuma outra operação trava de forma perceptível.

### 0.6 Testes desta etapa
- **`npm run test:unit`:** **205 testes, todos aprovados**, em 21 arquivos (mais 2 suítes que só rodam sob demanda: benchmark e geração de candidatas).
- **`npm run test:e2e`:** **7/7 roteiros** (o 7º, `publicacao`, foi adicionado na publicação); na revisão eram 6/6 aprovados na instância de teste do Edge (`RF_BROWSER=msedge`). Inclui sem erro no console, sem imagem quebrada e sem rolagem.
- **Layout:** 6 resoluções desktop sem rolagem e sem painel transbordando. Corrigido um transbordo antigo da lista de cartas nos slots a 1366 e 1600 px.
- **Benchmark (`npm run test:bench`):** ver §0.1.
- **CI (GitHub Actions):** executado. A primeira publicação passou nos 4 jobs: TypeScript e unitários (2 min 18 s), navegador (7 min 54 s), build e publicação.

### 0.7 Publicação (v1.0.0-beta.1, histórico)
- **Repositório:** https://github.com/Neexo/RagnaForge (público, licença MIT para o código original; os recursos do RagnaIdle não são cobertos pela licença).
- **Site:** https://neexo.github.io/RagnaForge/, publicado pelo workflow `pages.yml` a cada envio para a `main`, depois que `tests.yml` passa.
- **Caminho base:** o build usa `base: '/RagnaForge/'` (`vite.config.ts`); dados, sprites, ícones, worker, fontes e favicons usam `import.meta.env.BASE_URL` ou são reescritos pelo Vite. O servidor de desenvolvimento e os testes continuam na raiz.
- **Validação do site publicado:** os 7 roteiros de navegador rodaram no Edge (instância de teste) contra o endereço público com `RF_URL`, todos aprovados. `tests/e2e/publicacao.js` confere requisições com erro, Web Worker, logo, fonte, ícones, sprite, link compartilhado aberto numa página limpa e persistência.

---

## 1. Visão geral

RagnaForge é uma aplicação **100% local** (React 18 + TypeScript + Vite, sem backend) para o **RagnaIdle**:

- **Simulador:** o motor é um porte do motor do simulador oficial (`src/engine/calculator.ts`).
- **Gerador automático** por classe, nível e objetivo (`src/engine/optimizer.ts`).
- **Comparações:** peça, carta, habilidade, ordem das Core e build × build (`compare.ts`, `optimizer.ts`).
- **Novas ferramentas:**
  - Prioridade de Aprimoramento (`upgrades.ts`);
  - Analisar Build (`diagnose.ts`).
- **Party de 1 a 4 heróis, sem repetir classe (§G.5):**
  - gerador com suportes especializados para o DPS principal;
  - simulação ao vivo, análise e desfazer/refazer próprio (`party.ts`, `partySim.ts`).
- **Importar/exportar:** link compatível com o oficial, JSON e PNG.

É uma ferramenta não oficial, desenvolvida por @Matchuska. Os dados são extraídos do simulador oficial por **análise estática**: o JavaScript do site nunca é executado.

---

## 2. Tecnologias e dependências

| Tipo | Pacote | Uso |
|---|---|---|
| Execução | `react`/`react-dom` 18.3.1, `@fontsource/cinzel` | interface, fonte local |
| Desenvolvimento | `vite` 5.4.11, `@vitejs/plugin-react`, `typescript` 5.6.3, `vitest` 2.1.8, `acorn` 8.14.0 | build, tipos, testes, extrator |
| Externa (não é dependência) | Playwright CLI via `npx` | roteiros de navegador (`tests/e2e/`) |

Nenhuma dependência nova nesta etapa. A versão do app e a data do build são injetadas pelo Vite (`__APP_VERSION__`, `__BUILD_DATE__`, ver `vite.config.ts` e `src/env.d.ts`).

**Tamanhos do build** (v1.1.0-beta.1; na v1.0: 407 KB / 135 KB com gzip e worker de 75 KB):

| Arquivo | Tamanho | Com gzip |
|---|---|---|
| JS principal | 458 KB | 152 KB |
| Worker do gerador | 90 KB | — |
| CSS | 36 KB | 8 KB |

---

## 3. Dados do jogo, origem e versão

**Origem:** `scripts/extract-gamedata.mjs` lê o bundle do simulador oficial (`gamedata-31piAdbb.js`, extraído em `2026-11-30T03:59:53Z`).

| Arquivo | Conteúdo |
|---|---|
| `items.json` | 1070 equipamentos e 118 cartas |
| `skills.json` | 371 habilidades |
| `classes.json` | 66 classes (16 de 3ª) |
| `targets.json` | 35 alvos |
| `foods.json`, `companions.json`, `ascension.json`, `game.json`, `sprites.json` | comidas, companheiros, Ascensão, regras do jogo, sprites |
| `endgame.json` (local, §E) | 2 Chefes Mundiais e 4 de Guilda (status da arena, catálogo, kit, lacaios, sprite e retrato), arena de 60 s (marcos, janela de ruína, Ruína) e regras da Torre |

**Novo nesta etapa:**

| Arquivo | Status | O que faz |
|---|---|---|
| `scripts/data-version.mjs` → `public/data/version.json` | ✅ | O jogo não publica número de versão dos dados. O identificador é um hash SHA-256 (12 caracteres) do conteúdo dos dados, mais a data da extração e o nome do bundle. Roda no fim de `npm run extract`. Dados atuais: id `0d02883f2914`. |
| `scripts/autocast-names.mjs` → `public/data/autocast.json` | ✅ | Nomes das habilidades autoconjuradas, lidos por AST de uma tabela clássica do próprio bundle oficial e de um mapa de categorias. |
| Janela **Sobre o RagnaForge** (link no rodapé) | ✅ | Mostra a versão do app, a data do build, o id dos dados, a data da extração e o bundle de origem. |

---

## 4. Interface

O layout de 3 colunas continua como estava: Forja, Personagem/Build e Resultado. Tudo o que é novo entra por botões discretos e janelas modais, sem painel permanente.

| Onde | Botão novo | Abre |
|---|---|---|
| Rodapé do palco do personagem | **Aprimoramentos** (desabilitado sem equipamento) | Prioridade de Aprimoramento (§9) |
| Rodapé do palco do personagem | **Analisar build** | Diagnóstico (§11) |
| Ao lado de "Árvore de habilidades" | **Ordem das Core** | Comparação das 6 ordens (§10) |
| Seletor de habilidade (clicar num slot) | comparação + **Melhores alternativas** | §10 |
| Janela da party | ↶/↷, **Limpar party**, aba **Análise** | §13–§15 |
| Rodapé | **Sobre o RagnaForge** | versão (§3) |

**Resultado:**
- Nova seção "Autoconjurações" (§17).
- O indicador principal continua mudando com o objetivo.

**Correção visual:** na coluna Resultado, a 1366 px, a tabela "Ficha" era cortada à direita. Agora os blocos encolhem até a largura útil (`.frame-body.stack { grid-template-columns: minmax(0,1fr) }`).

---

## 5. Motor de cálculo

As fórmulas são as do porte validado: ficha `Ne`, combate `D0`, rotação, arquétipos `(1 + valor)²`, mitigação, velocidade e penalidade de nível. Nenhuma fórmula validada foi alterada nesta etapa.

---

## 6. Gerador automático (`src/engine/optimizer.ts` → `generate`)

### 6.1 Fluxo atual
1. **Base:** build vazia (ou a atual, com cadeados). Aprende todas as habilidades da árvore para poder escolher.
2. **Rascunho:** atributos e equipamentos (2 passadas), como antes.
3. **Rodadas conjuntas:** habilidades → atributos (várias sementes) → equipamentos. São 3 rodadas, ou 1 na busca rápida. **Ampliação:** na busca normal, as Core candidatas passam de 7 para 9 e as permutações, de 260 para 520.
4. **Rotações alternativas** (busca normal).
5. **Ajuste fino de atributos.**
6. **Novo: refinamento conjunto de peça + cartas + marcos** (`optimizeGear(..., { jointLast: true })`), que só aceita melhora:
   - **Duas rankings por slot:** "sem cartas" e "com potencial" (cartas compatíveis herdadas mais a melhor carta da categoria nos encaixes livres, e os marcos válidos).
   - **Finalistas:** as melhores de cada ranking (5 na busca rápida, 8 na normal), mais 2 entre as 20 primeiras com mais encaixes.
   - **Cada finalista** recebe marcos otimizados (`bestTraits`) e cartas otimizadas (`bestCards`, com uma lista curta das 8 melhores cartas da categoria) **antes** da escolha.
   - **Arquétipo mudou?** Uma rodada extra de habilidades, atributos e equipamentos, e fica a melhor versão.
7. **Habilidades:** enxuga para as equipadas mais os pré-requisitos e as sinergias, e cabe nos pontos do jogo (`fitSkillPoints`).
8. **Novo: etapa com os níveis reais** (`optimizeRealLevels`), sempre dentro do orçamento e com os pré-requisitos:
   - gasta os pontos livres onde a nota mais sobe, um nível por vez;
   - move 1 nível de uma habilidade para outra enquanto melhorar;
   - troca cada Support/Passiva/Core não fixada por qualquer outra da árvore, já no maior nível que cabe;
   - testa a ordem das Core (permutações; as fixadas à mão ficam no lugar).
9. **Conferência:**
   - **Pontos:** uma build que não cabe nos pontos do jogo é marcada como incompleta.
   - **Slot vazio (novo):** se alguma peça mantém a nota, ela entra; se todas pioram, o slot fica vazio com a explicação "vazio de propósito", sem marcar a build como inválida.
10. **Cache de avaliações (novo):** builds idênticas não são recalculadas (chave = conteúdo da build).

### 6.2 Por que o refinamento conjunto ficou no fim (decisão medida)
A primeira versão aplicava a etapa conjunta desde o rascunho. Isso **piorou** o Rune Knight em 21% (a trajetória mudou para arma + escudo e parou num ótimo local pior) e o Warlock em 2%. Movida para o fim, como refinamento que só aceita melhora, nenhuma configuração do benchmark piorou (§6.4).

### 6.3 Critérios por objetivo
- **Sem mudança nas notas** de DPS, Suporte, Cura e Tanque.
- **Party, com beneficiário:** a nota de **Suporte** agora é `L(DPS do principal) + 0,25·vida efetiva + 0,15·L(sustentação) + … + 0,02·L(DPS próprio)`. O dano próprio só desempata; antes ele somava. **Cura** usa `L(1 + cura) + 0,5·L(DPS do principal) + …`. **Híbrido** continua somando os dois.

### 6.4 Benchmark antes × depois (`tests/perf/bench.test.ts`, mesmas condições)
São 18 configurações: 9 classes/objetivos × busca normal e rápida. Os arquivos estão em `tests/perf/bench-antes.json` e `bench-depois.json`.

| Resultado | Valor |
|---|---|
| Eficiência para o objetivo | **14 melhores, 4 iguais, 0 piores** |
| Maiores ganhos | Swordman 2ª (nível 60) +335%/+342%; Mechanic suporte +12%; Rune Knight (busca rápida) +12%; Ranger +6,8%; Arch Bishop cura +5,5% |
| Sem ganho | Rune Knight, Warlock, Guillotine Cross e Royal Guard na busca normal (iguais) |
| Tempo total | 74,0 s → 93,5 s (**+26%**); por geração na busca normal ≈ 7,6 → 8,5 s em média |
| Avaliações do motor | 153 396 → 195 382 (+27%) |

O ganho grande do Swordman de 2ª vem principalmente da etapa de níveis reais (trocas de habilidade já no nível que cabe). Onde não houve ganho, a busca antiga já tinha chegado na mesma configuração.

---

## 7. Eficiência para o objetivo e diferenças (✅)

- **"Desempenho relativo" virou "Eficiência para o objetivo"** (selo "efic. 103,2%"). O tooltip (`EFFICIENCY_HELP`) explica que é a nota composta do gerador, não o DPS. DPS, HP, cura, potência e os outros indicadores aparecem separados.
- **`deltaOf`/`formatDelta` (`compare.ts`):**
  - taxas aparecem em **pontos percentuais**, o resto em %;
  - base zero, negativa ou desprezível mostra a diferença **absoluta**, como "+5.000 (antes 0)", em vez de % infinita;
  - NaN e infinito são tratados;
  - continua suportando "menor é melhor".

---

## 8. Comparação de equipamentos e cartas, e alternativas (✅, sem mudança de comportamento)

Funciona como antes, com o novo selo de eficiência (`SlotEditor.tsx`, `compare.ts`). A raridade das alternativas de equipamento passou a ter filtro próprio, separado da raridade da geração (§R).

---

## 9. Prioridade de Aprimoramento (✅) — `src/engine/upgrades.ts`, `src/components/UpgradeModal.tsx`

**Opções simuladas na build inteira para cada peça equipada:**

| Tipo | Imediato | Marco | Máximo |
|---|---|---|---|
| Refino | +1 | próximo nível em que o bônus de refino da peça muda (`nextRefineMark`, lendo `item.refine`) | +20 |
| Despertar | +1 | próximo marco ★3/★6/★9 | ★10 |

**Regras usadas:** os limites são os do jogo (`game.refine.max`, `game.awaken.max`). Ao cruzar um marco de despertar, o melhor traço válido para a peça é escolhido e aparece como efeito novo.

**Na tela:**
- **Cada opção mostra:** ícone, nome, slot, refino e despertar atuais, sugestão, eficiência, DPS absoluto e em %, principais ganhos e perdas, e efeitos desbloqueados.
- **Filtros:** Todos, Refino ou Despertar.
- **Visões:** "Próximo nível" ou "Até o marco / máximo".
- **Simulação acumulada:** cada passo é aplicado sobre o anterior e a lista é recalculada.

A aplicação pede confirmação e entra no desfazer. Não considera preço, materiais nem chance de falha.

---

## 10. Habilidades: comparação, alternativas e ordem das Core (✅)

- **`swapSkill` (`compare.ts`):**
  - **Pontos reais:** a habilidade que entra é aprendida, com os pré-requisitos, no maior nível que cabe nos pontos do jogo (`totalSkillPoints`). A que sai libera os pontos dela, se nenhuma outra depender dela.
  - **Não cabe nem no nível 1:** a comparação diz quantos pontos faltam e não permite equipar.
  - **Já equipada em outro slot:** só troca as posições.
- **`skillAlternatives`:** as alternativas que cabem vêm primeiro, ordenadas pela eficiência.
- **Tela (`SkillPicker.tsx`):**
  - **Passar o mouse** mostra um resumo; **clicar** abre a comparação completa, com tabela de diferenças, DPS por habilidade e avisos de pontos.
  - **Confirmação:** a troca só vale depois de "Equipar esta habilidade".
  - **"Melhores alternativas":** até 5, com nível simulado, eficiência, impacto em DPS, vida efetiva, cura e potência, e ganhos e perdas.
- **Ordem das Core (`coreOrders` em `optimizer.ts`, `CoreOrderModal.tsx`):** compara as 6 ordens pela eficiência e pelo DPS e aplica só a ordem, com confirmação.

---

## 11. Analisar Build (✅, com limitações) — `src/engine/diagnose.ts`, `src/components/DiagnoseModal.tsx`

O resultado vem em três categorias (problemas, oportunidades e pontos positivos), cada item com o que foi encontrado, por que importa, o impacto calculado e a correção (aplicada só com confirmação, e no desfazer). Elementos travados não recebem correção.

- **Problemas:**
  - peça incompatível ou item que não existe mais;
  - carta que não encaixa ou cartas demais;
  - refino ou despertar fora do limite;
  - marco inválido para a peça;
  - atributo acima do teto ou pontos além do total;
  - pontos de habilidade além do jogo;
  - pré-requisito não atendido;
  - arquétipo travado inativo.
- **Oportunidades** (só acima de um limiar: equipamento 5%, habilidade 3%, carta 2%, atributos e ordem das Core 1%):
  - marco atingido e vazio;
  - bônus `skillAtk` de item ou carta para uma habilidade que não está nas Core;
  - pontos de atributo livres (só se distribuir rende algo);
  - 10 pontos de um atributo que rendem mais em outro;
  - pontos de habilidade livres;
  - nenhum arquétipo ativo (diz quanto falta para o mais próximo);
  - arquétipo travado menor que outro válido;
  - **crítico acima do teto** (mensurável: valor bruto do motor contra `critCap` 95%);
  - falta de SP;
  - ordem das Core;
  - habilidade, slot vazio, encaixe livre, alternativa de peça ou carta claramente melhor.
- **Pontos positivos:**
  - arquétipo ativo, com condição e mínimo;
  - SP sustenta a rotação;
  - recarga no teto;
  - slots e encaixes preenchidos;
  - pontos dentro do jogo;
  - nenhuma incompatibilidade.
- **Limitações:**
  - **Excesso de recarga, redução de dano, crítico e penetração:** resolvido nesta etapa (§0.3).
  - **Não detecta "bônus de conjunto incompleto":** não há estrutura de conjunto nos dados extraídos.
  - **Tempo:** a análise leva de 0,5 a 1,2 s no Node e roda na thread principal, em etapas, com progresso e cancelar.

---

## 12. Comparação entre builds (✅)

Sem mudança de comportamento. O selo agora diz "Eficiência para o objetivo (B ÷ A)".

---

## 13. Gerador de party (✅, de 1 a 4 heróis — ver §G.5)

> Este é o modo **Manual** da janela de party, sem mudança. O modo **Automática** (Gerador Inteligente endgame) está em §E.

**Regra do RagnaIdle:** uma party tem de 1 a 4 personagens (o 4º exige o nó "Legião" da Ascensão no jogo) e **não pode repetir classe**. O RagnaForge aplica a regra na escolha manual (classe já usada fica bloqueada), na geração e na importação (§G.5).

- **Base:** 3 vagas, objetivo sempre DPS. As funções automáticas são DPS e Suporte; Cura, Tanque e Híbrido só escolhendo à mão.
- **Geração:** candidatos em paralelo (até 4 Web Workers); avaliação conjunta das combinações com classes diferentes; refaz quem causa dano já com os buffs da equipe.
- **Suportes contextuais e conjuntos:**
  - **Nota:** cada suporte é refeito com a nota "DPS do principal" (§6.3), já com o outro suporte presente, em 2 voltas.
  - **Aceitação:** fica a versão se o DPS do principal sobe (Cura: se a nota da equipe sobe).
  - **Consequência:** buffs só próprios e atributos no teto não rendem nada e saem naturalmente.
  - **Exemplo medido:** Sura marcado como Suporte passou de "buffs só dele" para Bênção ao Rune Knight (+64,5% de DPS do principal com a party, contra +53,2% antes).
- **DPS com o grupo alinhado ao simulador oficial (mudança desta etapa):** o modo grupo do oficial calcula `combat(herói, alvo, [buffs do grupo + comidas])` **sem `party_size`**. O RagnaForge usava `party_size = 3`, o que fazia o Arch Bishop contar a Core de cura aliada como dano (+15% acima do oficial). Foi retirado de `party.ts`, `partySim.ts` e `optimizer.ts`.

---

## 14. Simulação ao vivo e análise da party (✅)

- **Simulação** (`partySim.ts`, `PartySimPanel.tsx`): como antes.
  - DPS sem buffs externos, com cada suporte e com todos;
  - ganho e multiplicador;
  - antes e depois;
  - máximo contra médio (estimado);
  - contribuição marginal por buff;
  - interruptores por herói e por buff;
  - atualização automática ao editar o herói vinculado no simulador.
- **Nova aba "Análise"** (`diagnoseParty`, mesmas três categorias):
  - buff repetido entre heróis (o oficial soma; é só sugestão de variar);
  - buff que chega no principal mas não muda o DPS dele (com explicação para buffs de proteção);
  - buff "self" num herói de suporte;
  - buff que exige parceiro ausente;
  - suporte que contribui menos de 2% sem buff de proteção;
  - falta de SP por herói;
  - nenhuma cura;
  - buffs com tempo ativo abaixo de 70% (médio contra máximo);
  - só heróis de dano;
  - contribuição positiva de cada suporte.

---

## 15. Histórico de alterações

- **Build** (`App.tsx`, `utils/history.ts`): como antes, até 30 estados. **Correções:**
  - abrir um herói da party agora é uma entrada própria, já incluindo o reset de cadeados por troca de classe;
  - carregar a página com outra classe não cria mais uma entrada falsa;
  - desfazer até antes da abertura desvincula o herói, sem gravar a build antiga na party.
- **Party (novo, ✅):** hook `useUndoable` (`utils/history.ts`). Guarda a composição, a configuração das vagas (classe, função, nível, habilidade, uso da build atual, travas) e os interruptores de buff.
  - **Granularidade:** uma geração completa é uma entrada; limpar a party, importar e carregar também.
  - **Atalhos e botões:** ↶/↷ na janela; Ctrl+Z, Ctrl+Y e Ctrl+Shift+Z valem para a party enquanto a janela está aberta.
  - **Fora do histórico:** a sincronização do herói vinculado (que já está no histórico da build).

---

## 16. Logo, favicon e sprites

- **Logo e ícones** (gerados a partir dos originais, em `assets/originais/`):

  | Arquivo | Tamanho | Uso |
  |---|---|---|
  | `logo-header.webp` | 53 KB | cabeçalho (`<picture>`) |
  | `logo-header.png` | 149 KB | reserva do cabeçalho |
  | `logo-export.png` (320 px de altura) | 293 KB | imagens PNG exportadas |
  | `icon-16`, `icon-32`, `icon-48` | 0,6 / 1,6 / 2,6 KB | favicons |
  | `icon-180` | 24 KB | Apple |
  | `icon-192` | 27 KB | tela de carregamento |

  **Antes:** logo de 1,2 MB e ícone de 0,9 MB.
- **Sprites:**
  - **Já estava certo:** carregamento sob demanda só do que a aparência usa; cache por arquivo, sem requisição duplicada; respostas de carregamentos anteriores descartadas em trocas rápidas; o PNG espera tudo carregar.
  - **Novo:** indicador discreto "carregando…" no palco.

---

## 17. Autoconjurações (✅ nomes 101/102 · ✅ separação exata — ver §0.4)

- **Nome amigável** (`autocastInfo` em `rules.ts`), só de fontes confiáveis, nesta ordem:
  1. árvore do RagnaIdle;
  2. id legado do jogo (`legacyAlias` lido ao contrário);
  3. `autocastSkills`;
  4. tabela clássica do bundle oficial (`autocast.json`).

  **Cobertura:** 101 de 102 (ver §0.4). Só `AS_VENOM` aparece como "habilidade sem nome nos dados (ID · categoria)".
- **Tooltip** do item ou carta: nome, chance, condição (ao atacar ou ao ser atingido) e contribuição pela regra do motor: `max(2%, chance) × (0,4 + 0,12 × nível)`, sem contar as excluídas e as "ao ser atingido".
- **Resultado:** seção "Autoconjurações" com o DPS das habilidades equipadas contra o das autoconjurações e a lista por fonte, **exata** (§0.4).

---

## 18. Importação, exportação e armazenamento (✅)

- **Formatos e chaves:** os mesmos de antes. Builds e parties antigas continuam abrindo; parties salvas com outro objetivo abrem como DPS.
- **Novo teste de robustez (`tests/import-robust.test.ts`):**
  - **Builds:** 13 objetos malformados nunca derrubam o `unpackBuild` e, quando aceitos, a build é avaliável.
  - **Textos e links:** JSON, links `#z=`/`#p=`/`#a=` e parties malformados devolvem nulo ou lista vazia.

---

## 19. Código removido (confirmado sem uso)

- **Restos do Farm:** `farmKillsPerMinute`, `FARM_PACK`, `TRAVEL`, `dpsPack`, `killsPerMin`, `teamDpsPack`.
- **Modo "otimizar"** do `ForgePanel` (sem botão desde que foi removido a pedido).
- **Temporários:** a pasta `.playwright-cli` (42 capturas e logs dos testes), agora no `.gitignore`.

Uma varredura de exportações não encontrou nenhuma exportação sem uso.

---

## 20. Responsividade (desktop)

Testado nesta etapa em 1366×768, 1600×900, 1920×1080, 2560×1080, 2560×1440 e 3840×2160:
- sem rolagem vertical ou horizontal da página;
- nenhum painel com conteúdo transbordando (medido no DOM);
- botões do cabeçalho em uma linha.

Não há interface mobile, por decisão do projeto.

---

## 21. Desempenho

*(Medições da v1.0, históricas. Gemas e party dinâmica: §G.6, §G.9.7 e §G.10.5.)*

| Operação | Tempo medido |
|---|---|
| Gerar build, busca normal (Node, benchmark) | ≈ 3 a 10,6 s; média +26% contra antes |
| Gerar build, busca rápida (Node) | ≈ 1,8 a 5,4 s |
| Gerar build (navegador, roteiro de 10 classes) | 3,9 a 8,5 s |
| Prioridade de aprimoramento (Node) | 0,5 a 0,9 s |
| Analisar build (Node) | 0,5 a 1,2 s |
| Comparação e alternativas de peça, carta e habilidade | instantâneo na prática (13 testes de comparação em 1,5 s) |
| Party com 2 suportes especializados (navegador) | ≈ 21 a 22 s |
| Party com 2 suportes especializados (Node, sem paralelismo) | ≈ 50 a 70 s |

O gerador roda em Web Worker; a party usa vários workers. As outras ferramentas rodam na thread principal, sob demanda, com "Calculando…" e cancelar onde demoram.

---

## 22. Testes executados na etapa v1.0 (histórico; atuais em §G.10.5)

### 22.1 Automatizados (`npm test` / `npm run test:unit`): **205 testes em 21 arquivos, todos passando** (+2 suítes sob demanda: benchmark e geração de candidatas). Números atualizados na §0.6

| Arquivo | Novo? | O que cobre |
|---|---|---|
| `official-builds.test.ts` | | 14 builds do oficial: ficha, DPS e arquétipo idênticos |
| `items.test.ts` | | os 1070 itens e as 118 cartas contra os dados raspados |
| `party-official.test.ts` | **sim** | **party contra o simulador oficial** (§23.1) |
| `classes/part0-3.test.ts` | **sim** | **gerador nas 66 classes** (§22.3) |
| `advanced.test.ts` | **sim** | aprimoramentos (limites, ordenação, marco, simulação acumulada), troca e alternativas de habilidade com pontos reais, ordem das Core, diagnóstico (problemas, correções, travas), deltas com base zero |
| `party-more.test.ts` | **sim** | DPS elemental, DPS + suporte + cura, DPS + suporte + tanque, vários DPS, diagnóstico (repetido, contribuição, parceiro ausente) |
| `import-robust.test.ts` | **sim** | importação malformada |
| `optimizer`, `compare`, `history`, `party`, `partySim`, `rules`, `share` | | como antes (ajustados ao `party_size` e às notas novas) |

### 22.2 Navegador (`npm run test:e2e`, `tests/e2e/`)

| Roteiro | Resultado |
|---|---|
| `avancado.js` (**novo**) | **24/24**: aprimoramentos (filtros, simulação acumulada, aplicar com confirmação, Ctrl+Z); alternativas e comparação de habilidade sem alterar a build; 6 ordens das Core; análise em 3 categorias; Sobre com o id dos dados; party (geração, Análise, desfazer/refazer de interruptor, limpar e desfazer); **nenhuma imagem quebrada, nenhum erro no console**, sem rolagem |
| `novas-funcoes.js` | 22/22 |
| `party.js` | 8/8 |
| `party-sim.js` | 14/14 |
| `travas-e-persistencia.js` | cadeados mantidos, recarregar e importar iguais |
| `gerar-builds.js` | 10 gerações com 3/3, 2/2, 3/3 habilidades e 9–10 slots (9 quando a arma é de duas mãos) |

### 22.3 Gerador em todas as classes
As 66 classes, cada uma com uma combinação diferente de:
- objetivo (os 4) e nível (máximo ou meio da faixa);
- com ou sem míticos;
- cartas (nenhuma, épicas, lendárias, míticas);
- refino (+20, +15, +7, +0) e despertar (★10, ★6, ★3, ★0);
- Core escolhida à mão (1/3 das classes);
- arma e FOR travadas numa segunda geração (1/4 das classes).

**Checagens:** orçamento de pontos de habilidade; pré-requisitos; Core/Support/Passivas cheios até o disponível; habilidades equipadas aprendidas; pontos e teto de atributo; peça equipável; raridade; refino e despertar dentro dos limites; cartas que encaixam e no limite de raridade; marcos válidos e atingidos; Core manual presente; cadeados preservados.

**Resultado:** todas passam. Duas gerações (Gunslinger 2ª e Taekwon, objetivo Cura) deixavam a arma vazia por regra do objetivo. Agora isso é explicado em vez de marcar a build como incompleta.

---

## 23. Fórmulas e mecânicas: validadas × estimadas

### 23.1 Validadas contra o simulador oficial
- **Builds individuais:** 14 builds antigas e **24 novas × 3 alvos (72)**, idênticas em todos os campos exibidos pelo oficial; os 1070 itens e as 118 cartas idênticos.
- **Rotação híbrida** (Core físicas e mágicas na mesma rotação): Rune Knight (Ignition + Dragon Breath) e Genetic (Cart Cannon/Tornado + Acid Demon) estão entre as referências idênticas, inclusive o Rune Knight numa party com dois suportes. Nenhuma Core do jogo tem componente físico e mágico ao mesmo tempo: o "híbrido" existente é a rotação mista.
- **Party (modo GRUPO do oficial, 6 composições, 15 heróis):**
  - **DPS "sozinho seria" e "com o grupo":** **15/15 idênticos, sem tolerância** (depois da correção do teto de penetração, §0.1).
  - **Buffs repetidos:** o caso com Bênção vinda de dois heróis confirma que **buffs iguais de heróis diferentes somam**.

### 23.2 Estimativas do RagnaForge
- notas de objetivo e "eficiência para o objetivo";
- cura/s;
- sobrevivência e nota da equipe;
- desempenho médio da simulação;
- cura recebida;
- nível escolhível e limite de pontos de habilidade (o oficial deixa livres).

---

## 24. Limitações conhecidas

1. **Gerador:**
   - é busca local, sem garantia de ótimo global;
   - a etapa conjunta de peça e cartas roda só como refinamento final, por ter piorado resultados quando aplicada antes (§6.2);
   - o tempo de geração subiu 26%.
2. **Party:**
   - a simulação de masmorra do jogo (que usa `party_size`) não é reproduzida; o RagnaForge segue o simulador de builds oficial (§0.1);
3. **Precisão:**
   - **Mecânicas sem referência dedicada:** dano baseado em SP, em DEF e em MDEF não aparece nas 24 builds geradas. As rotações escolhidas pelo gerador não usam essas Core, e não forcei builds artificiais.
   - **Teto de penetração (70%):** validado pela party, não por build individual.
4. **Análise:** não detecta bônus de conjunto (não há estrutura de conjunto nos dados).
5. **Autoconjurações:** `AS_VENOM` sem nome confiável.
6. **Thread principal:** comparações, alternativas, análise e simulação rodam nela. As medições no Edge mostram tarefas de no máximo ~90 ms (§0.5).
7. **Gemas:**
   - as probabilidades de sorteio de linhas e valores não são publicadas (o servidor sorteia), e o simulador oficial não tem gemas para conferir;
   - atributos sem efeito identificado no motor de combate: redução por raça, tamanho e chefe, resistências, acerto, regeneração, cura causada e recebida, Velocidade no PvP e `dotDmg` ("Dano de veneno e sangramento"), que nenhuma parte do motor oficial lê;
   - as gemas são otimizadas por busca local, sem garantia de ótimo global (§G.9.9 e §G.10.6).
8. **CI:** as ações `checkout` e `setup-node` v4 geram um aviso de depreciação do Node 20 no GitHub Actions (não afeta o resultado).
9. **Tema e plataforma:** temas claro (padrão) e escuro (§V); só desktop, por decisão.
10. **Composição automática:** ver §E.7.

---

## 25. Status consolidado

| Funcionalidade | Status |
|---|---|
| Motor de cálculo | ✅ validado: 86 comparações individuais e 15 heróis em party, todos idênticos ao oficial |
| Gerador (conjunto peça/cartas/marcos, níveis reais, ordem das Core) | ✅ |
| Eficiência para o objetivo / deltas | ✅ |
| Prioridade de aprimoramento | ✅ |
| Comparação e alternativas de habilidades, ordem das Core | ✅ |
| Analisar build | ✅ com desperdício por teto (sem bônus de conjunto, que não existe nos dados) |
| Party: suportes contextuais e conjuntos, análise, histórico | ✅ |
| Party dinâmica de 1 a 4 heróis (sem repetir classe, principal escolhível) | ✅ (§G.5) · 4 heróis conferidos no oficial |
| Gemas: dados, ícones (36/36), motor, gerador com gemas completas e atributos classificados, edição, comparação, análise, PNG, links | ✅ (§G, §G.10) · sem conferência no oficial (ele não tem gemas) |
| Gemas na Prioridade de aprimoramento | ✗ (sorteios com chance não publicada) |
| Versão dos dados / Sobre | ✅ |
| Logo e favicons otimizados | ✅ |
| Sprites sob demanda e indicador | ✅ |
| Nomes de autoconjuração | ✅ (101/102) · separação de DPS ✅ exata |
| Remoção de código morto | ✅ |
| Gerador validado em todas as classes | ✅ |
| Novas builds individuais conferidas no oficial | ✅ 72/72 idênticas (24 builds × 3 alvos, §0.2) |
| Testes de navegador em CI | ✅ (GitHub Actions, antes de cada publicação) |
| Publicação no GitHub Pages | ✅ https://neexo.github.io/RagnaForge/ · v1.2.0-beta.1 (§V.5) |
| Composição automática endgame: DPS Principal, DPS da Party, Torre, World Boss, Guild Boss | ✅ local, não publicada (§E) · Torre e dano em 60 s são estimativas |
| PvP, Abismo, Ascensão, Farm, Covil na composição automática | ✗ dados só no servidor (§E.4) |
| Mobile, backend, preços, inventário | ✗ fora do escopo |

---

## 26. Arquivos novos e principais funções desta etapa

```text
scripts/data-version.mjs          writeDataVersion → public/data/version.json
scripts/autocast-names.mjs        writeAutocastNames → public/data/autocast.json
src/engine/optimizer.ts           optimizeGear (jointLast), optimizeRealLevels, bestCoreOrder, coreOrders, cache de avaliação
src/engine/upgrades.ts            upgradeOptions, nextRefineMark, nextAwakenMark
src/engine/compare.ts             swapSkill, skillAlternatives, EFFICIENCY_HELP, deltaOf/formatDelta (absoluto)
src/engine/diagnose.ts            diagnose
src/engine/partySim.ts            diagnoseParty (+ remoção de party_size)
src/engine/rules.ts               autocastInfo, autocastPct
src/utils/history.ts              useUndoable
src/components/UpgradeModal.tsx, SkillPicker.tsx, CoreOrderModal.tsx, DiagnoseModal.tsx (DiagList)
src/env.d.ts, vite.config.ts      versão e data do build
tests/perf/bench.test.ts          benchmark do gerador (RF_BENCH)
tests/classes/*                   66 classes
tests/party-official.test.ts      party contra o oficial (fixtures/official-party.json)
tests/advanced.test.ts, party-more.test.ts, import-robust.test.ts
tests/e2e/avancado.js
```
