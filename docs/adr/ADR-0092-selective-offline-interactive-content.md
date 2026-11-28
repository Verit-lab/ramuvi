# ADR-0092 — Disponibilidade offline seletiva de conteúdo interativo

- **Status:** Proposto; I8.1/I8.2 implementadas e validadas localmente. I8.3 com correções locais e validação parcial; aceite integral pendente.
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

## Detalhamento do contrato I8.1 (27/11/2026)

- Não alterar V82. O endpoint legado GET /api/student-account/study/offline/journeys/{journeyId} continua a entregar schema 2 para Jornadas convencionais e rejeita bindings ou marcadores interativos, inclusive órfãos. O manifesto v3 é opt-in por GET /api/student-account/study/offline/journeys/{journeyId}/v3. A capacidade anuncia schemaVersions [2,3]. As flags de identidade/offline existentes continuam necessárias.
- O DTO offline v3 é independente do DTO de estudo online; não consulta revisões de simuladores, não contém documentJson, pins ou IDs de simulador. A leitura usa REPEATABLE_READ na fronteira transacional externa e mantém matrícula, opt-in, capítulos liberados, 80 conteúdos, 2 milhões de caracteres, 50 MiB de mídia e prazo nominal de sete dias. FULL: corpo convencional; PARTIAL: corpo de Markdown híbrido e mídia; ONLINE_ONLY: sem corpo/mídia. Marcadores malformados ficam ONLINE_ONLY, marcadores órfãos válidos são PARTIAL quando há leitura. Um pacote sem texto liberado retorna 409. A descrição de etapas não liberadas permanece apenas na árvore da Jornada, sem conteúdo no manifesto.
- completionAllowed é verdadeiro somente para FULL, CONTENT, MANUAL e sem atividade associada. A revisão SHA-256 usa campos com comprimento prefixado, inclui identidade de etapa/Jornada/matrícula, configuração, versão efetiva e conteúdo. Edições de metadados podem invalidar a revisão conservadoramente.
- POST /api/student-account/study/offline/journeys/{journeyId}/v3/contents/{contentId}/complete recebe {revision}. A mesma transação adquire lock da Jornada, revalida matrícula, opt-in, conteúdo liberado e revisão, estabiliza a matrícula e a origem por lock compartilhado e só então registra progresso convencional. 400 para revisão malformada; 409 para revisão divergente, bloqueio ou modalidade não elegível; 403/404 para perda de acesso/opt-in. Repetição de conclusão válida não grava novo progresso nem reavalia conquistas.
- O hash é uma precondição de consistência, não assinatura, comprovante de emissão/download ou evidência de tempo de estudo. O vencimento de sete dias continua sendo política de leitura do pacote no cliente; não é atestado temporal no replay. O endpoint de conclusão online continua autodeclaratório conforme contrato existente; não é possível distinguir um cliente legado que o chame de uma conclusão online legítima. I8.2 deve migrar o fluxo de replay para a nova rota e jamais reenviar pendentes v1/v2 sem revisão como se fossem v3. Preservar leitura dos pacotes antigos e orientar resolução explícita online, sem descarte silencioso. Não promover o backend isoladamente como correção integral do fluxo offline.
- Frontend I8.2: usar v3 explícito, exibir estado e placeholder, manter v1/v2 legíveis, validar manifesto local e comparar revisão de origem e destino antes de sincronizar. Não substituir pendentes não confirmados, não chamar /complete online em fallback. Tratar conflitos e revogação sem prometer apagamento remoto; manter SW sem cache de APIs. Confirmar política para cliente/PWA desatualizado durante rollout. I8.3 valida acessibilidade, quota, integridade, expiração, reinicialização e dispositivos físicos.

## Detalhamento do cliente I8.2 (27/11/2026)

