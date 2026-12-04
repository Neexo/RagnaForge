# Guia do RagnaForge

Como usar cada parte do aplicativo, como o gerador funciona, o que foi validado contra o simulador oficial e como atualizar os dados. Visão técnica completa e resultados dos testes: [`RAGNAFORGE_OVERVIEW.md`](RAGNAFORGE_OVERVIEW.md).

## Como usar

1. **Forja da build** (esquerda): classe, gênero, nível, objetivo e, se quiser, habilidades desejadas por slot,
   raridade máxima dos equipamentos (até lendários / até míticos) e das cartas (sem / épicas / lendárias / míticas), refino e despertar máximos (toda build gerada cumpre a regra de AGI válida ≥ 130, ver abaixo). Opções avançadas: arquétipo, busca rápida,
   comidas de guerra, Ascensão e companheiro (homúnculo, espírito, torreta).
2. **Gerar Build**: preenche tudo — 10 slots, cartas, refino, despertar, marcos ★3/★6/★9, atributos, arquétipo, Core,
   Support, Passivas, níveis e pré-requisitos — e mostra um resumo derivado dos números reais do resultado.
3. **Personagem e build** (centro): o personagem desenhado com os sprites originais, equipamentos ao redor, atributos,
   arquétipo e barra de habilidades. Clique num slot para trocar/ajustar a peça; clique numa habilidade para trocá-la.
   A árvore completa abre em “Árvore de habilidades”.
4. **Cadeado** (🔒) em peças, cartas, habilidades, atributos e arquétipo: ao gerar de novo, o que está travado fica.
5. **Resultado** (direita): o indicador principal muda com o objetivo (DPS estimado, potência de buff, cura por
   segundo ou vida efetiva contra dano físico), com os destaques do objetivo logo abaixo; DPS por habilidade e a ficha
   completa continuam lá.
6. Topo: desfazer/refazer, copiar link, importar, exportar (JSON ou imagem PNG), salvar/carregar, comparar builds,
   party e limpar.

### Comparar peças e cartas

No seletor de um slot, passar o mouse numa peça mostra um resumo da troca; clicar abre a comparação completa
(a peça só é equipada quando você confirma). A troca é simulada na **build inteira** pelo motor, nas mesmas
condições: mesmo refino e despertar (dentro dos limites da forja), cartas e marcos mantidos quando compatíveis, e
avisos quando não dá (encaixes a menos, carta que não cabe, marco sem equivalente, arma de duas mãos). Verde é
melhora, vermelho é perda; taxas (crítico, recarga, penetração, redução) aparecem em pontos percentuais.

**Melhores alternativas** lista as peças do slot ordenadas pela **mesma nota do objetivo usada pelo gerador**, com a
peça atual = 100% (desempenho relativo = e^(diferença de nota); no objetivo DPS isso é a razão de DPS). A ordem é só pelo
benefício: um lendário aparece acima de um mítico quando rende mais, e a raridade não desempata. Cada linha mostra
raridade, refino e despertar considerados (os da peça atual, dentro dos limites da forja), ganhos e perdas, cartas,
gemas e marcos que não cabem ("requer ajustes") e, se for o caso, que a AGI válida cai abaixo de 130 (a peça continua
na lista e os atributos não são mexidos). Dá para equipar direto da lista; nada mais da build muda.

**Raridade da geração × filtro das alternativas.** "Até lendários / Até míticos" na forja vale **só para a geração
automática**. A janela de alternativas tem o próprio filtro (**Todas**, padrão · **Até lendários** · **Míticos**), que
não muda a forja: uma build gerada "até lendários" mostra as alternativas míticas, e dá para equipar um mítico à mão.
Uma nova geração "até lendários" volta a não escolher míticos; se houver um mítico **travado**, ele é mantido (o cadeado
manda) e a forja e o resultado avisam do conflito. "Analisar build" continua sugerindo trocas dentro do limite da forja.
Num herói aberto da party, as alternativas são avaliadas pela **função dele na equipe** (suporte e cura pelo dano que o
DPS principal tira dos buffs, com os aliados reais, como no gerador de party) e cada linha mostra o impacto no DPS da
equipe contra o chefe e na sobrevivência; os outros heróis não mudam. **Comparar cartas** faz o mesmo para cada
encaixe, respeitando a raridade máxima de cartas.

