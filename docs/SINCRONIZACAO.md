# Sincronização automática dos dados do RagnaIdle

O RagnaForge lê os dados do jogo (itens, cartas, gemas, habilidades, classes, regras, monstros, chefes) dos arquivos públicos do simulador oficial: <https://www.ragnaidle.com.br/wiki/builder>. A sincronização mantém esses dados atualizados **sem servidor, sem banco de dados e sem depender de um computador ligado**. Ela roda no GitHub Actions do próprio repositório.

Aplicação: <https://neexo.github.io/RagnaForge/> · workflow: [`.github/workflows/sync-ragnaidle-data.yml`](../.github/workflows/sync-ragnaidle-data.yml)

## Resumo

- **Quando:** a cada 6 horas, às 00h, 06h, 12h e 18h de Brasília (`cron: '0 3,9,15,21 * * *'` em UTC; Brasília é UTC−3 e não tem horário de verão desde 2019). Também roda à mão (*Actions → Sincronizar dados do RagnaIdle → Run workflow*). O GitHub pode atrasar execuções agendadas, e duas execuções nunca rodam ao mesmo tempo (`concurrency`).
- **O quê:** só dados (`public/data`, `public/assets`, `data-sync`). O workflow nunca altera código, fórmulas, gerador, interface, regra de AGI, buffs ou regras de composição.
- **Resultado:** cada execução termina em uma de quatro categorias.

| Categoria | O que acontece |
|---|---|
| **Sem alterações** | Termina rápido, sem commit e sem publicação. Mudança só de ordem, formatação ou nome de bundle não conta. |
| **A, segura** | Roda TypeScript e os testes unitários com os dados novos. Se passarem, faz o commit na `main` e publica no GitHub Pages pelo pipeline de sempre (testes, build e deploy do commit exato). |
| **B, revisão manual** | Cria a branch `sync/dados-<id>` com os dados candidatos e o relatório, e abre um Pull Request. Se o repositório não deixar o Actions abrir PR, abre uma Issue com o link. **Nada é publicado.** |
| **C, falha** | Nada muda. O relatório fica no Actions. Se a falha se repetir em 2 execuções seguidas, uma Issue única é aberta e atualizada (nunca duplicada); ela é fechada sozinha quando a sincronização volta a funcionar. |

## Arquitetura

```
scripts/
  extract-gamedata.mjs        extrator de sempre (tabelas do bundle gamedata-*.js por AST, sem executar nada)
  gems.mjs, endgame-content.mjs, autocast-names.mjs, data-version.mjs   extratores e versão dos dados (os mesmos de antes)
  lib/official-names.mjs      nomes minificados das tabelas (NAMES/SCALARS) + override por RF_NAMES
  lib/remap.mjs               remapeamento dos nomes minificados pelo CONTEXTO (build novo)
  lib/net.mjs                 download seguro (origens autorizadas, tempo limite, tamanho máximo, tentativas, PNG válido)
  lib/paths.mjs               RF_CACHE / RF_DATA_OUT (extração em área temporária)
  sync/sync-data.mjs          orquestrador (dry-run, --apply, relatório, saídas do Actions)
  sync/discover.mjs           descoberta dos bundles atuais pela página pública
  sync/fingerprint.mjs        impressão digital do código de cálculo (fórmulas) do jogo
  sync/compare-data.mjs       comparação registro a registro e propriedades desconhecidas
  sync/validate-data.mjs      validação de integridade
  sync/assets.mjs             imagens novas (só o que falta), validadas
  sync/engine-check.ts        verificação no motor (os valores novos entram no cálculo?)
  sync/classify.mjs           categorias A/B/C e rebalanceamentos para o histórico
  sync/names.mjs              referência de nomes por build (data-sync/names.json)
data-sync/
  baseline.json               bundles, impressão digital do código e id dos dados da última versão aceita
  names.json                  nomes minificados + contexto de cada tabela no build de referência
public/data/
  version.json                versão dos dados (id = hash do conteúdo), origem e última sincronização com mudança
  data-history.json           histórico compacto (últimas 20 atualizações efetivas)
```

### Fluxo de uma execução

