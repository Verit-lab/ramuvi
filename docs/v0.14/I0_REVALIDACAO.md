# Ramuvi v0.14 | I0: revalidação da baseline v0.13.7

**Data:** 01/12/2026. **Código:** `dce5e5c` (main, tag v0.13.7-rc.5; o runtime é igual ao da rc.4, a diferença é só documental).
**Ambiente:** local e isolado. PostgreSQL 17 com Flyway até V86, `ramuvi-api-0.13.7.jar`, `next build` + `next start`, Chromium (Playwright). Dados fictícios (`@exemplo.test`).
**OIDC simulado:** o pipeline real do Spring roda contra um provedor local. Não houve login Google real.
**Flags:** todas ligadas (identidade, links de ingresso com recuperação, vínculo automático por e-mail, hub, member join, biblioteca, interativo). **As flags efetivas em produção não foram verificadas** (R-15 continua aberto), então os resultados valem para essa configuração.
**Nenhum código, flag ou dado de produção foi alterado.** Capturas (prefixo `I0-`) mantidas fora do repositório, na pasta do projeto, por conterem tokens de banco local descartável.

## Resumo

**Classificação:** 3 resolvidos (P2, P6, P10), 4 parcialmente resolvidos (P1, P3, P4, P5) e 3 persistentes (P7, P8, P9). Correção de 01/12/2026: a primeira versão deste resumo dizia, por erro, "5 parciais e 2 persistentes"; a tabela sempre teve a classificação acima.

O ingresso do aluno, a atualização do pedido e o estado vazio do estudo melhoraram muito na v0.13.7. O que ainda pesa: a regra que manda quase todo aluno novo para aprovação, a Home do professor sem pedidos nem convite e dominada por contadores, o vocabulário aula/sessão e o diálogo nativo ao encerrar a aula.

## Matriz P1 a P10

| ID | Estado | O que foi observado | Evidência |
|---|---|---|---|
| P1 Aprovação e retorno ao aluno | **Parcial** | A regra persiste: com cadastros só com nome na turma, todo aluno novo vai para a fila (`POSSIBLE_DUPLICATE`), mesmo com link sem aprovação (Daniel e Eva). A aba Alunos agora tem "Pedidos aguardando (1)" com aprovação no lugar e sugestão de vínculo. **A Home da turma não mostra pedidos.** Do lado do aluno, a tela "Pedido enviado" se atualiza sozinha (consulta a cada ~25 s): Eva viu a aprovação em 22 s e foi levada ao painel. | I0-T08, I0-T09, I0-DANIEL-3, I0-EVA-apos-aprovacao-auto |
| P2 Jornada invisível e vazio enganoso | **Resolvido** | Professor: aviso na Home ("1 Jornada publicada, mas os alunos ainda não podem visualizar") com "Liberar para alunos" e confirmação no próprio diálogo da aplicação. Aluno: "O professor ainda não liberou o acesso a estudos da turma X". Depois de liberar, a jornada aparece com "Próximo conteúdo". | I0-T02, I0-CARLA-4, I0-CARLA-5 |
| P3 Ingresso sobrecarregado | **Parcial, quase resolvido** | Agora são etapas com indicador (Conta conectada → Entrar na turma → Estudar) e uma decisão por tela. Sem sessão, a tela diz "Você recebeu um convite". Depois de confirmar, o aluno vai para `/learn` com a mensagem de entrada. Falta: a prévia não avisa que o pedido vai para aprovação (diz "em alguns casos", R-12). | I0-DANIEL-1 a 3, I0-CARLA-3 |
| P4 Ingresso abaixo dos cartões na Home | **Parcial** | Copiar e QR aparecem no topo da Home só logo depois de gerar ou recuperar o link na mesma aba. Ao abrir a Home de novo, não há convite nem pedidos: tudo continua em Gerenciar turma, junto com arquivamento e zona de risco. | I0-T04, I0-T07, I0-T03 |
| P5 Link longo e mostrado uma vez | **Parcial** | "Recuperar link" reexibe o link atual sem revogar (cifrado; exige `APP_JOIN_LINK_RECOVERY_ENABLED` e chave). O link caiu de 72 para 58 caracteres, e ainda não dá para ditar. Não existe código curto de turma. | I0-T05, I0-T06 |
| P6 Minha conta e Configurações | **Resolvido, com resíduo** | `/learn/profile` redireciona para `/learn/conta`, que reúne conta, turmas (com "Nome na turma"), entrar em outra turma, aparência e dispositivos. Resíduo: o link "Entrar em uma aula" aparece no azul padrão do navegador, e "Cadastro e dispositivos" ainda aparece para quem tem conta. | I0-P6-conta-390, I0-P6-conta-1440 |
| P7 Aula/sessão e termos internos | **Persiste** | Na mesma tela aparecem "Iniciar aula" e "Encerrar sessão", além de "Código da sessão" e "Sair da sessão". A Home mostra "Identificação interna da turma: BD-2A (não é código de ingresso)". "Código administrativo" aparece em Minha conta. | I0-T02, I0-T11, I0-P6-conta |
| P8 Aula abre em Sorteio; diálogos nativos | **Persiste** | A aula abre na dinâmica Sorteio com 0 presentes. "Encerrar sessão" usa `window.confirm`, e ainda há 11 usos de `window.confirm` no front. O limite de 4 h aparece no topo ("00:00:03 / 4h"). | I0-T11, I0-T12 |
| P9 Contadores dominando a primeira dobra | **Persiste** | Turmas mantém 4 contadores, e a Home da turma mantém 5 contadores entre Aulas e Histórico. | I0-T01, I0-P9-turmas, I0-T02 |
| P10 Mensagens alarmantes e perda de sessão | **Resolvido no comportamento** | Depois de reiniciar o backend, aluno e professor continuaram logados (sessão persistente). O texto "Sua sessão de conta foi encerrada ou revogada" segue no código para sessão revogada (`learn/conta`, `StudentAccountAccess`), mas não apareceu no reinício. | I0-P10-aluno, I0-P10-professor |