### Prioridade de aprimoramento, habilidades e análise

- **Aprimoramentos** (no palco do personagem): ranking de refino e despertar (próximo nível, próximo marco ou máximo)
  pela eficiência para o objetivo, com simulação acumulada e aplicação só com confirmação.
- **Seletor de habilidade**: compara a troca com os pontos de habilidade reais do jogo e mostra as 5 melhores
  alternativas; **Ordem das Core** compara as 6 ordens (100/70/40%).
- **Analisar build**: problemas, oportunidades (acima de um limiar) e pontos positivos, com correções que só valem
  depois de confirmar. A janela da party tem a mesma análise para a composição.
- "Eficiência para o objetivo" é a nota composta do gerador; DPS, HP, cura etc. aparecem separados.

### Comparar builds

Duas builds lado a lado (atual, referência capturada, salva no navegador, link ou JSON), avaliadas com o mesmo alvo e
o mesmo objetivo (escolhível). Mostra quem vence em cada indicador, as peças/atributos/habilidades diferentes e
permite trocar a ordem ou aplicar uma delas (com confirmação).

### Desfazer e refazer

Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refazem (fora de campos de texto). Guarda até 30 estados: peças, cartas,
atributos, habilidades, arquétipo, refino, despertar, marcos, cadeados, gerações, importações e limpeza. Uma geração
inteira é uma única alteração; mudanças só de aparência não entram.

### Exportar imagem

Em **Exportar → Imagem PNG**: versão **resumida** (1536 px: classe, sprite, nível, objetivo, arquétipo, equipamentos
com refino/despertar, cartas, quantidade e raridade das gemas, atributos, habilidades com ícone e nível, desempenho e a
ficha principal) ou **completa** (1840 px: tudo isso mais configuração, marcos, cartas e gemas completas com todas as
linhas e valores, ficha completa, DPS por habilidade e o bloco de AGI — base, equipamentos até +15, AGI válida, AGI total
e velocidade). A altura acompanha o conteúdo e nada é cortado com reticências. A imagem tem identidade própria (escura
e dourada) e sai igual nos dois temas da interface. Desenhada num canvas depois de carregar logo, sprites, ícones e
fontes; tem prévia antes de salvar; nada sai do navegador. A party exporta no mesmo estilo (1 a 4 integrantes).

### Temas

O botão de **sol/lua** (no cabeçalho e na barra de cada janela) alterna entre o tema **claro** (padrão) e o **escuro**,
ambos inspirados nas janelas do Ragnarok Online. A troca é instantânea, não recarrega a página nem mexe na build e fica
salva no navegador para os próximos acessos.

### Gemas

Peças Épicas têm 1 casa de gema; Lendárias e Míticas, 2. Gemas Épicas têm 2 linhas, Lendárias 3 e Míticas 4; o status não
repete dentro da mesma gema, mas pode repetir em outras gemas. Desde o build do jogo de 03/12/2026 não há mais teto da soma
por status: linhas do mesmo status em gemas diferentes valem o valor inteiro (continuam os tetos de recarga, crítico, perfuração e
reflexão, que só a parte das gemas ultrapassa). Na Forja, **Gemas (raridade máxima)** liga as gemas no gerador
(padrão: Sem). O gerador recomenda gemas **completas** escolhidas para a build inteira, nos valores ideais. No jogo os valores
são sorteados e a chance não é publicada. No editor de peça dá para mudar raridade, linhas e valores dentro das regras, travar
uma gema ou uma linha, ver **Melhores gemas** e **alternativas** de cada linha. O tooltip da gema mostra a contribuição dela (build
com × sem a gema) e marca cada linha como **essencial** (tirar reduz o objetivo), **complementar** (melhora sobrevivência, SP,
cura ou buffs) ou **flexível** (pode ser trocada por outro atributo válido sem mudar o resultado atual). O simulador oficial não
tem gemas: o link copiado avisa isso.