1. **Trava:** impede duas sincronizações na mesma cópia (`.cache/sync/lock`; a do Actions é a `concurrency` do workflow).
2. **Descoberta:** lê `/wiki/builder`, lista os scripts da página e acha o script de entrada que referencia `gamedata-<hash>.js`, além do chunk `Game-<hash>.js`. Não depende de nomes fixos: o nome carrega o hash do conteúdo (Vite), então nome igual significa conteúdo igual. Só baixa o que ainda não está no cache, e o SHA-256 de cada arquivo vai para o relatório. Se a página usa o mesmo script de entrada da última verificação, termina na hora (atalho; `forcar` ignora).
3. **Nomes minificados:** a cada build novo do jogo, os nomes das tabelas mudam (ex.: `RY` vira outro nome). Para cada uma das 174 tabelas, `data-sync/names.json` guarda a assinatura dela e das 8 declarações vizinhas de cada lado. No build novo, procura a posição com o contexto mais parecido e só aceita resultado **único**. Se alguma tabela ficar ambígua, a execução termina como C. Em 03/12/2026, no build `gamedata-Cy6pI_GL.js`, as 174 foram localizadas (163 com nome novo) e os dados extraídos bateram com os anteriores, exceto 2 cartas novas.
4. **Extração numa área temporária:** roda o extrator de sempre com `RF_DATA_OUT` numa pasta temporária. `public/data` não é tocado. Se um extrator secundário (gemas, chefes e arena, autoconjurações) não reconhecer o código novo, essa parte fica como estava e a atualização vai para revisão (B), porque a mecânica pode ter mudado.
5. **Código de cálculo:** cada função do bundle `gamedata` vira uma assinatura (identificadores trocados por `_`; números e estrutura mantidos). O conjunto é comparado com `data-sync/baseline.json`. Renomear não muda nada; mudar uma fórmula ou um coeficiente embutido (ex.: `luk * 0.34`) muda, e isso leva a B.
6. **Validação** (veja abaixo). Qualquer erro leva a C.
7. **Comparação** registro a registro (abaixo).
8. **Imagens novas** (abaixo).
9. **Verificação no motor** (abaixo).
10. **Classificação e relatório** (`relatorio.md` e `relatorio.json`; no Actions, também no resumo da execução e no artefato `relatorio-sincronizacao`).
11. **Aplicação (`--apply`, só A ou B):** copia os 12 arquivos de dados de uma vez, as imagens validadas, o `version.json` (id novo e data da última atualização efetiva), o histórico e a referência (`baseline.json`, `names.json`). Uma falha antes deste passo deixa tudo como estava.

## Comparação dos dados

Registros casados pela chave (`aegis`, `skill_id`, `id`...), campo a campo. O relatório lista adicionados, removidos e modificados, com o valor anterior e o novo, por categoria:

- equipamentos, cartas e habilidades;
- gemas e status de gema;
- consumíveis;
- monstros e alvos;
- chefes mundiais e de guilda;
- habilidades de monstros;
- ascensão e autoconjurações;
- classes (atributos base e tabelas de HP);
- companheiros.

O restante dos arquivos é comparado como **regras** ou **tabelas auxiliares**. Regras incluem escalares de fórmula, tetos de combate, elementos, despertar, refino, arquétipos, linhas e loadout das classes, sistema de gemas, arena e Torre, e os conjuntos fixos do código (`game.conjuntos`).

**Propriedade desconhecida** é um campo (ex.: `fx.bonusNovo`, `effects[].nova`) que não existe em nenhum registro da versão anterior, ou um valor novo num campo de vocabulário pequeno (ex.: `effects[].stat`, `scaling_stat`, `trigger`). Um valor já usado no mesmo campo de outra coleção conta como conhecido: uma carta nova que autoconjura uma habilidade que equipamentos já usavam não é tratada como desconhecida.

## Classificação

**Vai para revisão manual (B)** quando há:

- código de cálculo do jogo alterado;
- extrator que não reconhece o código novo;
- propriedade ou valor desconhecido;
- regra alterada (escalares de fórmula, tetos, regras de classe, de gemas e da Torre);
- tabela nova ou removida;
- registros removidos (builds salvas podem perder conteúdo);
- habilidade nova;
- rework de habilidade (mudança de tipo, escalonamento, gatilho, alcance ou requisitos);
- mudança em massa (mais de 30% dos registros de uma coleção, sinal de leitura da tabela errada);
- valor alterado que o motor não refletiu no cálculo;
- imagem obrigatória indisponível (gema ou retrato de chefe);
- testes reprovados com os dados novos (pode ser referência antiga do simulador oficial invalidada por balanceamento: a referência histórica fica, e a decisão é manual).

