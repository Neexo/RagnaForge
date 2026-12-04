# Changelog

Versões do RagnaForge (aplicação). Atualizações dos **dados** do RagnaIdle não mudam a versão da aplicação: elas ficam no histórico da janela *Sobre* (`public/data/data-history.json`) e nos commits "Dados do RagnaIdle: …".

## v1.3.0-beta.1 — Central de Novidades

### Novidades
- Central de Novidades: sino no topo com as novidades não lidas, painel com as últimas e popup automático da mais recente (uma vez, só para quem já usava o RagnaForge; pode ser desligado).
- Página de atualizações (endereço ?novidades) com o histórico completo do aplicativo e dos dados do RagnaIdle, filtros por tipo e por suporte no RagnaForge.
- Notas de atualização automáticas: geradas das diferenças reais entre as versões dos dados, do código de cálculo do jogo (diff semântico) e deste changelog, sem textos escritos à mão para cada atualização.
- Cada item mostra se é suportado, ainda não suportado ou em revisão, com o motivo medido (o motor lê o campo? o sistema é modelado?).

### Melhorias
- A sincronização automática grava a novidade no mesmo commit (categoria A) ou no Pull Request de revisão (categoria B).
- O bundle de referência anterior fica no cache da sincronização para o diff de código das notas.
- Cenário controlado de revisão no workflow (abre o PR numa branch de teste, nunca na main, e não publica).
- Validação do otimizador de gemas sem os tetos antigos: acumula o mesmo status quando rende e nunca perde para a escolha da regra antiga.

### Limitações
- O diff de código depende do bundle anterior estar no cache; sem ele, a nota diz que o código mudou sem detalhar.
- O suporte é medido pelo uso do campo no motor do RagnaForge; mudanças de fórmula ainda exigem revisão manual.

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