### Pets

Em **Opções avançadas**, "Pet (mascote que o herói carrega)" escolhe um dos pets públicos do jogo. O pet não é o
companheiro de classe (homúnculo, elemental, torreta). Abaixo do seletor aparecem os bônus:
- **No cálculo**, só para quem carrega, como no jogo: SOR, crítico (inteiro nas classes de crítico, metade nas outras),
  dano crítico, velocidade de ataque, redução de dano, HP máximo, potência dos buffs que ele lança, maestria em todos os
  arquétipos e velocidade de movimento (na ficha).
- **Fora do simulador**: bônus de grupo e de economia (XP, drop, zeny, MVP, passe de batalha, vigor) e a regeneração fora
  de combate.

O gerador escolhe o pet que mais rende para o objetivo. Com o cadeado do pet fechado, ele mantém o escolhido. O pet vai junto
nas builds salvas, links, importação, exportação, parties e comparações. Um pet que deixou de existir no jogo vira aviso.

### Alcance

A ficha mostra o **alcance da arma e da classe** e o **alcance com habilidades**. O detalhe de cada habilidade mostra o
alcance dela, com a regra do jogo:
- habilidades em aliados ou em si mesmo: sem limite;
- mágicas e de longo alcance: no mínimo o longo alcance (190);
- as demais (e a Basílica): o alcance da arma e da classe;
- uma habilidade com alcance próprio nos dados usa esse valor.

No cálculo de dano do jogo, o alcance não muda o resultado (curto ou longo alcance segue o atributo de escala da
habilidade), então ele é só exibição.

### Party

**Party** monta de 1 a 4 heróis, sem repetir classe (regra do RagnaIdle; no jogo o 4º exige o nó "Legião" da Ascensão). Começa com 3 vagas; "+ Adicionar personagem" e o "×" de cada vaga mudam a quantidade (o contador mostra, por exemplo, 3/4), e o "★ principal" escolhe o DPS principal (sem escolher, é o de maior DPS). O objetivo da party é sempre o DPS da equipe (sem escolha). Cada vaga pode ser automática ou ter classe, função
(DPS, Suporte, Cura, Tanque, Híbrido), nível e habilidade principal; o 1º herói pode ser a build atual (mantida ou
otimizada junto). O gerador:

1. lê na árvore real de cada classe quais funções fazem sentido (no automático: DPS para todas e Suporte para quem tem 2+ buffs de grupo; Cura, Tanque e Híbrido só escolhendo à mão);
2. gera uma build por classe/função candidata, em paralelo (vários Web Workers, com progresso e cancelar);
3. avalia as combinações de classes diferentes **em conjunto**, com os buffs que cada herói recebe dos outros;
4. refaz quem causa dano já contando os buffs da equipe e fica com a versão melhor;
5. **especializa os suportes para o DPS principal**: a nota de cada suporte passa a ser o DPS que o principal
   realmente tem com os buffs (calculado pelo motor, então dano físico/mágico, dano por HP, elemento, crítico,
   penetração e tetos entram sozinhos, sem configuração fixa por classe). Com dois suportes, cada um é refeito já com
   o outro presente (duas voltas), então o segundo complementa o primeiro. Buffs só do próprio suporte e atributos
   que já estão no teto não rendem nada para o principal e saem naturalmente; o dano do próprio suporte só desempata.

**Simulação ao vivo** (aba na janela da party): escolha o herói analisado e o alvo; ligue/desligue cada herói como
fonte de buffs (ele continua na party) e cada buff. Mostra DPS sem buffs externos (os próprios continuam), com cada
suporte, com todos, ganho e multiplicador, antes/depois de HP, vida efetiva, atributos, velocidade, recarga, crítico e
penetração, cura recebida, e o DPS individual de cada herói e o total da equipe. Cada buff mostra ícone, quem lança,
quem recebe, efeito com a potência, duração, recarga, tempo ativo, regra de acúmulo e a contribuição marginal (quanto
o DPS cai sem ele; não somam entre si porque os efeitos se multiplicam). "Desempenho máximo" é o motor (buffs sempre
ativos, como no oficial); "médio" é estimativa (cada buff ligado duração ÷ recarga do tempo, de forma independente).
**Abrir no simulador** vincula o herói: cada mudança feita nele (peças, cartas, atributos, habilidades, refino…)
atualiza a party na hora, sem gerar de novo. Regra do motor que aparece aqui: HP de buff de aliado não entra no dano
baseado em HP (só o buff de HP próprio entra), então a Lauda de um Arch Bishop não aumenta o Sopro do Dragão.