**Falha (C):**

- falha de rede ou bundle não encontrado;
- tabela não localizada ou extração com erro;
- JSON inválido ou arquivo ausente;
- quantidade de registros abaixo do mínimo, ou queda de mais de 10% numa coleção;
- número inválido;
- referência inexistente;
- imagem corrompida (por exemplo, uma página HTML de erro no lugar de um PNG);
- o motor falhar com os dados novos.

**Segura (A):** todo o resto, ou seja, itens, cartas, gemas e monstros novos com estrutura conhecida, mudanças numéricas de itens, cartas, habilidades e classes que o motor reflete, mudanças de raridade, ícones novos e nomes ou descrições. Na dúvida, B.

### Balanceamentos de classes e habilidades

O motor lê os números das habilidades direto de `skills.json`:

- multiplicador base e por nível;
- recarga, recarga do motor e conjuração;
- custo de SP e consumo de HP;
- golpes (inclusive por nível);
- duração e potência dos buffs e debuffs (`effects`);
- DoT, cargas e chance de ativação.

Também lê:

- dos dados das classes: atributos base, tabelas de HP, árvore e requisitos;
- de `game.json`: arquétipos, tetos e escalares;
- de `items.json`: autoconjurações dos itens.

Um buff ou nerf numérico desses campos é sincronizado como A e entra no cálculo na hora. Mudanças de escalonamento, de tipo de habilidade, de gatilho ou de requisitos, assim como habilidades e mecânicas novas, ficam em B.

## Verificação no motor (`engine-check.ts`)

Não basta extrair: para cada registro alterado ou novo que o motor deveria ler, o sistema monta uma build que o usa e calcula com a base antiga e com a candidata. É o mesmo código do app, só com os dados trocados, e os caches são limpos a cada troca. Os casos:

- **equipamento:** a primeira classe que pode usá-lo, com a peça +20 ★10;
- **carta:** encaixada numa peça compatível;
- **habilidade:** equipada no slot do tipo dela, com os pontos reais;
- **classe:** a build da classe.

Se um valor mudou e nenhum resultado do motor mudou, a atualização vai para B. Os resultados conferidos são:

- DPS (com e sem buffs, contra o chefe e por habilidade);
- todos os atributos da ficha;
- vida efetiva, cura, potência e buffs de party;
- sustentação, redução de dano e penetração.

Também é conferido que as 66 classes calculam números finitos com a base candidata.

Os testes `tests/balance.test.ts` provam o efeito de ponta a ponta com exageros deliberados. Em cada caso, a escolha muda na direção esperada:

- nerf de 99% na Core escolhida: o gerador troca a Core;
- Core que passa a escalar com DEX: o gerador distribui mais DEX;
- buff grande numa capa: o gerador escolhe a capa, e as alternativas a colocam em 1º;
- buff numa carta: o gerador encaixa a carta;
- faixa maior num status de gema: o gerador usa o status;
- arquétipo mais forte: ele passa a ser o ativo;
- nerf das Core de uma classe: o gerador de party troca a classe da vaga;
- troca de dados: limpa os caches.

## Valores fixos no motor (auditoria)

| Origem | Situação |
|---|---|
| Números de itens, cartas, gemas, habilidades, classes, monstros, chefes, arquétipos, tetos e escalares de fórmula (`game.scalars`, `combatCaps`...) | Vêm dos dados extraídos. Sincronizados. |
| Conjuntos fixos do código oficial (classes conjuradoras `Ops`, armas/classes/habilidades à distância `Gps`/`Ips`/`qps`, crítico pleno `p3s`, combo por DEX `k5`, status de dano mágico recebido `N4s`) | **Eram cópias no código; agora vêm de `game.json → conjuntos`.** O código guarda os valores atuais só como reserva para dados antigos. Uma mudança deles no jogo aparece como mudança de regra (B). |
| Coeficientes embutidos nas fórmulas do jogo (ex.: `40 + nível × 12` no HP legado, `luk × 0,34` no crítico, `vit × 0,7` na DEF) | Não são tabelas: ficam dentro das funções do jogo e foram transcritos no motor. Não dá para extraí-los com segurança. **Qualquer mudança nelas muda a impressão digital do código e vai para B.** |
| Valores de reserva do motor (`?? 30` de duração, `?? 4` de recarga quando o dado não tem o campo) | Iguais às reservas do próprio código oficial. Só valem para registros sem o campo. |
| Estimativas do RagnaForge (notas dos objetivos, cura por segundo, sobrevivência) | Regras do RagnaForge, não do jogo. Não são sincronizadas. |