- Downloads novos exigem capability schemaVersions incluindo 3 e GET v3 explícito. Não há fallback para replay online ou download v2. Leitor e IndexedDB v1 (versão de banco 2) permanecem; v1/v2 são legíveis, mas novas conclusões exigem atualização. A fronteira de validação do manifesto recusa estados/IDs inconsistentes, revisão malformada, payload interativo e mídia fora de etapas elegíveis; pacote cifrado valida também namespace de conta, versão, prazo e mapa de pendências.
- `pending` conserva IDs; `pendingRevisions` conserva exclusivamente a revisão original no instante da conclusão. A comparação no cliente filtra as tentativas; o POST v3 é a autoridade. Pendências antigas ou conflitantes não ganham revisão automaticamente nem desaparecem ao atualizar; o aluno pode revisar a Jornada online ou remover explicitamente a pendência local. A confirmação do servidor é persistida individualmente. Um 409 de replay preserva a pendência. Um 409 do manifesto bloqueia leitura até nova autorização; 403/404 do manifesto autenticado remove o pacote conforme política existente e comunica quantas pendências não sincronizadas foram removidas. Erros de capability (servidor antigo) não provocam remoção do pacote.
- SafeMarkdown recebe mapa interativo vazio; simulação não é montada. Avisos distinguem leitura parcial de etapa online-only. Botão de concluir somente em FULL elegível e não concluído. Mídia local limitada ao manifesto; atualização usa mesma chave para manter a cópia anterior íntegra em caso de interrupção do download. Commit da nova versão e poda de mídias não autorizadas são atômicos no IndexedDB. Ao obter novo manifesto durante sincronização, bloqueia leitura antiga até commit. Validação de concorrência entre abas, quota, descarte de linhas órfãs após interrupção e expiração com leitor já aberto ficam para I8.3; não prometer revogação instantânea offline.
- SW incrementado para v0.13.4-offline-2, API continua fora do cache. Compose passa a encaminhar a flag offline existente, default false. Nenhuma ativação de produção. CI inclui o caso WebKit I8.2; evidências locais de navegador usam mock de API em Chromium e pacote semeado cifrado em WebKit. Não equivalem a fluxo OIDC real no navegador ou homologação em dispositivo físico. Clientes desatualizados que ainda possuem o leitor antigo e o endpoint autodeclaratório online permanecem risco de rollout; mitigar e verificar em I8.3/I9 antes de GO.

## Refinamento I8.3 (27/11/2026)

CAS local usa versão observada do pacote (IV já existente) dentro da transação de escrita, sem alterar schema/cipher; conflito exige reabrir. Sinalização entre abas e checagem periódica bloqueiam leitores obsoletos, expiração interrompe leitura aberta; o servidor permanece autoridade de autorização. Mídia nova é cifrada e preparada em memória (manifesto limitado a 50 MiB), então manifesto/mídias/poda são gravados juntos. Isso reduz linhas órfãs novas, não promete limpeza global das antigas. Limite de memória, custo do polling, falha de quota durante commit, revogação concorrente, clientes antigos e homologação física precisam de evidência adicional. Não promover até fechamento do plano vigente; ADR continua Proposed.

## Refinamentos I8.3-A–D (27/11/2026)

- Revalidar a conta antes e depois do manifesto/mídia e antes de replay; conferir a versão observada antes de cada escrita. Para browsers com Web Locks, serializar download/atualização/replay/remoção por pacote; sem suporte, conservar CAS transacional (não prometer a mesma exclusão mútua durante chamadas HTTP). BroadcastChannel e checagem em foco/visibilidade, com fallback de 30s na aba visível; temporizador de expiração associado ao prazo, sem alterar o relógio a cada segundo.
- Se o manifesto atualizado retirar/alterar conteúdo previamente legível, política de cópia ou mídia autorizada, persistir bloqueio de leitura antes de nova gravação; um refresh aditivo interrompido conserva a cópia anterior. 403/404 autenticado remove o pacote e avisa sobre pendências, 409 bloqueia leitura preservando pendências. Falha de gravação do bloqueio impede leitura na aba corrente; não garante invalidação persistente/entre abas sem escrita possível.
- Commit de manifesto, mídia e poda usa transação real do IndexedDB; erro de quota injetado no put de mídia comprova rollback nesse cenário, não armazenamento físico cheio. Mídia cifrada reutilizada é autenticada e conferida em tamanho; reparo exige novo download autorizado. Limite de 50 MiB continua, pico de memória ainda não medido.
- SW v0.13.4-offline-3 responde 426 no-store a manifesto v2 e conclusão online legados quando iniciados pelo leitor offline sob seu controle. Estudo online convencional e API v3 mantêm os contratos; API não é armazenada no cache. Só substituir shell após precache completo; aviso existente de atualização, sem reload forçado durante operações do aluno. Este controle é mitigação de compatibilidade, não autorização do servidor; cliente anterior sem SW atualizado pode continuar chamando a conclusão online autodeclaratória. Decisão de rollout/aceite residual obrigatória antes de GO; não alegar bloqueio universal de replay legado.
- Teste opt-in SelectiveOfflineBrowserIT exercita navegador real, backend/PG17 e OIDC sintético com endpoint apenas de teste. Adicionado à CI. Sem novo schema, dependência ou alteração da flag default. ADR continua Proposed; CI e dispositivos físicos pendentes.

## Alternativas rejeitadas

Bloquear toda Jornada indefinidamente: regressão pedagógica. Incluir JSON interativo diretamente no pacote legado: contrato de autorização, revisão e replay não validado. Criar leitor separado: duplicação da política de conteúdo.

## Consequências

Exige representação explícita da disponibilidade e compatibilidade dos pacotes; aluno pode ler texto de etapa híbrida sem concluir offline. Revogação permanece condicionada à reconexão. Homologação física Safari/iOS e Android permanece obrigatória.

## Critérios de validação

F01–F05 do ../v0.13.4/ACCEPTANCE_CRITERIA.md.

## Relações

Refina ADR-0073, ADR-0083, ADR-0088 e ADR-0090; não modifica seus contratos já aceitos até implementação homologada.