Regras do motor do jogo usadas: buff de Support com scope "party" chega em todos e scope "self" só no próprio herói;
"requer_na_party" (ex.: Fusão do Star Gladiator precisa da Estrela do Soul Linker em outro herói); cada herói aplica
a própria potência de buff, uma vez; buffs de heróis diferentes somam (o motor do jogo não descarta repetidos); cura
aliada só conta com party. Heróis podem ser travados para gerar de novo sem mudá-los, abertos no simulador
(com confirmação), exportados (JSON, link no formato de "mesa" do oficial com várias builds, PNG) e salvos.

### Composição automática (Gerador Inteligente de Composições endgame)

Na janela da party, o seletor **Manual | Automática** escolhe o modo. O **Manual** é o de sempre. O **Automático**
escolhe classes, funções e builds para um objetivo de endgame, otimizando a **composição inteira** (não quatro builds
separadas):

- **Classes:** só a última evolução de cada linha (16 classes por gênero: Rune Knight, Royal Guard, Warlock, Sorcerer,
  Ranger, Minstrel/Wanderer, Arch Bishop, Sura, Guillotine Cross, Shadow Chaser, Mechanic, Genetic, Rebellion, Star
  Emperor, Soul Reaper, Kagerou/Oboro). O jogo chama essa fase de "3ª classe"; é a 4ª evolução da cadeia (1ª → 2ª →
  transcendental → 3ª). O gerador individual, o simulador e o modo Manual continuam com as 66 classes.
- **Objetivos:** **DPS Principal** (1 DPS + suportes escolhidos pelo dano que realmente somam a ele), **DPS da Party**
  (qualquer distribuição de 4 DPS a 1 DPS + 3 suportes, pela soma do DPS com os buffs), **Torre** (2 DPS + 2 suportes que
  beneficiam os dois, dano no chefe, dano em área e sobrevivência), **World Boss** e **Guild Boss** (chefe escolhido pelo retrato, foco DPS Principal ou DPS da Party, dano
  nos 60 s de luta). PvP, Abismo, Ascensão, Farm e Covil foram investigados e ficaram de fora porque dependem de dados
  que só o servidor tem (o motivo aparece em "Conteúdos fora da lista").
- **Formas de gerar:** do zero ("Personagem atual: Não usar"), baseada no personagem atual ("Manter build" mantém
  exatamente; "Só a classe" reotimiza junto com a party) ou com vagas travadas (classe, função, arquétipo ou o integrante
  da party atual exatamente como está). De 1 a 4 integrantes (4 por padrão; o 4º exige "Legião" no jogo, sem bloquear a
  simulação).
- **Profundidade:** **Rápido** (feixe menor, suportes só de classes com 2+ buffs de grupo, 2 composições otimizadas em
  conjunto, 1 volta) e **Completo** (feixe maior, todas as classes com buff de grupo, 4 composições, 2 voltas,
  substituição de classes e uma volta final no gerador completo).
- **Progresso real:** etapa atual, tempo, avaliações, composições completas e a melhor até agora; **Cancelar** encerra
  os workers e, se já houver uma composição completa, mostra a melhor encontrada marcada como "busca interrompida".