## Validações

| Verificação | O que confere |
|---|---|
| Estrutura | 12 arquivos presentes, JSON válido, objetos no topo |
| Quantidades | mínimos (500 equipamentos, 50 cartas, 200 habilidades, 10 gemas, 20 status de gema, 10 alvos) e queda máxima de 10% por coleção |
| Números | nenhum `NaN` ou infinito (no JSON eles viram `null` e aparecem como mudança de tipo) |
| Identificadores | nenhum repetido |
| Equipamentos | nome, raridade conhecida, slots existentes, nível exigido, encaixes (0 a 4), restrição de classes, trilha de refino (até +20), bônus numéricos |
| Cartas | nome e raridade |
| Habilidades | slot (Core, Support ou Passiva), nível máximo, custo por nível, números finitos, pré-requisitos existentes |
| Classes | atributos base e árvore de habilidades de cada linha |
| Gemas | tipos, raridades e faixas válidas |
| Alvos | HP válido |
| Imagens referenciadas | retratos de chefes existentes |
| Motor | as 66 classes calculam |

## Imagens

São baixados só os recursos que faltam:

- ícones de itens, cartas e habilidades (`/item-icons`, `/skill-icons`);
- ícones de gemas;
- sprites do personagem (do CDN de arquivos do jogo);
- retratos de chefes novos, recortados do sprite como antes.

Cada arquivo baixado é validado: PNG completo (assinatura, cabeçalho, dimensões e fim do arquivo) ou JSON válido no caso de sprites. O nome tem que ser seguro e o caminho tem que ficar dentro da área de preparação. Uma página HTML de erro é rejeitada, e o caso vira C.

Ícones de itens, cartas e habilidades e os sprites têm alternativa na interface (iniciais ou sem sprite, guiada pelos manifestos), então a falta deles é só aviso. Ícones de gema e retratos são referenciados direto, então a falta deles leva a B.

Os manifestos (`public/assets/manifest.json`, `public/assets/sprites/manifest.json`) são regravados a partir dos arquivos que existem. Isso evita referência quebrada. A autorização da staff do RagnaIdle e os créditos continuam como no README.

## Versionamento

- **Versão da aplicação** (`package.json`, janela Sobre): muda só com mudança funcional do RagnaForge. A sincronização nunca a altera e nunca cria release.
- **Versão dos dados** (`public/data/version.json → dados.id`): hash do conteúdo dos 12 arquivos, sem o `_meta`. Ela muda só quando o conteúdo muda.
- **Última atualização** (`version.json → sincronizacao`): data da última sincronização **com alterações efetivas**, origem, frequência e resumo. Uma verificação sem alterações não muda essa data.
- **Histórico** (`public/data/data-history.json`): últimas 20 atualizações efetivas. Cada uma tem:
  - data, id dos dados, id anterior, bundle e categoria;
  - contagens e categorias afetadas;
  - resumo;
  - até 30 rebalanceamentos com valores anteriores e novos;
  - até 100 ids por categoria, usados no aviso das builds salvas.

  O histórico completo fica nos commits.

## Interface

- **Janela Sobre:**
  - versão da aplicação e dos dados;
  - data e hora da última atualização dos dados, no fuso de Brasília (ou da extração manual, enquanto não houver sincronização com alterações);
  - frequência programada (sem prometer horário exato);
  - resumo da última atualização;
  - histórico.

  A página não mostra "sincronizado com o jogo", porque um site estático não sabe o estado da última verificação.
- **Rodapé:** "dados de DD/MM/AAAA" e o link para a janela Sobre.
- **Builds salvas:** guardam o id dos dados. Ao abrir uma build salva com dados anteriores, aparece um aviso: os números já estão recalculados, e o aviso lista o que mudou nela, quando o histórico cobre o período. Conteúdo removido do jogo é listado e sai da conta, nunca trocado por outro, e nada é apagado. Isso vale também para a última build aberta (restaurada ao recarregar).
- **Cache do navegador:** os arquivos de dados são carregados com `?v=<id dos dados>` depois de ler `version.json` sem cache, então uma publicação nova não mistura arquivos antigos. Os Web Workers conferem o id. Se a página e o gerador tiverem carregado versões diferentes (publicação no meio da sessão), o gerador pede para recarregar.
- **Caches de avaliação e otimização:** toda troca de dados (`setGameData`) limpa todos eles: árvores de habilidade, heróis, beneficiários, alternativas, classificação de gemas, afinidade de party e candidatas do Gerador Inteligente.

