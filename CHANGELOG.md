# Changelog

Versões do RagnaForge (aplicação). Atualizações dos **dados** do RagnaIdle não mudam a versão da aplicação: elas ficam no histórico da janela *Sobre* (`public/data/data-history.json`) e nos commits "Dados do RagnaIdle: …".

## v1.3.0-beta.1 — Central de Novidades

### Novidades
- Central de Novidades com Patch Notes do RagnaIdle em janelas no estilo clássico do Ragnarok (temas claro e escuro): cada conteúdo novo em um cartão próprio (imagem quando o jogo tem uma, nome, raridade, encaixe, efeitos com o texto do próprio jogo e forma de obtenção), buffs e nerfs com os valores antes → depois, ajustes de mecânica em blocos compactos e reworks com detalhes expansíveis. Selos NOVO, BUFF, NERF, MISTO, REWORK e AJUSTE.
- Popup ao abrir o RagnaForge com o resumo da atualização mais recente do jogo (título, data, quantidades, conteúdos novos em destaque, principais buffs e nerfs, ajustes de mecânica), uma única vez; visitante novo recebe só a mais recente, sem acumular o histórico. Fechar é "ler depois" (continua não lida); há "marcar como lida", "ver todos os detalhes" e a opção de não abrir automaticamente.
- Novidades do jogo (RagnaIdle) e do aplicativo (RagnaForge) separadas: abas próprias na página, seções próprias no sino; o popup prioriza o jogo.
- Página de novidades (?novidades) com o histórico completo por mês e ano, pesquisa (classe, habilidade, equipamento, carta, gema; sem acento nem maiúscula) e filtros por data, classe, categoria, tipo de alteração e cálculo no RagnaForge.
- Cada atualização e cada item (carta, habilidade, alteração) têm endereço próprio para compartilhar (?novidades=<id>&item=<item>), sem interferir nos links de builds e parties.
- Tudo é gerado automaticamente das diferenças reais (dados, descrições oficiais do jogo e código de cálculo; o aplicativo, do changelog), sem textos escritos à mão para cada atualização.
- Conteúdo que o RagnaForge ainda não calcula aparece identificado ("Ainda não calculado"), nunca como bônus calculado. Quando o RagnaForge passa a calcular uma mecânica anunciada, o anúncio original continua igual e passa a indicar "Agora calculado" com a versão.
- Pets: escolha do pet que cada herói carrega (os 11 pets públicos do jogo, com a descrição oficial), com os bônus de combate calculados como no jogo (SOR, crítico, dano crítico, velocidade de ataque, redução de dano, HP máximo, potência de buff, maestria de arquétipos e velocidade de movimento). Bônus de grupo e de economia (XP, drop, zeny, MVP, passe, vigor) aparecem, mas não entram no simulador. O gerador escolhe o pet que mais rende para o objetivo; travado, mantém o escolhido. Vale para parties, comparações, builds salvas, links, importação e exportação.
- Alcance por habilidade: a ficha mostra o alcance da arma e da classe e o alcance com habilidades, e cada habilidade mostra o seu, com a regra do jogo. No cálculo de dano do jogo o alcance não muda o resultado: é só exibição.

### Melhorias
- Histórico dividido em índice compacto e um arquivo por mês: ao abrir o gerador só o índice é baixado; os meses anteriores, quando abertos.
- Popup de novidades: abre sozinho na primeira visita com a atualização mais recente do jogo e, se ela continuar não lida, mais uma vez depois de 1 dia; uma atualização nova abre na hora. Não interrompe uma geração em andamento. O registro antigo que podia esconder a atualização do jogo é descartado.
- Página de novidades rola normalmente (roda do mouse, barra e teclado) em qualquer resolução; janelas longas rolam por dentro.
- Imagens originais do RagnaIdle nas novidades (cartas, inclusive a imagem padrão de carta do jogo, equipamentos e habilidades), pelo mesmo sistema de ícones do resto do app.
- A sincronização passa a extrair a tabela de pets e as regras de alcance por habilidade; ajustes numéricos de pets são conferidos no motor como os de itens e habilidades; estrutura nova continua exigindo revisão.
- A sincronização automática grava a novidade no mesmo commit (categoria A) ou no Pull Request de revisão (categoria B, como pendente). Ao publicar a main (atualização B aprovada), o suporte das novidades pendentes é medido no motor validado.
- Sem anúncios duplicados: recompilação do jogo, nomes minificados novos e metadados não geram novidade; conteúdo idêntico não entra duas vezes.
- O bundle de referência anterior fica no cache da sincronização para o diff de código das notas.
- Cenário controlado de revisão no workflow (abre o PR numa branch de teste, nunca na main, e não publica).
- Validação do otimizador de gemas sem os tetos antigos: acumula o mesmo status quando rende e nunca perde para a escolha da regra antiga.