- **Resultado:** "Melhor composição encontrada" e até 3 alternativas com classes ou funções diferentes. Para cada
  integrante: DPS sem buff nenhum ("sozinho seria" do oficial) e com a party, ganho, potência, vida efetiva, cura
  (estimativa), buffs, debuffs pessoais, motivo da escolha e a build completa ("Ver build"). O interruptor **buffs**
  desliga os buffs de um integrante para ver a diferença. "Contribuição de cada integrante" mostra a contribuição
  marginal, o dano a mais em cada aliado (na Torre, em cada DPS), a conjunta e a interação (as marginais não se somam).
- **Comparar com a party atual** (mesmo objetivo e alvo, com aviso quando nível, refino, despertar, raridade ou gemas
  são diferentes) e **Aplicar ao simulador de party** (com confirmação; Ctrl+Z na janela da party desfaz). Depois de
  aplicar, a composição vira a party normal: simulação ao vivo, análise, edição de cada herói, JSON, link e PNG.
- **Persistência:** modo e configuração ficam no navegador; o JSON da party leva o objetivo, o chefe, o foco, o tamanho
  e a profundidade ("automatica"). O link no formato do oficial não leva essa configuração (o app avisa).

**Regra global de AGI (regra do RagnaForge, não do jogo):** toda build gerada automaticamente — gerador individual, party
Manual e composição automática — tem **AGI válida ≥ 130**, onde AGI válida = AGI base + AGI dos equipamentos (natural e
refino até +15). Cartas, gemas, despertar, passivas, buffs e comidas não contam, e um equipamento +20 conta só até o +15
(a ficha usa o refino real). A AGI total da ficha não muda. Builds manuais e importadas não são alteradas: o Analisar
build informa quanto falta. A antiga "Prioridade de movimento" saiu da Forja (a regra a substitui; configurações antigas
abrem normalmente).

Números: todos os DPS vêm do motor validado (o mesmo do modo GRUPO do oficial). São estimativas/heurísticas do
RagnaForge: a nota da Torre, a sobrevivência, a cura por segundo e o "dano em 60 s" (= DPS sustentado × 60; a janela de
ruína, a Ruína e o começo da rotação não são simulados). Detalhes em [`RAGNAFORGE_OVERVIEW.md`](RAGNAFORGE_OVERVIEW.md) §E.

## O gerador automático

Busca local sobre o motor validado (não é IA nem otimização global; o resultado é “a melhor combinação encontrada”). Detalhes, critérios e o benchmark estão em [`RAGNAFORGE_OVERVIEW.md`](RAGNAFORGE_OVERVIEW.md):

1. aprende todas as habilidades da fase para poder escolher; fixa as escolhidas à mão e as travadas;
2. rascunho de atributos → equipamentos de cada slot (com cartas e marcos) avaliados na build inteira;
3. **rodadas conjuntas**: Core (permutações da rotação inteira, pela nota do objetivo), Support e Passivas
   (combinações) → atributos (várias sementes, porque o arquétipo só vale com o mínimo distribuído) → equipamentos;
   repete enquanto melhora;
4. testa as melhores **rotações alternativas**, cada uma com equipamento e atributos próprios;
5. enxuga os níveis de habilidade para caber nos pontos do jogo **sem tirar nada do loadout** (mínimo Nv 1).

Cada objetivo usa uma pontuação diferente (ver `score()` em `src/engine/optimizer.ts`): **DPS** (dano contra o
alvo escolhido), **Suporte** (potência e tempo ativo dos buffs de grupo), **Cura** (cura/s estimada) e **Tanque**
(vida efetiva física e mágica, redução e reflexão).

## Como os números são calculados

O motor (`src/engine/calculator.ts`) é um **porte** do motor de combate que o próprio simulador oficial usa
(ficha `Ne`, ficha de combate `D0`, dano `Ve`, rotação `H1`/`j6s`, arquétipos, loadout `K`, regras de equipamento).
Cada função traz no comentário o nome minificado da original.