## Segurança

- O conteúdo baixado é tratado como dado não confiável. O JavaScript do jogo **nunca é executado**: tudo é lido por AST (acorn) e só literais viram dados.
- Só as origens `https://www.ragnaidle.com.br` e `https://arquivos.ragnaidle-cdn.com` são aceitas, inclusive depois de redirecionamento.
- Cada download tem tempo limite, tamanho máximo e no máximo 3 tentativas.
- Não há cookies, credenciais, sessões nem endpoints privados.
- **Permissões mínimas por job:**
  - verificação: só leitura;
  - publicação: `contents: write`;
  - revisão: `contents`, `pull-requests` e `issues: write`;
  - registro de falha: `issues: write`;
  - Pages: `pages` e `id-token`.

  Usa só o `GITHUB_TOKEN`, sem token pessoal. As actions são fixadas por SHA de commit.
- Os commits automáticos só podem conter `public/data/`, `public/assets/` e `data-sync/`; outro arquivo interrompe o job. Não há execução a partir de Pull Requests externos: o workflow só roda por agendamento ou execução manual.
- **Integração com o Pages:** commits feitos com o `GITHUB_TOKEN` não disparam `push`, então a publicação chama `pages.yml` explicitamente com o commit exato (`workflow_call` com `ref`). Antes do deploy, o build confere se o commit ainda é o mais recente da `main`; uma execução antiga não publica por cima de uma mais nova.

## Notas de atualização (Central de Novidades)

Cada atualização aplicada gera uma novidade no histórico completo, no mesmo commit (A) ou no PR de revisão (B), sem frases
escritas à mão. A interface (Patch Notes) é desenhada a partir de campos estruturados, sem componente específico para uma
carta ou habilidade.

**Onde fica:**
- `public/data/novidades/indice.json`: índice compacto, com o resumo e as facetas de cada novidade, sem os itens.
- `public/data/novidades/AAAA-MM.json`: as novidades completas de cada mês, no fuso de Brasília.

O app baixa só o índice ao abrir. Um mês é baixado quando a pessoa o abre: popup, endereço próprio ou página de novidades.

**Origens separadas:**
- **RagnaIdle** (`tipo: dados`): gerada pela sincronização.
- **RagnaForge** (`tipo: aplicativo`): gerada do `CHANGELOG.md` por `node scripts/novidades-app.mjs`, com a data da tag em
  UTC. O anúncio do aplicativo não leva a seção do changelog sobre o jogo ("Jogo e dados") nem as limitações.
- O popup só mostra novidades do jogo.

**Campos de cada item:**
- `chave`: identifica o item na novidade e forma o endereço `?novidades=<id>&item=<chave>`.
- `conteudo` (conteúdos novos): raridade, encaixe, `imagem` só quando é **própria**, `efeitos`, `obtencao` e `calculo`.
  - Um ícone usado por muitos registros, como a carta de Poring que serve a todas as cartas, não conta como imagem
    própria: a interface mostra um marcador visual.
  - `efeitos` e `obtencao` vêm da **descrição oficial do jogo**. `scripts/sync/descricoes.mjs` lê os objetos
    `{ name, desc }` do bundle de dados por análise estática (acorn), sem executar código do jogo. Os gatilhos são
    reordenados ("5% de chance de lançar Lanças de Gelo nível 5 ao atacar"), a frase de obtenção é separada e o rodapé
    técnico (tipo, peso) sai. Sem descrição, os efeitos vêm dos dados, formatados como na interface.
  - `calculo`: como o RagnaForge calcula cada autoconjuração (entra ou não no DPS), com o nome oficial em português.
- `valores` (alterações): cada mudança com nome, antes, depois e direção (melhora/piora).
- `explicacao` (regras e mecânicas): uma frase simples ("O jogo removeu o teto da soma por status das gemas.").

**Buffs e nerfs** (`scripts/sync/balance.ts`):
- Cada campo alterado vira nome amigável, valor anterior, valor novo e unidade.
- Um vocabulário diz se "maior" é melhor (dano, golpes, duração, potência, chance) ou pior (recarga, conjuração, consumo
  de SP, custo, nível exigido).
