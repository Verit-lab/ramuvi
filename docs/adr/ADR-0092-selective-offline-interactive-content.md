# ADR-0092 — Disponibilidade offline seletiva de conteúdo interativo

- **Status:** Proposto; escopo de planejamento revisado autorizado. Implementação e aceite pendentes.
- **Data:** 2026-11-26
- **Escopo:** offline · autorização · UX · progresso (L3)

## Contexto

I6a recusa pacote offline para toda Jornada com qualquer vínculo interativo. Isso protege contra entrega incompleta, mas elimina acesso offline a etapas convencionais em uma Jornada híbrida. ADR-0083 preserva leitor compartilhado, pacote cifrado e mídia de etapas liberadas; revogação depende de reconexão.

## Decisão proposta

- I6b mantém proteção transitória contra download interativo e indica disponibilidade efetiva sem apagar preferência do professor.
- I8 evolui para disponibilidade por etapa: Markdown e mídia autorizados disponíveis offline; simulador independente exige conexão; material híbrido conserva texto/mídia com indicação inequívoca de posição indisponível. Nenhum JSON interativo nos pacotes legados. Não permitir concluir offline etapa que exige simulador ou desbloquear etapas indevidamente.
- Reusar leitor, pacote cifrado e isolamento por conta. Versionar contrato quando necessário e preservar pacotes convencionais legíveis. Ao reconectar, revalidar identidade, acesso, revisão, liberação e elegibilidade de replay; invalidar/atualizar pacotes obsoletos antes de sincronizar progresso. Pacotes já baixados não são revogáveis instantaneamente sem conexão. Política de expiração deve ser explícita e não depender de promessa de apagamento remoto.
- Validar armazenamento disponível, quotas, downloads interrompidos, troca de conta, senha e integridade; não cachear API ou tokens em service worker. Simuladores executáveis offline e persistência de estado local permanecem fora de escopo até decisão específica.
- Não introduzir segundo renderizador ou desativar offline convencional por conveniência.

## Alternativas rejeitadas

Bloquear toda Jornada indefinidamente: regressão pedagógica. Incluir JSON interativo diretamente no pacote legado: contrato de autorização, revisão e replay não validado. Criar leitor separado: duplicação da política de conteúdo.

## Consequências

Exige representação explícita da disponibilidade e compatibilidade dos pacotes; aluno pode ler texto de etapa híbrida sem concluir offline. Revogação permanece condicionada à reconexão. Homologação física Safari/iOS e Android permanece obrigatória.

## Critérios de validação

F01–F05 do ../v0.13.4/ACCEPTANCE_CRITERIA.md.

## Relações

Refina ADR-0073, ADR-0083, ADR-0088 e ADR-0090; não modifica seus contratos já aceitos até implementação homologada.
