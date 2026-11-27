# ADR-0091 — Autonomia das Jornadas e Biblioteca multimodal

- **Status:** Proposto; escopo de planejamento revisado autorizado. Implementação e aceite pendentes.
- **Data:** 2026-11-26
- **Escopo:** domínio · dados · produto (L3)

## Contexto

O editor legado altera o LearningResource original via updateBody; a composição interativa edita o snapshot da etapa. requireLegacyEditable bloqueia o salvamento normal que envia stages. V78 registra posições somente em etapas, não em materiais e snapshots compartilhados. Exportação integral pode perder simuladores e a identidade de um snapshot hoje não inclui vínculos interativos.

## Decisão proposta

- Biblioteca é origem editável; Jornada possui conteúdo local e referências fixadas. Editar etapa não modifica o original. Preservar proveniência de origem/revisão, distinguir personalização efetiva e manter a proteção de cópia e mídia existentes. Atualização a partir do original e salvar como material são ações explícitas e distintas.
- Validar impacto por operação, não bloquear toda a Jornada. Permitir renomeação, inclusão e reorganização seguras; preservar IDs, vínculos, ordem, revisões e progresso. Remoção/revinculação explícita respeita regras de progresso. Reconstrução/overwrite exige snapshot completo de vínculos ou recusa específica antes de alterar dados.
- Atualizações de simulador em rascunhos mantêm CAS e seleção em lote. Para etapa publicada, permitir somente se provar ausência de estudo iniciado por qualquer principal autorizado e serializar verificação com start/complete, mudança de revisão e publicação; caso contrário bloquear e oferecer alternativa. Não alterar progresso histórico nem forçar latest.
- Composição multimodal na Biblioteca: criar relações tipadas material→revisão e snapshot compartilhado→revisão, além das relações etapa→revisão existentes. FK composta, posições ordenadas e validação de slots; preferir tabelas específicas à referência polimórfica sem FK. Não escolher número de migration antes da implementação. Revisão do material e identidade de snapshot incluem mapa ordenado de vínculos/hashes, mesmo com texto inalterado. Nenhuma cópia de JSON por posição.
- Importação integral/estruturada e exportação devem transportar posições, preservando identidade das instâncias e revisões; remapear slots de modo determinístico se reunir etapas. Reusar mídia e contratos existentes. Não exportar simulador isolado como texto vazio. Edição de origem não altera Jornadas ou itens salvos.
- Compartilhamento VIEW/SAVE segue token/permissão/expiração/revogação existentes; Biblioteca pessoal autoriza pelo titular e snapshot, não pela matrícula. Revogação impede novos acessos por link, itens previamente salvos seguem a política vigente. Nenhum acesso global por hash/UUID. Sem GC, fusão automática de identidades, deduplicação física global ou refatoração geral do armazenamento.

## Alternativas rejeitadas

- Atualizar todas as Jornadas automaticamente: destrói personalização e estabilidade pedagógica.
- Copiar JSON em cada snapshot: redundância e inconsistência.
- Bloquear toda edição de Jornada vinculada: impede fluxo normal.
- Editor genérico de blocos ou novo domínio de aprendizagem: custo sem necessidade demonstrada.

## Consequências

Mais caminhos de persistência e autorização a testar; identidade de snapshot e proveniência precisam evoluir sem quebrar materiais convencionais. Locks e CAS devem cobrir operações concorrentes. Limites iniciais preservados; medir crescimento e considerar retenção somente com inventário e aceite próprios.

## Critérios de validação

C01–C05 e D01–D05 do ../v0.13.4/ACCEPTANCE_CRITERIA.md.

## Relações

Refina ADR-0084, ADR-0087, ADR-0088 e ADR-0089; preserva ADR-0081 (mídia) e contratos de compartilhamento existentes. ADR-0090 define publicação/entrega. Sem migrações implementadas nesta decisão.

## Evidência parcial I6c.1 — 27/11/2026

Implementados edição local dos snapshots convencionais e leitura efetiva no editor consolidado, preservação da revisão de origem, confirmação de refresh divergente, controle de versão no cliente novo e guarda estrutural específica para etapas vinculadas. Rascunhos permitem reorganização; em publicados com progresso/liberação/conclusão automática preservam-se regras e sequência, com acréscimos compatíveis. Lock da Jornada compartilhado pelas escritas de progresso. A divergência em relação ao original atual é informativa, não uma prova de edição histórica. Sem mudança de schema. Edição de texto/revisão em composição publicada continua bloqueada por V79; reconstrução e I6d ainda pendentes. Testes e limites registrados em RELEASE_CANDIDATE.md. Status Proposto, sem ativação.

## Evidência parcial I6d.1 — 27/11/2026

V80 implementa referências tipadas de materiais da Biblioteca às revisões V77; edição atômica com CAS da revisão do material, preservação de conteúdo/ordem e avanço de revisão para mudança exclusivamente de vínculos. Reuso integral copia referências às etapas em rascunho, mantendo pins anteriores e sem copiar JSON. A divisão estruturada de híbrido permanece integral por proteção; não há ainda identidade multimodal de snapshot compartilhado, hash textual redefinido, exportação híbrida ou nova autorização pública. A UI reaproveita o editor contextual e o leitor Markdown; testes backend e TypeScript aprovados. Backup/upgrade persistente e E2E bloqueados nesta rodada. Ver RELEASE_CANDIDATE.md. Status Proposto, sem ativação.

## Evidência parcial I6d.2–3 — 27/11/2026

Exportação de etapa/integrais mantém pins, com remapeamento determinístico de marcadores canônicos e limite de oito por material; divisão estruturada exige partição exata dos slots. V81 implementa FK de snapshots compartilhados às revisões imutáveis e checksum de representação que inclui pins/hashes. VIEW/SAVE e Biblioteca pessoal reutilizam autorização existente; snapshot não segue latest, revogação não apaga itens salvos. HTTP com OIDC sintético e PostgreSQL validado. Proteção de composição publicada mantida, nova Jornada em rascunho é alternativa; sem novo contrato de edição pós-publicação. Não há prova de upgrade populado V81/restore, E2E ou cobertura integral dos critérios B/C/D. Status Proposto, sem ativação. Ver RELEASE_CANDIDATE.md.