- Classificação do registro:
  - **buff**: só melhorias;
  - **nerf**: só pioras;
  - **misto**: melhorias e pioras;
  - **rework**: muda a mecânica (elemento, tipo de dano, atributo de escala, efeito trocado, campo novo sem vocabulário);
  - **ajuste**: sem direção conhecida (monstros, chefes).
- Habilidades levam a classe. Todas as diferenças entram; nada é cortado.

**Código de cálculo do jogo** (`scripts/sync/code-diff.mjs`):
- As funções alteradas são pareadas pela fração de instruções idênticas, com os identificadores mascarados.
- Os nomes de propriedades e os marcadores `globalThis.__X__` dizem o que passou a ser usado ou foi removido.
- Cada mudança recebe um domínio (ficha, combate, Core, pet, gemas, alcance). Código de interface é ignorado.

**Suporte medido:** fica "ainda não calculado" o item com:
- propriedade que o motor não lê (no código, sem contar comentários);
- sistema não modelado (pets).

Na interface isso aparece em linguagem simples; nunca como bônus calculado.

**Categoria B:**
- A novidade vai no PR como **pendente**, com o que depende de conferência "em análise".
- O merge é a aprovação. Antes do build da main, `scripts/sync/revisar-novidades.ts` mede o suporte de cada item pendente
  no motor publicado.

**Sem duplicatas:**
- recompilação sem mudança de conteúdo não gera novidade;
- nomes minificados novos não contam;
- metadados são ignorados;
- conteúdo idêntico (assinatura dos itens) não entra duas vezes.

**Mecânica que o RagnaForge passou a calcular:**
- `atualizarSuporte` mede de novo cada item "ainda não calculado".
- Um sistema inteiro (pets) só conta quando o motor o declara em `SISTEMAS_MODELADOS` (`src/engine/calculator.ts`),
  declaração coberta pelos testes do motor. Campos isolados contam quando o motor lê o campo.
- O item passa a "calculado" com `suportadoDesde` (versão do RagnaForge e data). Data, título e textos do anúncio ficam
  como estavam, e nenhum anúncio novo do jogo é criado: a implementação entra no changelog do RagnaForge.
- Isso roda antes do build da publicação (`revisar-novidades.ts`, com o motor validado pelos testes) e no job
  "Atualizar o suporte das novidades" do workflow. Esse job faz commit só de `public/data/novidades/` na main, para o
  estado ficar gravado.

**Pets e alcance por habilidade na sincronização:**
- O extrator lê a tabela de pets (`petTable` → `companions.json` → `pets`) e os dois conjuntos do alcance por habilidade
  (`skillRangeLong` e `skillRangeBase` → `game.json` → `conjuntos`), pelo mesmo remapeamento de nomes por contexto. Os
  nomes e o contexto estão em `data-sync/names.json`.
- Os conjuntos de alcance não existiam no build antigo de referência: lá ficam ausentes, e o motor usa a regra sem eles.
- Pets são uma coleção comparada registro a registro. Ajuste numérico em bônus de combate é conferido no motor com uma
  build que carrega o pet (como itens e habilidades); bônus de grupo ou economia não mudam o cálculo. Pet novo com bônus
  de combate também é conferido. Propriedade ou estrutura nova continua indo para revisão.
- `node scripts/sync/adicionar-tabelas.mjs <gamedata.js> chave=nome …` registra uma tabela nova no mapa de referência
  e mostra o nome dela no build antigo.
- Verificado em 04/12/2026, localmente e no GitHub Actions (execução 47293819062): sincronização forçada em dry-run com
  o build atual do jogo deu "sem alterações nos dados". A extração com as tabelas novas reproduz os dados publicados, e
  nenhum commit, anúncio ou deploy foi criado.

**Teste do PR automático:**
- *Run workflow* com `cenario = teste-revisao` numa branch de teste: dados fictícios forçam a categoria B, o PR é aberto
  contra a própria branch de teste e nada é publicado.
- Executado em 04/12/2026: o PR #1 foi aberto pelo GitHub Actions contra a branch de teste, depois fechado sem merge, e as
  duas branches temporárias foram apagadas.

## Execução manual

**Pelo GitHub:** *Actions → Sincronizar dados do RagnaIdle → Run workflow*.