### Segurança do /join (R-01 de 23/11)

**Parcialmente resolvido.** Digitar no `/join` o nome ou o e-mail de quem tem conta vinculada (Carla) é recusado com "Não encontramos você nesta turma". Para quem só tem cadastro por nome, sem conta (Ana Ribeiro), qualquer pessoa com o código ainda entra no lugar dela. Isso decorre do modelo de identidade declarada, não é regressão.

## Matriz N01 a N10

| ID | Estado | Base |
|---|---|---|
| N01 OIDC, identidade, retorno | Existe; exercitado com OIDC simulado. O retorno foi para `:3000`, então R-27 está resolvido localmente. Google real não verificado. | Execução |
| N02 Link, QR, validade, aprovação | Existe; exercitado: gerar, recuperar, aprovar, sugerir vínculo. Código curto de turma **não existe**. | Execução + código |
| N03 Jornada, liberação, retomada, offline | Liberação e "Próximo conteúdo" exercitados. Offline e bloqueio de etapas não exercitados. | Execução parcial |
| N04 Controles de cópia em blocos de código | **Não existe** no código. Especificado no Notion. | Código |
| N05 Biblioteca, mapa mental, split | Componentes existem (`ContentExplorer`, `LibraryWorkspace`). Não exercitados. | Código |
| N06 Atividades e correção | Existe (v0.13.5). Não exercitado. | Código |
| N07 Arena, nuvem, timer, 4 h | Limite de 4 h visível na aula. Entrada de aluno com conta sem código exercitada. Nuvem e timer não exercitados. | Execução parcial |
| N08 Navegação do Learn | Barra inferior com 4 destinos (Início, Ao vivo, Jornadas, Mais); no desktop, menu lateral com Conquistas, Minha Biblioteca e Minha conta. | Execução |
| N09 Separação professor, aluno e projetor | O projetor mostra só turma, aula, código e QR, sem nomes. Com dinâmicas ativas, não foi exercitado. | Execução parcial |
| N10 Persistência e rollback | A sessão sobrevive ao reinício. Backup e restauração não foram testados aqui (STATUS_ATUAL registra restauração V86 em 01/12). | Execução + documento |

## Implicações para a v0.14

1. **Primeiro fluxo (I2):** a Home da turma do professor, não o ingresso do aluno. O lado do aluno já está bom. O que falta está no professor: pedidos e convite na Home, contadores dentro dos blocos e o vocabulário aula/sessão. Isso cobre P1 (lado professor), P4, P7, P9 e parte do P8.
2. **Decisão de produto pendente (não é design):** a regra `POSSIBLE_DUPLICATE` que manda todo aluno novo para a fila quando a turma tem cadastros só com nome. O redesign mostra o problema melhor, mas não resolve a causa.
3. **Pequenas correções fora do redesign:** trocar `window.confirm` pelo diálogo da aplicação; abrir a aula em "Presença" em vez de Sorteio; corrigir o link sem estilo em Minha conta.
4. **Antes de fechar:** inventariar as flags efetivas em produção (R-15), porque tudo aqui foi visto com as flags ligadas.

## Limites

Sem Google real, WebKit, dispositivos físicos, leitor de tela, zoom manual e projetor físico. Atividades, Biblioteca, nuvem e offline não foram exercitados. A branch local `feat/v014-learn-navigation` não foi vista.