| Validação | Como | Resultado |
|---|---|---|
| Refino, despertar e bônus de **todos os 1070 equipamentos** (+0, +10, +10★10) e das 118 cartas | dados raspados do simulador (`tests/fixtures/ragnaidle-itens/`) | idênticos |
| HP, SP, ATK, MATK, DEF, MDEF, Acerto, Esquiva, Crítico, intervalo, **DPS**, dano por golpe e arquétipo | 14 builds abertas no simulador oficial (`tests/fixtures/official-builds.json`) e 24 builds × 3 alvos (`official-builds-extra*.json`) | idênticos nas 86 comparações |
| DPS de cada herói em party ("com o grupo" e "sozinho") | 6 composições no modo grupo do oficial (`tests/fixtures/official-party.json`) | idênticos nos 15 heróis |
| Link gerado pelo RagnaForge aberto no oficial | conferido no navegador | mesma Vida e ATK |
| Gerador: Core/Support/Passivas completos, pré-requisitos, pontos de habilidade, cadeados, limites | `tests/optimizer.test.ts` | ok |

### O que **não** é fórmula do jogo (marcado “est.” na interface)

- **Pontuação dos objetivos** do gerador (pesos entre dano, vida efetiva, sustentação e velocidade) e, por
  consequência, o "desempenho relativo" das alternativas.
- **Party**: a nota da equipe (DPS somado, com um pequeno peso de sobrevivência e SP) e a sobrevivência (vida efetiva do herói mais frágil + 10 s da cura da
  equipe). O simulador oficial não mostra DPS de party, então os totais da equipe não foram conferidos nele.
- **Cura/s** (`estimates.ts`): % das Core de cura × MATK × potência de buff ÷ recarga efetiva, mais as curas de buff
  que o motor aplica. O motor exposto no simulador oficial não calcula cura por segundo.
- **Nível escolhível**: o oficial usa sempre o nível máximo da fase; os pontos de atributo seguem as regras de
  evolução do jogo. **Pontos de habilidade**: o oficial deixa livres; o RagnaForge respeita o total do jogo.
- Pet não entra na conta (igual ao oficial).

## Recursos visuais

Tudo fica local em `public/assets/` (nenhuma requisição externa durante o uso) e só é baixado sob demanda — use
apenas com autorização dos desenvolvedores:

```bash
npm run extract -- --icons     # ícones de itens, cartas, habilidades, comidas e ícones de interface do jogo
npm run extract -- --sprites   # sprites do personagem: corpos, cabeças, chapéus, armas e escudos (~97 MB)
```

Os downloads só buscam o que ainda não existe. O que foi investigado:

| Recurso | Situação |
|---|---|
| Ícones de equipamentos | 953 de 1070; os 117 restantes **não têm ícone no jogo** (o oficial também mostra as iniciais) |
| Ícones de habilidades | **371 de 371** — o jogo usa o id “legado” da skill (ex.: `SW_BASH` → `SM_BASH`) antes do próprio id |
| Cartas | o jogo usa uma imagem genérica para todas |
| Comidas de guerra | 12 de 12 |
| Ícones de interface | 94 ícones em pixel art do jogo (`/icons/ui`), usados nos botões, objetivos e arquétipos |
| Sprites do personagem | PNG + JSON de quadros, compostos em canvas como no jogo: chapéus de trás → corpo → arma → escudo → cabeça (âncora do corpo) → chapéus da frente; 8 direções, cabelo e cor |
| Chapéus | 243 visuais; os chapéus lendários/míticos (“Cobica/Virtude”) **não têm sprite no jogo** |
| Capas | **nenhuma** capa do pool tem sprite no jogo |
| Arquétipos | o jogo **não tem ícones próprios** (a wiki usa texto); o RagnaForge usa ícones de interface do jogo (caveira = Letalidade, escudo = Guardião etc.) |
| Chefes (World Boss e Guild Boss) | **6 de 6** retratos (`public/assets/bosses/`): 1º quadro da ação parada da folha original do jogo (`/sprites/mob/`), com todas as camadas compostas como o jogo desenha, PNG com transparência e tamanho original; o ícone da Torre é o do jogo (`/icons/tower.png`). `npm run extract -- --icons` (ou `node scripts/endgame-content.mjs --sprites`) baixa de novo |
| Cenários | o jogo só tem chão de mapa visto de cima (`/ground`, `/minimaps`) e ilustrações de NPC (`/cutins`) — nenhum cenário de fundo; o fundo do RagnaForge é uma silhueta de montanhas e castelo desenhada em SVG |