- `modo = dry-run`: verifica e gera o relatório; nada muda.
- `modo = sincronizar`: aplica (A publica, B abre revisão).
- `forcar = true`: verifica de novo mesmo sem script novo na página.

**Localmente:**

```bash
npm run sync:check                                   # dry-run: relatório em .cache/sync/relatorio, nada é alterado
npm run sync:apply                                   # aplica A/B na cópia local (sem commit; revise com git diff)
node scripts/sync/sync-data.mjs --offline --cache .cache/official   # sem rede, com bundles já baixados
node scripts/sync/sync-data.mjs --candidate <pasta>  # compara/valida/classifica uma base pronta (testes)
```

## Primeira atualização real (03/12/2026)

O jogo publicou dois builds no mesmo dia (`gamedata-Cy6pI_GL.js` e `gamedata-C5ZncH-F.js`, com o mesmo conteúdo). A sincronização classificou como **B**, e a revisão manual fez o seguinte:

- **Código de cálculo:** das 26 funções novas ou alteradas e 16 removidas, um diff por instrução com identificadores mascarados mostrou que só 4 mudanças tocam o cálculo:
  1. gemas sem teto da soma por status e por família;
  2. elemento escolhido na Core principal;
  3. alcance da ficha separado do alcance da linha;
  4. bônus novos de pet.

  O resto é renomeação e código de interface (trajes, evento de Natal, sprites).
- **Motor:**
  - o elemento da Core principal foi portado e conferido no simulador oficial (4 builds com DPS idêntico);
  - o alcance foi portado (só exibição);
  - "gemas sem teto" já era suportado pelo motor quando os dados não têm o teto;
  - pets continuam fora do RagnaForge.
- **Extratores:**
  - o de gemas reconhece a forma nova só com prova no código (função das linhas sem fator, sem a forma antiga);
  - o da janela de ruína deixou de usar nomes minificados fixos e dá os mesmos números do build anterior.
- **Dados:** 2 cartas de Natal novas, com efeitos já suportados. Nenhuma habilidade, classe ou item rebalanceado.
- **Publicação:** `4d0d2930209a`, registrada no histórico como "sincronização com revisão manual". A referência `data-sync/` passou ao build novo só depois disso.

## Aprovar uma atualização estrutural (B)

1. Leia os motivos no PR (ou na Issue `sincronizacao-revisao`) e no relatório do Actions.
2. Se for mudança de fórmula ou mecânica, faça a mudança no motor (`src/engine`) na mesma branch, com testes e, quando possível, conferindo contra o simulador oficial (`npm run capture:official`).
3. Merge na `main`. O push dispara testes e publicação, e a referência (`data-sync/`) passa a ser a do build novo.

Para recusar, feche o PR. A próxima execução volta a encaminhar enquanto o jogo estiver diferente da referência.

> **Configuração do repositório:** para o Actions abrir PRs, ative *Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests"*. Sem isso, o workflow cria a branch e abre ou atualiza uma Issue com o link para abrir o PR à mão.

## Recuperação

- **Desativar temporariamente:** *Actions → Sincronizar dados do RagnaIdle → ⋯ → Disable workflow* (ou `gh workflow disable sync-ragnaidle-data.yml`). O site continua funcionando com os dados publicados.
- **Restaurar a última versão válida dos dados:** reverta o commit automático (`git revert <commit "Dados do RagnaIdle: …">` e `git push`). O push publica de novo. Não use force push nem apague histórico. Os commits de dados só mexem nas pastas de dados, então a reversão não afeta código.
- **Republicar sem mudanças:** *Actions → Publicar no GitHub Pages → Run workflow*.
- Uma falha da sincronização nunca muda os dados publicados: o site continua com a última versão válida.

## Limitações

- Só sincroniza o que os extratores reconhecem nos arquivos públicos. Mecânica nova, fórmula alterada, rework e mudança de estrutura dependem de revisão e, às vezes, de mudança no motor por uma pessoa.
- O remapeamento de nomes depende de a ordem das declarações do bundle mudar pouco entre builds. Se mudar muito, a execução falha (C) e é preciso atualizar `data-sync/names.json` à mão (`buildNamesFile` em `scripts/sync/names.mjs`).
- As datas mostradas são as da última mudança efetiva nos dados, não uma garantia de que estão iguais às do jogo naquele momento.
- O GitHub pode atrasar execuções agendadas e desativar agendamentos de repositórios sem atividade por 60 dias (basta reativar em *Actions*).
