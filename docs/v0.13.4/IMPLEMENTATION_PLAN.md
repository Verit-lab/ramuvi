# v0.13.4 — Interactive Learning

Baseline: 5146c7f, v0.13.3 integrada. Escopo aprovado: iniciar desenvolvimento dos simuladores autocontidos, sem antecipar identidade, IA ou redesign global. Fonte canônica técnica: GitHub. Governança documental consultada no Notion (404f3eb198c381938ac5da64f51c18b1). ADR-0085 proposta.

| Incremento | Entrega | Estado |
|---|---|---|
| I0 | Auditoria, modelo de ameaça, ADR proposta | Implementado neste incremento |
| I1 | Contrato inicial: arquivo UTF-8 único, hash, relatório de compatibilidade | Inspeção inicial, sem persistência |
| I2 | Runtime isolado, origem própria e testes de segurança | Pendente |
| I3 | Importação e armazenamento com autorização contextual | Pendente |
| I4 | Preview/gerenciamento Biblioteca | Pendente |
| I5 | Reuso e snapshots em Jornada | Pendente |
| I6 | Leitor do aluno, acesso e fallback offline | Pendente |
| I7 | Eventos versionados e controlados, sem avaliação confiável | Pendente |
| I8 | Acessibilidade/responsividade | Pendente |
| I9 | CI, auditoria, rollback e homologação | Pendente |

## Critérios para I1

- Não executar, buscar URLs ou reescrever o documento. SHA-256 sobre bytes originais.
- Recusar tamanho acima do limite, UTF-8 inválido e conteúdo vazio.
- Relatar dependências declaradas externas e elementos incompatíveis.
- A inspeção não analisa semanticamente CSS/JavaScript e não prova segurança; compatibilidade não é aprovação de execução.
- Nenhum endpoint, migration, nova dependência, CSP alterada ou mudança de versão nesta fatia.

## Critérios de release

- Contratos anteriores preservados; origem e política de runtime autorizadas.
- E2E real de isolamento, privacidade, comunicação, reuso, mobilidade, leitor e fallback offline.
- CI oficial verde no SHA definitivo; backup, rollback e aceite humano. Não antecipar tag/versão do produto antes do fechamento.

## Evidências iniciais

26/11/2026: `mvn -B -ntp -Dtest=InteractiveDocumentInspectorTest,HtmlStaticPolicyTest test`: 8/8 aprovados (4 novos testes e 4 do contrato HTML estático). Não equivale a validação de sandbox. Nenhum HTML ativo é servido pela aplicação.