## Novidades e atualizações

As novidades têm duas origens, sempre separadas:

- **RagnaIdle** (o jogo): os Patch Notes de cada atualização do jogo.
  - Cartões para cada conteúdo novo: imagem (quando o jogo tem uma própria), nome, raridade, encaixe, efeitos com o texto do jogo e como obter.
  - **Buffs e nerfs** com o valor antes → depois.
  - **Mecânicas e ajustes** em blocos curtos.
  - **Reworks** com detalhes que abrem ao clicar.
  - Selos: NOVO, BUFF, NERF, MISTO, REWORK e AJUSTE.
  - O que o RagnaForge ainda não calcula aparece marcado como **"Ainda não calculado"**.
- **RagnaForge** (o simulador): funcionalidades novas, correções e melhorias do próprio aplicativo.

**Popup:** ao abrir o RagnaForge, aparece sozinho o resumo da atualização mais recente **do jogo** (nunca o changelog do
RagnaForge). Na primeira visita ele abre; se a atualização continuar não lida, abre **mais uma vez depois de 1 dia**; depois
disso fica só no sino e na página. Uma atualização nova do jogo abre na hora. Se uma geração de build ou party estiver em
andamento, o popup espera ela terminar. O resumo mostra:
- título, data e quantidades;
- conteúdos novos;
- principais buffs e nerfs;
- ajustes de mecânica.

Os botões são:
- **"Ler depois"** (ou fechar): a novidade continua não lida (no sino e na página).
- **"Marcar como lida"**.
- **"Ver todos os detalhes"**.
- **"não abrir automaticamente"**: desliga o popup (o sino continua funcionando).

Quem chega agora recebe só a atualização mais recente de cada origem; o histórico anterior não vira notificação.

**Sino** (no topo): conta as novidades não lidas, separadas em RagnaIdle e RagnaForge. Cada uma tem "marcar como lida", e
"marcar todas como lidas" zera a contagem.

**Página de novidades** (`?novidades`, ou "Ver todas as atualizações"):
- abas **RagnaIdle** e **RagnaForge**;
- histórico completo por **mês e ano** (os meses anteriores abrem com "Carregar detalhes do mês");
- **pesquisa** por classe, habilidade, equipamento, carta ou gema, sem diferenciar acento nem maiúscula;
- **filtros** por data, classe, categoria, tipo de alteração e cálculo no RagnaForge;
- cada atualização pode ser marcada como lida ou não lida.

**Detalhes e links:** "Ver detalhes" abre uma carta, habilidade ou alteração numa janela própria. Ela mostra tudo o que
mudou e o que o simulador calcula, por exemplo se uma autoconjuração entra no DPS. "Copiar link" gera o endereço da
atualização (`?novidades=<id>`) ou do item (`&item=<item>`). O endereço não leva a build (`#`), então não mexe nos links de
builds e parties.

## Atualizar os dados do jogo

Os dados se atualizam sozinhos: o GitHub Actions verifica o RagnaIdle a cada 6 horas (00h, 06h, 12h e 18h de Brasília), publica as atualizações seguras depois dos testes e encaminha mudanças de fórmula, mecânica ou estrutura para revisão manual. A janela **Sobre** mostra a versão dos dados, a data da última atualização (Brasília) e o histórico das últimas 20 atualizações, com os valores anteriores e novos dos rebalanceamentos. Uma build salva com dados anteriores abre recalculada, com um aviso do que mudou nela. Detalhes, execução manual, dry-run e recuperação: [`SINCRONIZACAO.md`](SINCRONIZACAO.md).

À mão:

```bash
npm run sync:check           # dry-run: descobre os bundles, extrai numa área temporária, compara, valida e classifica
npm run sync:apply           # idem e aplica A/B em public/data (sem commit; revise com git diff)
npm run extract              # extrator direto: baixa o simulador oficial atual e regenera public/data
npm run extract -- --offline # reaproveita os bundles já baixados em .cache/official
npm test                     # confira se tudo continua batendo
```

