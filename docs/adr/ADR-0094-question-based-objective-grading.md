# ADR-0094 — Correção determinística e avaliação por questão

- **Status:** Implementação local; integração e homologação de release pendentes.
- **Data:** 2026-11-28
- **Escopo:** Atividades individuais internas; não altera XP nem a avaliação ao vivo da Arena.

## Contexto

Questões objetivas importadas tinham gabarito, mas a entrega dependia da correção manual. TRUE_FALSE não possuía alternativas no pacote v1 e o aluno recebia um campo de texto. A importação por colagem também falhava com entidades de indentação e barras externas de Markdown.

## Decisão

- Avaliar MULTIPLE_CHOICE por ID original e TRUE_FALSE por booleano no servidor, a partir de respostas persistidas e gabaritos bloqueados desde a primeira tentativa. Respostas ausentes recebem zero; texto histórico inequivocamente verdadeiro/falso pode ser avaliado sem reescrever a entrega; outras respostas históricas exigem revisão.
- Executar a preparação da avaliação na mesma transação e sob a mesma trava da finalização normal ou por prazo. Não atribuir XP, não expor gabarito ao aluno. Somente atividades integralmente objetivas, sem rubrica própria ou entrega complementar, passam automaticamente a GRADED.
- Reusar assessment_criteria para notas por questão quando não há rubrica própria: V83 adiciona question_id e automatic. Critérios objetivos recebem pontuação determinística e não podem ser alterados por professor ou IA. Questões de pontuação positiva que exigem avaliação manual permanecem sem nota até revisão. Questões com zero pontos não geram critério numérico.
- Atividades mistas recebem total objetivo + manual no mesmo conjunto de critérios. Rubricas próprias e entregas complementares conservam o fluxo anterior: resultado objetivo exibido separadamente, sem somar rubrica de escopo desconhecido. Entregas não internas não recebem avaliação automática.
- Entregas internas antigas ainda não corrigidas podem materializar critérios na primeira abertura da avaliação; não reabrir GRADED/RETURNED nem substituir critérios existentes. Sem reprocessamento em massa.
- A nota consolidada do aluno segue a publicação explícita de feedback existente. O contrato do participante nunca inclui o gabarito ou os resultados individuais.
- Colagem JSON: tentar parsing estrito primeiro; somente recuperar indentação HTML reconhecida e barras externas ao conteúdo de strings; revalidar o pacote e avisar o docente. Não reparar strings, código, sintaxe arbitrária nem executar conteúdo.

## Consequências e integração

- O esquema V83 é aditivo. V82 está reservado ao trabalho paralelo de publicação interativa; **não aplicar V83 em produção antes de integrar V82**. O teste de migrações nesta branch lista V83 sobre V81; na integração, ajustar a expectativa para incluir V82 e atualizar o contrato/gates, backup e verificação de restore para a versão consolidada. Não promover os gates atuais para GO.
- Reutilizar o serviço de rubricas e exportação existente em vez de criar uma segunda tabela de notas. Critérios objetivos ficam protegidos inclusive contra sugestões de IA.
- Para avaliações legadas com rubrica própria, escopo da rubrica não é inferido. A nota publicada é a da rubrica, sem duplicação.
- Gabarito e respostas continuam sujeitos às regras de autorização e imutabilidade já existentes.

## Validação exigida

Importação por arquivo/colagem, preservação de código, rejeição de sintaxe inválida, IDs embaralhados, booleano falso, ausência de resposta, envio normal e prazo, atividade mista, rubrica própria, proteção contra alteração de notas automáticas, publicação da nota sem gabarito, migração, compatibilidade com revisão assistida e E2E mobile. Homologação física, CI oficial, backup/restore e implantação permanecem gates separados.