### Limitações
- O diff de código depende do bundle anterior estar no cache; sem ele, a nota diz que o código mudou sem detalhar.
- O suporte é medido pelo uso do campo no motor do RagnaForge; mudanças de fórmula ainda exigem revisão manual.
- A direção de um buff ou nerf vem de um vocabulário de campos; campo sem significado conhecido vira "ajuste" e aparece com o nome interno.
- Monstros e chefes não recebem buff ou nerf (mudanças neles aparecem como ajuste).
- O RagnaForge só tem imagem genérica de carta: cartas sem imagem própria aparecem com um marcador visual (nenhuma imagem é inventada).
- Os efeitos e a forma de obtenção vêm da descrição oficial quando ela existe no bundle de dados do jogo; sem ela, os efeitos saem dos dados e a obtenção não aparece.

## v1.2.1-beta.1 — Alternativas de Equipamentos e Sincronização Automática

### Novidades
- Sincronização automática dos dados públicos do RagnaIdle pelo GitHub Actions, verificada a cada 6 horas (00h, 06h, 12h e 18h de Brasília) e disponível para execução manual (com modo dry-run).
- Descoberta automática dos bundles do jogo e remapeamento dos nomes minificados pelo contexto (o extrator sobrevive a builds novos do jogo).
- Classificação das atualizações: segura (publicada depois dos testes), revisão manual (Pull Request ou Issue) e falha (nada muda).
- Histórico das atualizações dos dados na janela *Sobre*, com versão dos dados, data em Brasília e valores anteriores e novos dos rebalanceamentos.
- Alternativas de equipamentos com filtro próprio (Todas, Até lendários, Míticos), independente da raridade da geração: míticos consultáveis e equipáveis numa build lendária.

### Melhorias
- Verificação no motor: os valores novos de itens, cartas, habilidades e classes precisam mudar o cálculo; senão a atualização vai para revisão.
- Impressão digital do código de cálculo do jogo: mudança de fórmula vai para revisão manual.
- Validação de integridade (estrutura, tipos, campos obrigatórios, identificadores, referências, quantidades, números, imagens).
- Conjuntos fixos do código oficial (classes conjuradoras, ataques à distância, crítico pleno, combo por DEX) passam a vir dos dados extraídos.
- Caches de avaliação e otimização limpos a cada troca de dados; arquivos de dados carregados com a versão na URL; Web Workers conferem a versão dos dados.
- Builds salvas guardam a versão dos dados e avisam o que mudou desde então; conteúdo removido do jogo é listado, nunca trocado sem aviso.
- Alternativas ordenadas pelo benefício real (sem preferência por raridade), com refino/despertar considerados, aviso de AGI válida abaixo de 130, marcação "requer ajustes" e avaliação pela função do herói numa party.
- Publicação no GitHub Pages protegida contra uma execução antiga publicar por cima de uma mais nova.
- Extração reproduzível (os retratos dos chefes mantêm os metadados) e correção da localização do chunk `Game-*.js`.

### Jogo e dados (build do RagnaIdle de 03/12/2026, `gamedata-C5ZncH-F.js`, dados `4d0d2930209a`)
- 2 cartas de Natal novas: Carta Hatii de Inverno (lendária, armadura) e Carta do Ktullanux Desperto (mítica, capa).
- Gemas: o jogo removeu o teto da soma por status e por família; as linhas valem o valor inteiro (continuam os tetos de recarga, crítico, perfuração e reflexão).
- A Core principal recebe o elemento escolhido (brisa, talismã, espírito do Ventus), conferido no simulador oficial.
- O alcance da ficha separa arma/classe do alcance com habilidades (só exibição).
- Nenhum buff ou nerf de habilidades, classes ou itens neste build. Os novos bônus de pet não entram (o RagnaForge não modela pets).

### Limitações
- Novas mecânicas, fórmulas alteradas, reworks e mudanças estruturais exigem revisão manual.
- Só dados públicos e reconhecidos pelos extratores são sincronizados.
- Os horários programados do GitHub Actions podem atrasar.

## v1.2.0-beta.1 — Composições Inteligentes e Nova Interface
Gerador Inteligente de Composições endgame, regra global de AGI válida ≥ 130, nova identidade visual com temas claro e escuro, exportação PNG reformulada.

## v1.1.0-beta.1 — Gemas e Party Dinâmica
Sistema de gemas (casas, linhas, faixas, tetos e otimizador) e party de 1 a 4 heróis.

## v1.0.0-beta.1
Primeira versão pública: simulador, gerador de builds e de party, comparações e análise.