O extrator (`scripts/extract-gamedata.mjs`) **não executa** o JavaScript do site: lê o bundle como texto, monta a
árvore sintática (acorn) e converte só os literais em JSON; as montagens que o jogo faz ao carregar estão
reescritas no script. Os nomes minificados mudam a cada versão do site: a sincronização os remapeia pelo contexto
(`data-sync/names.json`) e passa o mapa novo ao extrator (`RF_NAMES`). Depois de uma versão nova do site, vale
recapturar `tests/fixtures/official-builds.json` abrindo os links no simulador oficial.

## Testes de interface

`npm run test:e2e` roda todos os roteiros abaixo automaticamente: usa o app em :5173 (ou inicia o Vite), abre uma instância **de teste** do navegador (nunca o seu), **nova para cada roteiro** (uma sessão única acumulava memória e travava o CI), com tempo-limite por roteiro, salva log e captura em `test-results/` quando algo falha e encerra só o que ele mesmo iniciou. `tests/e2e/desempenho.js` mede Long Tasks, tempo e memória (fora do `test:e2e`). O workflow `.github/workflows/tests.yml` roda unitários e navegador em CI, sem deploy; a captura no site oficial não roda lá.

Manualmente, com o app rodando:

```bash
npx playwright cli open about:blank
npx playwright cli --raw run-code --filename=tests/e2e/gerar-builds.js           # 10 gerações pela tela
npx playwright cli --raw run-code --filename=tests/e2e/travas-e-persistencia.js  # cadeados, limites, recarregar, importar/exportar
npx playwright cli --raw run-code --filename=tests/e2e/novas-funcoes.js          # indicadores, comparações, alternativas, desfazer, PNG
npx playwright cli --raw run-code --filename=tests/e2e/alternativas-raridade.js   # raridade da geração × filtro das alternativas, cadeado, party, temas
npx playwright cli --raw run-code --filename=tests/e2e/party.js                  # party: gerar, travar, PNG, salvar, abrir no simulador
npx playwright cli --raw run-code --filename=tests/e2e/temas-e-exportacao.js     # temas claro/escuro, persistência, PNG (resumida, completa, party 1–4)
npx playwright cli --raw run-code --filename=tests/e2e/party-sim.js              # simulação ao vivo, interruptores, edição vinculada
npx playwright cli --raw run-code --filename=tests/e2e/avancado.js               # aprimoramentos, habilidades, análise, Sobre, histórico da party
npx playwright cli --raw run-code --filename=tests/e2e/novidades.js              # Central de Novidades: popup, lembrete, sino, abas, filtros, links, rolagem
npx playwright cli --raw run-code --filename=tests/e2e/visual-desktop.js         # 6 resoluções desktop × 2 temas, com capturas em test-results/visual/
```

## Estrutura do código

```text
public/data/          dados do jogo (gerados pelo extrator)
public/assets/        ícones, sprites e fundo usados pelo app
public/brand/         logo e ícones do RagnaForge usados pelo app
assets/originais/     arte original da logo e do ícone (não é servida pelo app)
scripts/              extrator, versão dos dados, nomes de autoconjuração, captura no oficial, testes de navegador, benchmark
src/engine/           data, rules, calculator (motor), build, optimizer (gerador), gems e gemOpt (gemas), compare, upgrades, diagnose, party, partySim, endgame e smartParty (composição automática), pool (workers), estimates, sprites, worker
src/components/       ForgePanel, CharacterPanel, SlotEditor, Gems, Character (sprites), ResultPanel, CompareModal, PartyModal, SmartPartyPanel, UpgradeModal, DiagnoseModal, common
src/utils/            link/JSON/LocalStorage (share.ts), textos (format.ts), histórico (history.ts) e imagem PNG (exportImage.ts)
tests/                testes (vitest); fixtures/ com as referências do oficial e os itens raspados (ragnaidle-itens/); e2e/ roteiros de navegador; perf/ benchmark
docs/                 documentação e capturas de tela
```
