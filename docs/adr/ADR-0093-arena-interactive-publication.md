# ADR-0093 — Publicação contextual de composição interativa na Arena

- Status: proposta em implementação (ativação não autorizada).
- Data: 2026-11-27.
- Relacionadas: ADR-0081, ADR-0087, ADR-0090, ADR-0091.

## Contexto

O material da Biblioteca pode conter slots declarativos e revisões fixadas. A projeção e o participante compartilham o endpoint público contextual por código de sessão; o código não identifica um professor. A autorização existente não deve ser ampliada.

## Decisão

V82 adiciona associações tipadas por publicação, com FK composta, posição e slot únicos, máximo de oito. O manifesto é selado na mesma transação que insere referências e altera o palco. Trigger diferido exige manifesto completo no commit; referências são imutáveis enquanto existe a publicação. O snapshot não copia JSON nem consulta latest. Publicações históricas convencionais mantêm zero vínculos. O checksum textual existente não muda; a identidade contextual é a publicação com seus vínculos selados. Alterar a origem não altera a publicação já fixada.

O serviço mantém locks de sessão e material, CAS, requestId e revogação. A publicação híbrida exige ENABLED, correspondência exata dos slots e validação de cada revisão. A entrega utiliza exclusivamente a publicação ACTIVE, sessão ACTIVE e placement/origem elegíveis; leitura consistente, no-store, sem IDs internos dos simuladores. DELIVERY_ONLY entrega revisões existentes; indisponibilidade ou falha de integridade resulta em estado explícito sem documentos. Nenhuma nota, XP, presença ou conclusão é inferida. O renderer deve isolar estado local por publicação/slot/dispositivo, sem sincronização ou JS arbitrário.

## Consequências

V82 é aditiva, exige validação de upgrade e restore e binário compatível. A exclusão do pai preserva a cascata já existente; nenhuma coleta autônoma é introduzida. A exposição da interface interativa depende de I7.2/I7.3. Nenhuma ativação, merge ou deploy decorre desta ADR. E01/E02 permanecem pendentes até testes e aceite integral.
