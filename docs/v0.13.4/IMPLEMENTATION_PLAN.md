# v0.13.4 — Interactive Learning | Plano de implementação vigente

- Revisão do planejamento: 2026-11-28 (fechamento da linha 0.13).
- Baseline Git local: 609837fe36c7c64c9dd5e355a0cf63af70842a79, merge PR #187; branch feature/v0134-i7-projection com alterações I7–I8.3 não commitadas. Head remoto e VPS não reconfirmados nesta revisão. Produção v0.13.3 (5146c7f) é evidência histórica, não estado atual confirmado.
- Schema local V82: testes PostgreSQL e upgrade/restore sintético V81→V82 com dados e mídia realizados; cadeia representativa desde o schema efetivo da VPS e binário de recuperação compatível continuam pendentes.
- Estado: EM DESENVOLVIMENTO, NO-GO para publicação. Alvo de encerramento proposto: v0.13.4 como última release planejada da série 0.13, sem criar v0.13.5 para pendências já conhecidas; hotfix futuro apenas se necessário. Não mudar versão/tag por conveniência.
- Diretriz: fechar o escopo contratado, estabilizar, congelar funcionalidades, auditar, corrigir, homologar e só depois publicar. Redesign amplo 0.14 e novas funcionalidades fora de escopo.
- Governança: GitHub é fonte técnica canônica; Notion guarda decisões e síntese. Aplicar architecture-evolution v0.2.0, G0–G5, por fatia. Este plano autoriza somente planejamento (A0), não commit, push, merge, deploy, manipulação de dados reais, flags ou instalação de rotinas.
- Este documento contém o plano técnico detalhado e o plano de fechamento abaixo. ACCEPTANCE_CRITERIA.md mantém critérios sem flexibilização; RELEASE_CANDIDATE.md registra evidências. Nenhuma declaração de PASS por inferência.

## 1. Objetivo e invariantes

Consolidar a Biblioteca como acervo vivo de recursos educacionais e a Jornada como experiência pedagógica autônoma. Suportar Markdown, mídia, simuladores independentes, materiais híbridos e atividades existentes no mesmo domínio. O original pode ser editado na Biblioteca; a Jornada preserva snapshot textual e referências a revisões imutáveis, sem duplicar JSON por uso. Atualizações são explícitas, com comparação/impacto e preservação do progresso. Estado de simulador local por instância; conclusão manual da etapa pelo mecanismo existente, sem nota, XP, presença ou progresso inferido da interação. Não alterar a semântica das atividades avaliativas existentes.

Sem execução de HTML/JS arbitrário, permissões globais por UUID, relaxamento de CSP, nova autenticação, editor genérico de blocos ou multi-tenancy nesta release. Sem exclusão automática de revisões, deduplicação física global ou refatoração de todo o Markdown. Não confundir feature flag de autoria/publicação com entrega de conteúdo existente. Preservar histórico, contratos anteriores, autorização por contexto, mídia e recuperação.

## 2. Roadmap vigente

| Incremento | Entrega | Estado |
|---|---|---|
| I0–I6a | Diagnóstico, contrato, revisões, renderer, composição e prévia | Implementados; revisão dos contratos herdados no fechamento |
| I6b | Publicação e estudo online | Implementado até V79; B01–B10 residuais, inclusive recuperação |
| I6c | Autonomia e gestão das Jornadas | Implementado no escopo local; C01–C05 a reconciliar por evidência |
| I6d | Biblioteca multimodal, compartilhamento/exportação | Implementado até V81; D01–D05 residuais, concorrência, mídia e recuperação |
| I7 | Arena, publicação interativa e projeção | Implementado V82; E01/E02 e aceite residual |
| I8.1 | Backend offline seletivo | Implementado; evidências HTTP/PG sintético |
| I8.2 | Frontend offline v3 | Implementado; navegador e contrato testados separadamente |
| I8.3 | Robustez, compatibilidade, acessibilidade, homologação | A–E implementadas no escopo local; 25 E2E aprovados/17 skips (4 novos de acessibilidade); F01–F05 sem aceite integral, dispositivos físicos pendentes |
| I9 | Integração, regressões, medição e freeze | A reconciliada; C residual ampliada (seletor antigo corrigido, rerun bloqueado); D baseline medido e lote validado em IT, pós-otimização pendente; E bloqueada |
| I10 | Auditoria independente | Pendente |
| I11 | Correção de achados | Pendente |
| I12 | CI exata, recuperação, aceite, merge, release e deploy | Pendente; autorizações separadas |

Melhorias da Arena já implementadas no baseline: som local do cronômetro e importação JSON por arquivo/colagem. Manter regressões e aceite físico de áudio no I9/I12.

## 3. I6b — publicação e estudo online (L3)

### I6b.0 — Caracterização e contrato de ativação

Antes de mudar a proteção V78, escrever testes negativos para flag OFF, etapa indisponível, matrícula revogada, IDs cruzados, progressão indevida e leitura por binário antigo. Registrar ADR-0090 como Proposta, sem presumir aceite operacional.

Adotar três capacidades semânticas: AUTORIA, PUBLICACAO e ENTREGA, com política centralizada e exposição apenas do necessário na UI. OFF de autoria/publicação não desliga entrega previamente autorizada. Proposta de configuração: modos DISABLED (sem novas operações, entrega indisponível explicitamente), AUTHORING (prévia e edição, sem publicar), ENABLED (autoria/publicação/entrega), DELIVERY_ONLY (entrega de publicados, sem autoria/publicação), DELIVERY_SUSPENDED (interrupção de entrega e conclusão, sem novas publicações). Não criar cinco flags; escolher configuração mínima que represente a matriz e documentar transição. Compatibilidade da flag atual: false não pode liberar criação/publicação; true legado não deve liberar publicação sem configuração/gate explícito. Alteração de modo precisa considerar Jornadas já publicadas. Não apresentar conteúdo interativo como vazio; bloquear start/complete de etapa indisponível e informar motivo. Não invalidar progresso histórico ou bloquear conteúdo convencional.

### I6b.1 — Publicação atômica

Arquivos principais: JourneyService, JourneyInteractiveCompositionService, JourneyRepository, JourneyStage, InteractiveSlots, InteractiveResourceService; migration V79 proposta e scripts de linhagem/backup/restore/CI.

- Validar composição em transação sob lock da Jornada antes de transicionar DRAFT para PUBLISHED: slots exatos e ordenados, ausência de marcadores órfãos (inclusive sem vínculos), modalidade CONTENT/MANUAL, referências existentes e íntegros SHA/contrato, máximo 8 posições/etapa e 64/Jornada. Preservar vínculos de recursos arquivados e rejeitar novos vínculos a arquivados.
- Substituir apenas a função/trigger transitória de publicação por contrato de versão explícito. Proposta: marcador de compatibilidade de publicação gravado na mesma transação por código ciente do contrato, com guardas SQL para transição e integridade referencial. Validar forma concreta com teste de binário antigo; não tratar marcador como segredo ou prova de autorização. Preservar triggers de integridade, ampliar para DELETE/alteração publicada quando necessário. Não reescrever V77/V78.
- Garantir corrida edição/publicação, locks ordenados Jornada → recurso, CAS e rollback sem alteração parcial. Validar também caminhos de publicação indiretos. API de professor mantém CSRF, escopo existente single-operator e no-store.
- V79 criada no I6b.1 com proteção e atualização da cadeia exata de contratos de release e restore. Revisar scripts que hoje exigem zero publicados vinculados; substituir por verificação dos invariantes, não apagar teste. Schema final dependerá das migrations efetivamente necessárias no I6d/I8.

### I6b.2 — Autorização e entrega

Reutilizar JourneyStudyService e seus controllers. Em conta OIDC, resolver issuer/subject no servidor e matrícula ativa autorizada; não conceder acesso via resgate legado de código. Para device claim legado já válido, preservar escopo e política existentes, sem reativar bootstrap 410, sem fallback implícito nem nova credencial. Prévia docente só ROLE_TEACHER. A leitura verifica identidade → Jornada publicada → autorização → etapa pertencente à Jornada → disponibilidade pedagógica → revisão exata. Nunca receber resourceId do aluno como autorização.

Revisar fronteira transacional em VerifiedStudentStudyService/JourneyStudyService: isolamento efetivo na transação externa, consulta consistente de acesso/estado/slots, inclusive revogação concorrente (definir ponto de autorização por requisição; não prometer revogação retroativa de dados já entregues). No-store/private em todas as respostas de conteúdo/progresso sensíveis, incluindo controller legado e erros pertinentes; SW não intercepta API. Verificar navegação/logout/troca de conta, requisição atrasada e renderização de estado antigo. Nenhuma alteração de autenticação/crypto sem decisão específica.

Contrato aditivo: DTO de detalhe existente com lista interactive de slot, revision, documentJson; servidor não expõe revisões não autorizadas nem payload no índice da Jornada. No modo suspenso usar resposta explícita com erro/estado de indisponibilidade (contrato HTTP e UX), não lista vazia como substituto de sucesso. Limites atuais 64 KiB por revisão e 8 slots significam até 512 KiB de JSON interno por etapa antes de escaping/Markdown/metadados; medir tamanho UTF-8 serializado, aplicar limite de resposta/validação de composição compatível com o máximo permitido e não gerar payload de todos os capítulos. Não impor meta de latência sem baseline.

### I6b.3 — Leitor e progresso

Evoluir JourneyContentReader/SafeMarkdown/SegmentedMarkdown, JourneyCompositionDialog, JourneyManager e contratos study-api. Leitor único, instâncias identificadas por etapa/slot/revisão, reset independente, mídia existente e navegação acessível. Renderizar só a partir do mapa autorizado; marcador Markdown não consulta recursos. Marcador sem vínculo, revisão inválida ou renderer incompatível geram indisponibilidade explícita, sem progresso; nenhum código importado executado. Não persistir estado individual do simulador nesta fase. Conclusão manual via endpoint existente; bloquear start/complete para etapa interativa indisponível e respeitar liberação/ordem conforme contrato atual. UI docente apresenta validação e motivo antes de publicar.

### I6b.4 — Cercar integrações incompletas sem interromper o estudo online

Exportação/salvar à Biblioteca, reconstrução/overwrite, compartilhamento fora de contexto, projeção não suportada e download offline interativo devem retornar mensagem/erro explícito, antes de gravar dados ou omitir vínculos. Guardas por operação, não por toda a Jornada quando houver caminho comprovadamente seguro. Sem perda silenciosa de texto ou simulador. Compartilhar material convencional continua igual. Preservar preferência offline do professor e mostrar disponibilidade efetiva distinta. Guardas transitórias têm sucessores I6c/I6d/I7/I8, não constituem funcionalidade final.

### I6b.5 — Aceite e fronteira de rollback

Executar critérios B01–B10 em ACCEPTANCE_CRITERIA.md. Testar estudo publicado real em ambiente sintético com conta verificada/matrícula, device autorizado quando suportado e controles negativos; ambos os leitores Chromium/WebKit. Ensaiar upgrade V76 → V78 → V79 (quando criada) com dados representativos e verificadores de banco/mídia. Antes de publicar dados incompatíveis em produção, exigir binário de recuperação ciente do contrato ou manutenção que bloqueie todos os caminhos de acesso antigos (API, preview, offline, projeção, workers), não apenas UI. Bloquear deploy de binário incompatível após primeira publicação; fallback operacional primário DELIVERY_ONLY ou DELIVERY_SUSPENDED/roll-forward. Restaurar dump somente sob incidente, aceitando RPO/perda de escritas explicitamente; não é rollback normal. Sem migração destrutiva.

GO local para I6c somente com evidência dos B01–B10. NO-GO para ativação real.

## 4. I6c — autonomia e gestão de Jornadas (L3)

Aplicar ADR-0091. Substituir requireLegacyEditable genérico por validação de impacto da operação. Testar caminhos de update normal (envia stages), refresh, updateStageContent, updateMarkdown e reconstrução/overwrite. Preservar IDs, slots, ordem e revisões das etapas não alteradas. Título, descrição, inclusão e reordenação permitidos conforme regras pedagógicas atuais; remover/revincular exige ação explícita e ausência de progresso impeditivo. Não eliminar histórico de etapa, alterar conclusão ou desbloquear sequência por efeito colateral. Se ordem ou liberação afetar progresso já iniciado, preservar regras existentes e recusar operação incompatível.

Unificar semântica de texto: editar etapa atualiza apenas snapshot local; Biblioteca original não muda. Manter proveniência de origem/revisão, distinguir conteúdo editado localmente (hash do snapshot efetivo ou indicador derivado, sem simular revisão da Biblioteca). Atualizar a partir da Biblioteca é operação explícita com comparação e confirmação de sobreposição. "Salvar como material" é operação separada. Não duplicar LearningResource só por edição; conservar mídia, formato, proteção contra cópia e metadados relevantes conforme ADR-0084. Revisar importação/estrutura: preservar vínculos por identidade ou bloquear somente operação que não consegue preservá-los; snapshot de overwrite deve incluir referências antes de permitir reconstrução. Não usar detach como fluxo normal.

Atualização de revisão publicada: proposta conservadora, apenas etapa sem estudo iniciado por qualquer principal autorizado, sob transação/lock com start/complete e CAS da revisão e Jornada; verificar também progresso legado e tentativas relevantes. Se não for possível provar ausência de uso, manter bloqueio e oferecer nova Jornada/edição futura. Rascunhos continuam atualizáveis individualmente/em lote. Não reescrever nota/XP, progresso ou revisões históricas. Não criar sistema genérico de merge textual nesta release.

Aceite C01–C05: edição normal com simuladores não falha por vínculo irrelevante; original permanece intacto; mudança incompatível é rejeitada atomicamente; atualização publicada segura ou bloqueio justificado; regressão de Jornada convencional.

## 5. I6d — Biblioteca multimodal (L3)

Aplicar ADR-0091. Implementar composição também no material original da Biblioteca e no snapshot imutável compartilhado, com associações tipadas por contexto (material, snapshot, etapa) e FK composta para revisão existente. Preferir tabelas específicas a FK polimórfica sem integridade; nomes/migrations somente após mapear contratos de LearningResource, LibraryShareService, StudentLibraryService, JourneyLibraryExportService, importação integral/estruturada e mídia. Edição do material muda sua referência corrente, não as Jornadas ou itens salvos. Revisão material deve avançar quando composição muda, mesmo se Markdown for igual; identidade do snapshot deve incluir o mapa ordenado de vínculos e hashes, não só texto. Não copiar JSON em cada snapshot. Preservar o leitor compartilhado.

Fluxos: criar material híbrido na Biblioteca; inserir integralmente ou segmentar em Jornada, distribuindo slots sem perder/duplicar relações; salvar Jornada/etapa de volta à Biblioteca com mapeamento de slots únicos e preservação de instâncias; compartilhar VIEW/SAVE com token/permissão/expiração/revogação atuais; Biblioteca pessoal verifica titularidade do item e snapshot. Revisão de simulador fixada no material/snapshot, com atualização explícita na Biblioteca. Proibir exportação de simulador isolado como Markdown vazio: reutilizar original ou oferecer representação composta compatível. Links expirados/revogados não autorizam novas leituras; itens já salvos seguem política vigente, sem depender da matrícula ou ampliar privilégios. Não criar consulta pública por hash/UUID. Locks, CAS, mídia, limites, transações e deduplicação de identidade devem cobrir todos os caminhos, inclusive importação, arquivamento, origem removida e compartilhamento concorrente.

Aceite D01–D05: round-trip Biblioteca → Jornada → Biblioteca mantém semântica, revisões e ordem; mesmo recurso em múltiplos slots mantém estado separado; compartilhar/salvar não duplica payload; nenhuma referência fora do contexto; nenhuma regressão de compartilhamento convencional. Se a implementação exigir esquema além de V79, atualizar linhagem, teste de restore e gates no mesmo incremento. Sem GC.

## 6. I7 — integração pedagógica e Arena (L3)

Baseline de implementação: 609837f (PR #187 integrada; CI pós-merge aprovada). Escopo A2 local; merge, ativação e deploy são gates separados. Preservar ADR-0090, 0091 e 0081. A entrega pública existente por código de sessão também é utilizada pelo leitor do participante: não presumir que o endpoint distingue projetor de aluno. Qualquer alteração deve preservar essa fronteira, sem ampliar acesso a outros materiais ou revisão global.

### I7.0 — caracterização e desenho do contrato

- Mapear MaterialPublicationService/Controller, LiveStageService, placements, leitor de projetor/participante, eventos e política central de capacidades. Confirmar lock de sessão/origem, snapshot e revogação. Caracterizar recusa de híbrido (incluindo slots órfãos) e regressão convencional; testar ausência de escrita/publicação parcial.
- Decisão proposta: interação local em cada leitor autorizado; nenhuma sincronização de valores, evento novo, telemetria acadêmica, iframe ou JavaScript arbitrário. Não confundir código de sessão com identidade docente. Se o acesso público existente não atender à política, manter recusa explícita e documentar alternativa antes de alterar autorização.

### I7.1 — snapshot de projeção e publicação contextual

- Propor ADR específica se houver novo contrato de persistência. Preferir associação específica da publicação com FK composta para revisão, posição/slot únicos e imutabilidade; não duplicar JSON, não resolver latest. Migration aditiva somente se necessária, nunca editar V77–V81. Atualizar linhagem, restore, gates e CI no mesmo incremento.
- Sob locks existentes, validar autorização/placement, modo ENABLED, slots canônicos e correspondência exata com pins da origem, revisões/hash/contrato, limite de oito posições e segurança do Markdown. Persistir snapshot e referências atomicamente antes de expor palco; preservar CAS/idempotência. Rejeitar incompatibilidades sem revogar material anterior. Manter fluxo convencional e comportamento de revisão arquivada já fixada.

### I7.2 — entrega e renderização

- Resolver somente publicação ACTIVE da sessão ACTIVE autorizada, com placement e origem elegíveis; leitura consistente da versão do palco, corpo e pins. Retornar DTO aditivo contextual, sem identificadores internos de simulador, sem cache e sem credenciais docentes. DELIVERY_ONLY entrega pins existentes; modos indisponíveis exibem placeholder explícito, preservando texto. Falhas de integridade não entregam payload parcial.
- Reusar renderer declarativo existente, estado isolado por slot/publicação/dispositivo; preservar estado local durante navegação de âncora, limpar ao trocar publicação, sessão ou perder autorização. Preservar leitor convencional, mídia autorizada, links desabilitados e CSP. Não expor execução de HTML/JS.

### I7.3 — validação e fechamento

- PostgreSQL/HTTP: modos, sessão inválida/encerrada, outra sessão, troca/retirada, origem arquivada, pin imutável após atualização, repetição/CAS concorrente, no-store, falha atômica, nenhum efeito acadêmico e regressão convencional.
- E2E Chromium/WebKit: dois projetores e participante conforme contrato vigente, estados/reset independentes, âncoras, reconexão, substituição e encerramento, ausência de payload antigo, teclado e foco. Não confundir browser emulado com aceite físico.
- Executar testes focados, regressão completa e revisão independente; registrar evidências por SHA em RELEASE_CANDIDATE.md. E01/E02 somente PASS com evidência integral. Sem ativação até resolver gates residuais de recuperação e segurança; I8 inicia após contrato I7 estabilizado.

**Checkpoint local 27/11/2026:** I7.1/I7.2 implementadas; I7.3 com E2E real e simulado 4/4, modos HTTP, upgrade V81→V82 e restore populado aprovados. Falha de reconexão corrigida, expectativa histórica V81 atualizada e teste reexecutado. Revisão independente, CI oficial e aceite físico/operacional ainda abertos. Evidências em RELEASE_CANDIDATE.md. Sem ativação ou promoção.

## 7. I8 — experiência, acessibilidade e offline seletivo

Aplicar ADR-0092. Preservar pacote convencional, cifragem, isolamento por conta e opt-in docente. Disponibilidade por etapa: texto/mídia liberados continuam baixáveis; etapa exclusivamente interativa indisponível offline; híbrida oferece texto/mídia com placeholder e indicação de conexão; nenhuma conclusão offline de etapa que exige simulador. Não reclassificar conteúdo bloqueado como disponível; não inserir JSON de simulador nos pacotes legados. Versionar contrato quando necessário; manter leitor legado de pacotes convencionais, política de pacote antigo, mudança de revisão e revalidação online. Pacotes já baixados não são revogáveis instantaneamente sem conexão; na reconexão invalidar/atualizar e impedir replay de progresso indevido. Não prometer revogação remota offline. Validar quotas e pacote parcial/armazenamento insuficiente. Acessibilidade: teclado, leitor de tela, foco, controles nativos, temas, zoom 200%, mobile e tablet. Aceite F01–F05.

### I8.0 — caracterização do contrato offline (mapeado em 27/11/2026)

- JourneyStudyService.offlineSnapshot bloqueia toda Jornada com bindings e reutiliza detail (que é um DTO de entrega online). Antes de remover a guarda global, separar explicitamente a projeção offline da entrega online; nunca serializar documentJson, pins ou identificadores internos, inclusive marcadores órfãos/malformados. Manter autorização por conta, opt-in, liberação, limite de conteúdo e mídia.
- OfflineJourneys.sync reenvia IDs pendentes a /complete após consultar o manifesto corrente. Isso não prova equivalência de revisão e não impede uma corrida entre consulta e conclusão. Não usar somente o cliente como fronteira. Classificar a conclusão como convencional, online-only ou leitura parcial; desenhar contrato de replay validado no servidor, sob lock, com identidade/revisão e contexto da etapa. Não permitir que um ID de etapa híbrida seja reaproveitado como conclusão offline convencional.
- OfflinePacket e OfflineSnapshot aceitam v1/v2. Proposta para revisão: v3 explícita para pacotes mistos, manter leitura dos pacotes convencionais existentes, validar versão, disponibilidade e integridade antes de renderizar ou completar. Sem migration de banco por conveniência. Decidir tratamento dos pendentes legados sem revisão: nunca atribuir automaticamente a uma etapa modificada/interativa. Informar conflito e exigir confirmação/estudo online quando não houver evidência suficiente.
- I8.1 backend: DTO offline dedicado, manifesto por etapa (convencional, híbrida parcial, online-only), bloqueios/limites e mídia autorizada; replay seguro e testes HTTP/concorrência. I8.2 frontend: reader compartilhado com placeholder, botão de conclusão coerente, pacote v3, atualização/revogação e migração/compatibilidade v1/v2 sem perder pendentes válidos. I8.3 validação: testes de quota, download interrompido, adulteração, troca de conta, revisão, reconexão, acessibilidade e piloto físico; registrar F01–F05 sem confundir emulação com homologação física.

Decisões sobre versão e replay são propostas de implementação, não contrato aprovado; começar código após estabilizar I7 e revisar a compatibilidade com as ADRs 0083/0090/0092.

**Checkpoint I8.1 — 27/11/2026:** backend local implementado conforme detalhamento ADR-0092. GET v3 dedicado, manifesto por etapa e POST replay com precondição de revisão sob lock; GET v2 preservado para convencional e recusado para interativo. Sem migration adicional (V82). I8.2 deve adotar o endpoint e resolver explicitamente os pendentes legados sem revisão; não há equivalência segura para migrá-los automaticamente. I8.3 e F01–F05 continuam abertos. Não promover antes da revisão e validação integrada.

**Checkpoint I8.2 — 27/11/2026:** cliente local consome v3, valida contrato, lê v1/v2 sem novas conclusões até atualização, mantém pendências e revisões originais, usa replay específico e renderiza placeholders via SafeMarkdown. Atualização preserva cópia anterior em download interrompido e confirma manifesto/poda mídia atomicamente. SW renovado e flag offline encaminhada no Compose (OFF por padrão). Evidência local: 652 unitários, build de produção, typecheck e lint focal; 11 E2E aprovados, 7 skips por limitações de mock/WebKit (ver RELEASE_CANDIDATE). I8.3 próximo: OIDC real integrado, conflitos entre abas, quota/interrupção, expiração com leitor aberto, revogação/reconexão, acessibilidade, dispositivos físicos e mitigação de cliente desatualizado. F01–F05 sem aceite.

**Checkpoint I8.3 — 27/11/2026:** architecture-evolution G0–G4 executados na fatia L3; dois testes de caracterização falharam no build I8.2 (sobrescrita entre abas e expiração sem rerender). CAS pela versão observada do pacote dentro de transação IndexedDB, sinalização entre abas, expiração periódica, mídia cifrada em memória e commit atômico do manifesto/mídia, correção de quota zero e reparo de mídia danificada. Build local aprovado, 652 unitários, typecheck, 14 E2E aprovados/10 skips. Uma advertência nova de pureza no lint; sem evidência de OIDC frontend/backend real, quota efetivamente esgotada, teste físico ou CI oficial. G5 parcial; não fechar F01–F05. Ver registro de evidência.

**Checkpoint I8.3-A–D — 27/11/2026:** A implementada e validada localmente (revogação/retirada durante refresh, temporizador, CAS e falha atômica). B: integração de navegador/HTTP real com PG17 e provedor OIDC sintético passou na bateria final ampliada, inclusive reabertura offline com mídia real, bloqueio legado, passagem online e replay/revogação (3/3 ITs). C: Web Locks por pacote nos navegadores que suportam a API, CAS como fallback; injeção de quota em commit IndexedDB, isolamento em troca de conta, reparo autorizado de mídia cifrada e concorrência verificados em E2E. D: SW offline-3 bloqueia chamadas legadas de abas offline sob seu controle, sem alterar a rota de estudo online; preserva shell anterior se precache falhar. Não é fronteira de segurança para clientes antigos sem o SW atualizado; a conclusão online segue autodeclaratória e a decisão de rollout é obrigatória. E2E final 21 PASS/17 skips intencionais, 655 unitários frontend, 82 operacionais, tipagem/build/formatação aprovados, lint focal sem avisos. I8.3-E e aceites físicos F01–F05 continuam abertos. I9-B parcial; não declarar regressão integral nem freeze. Ver RELEASE_CANDIDATE.

**Checkpoint I8.3-E — 28/11/2026:** tema semântico via tokens existentes, anúncio persistente de erro/estado, foco pós-commit de desbloqueio/lock/conclusão/descarte, link de salto ao conteúdo, hierarquia de títulos e contenção de formulários/tabelas em viewport estreito. Novos testes de caracterização falharam antes da mudança; bateria final 25 PASS/17 skips, incluindo quatro cenários de teclado, erro, reflow 320 CSS px, axe-core WCAG A/AA em Chromium/WebKit e temas claro/escuro. 655 unitários, typecheck, lint focal e build aprovados. Não equivale a teste de leitor de tela humano, zoom nativo 200%, tablet físico ou instalação/upgrade em iPhone/Android. Não modificar o contrato de progresso, criptografia, flags ou schema. F04/F05 mantidos abertos.

## 8. I9 — integração funcional, medição e congelamento

Executar fluxos existentes de Arena (cronômetro, importação JSON, atividades), Learn/Teach, edição, biblioteca, compartilhamento, projeção e offline. Medir com fixture representativa (1/8 slots, 64 por Jornada; conteúdos curtos e próximos aos limites), registrar consultas por request, bytes serializados/comprimidos, latência p50/p95 em ambiente descrito, volume de revisões e backup, memória/renderização. Comparar com baseline convencional, sem prometer ganho; otimizar só se evidência justificar (ex.: mapa de documentos únicos por resposta mantendo instâncias separadas). Registrar limites verificáveis, orçamento e regressão aceita antes de congelar. Inventariar referências e bytes para política futura de retenção; GC e CAS global permanecem fora de escopo. Resolver aviso novo de lint do I6a ou justificar com evidência, sem mascarar baseline. Realizar piloto funcional. Fixar SHA de feature freeze e backlog de desvios; sem funcionalidades novas. Aceite G01–G03.

**Checkpoint I9-A/B/C — 28/11/2026:** matriz B01–H04 reconciliada no RELEASE_CANDIDATE. Maven integral 330 unitários + 341 ITs aprovados, opt-in de navegador separado aprovado (3/3 ITs, dois repetidos); 655 unitários frontend, 82 operacionais, build Compose, typecheck/format e contrato V82 aprovados. Lint 0 erros/91 avisos. Bateria E2E integrada de 50 cenários: 40 PASS/8 skips/2 falhas da expectativa antiga de publicação em AUTHORING executada em ENABLED. Corrigido teste conforme modo declarado, sem relaxar o 409 em AUTHORING; reexecuções focadas 2/2 ENABLED e 2/2 AUTHORING (Chromium/WebKit), incluindo reset isolado. Evidência dos 42 casos aplicáveis em execuções complementares, não um único run verde. I9-C parcial: faltam matriz de fluxos geral, mapa mental/ingresso/aprovação/rotas e piloto humano. I9-D medição controlada e orçamento pendentes; I9-E freeze exige resolução das lacunas C04/B08/B10/F04/F05 e autorização A3 conforme plano. Nenhum gate formal promovido.

**Checkpoint I9-C/D — 28/11/2026 (segunda rodada):** 142 casos selecionados para cobertura residual de ingresso/aprovação/rotas/identidade/mapa mental/atividades/Arena/PWA. Chromium 68/71: três falhas caracterizadas por rótulo antigo do botão Retomar aula; seletores corrigidos, rerun atualizado bloqueado pelo acesso remoto. Baseline I9-D real (320 GETs + 80 concorrentes): índice 9 SQL/req e sem JSON interativo; detalhe 10/12/19 SQL para 0/1/8 slots; máximo de 64 pins por Jornada não cresce além de oito na etapa. p50/p95, bytes raw/gzip, revisão/dump/banco e RSS de contêiner registrados no RELEASE_CANDIDATE. Lote limitado com validação por revisão implementado, 330 unitários + 42 ITs aprovados, build Docker aprovado. Medição após lote, mídia próxima do limite, heap/render e orçamento ainda não verificados (segunda bateria bloqueada pelo acesso remoto). G01/G02/G03 e feature freeze continuam abertos; não declarar publicação pronta. Sem commit/push/merge/deploy.

## 9. I10–I12 — fechamento

I10: auditoria independente no SHA congelado de segurança (autorização/IDOR, XSS/CSP, CSRF, SSRF, sessões, cache, offline, privacidade, abuso de recursos), arquitetura/SOLID/DRY, testes, desempenho, dependências, infraestrutura e recuperação. Usar architecture-evolution audit e outras skills conforme evidência; não repetir auditoria global a cada incremento. Classificar achados por gravidade e evidência, reproduzir, indicar arquivos e plano. I11: corrigir P0/P1 e demais achados conforme risco e aceite explícito, sem reescrita geral; reexecutar testes e revisão independente. I12: CI oficial no SHA exato, gates herdados e novos, upgrade representativo e restauração de banco/mídia com checksum, recuperação de binário compatível, piloto físico e autorização do responsável para merge/release/deploy. Não preencher attestation PASS sem evidência. Ativação gradual após aceite, defaults seguros. Aceite H01–H04.

## 10. Rastreabilidade da revisão crítica

| Risco | Tratamento | Aceite |
|---|---|---|
| R01 rollback incompatível | I6b/I12, ADR-0090, recovery binário compatível | B10/H03 |
| R02 flag entrega silenciosa | I6b, matriz de capacidades e progresso fail-closed | B04/B05 |
| R03 confusão de autorização | I6b/I6d/I7, separar contextos | B02/B03/D04/E01 |
| R04 edição bloqueada | I6c, validação por operação | C01/C03 |
| R05 edição altera original | I6c, snapshot local | C02 |
| R06 biblioteca híbrida incompleta | I6d, referências por material/snapshot | D01/D02 |
| R07 regressão offline | I8, disponibilidade por etapa | F01/F02/F03 |
| R08 exportação incompleta | I6b guardas; I6d round-trip | B09/D03 |
| R09 eventos desnecessários | I7, caso de uso antes de infraestrutura | E02 |
| R10 payload repetido | I6b limites; I9 medição | B08/G02 |
| R11 expansão do escopo | incremental, feature freeze e auditoria final | G03/H01 |

## 11. Documentos e condições de parada

ADRs vigentes/propostas: 0083 (offline), 0084 (reuso), 0085/0086 (isolamento/declarativo), 0087/0088/0089 (revisões/composição/reuso); 0090 (publicação/entrega/recuperação), 0091 (autonomia e Biblioteca multimodal), 0092 (offline seletivo). Novas decisões Propostas: aprovação do plano de desenvolvimento não equivale a aprovação de ativação, retenção ou deploy. Atualizar ADRs e evidência quando houver mudança real, não criar documentos paralelos.

ACCEPTANCE_CRITERIA.md é o checklist verificável; RELEASE_CANDIDATE.md guarda evidências por SHA; RELEASE_ACCEPTANCE_TEMPLATE.json conserva gates automatizados e NO-GO. Evoluir gates executáveis no incremento que mudar contrato/schema, sem aprovar antecipadamente. Parar a fatia se houver acesso indevido, perda de vínculo/progresso, cópia de original não autorizada, rollback incompatível, regressão convencional ou migração/restore inválidos. Relatar pendências; não reduzir teste para obter verde.

## 12. Plano executivo de encerramento da série 0.13 (vigente)

### 12.1 Estratégia e escopo de entrega

A v0.13.4 encerra a linha funcional Interactive Learning: Biblioteca multimodal, Jornada com snapshots e revisão fixa, compartilhamento autorizado, Arena com projeção contextual e offline seletivo. O trabalho restante é concluir lacunas e verificar o que já existe; não reimplementar I0–I8.2. Manter as funções convencionais da série 0.13. Não substituir renderer, auth, banco, framework, arquitetura de deploy ou design system por preferência. Fora do escopo: execução HTML/JS arbitrária, editor genérico de blocos, redesign v0.14, multi-tenancy, marketplace, GC e reestruturação global de Markdown. Qualquer descoberta que altere contrato exige ADR Proposed e aprovação; correções mínimas são preferidas.

Prioridade: P0 bloqueia imediatamente (vazamento, execução arbitrária, perda/corrupção de dados, privilégio indevido, recuperação impossível); P1 bloqueia release (fluxo essencial quebrado, regressão material, incompatibilidade, acessibilidade que impede uso); P2 melhoria não bloqueante somente com risco registrado e aceite humano; P3 cosmético/futuro. Classificar por impacto real e evidência, não quantidade de mudanças. Todo critério obrigatório B–H e gate herdado continua obrigatório; ausência de evidência não vira P2.

### 12.2 Sequência executável de tarefas

| ID | Trabalho e fronteira | Evidência / saída objetiva | Dependência |
|---|---|---|---|
| I8.3-A | Fixar baseline local, diff e origem; revisar mudanças I7–I8.3; corrigir warning react-hooks/purity sem mascará-lo; revisar intervalo de leitura e custo de ler ciphertext a cada segundo, CAS/abort, tratamento de erros de storage e conflitos entre aba/conta | Typecheck, lint focal zero erros/novos avisos injustificados, testes caracterizadores verde; preservar schema V82 e v1/v2/v3 | atual |
| I8.3-B | Exercitar offline v3 com navegador + backend real + PG17, OIDC sintético em ambiente isolado, matrícula vinculada, cookies/CSRF e manifesto real; nenhuma rota de estudo simulada nesse ensaio | Download, leitura, replay idempotente, bloqueio de híbrido, revisão alterada, perda de matrícula e ausência de dados de outra conta; F01/F02 | A |
| I8.3-C | Completar testes de storage: quota abortando transação real/erro injetado explicitamente, primeira cópia interrompida, refresh interrompido, mídia corrompida, erro de gravação, duas abas tentando atualizar/remover/revogar; troca de conta durante solicitação; expiração em aba suspensa e retorno; revalidar antes de uso online conforme política | Sem manifesto incompleto, mídia cruzada, overwrite ou replay indevido; distinguir erro simulado de quota física; evidência F03 | A |
| I8.3-D | Mitigar cliente antigo: renovar cache/SW de forma controlada, upgrade v1/v2→v3 e abas antigas, impedir replay legado pelo novo leitor; avaliar limite do endpoint online autodeclaratório e alternativa proporcional | Testes de atualização e política explícita; se não houver mitigação suficiente, bloquear release e pedir decisão de contrato; não alegar que servidor identifica replay antigo sem prova | B/C |
| I8.3-E | Teclado/foco, mensagens de erro anunciadas, zoom 200%, temas claro/escuro, responsivo e reset independente; preparar roteiro físico F04/F05 | Checklist emulado e manual distinto; sem aprovar físico por emulação | A–D |
| I9-A | Reconciliar B01–B10, C01–C05, D01–D05 e E01/E02 com evidência I6–I7. Corrigir apenas lacunas reproduzíveis: publicação/locks, leitura contextual, edição/reuso, export/import round-trip, VIEW/SAVE, mídia, projeção/reconexão e modos operacionais | Matriz por critério com referência a teste, SHA/build, ambiente e resultado; nenhum falso PASS | I8.3 técnico |
| I9-B | Executar regressão completa Java/PG17, frontend, lint, typecheck, build, E2E e scripts de release; reproduzir falha histórica de schema corrigida, verificar nenhum skip crítico não coberto | Logs completos, erros tratados sem suprimir teste, CI local registrada; G01 parcial até piloto | A |
| I9-C | Ensaiar fluxos ponta a ponta Learn/Teach/Join, turma/ingresso Google, aprovação, biblioteca/mapa mental, atividades, quiz, import JSON por arquivo/colagem, som/mute, projeção, jornadas convencional/mista/offline, identidade e copy protection | Cenários positivos e negativos, sem regressão convencional; piloto sintético completo | A/B |
| I9-D | Medir carga controlada: convencional vs 1/8 slots por etapa e 64/Jornada, textos e mídia próximos dos limites. Registrar hardware, versões, fixture/seed, aquecimento, N e concorrência, bytes (raw/gzip), queries, p50/p95, heap/memória, volume de banco/backup | Repetição comparável e orçamento aprovado antes de otimizar; sem N+1 ou aumento sem justificativa; G02. Sem inventar SLO/ganhos | B/C |
| I9-E | Freeze funcional: organizar diff por responsabilidade, revisar ADRs/status, rastrear R01–R11, registrar bloqueios físicos/operacionais. Pedir autorização A3 antes de commit/push/PR; fixar SHA de freeze auditável | SHA e árvore limpa no candidato, PR e CI quando autorizados; nenhum P0/P1 funcional aberto; G03 | A–D |
| I10-A | Auditoria independente do SHA congelado, skill audit A0/A1: autorização por contexto/IDOR, CSRF/XSS/CSP/SSRF, sessão/OIDC, privacidade/cache/offline, carga abusiva, dependências, configuração e recuperação | Achados ID, severidade/confiança, caminho/linha, teste/reprodução, impacto, decisão manter/mínimo/redesenho; H01 | I9-E |
| I10-B | Auditoria arquitetura/SOLID/DRY/KISS e qualidade: limites dos domínios, transações, DTO, dependências, duplicação de regra, renderer, estado offline, observabilidade, acessibilidade e documentação | Backlog único priorizado; NO REFACTOR RECOMMENDED onde não há dor; não reescrever por métricas superficiais | A |
| I11-A | Corrigir P0/P1 em fatias autorizadas A2, testes antes/depois; ADR Proposed se contrato ou fronteira mudar; P2/P3 registrados e aceitos ou adiados | Diff mínimo, regressão focal e ampla, rollback da fatia se invariante falhar | I10 |
| I11-B | Passe independente de verificação G5 sobre candidato final: revisar diff e testes, repetir regressão, preservar gates; aceitar riscos residuais com responsável | H02 técnico; novo SHA final autorizado A3, CI no SHA exato; nenhuma vulnerabilidade/defeito crítico aberto | A |
| I12-A | Recuperação: ensaio V76→V82 com fixture representativa e também a partir do schema efetivo de produção quando confirmado; testar restauração pareada dump/mídia, checksums, pins, matrícula/progresso; provar binário de recuperação compatível com V82 após escritas | B10/H03: RPO/RTO observados e aprovados, upgrade sem perda; recuperação sem downgrade Flyway destrutivo. Não usar backup real sem autorização | I11-B |
| I12-B | Piloto físico em Android Chrome/PWA e iPhone Safari/PWA, instalação/upgrade, cold start, modo avião/reconexão, dois projetores, áudio real/mute, teclado/VoiceOver, zoom, jornada docente/aluno | F04/F05/H04 e gates herdados com dispositivo, versão, roteiro, resultado, responsável e data; físico exige operador/dispositivos | I11-B |
| I12-C | Validar CI no candidato, revisar aceite e autorizar merge separadamente (A4); depois merge, CI no SHA resultante, main limpa e sincronizada; se SHA mudar, revalidar impacto/evidências | CI verde no SHA de main e aceite privado correspondente; PR não equivale a autorização de deploy | A/B |
| I12-D | Pré-deploy autorizado: inventário versão/schema/SHA/config reais da VPS, espaço, saúde, HTTPS/OIDC, flags, imagem atual e recuperação compatível; backup consistente PG+mídia, verificado fora da VPS, janela de mudança e plano de retorno | Gate final passa na main no SHA exato; RPO/RTO e aceite privado GO com evidências. Autorização distinta de publicar tag/release e deploy | C |
| I12-E | Publicar tag/release v0.13.4 e artefatos imutáveis (SHA/digest); implantação autorizada em janela, usando configuração real e migration aditiva; smoke checks de saúde, versão, schema, HTTPS, login, Jornadas e Arena | SHA/digests publicados iguais aos aceitos; sem ativar flags automaticamente; logs e checks operacionais | D |
| I12-F | Ativação gradual separadamente autorizada: modo conforme ADR-0090 (não confundir autoria/publicação/entrega), piloto pequeno se operacionalmente disponível, validar métricas/erros/progresso/backup; encerrar release ou suspender novas operações diante de falha | Aceite pós-deploy, evidência de saúde, plano de resposta, release notes e backlog 0.14; fechamento formal | E |

I12-A/B podem ser preparados durante I9, mas a evidência obrigatória deve corresponder ao candidato final; repetir o que foi afetado por correções. Se dispositivos ou responsável não estiverem disponíveis, status NOT_VERIFIED e NO_GO, sem empurrar automaticamente os critérios físicos para outra release.

### 12.3 Matriz de regressão mínima

| Área | Cenários essenciais | Critérios |
|---|---|---|
| Identidade/acesso | OIDC, vínculo/ingresso/aprovação, revogação, sessão expirada, ID cruzado, device claim legado, contexto docente/aluno | B02/B03/D04/E01/F02 |
| Biblioteca | Markdown, mídia, Mermaid/HTML estático, simulador, material híbrido, snapshot, import/export, compartilhamento VIEW/SAVE, isolamento e origem arquivada | B09/C02/D01–D05 |
| Jornada | Criar/editar/ordenar, revisão imutável, publicação, liberação de etapas, copy protection, progresso, concorrência | B01–B07/C01–C05 |
| Arena | Ingresso/presença, quiz, atividades, importação compacta/fenced, cronômetro/áudio, projeção de dois dispositivos, encerramento/reconexão | E01/E02/G01 |
| Offline/PWA | FULL/PARTIAL/ONLINE_ONLY, conteúdo bloqueado, v1/v2/v3, senha/cipher, conta/aba, quota/interrupção, replay e SW sem cache API | F01–F05 |
| Operação | Upgrade, restore PG+mídia, checksum/linhagem, binário compatível, HTTPS/versão/flags, rollback | B10/H03/H04 |

### 12.4 Gates técnicos e trilha de evidências

Usar Java 21, Node 22, PG17, Playwright 1.62.1 conforme CI existente. Executar em worktree/branch isolada, dados sintéticos, portas loopback e volumes próprios. Comandos de referência (confirmar pré-requisitos e caminhos):
- Backend: `cd backend && mvn -B -ntp verify` (todos os ITs, não só focais).
- Frontend: `npm ci`, `npm run lint`, `npm run format:check`, `npm test`, `npm run typecheck`, `npm run build`, `npm audit --omit=dev --audit-level=high` no diretório frontend; avaliar também dependências Java conforme política.
- E2E: `bash scripts/ci/run-playwright.sh` com URL e ambiente isolados; reproduzir seleção CI Chromium/WebKit e testes contextuais explícitos não incluídos nela. Skips identificados por motivo e cobertura alternativa.
- Operação: `scripts/release/verify-v0.13.4-contract.sh`, `scripts/release/check-metadata.sh`, testes Python em scripts/release/tests e `scripts/release/release-gate.sh local`. Conferir Compose base/prod e imagens non-root.
- Recuperação: scripts/release/verify-backup.sh, verify-media-backup.sh --dump, rehearse-recovery.sh conforme parâmetros reais; verificar par e checksums, dados e mídia, não executar restore destrutivo na VPS.
- Gate final (somente após autorizações, main limpa/sincronizada e CI verde): `scripts/release/release-gate.sh final --ci-run-url <URL_REAL> --backup <DUMP_VERIFICADO> --media-backup <TAR_PAREADO> --attestation <ACEITE_PRIVADO>`. O script não cria tag nem release. Conferir schema real do backup, linha V76–V82, integridade e política de armazenamento cifrado. Não preencher valores fictícios.

A cada tarefa registrar em RELEASE_CANDIDATE.md: ID, SHA/estado dirty ou digest, comando, ambiente, resultado, evidência (log/CI), defeitos e skips, impacto/risco, responsável/data. ACCEPTANCE_CRITERIA.md só recebe check quando critério integral comprovado. RELEASE_ACCEPTANCE_TEMPLATE.json permanece NO-GO/PENDING; cópia privada assinada/aprovada no fechamento. Sem evidência, NOT_VERIFIED; violação, NO_GO. Nenhum score percentual de progresso sem pesos e critérios aceitos.

### 12.5 Decisões, parada e rollback

- Autorizações: plano atual A0; implementação por fatia A2 quando solicitada; A3 commit/push/PR explícito; A4 merge, publicação, VPS, backup/restore real, flags, operações irreversíveis e limpeza de branches separadamente. Não usar histórico de autorização em outra release.
- Antes de avançar: revisar o diff da etapa, confirmar invariantes e identificar falhas de baseline. Se houver perda de progresso/vínculo, IDOR, quebra de contrato, migration incompatível ou CI crítica falhando, parar o gate; reproduzir e corrigir somente a fatia autorizada.
- Produção: manter flags seguras e modo de entrega coerente com publicações existentes; suspender publicação/autoria conforme matriz e não retirar entrega sem decisão. Rollback de binário somente se comprovadamente compatível com schema e dados publicados; não executar down migration ou restaurar backup sobre escritas novas sem aceite de perda e plano autorizado. Em falha grave interromper operações afetadas, preservar evidências e recuperar conforme ADR-0090 e runbook.
- Encerramento: CI oficial verde no SHA final, critérios B–H e gates herdados com evidências, auditoria/revisão e aceite humano, restauração e recuperação comprovadas, operação saudável, versão publicada, backup monitorado, flags conhecidas, riscos restantes aceitos e backlog 0.14 separado. Não criar release apenas para declarar a série encerrada.

## Histórico de planejamento e evidências (preservado)

As seções abaixo registram o estado de cada incremento na data em que foi executado. Quando divergirem do roadmap/contrato vigente acima, prevalece a revisão vigente. Não são novas exigências nem autorização de ativação.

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

## I2 — evidência e decisão de contenção

Laboratório local com duas origens HTTP sintéticas (hosts 127.0.0.1 e localhost, portas efêmeras), iframe sandbox allow-scripts, CSP própria e frame-src exato no pai. Chromium e WebKit mobile (Playwright 1.62.1), 6/6 caracterizações aprovadas. DOM pai, acesso JS a cookie, storage, fetch e imagem externa bloqueados nos casos ensaiados; cookie sintético host-only do pai não observado pelo runtime. Navegação para origem da aplicação não observada; navegação para a própria origem permitida chegou ao servidor nos dois motores. O teste positivo de navegação é um achado, não aprovação de segurança. Não há garantia de egress zero, isolamento de processo, contenção de loops ou proteção contra todos os canais. Origem registrável separada, TLS, redirects, logs, DNS, rede, cookies de domínio e limites de recursos não foram homologados.

**NO-GO para JavaScript arbitrário em produção.** Manter runtime desconectado da aplicação. Próxima decisão: avaliar runtime declarativo restrito versus execução arbitrária com isolamento de rede realmente demonstrável. Não diminuir requisitos de segurança, nem trocar silenciosamente o escopo. I3 depende de contrato de modelo/armazenamento e política de execução definidos.

Contrato de eventos preliminar (I7): versão 1, ready, resize (160–1600 px), completed, limite 10 mensagens por janela de 1 s, descarte de payloads extras, duplicados e pós-dispose. Não vinculado a MessageChannel nem a dados persistidos; evento completed permanece não confiável para nota, XP, presença ou progresso.


## I2 — sandbox aninhado e limite demonstrado (26/11/2026)

Perfil experimental centralizado em frontend/lib/interactive-sandbox-profile.ts. Origem de incorporação exata, HTTPS fora do laboratório, limite UTF-8 512 KiB, escape de atributo, CSP HTTP do shell incluindo frame-src none, sandbox allow-scripts em ambas as camadas, referrer-policy no-referrer, no-store, nosniff, DNS prefetch desabilitado e Permissions-Policy restritiva. Sem rota ou integração com a aplicação. A origem do shell ainda precisa ser provisionada separadamente e não deve aceitar código, segredos ou URLs por query string.

Testes reais em Chromium e WebKit mobile (Playwright 1.62.1): 6/6 caracterizações do perfil aninhado, além das 6 anteriores. Nenhuma requisição HTTP canário observada para fetch, img, beacon, WebSocket, popup ou navegação HTTP interna; nenhum acesso a DOM pai/top, armazenamento ou cookies sintéticos. A primeira versão do teste marcou o simples retorno da propriedade cookie no WebKit como acesso: corrigido para verificar leitura/escrita de valores sentinela e persistência, sem confundir comportamento de API com exposição. TypeScript e 636 unitários passaram antes do último ensaio de canais.

Achado P0 de arquitetura: RTCPeerConnection com STUN exclusivamente loopback e servidor UDP descartável recebeu 3 datagramas em Chromium e 3 em WebKit, sem tráfego externo ou dados reais. O teste de caracterização passa ao registrar a observação, não ao provar egress zero. Permissions-Policy para câmera/microfone não bloqueia necessariamente WebRTC de dados. Não tentar mitigar com sobrescrita de APIs JS ou filtros textuais como fronteira de segurança. CSP/frame-src none não substitui isolamento de rede.

Parecer: NO-GO para HTML/JS arbitrário no navegador do aluno. Dois caminhos: (A) componentes declarativos estritos com execução apenas de código confiável da Ramuvi, sem eval, HTML arbitrário, URLs ou expressões executáveis; (B) execução remota em ambiente efêmero com controle de egress na camada de rede, isolamento de processo e quotas, transmitindo somente apresentação/interação, com custo e complexidade maiores. A é recomendação de MVP, B exige avaliação de infraestrutura, privacidade e custo. Não substituir silenciosamente o escopo de compatibilidade com HTML importado. Preservar o inspetor como diagnóstico inerte. Nenhuma aprovação de produção inferida.

Antes de qualquer nova integração: validar política de runtime e modelo de ameaça revisados, bridge com identidade de instância e descarte, autorização contextual, backups, limites de CPU/memória e homologação em dispositivos reais.


## I2-D — contrato declarativo aprovado

ADR-0086 proposta. Validadores Java e TypeScript, transições locais e corpus compartilhado. Especificação DECLARATIVE_CONTRACT.md. Sem dependências novas, rotas, migrações, alterações de CSP ou execução de código importado. Próxima fatia: I3 (modelo persistente e autorização contextual), seguida de renderer confiável I4. Limites de 64 KiB, 32 estados, 64 componentes, números inteiros e catálogo fechado são escolhas iniciais de contenção, a validar com simuladores didáticos reais. Não converter automaticamente HTML em código executável.

Evidências finais I2-D, 26/11/2026: 39 vetores compartilhados (3 válidos, 36 inválidos) avaliados pelos dois validadores; 12/12 testes backend focados (4 contrato declarativo, 4 inspetor HTML, 4 HTML estático); 640/640 unitários frontend, TypeScript aprovado; lint sem erros (91 avisos de baseline). Nenhum renderer declarativo, API ou persistência integrado. Corpus Java executado a partir do checkout completo; build Docker continua sem testes conforme contrato existente. GO para prosseguir com a próxima fatia local; NO-GO para ativar HTML/JS arbitrário; CI oficial desta branch e homologação de runtime ainda não verificadas.


## I3/I4 — persistência e renderer

ADR-0087 proposta. Migração V77 aditiva, API professor e Biblioteca interativa por capacidade (APP_INTERACTIVE_ENABLED=false). Revisões com hash, limites, CAS, bloqueio de mutação SQL, revalidação em leitura. Prévia React de revisão salva; estados por instância, texto literal. Limites por operador são provisórios e seguem o modelo single-operator existente, não multi-tenant. Não há leitura por aluno ou vinculação à Jornada ainda. Registro de versão 0.13.4 e contrato V77 iniciados; aceite NO-GO. Sem alteração de produção.

Evidências I3/I4: ver RELEASE_CANDIDATE.md. Testes locais específicos, E2E nos dois motores, recuperação sintética V77 e contratos operacionais aprovados. Próxima fatia I5: resolver a associação etapa→revisão imutável e concorrência com publicação; I6 deve reutilizar a autorização de estudo existente e negar todas as referências fora do contexto. Não liberar endpoints globais para aluno.


## I5 — composição de recursos (fatia backend)

ADR-0088 aprovada quanto à composição. V78 aditiva, preserva V77: vínculos por posição local e revisão fixa; modalidades independente e híbrida, API docente sob flag OFF, CAS e locks, proteção contra publicação prematura e alteração de snapshots vinculados. Limites iniciais oito posições por etapa e 64 por Jornada. 16 testes unitários focados, 44 de integração (incluindo JourneyCoreIT e os testes novos), 82 operacionais, contrato de release V78 aprovados. A interface do seletor, preview contextual e renderização inline, autorização aluno, recuperação V78 e contratos offline/exportação ainda pendentes. Sem mudanças em produção. Otimização de armazenamento/alertas de revisão proposta, sem alteração de política de retenção.

## I5.4 — reutilização e atualização explícita

ADR-0089: reutilizar importação JSON equivalente ativa, no-op em edição equivalente, alertas e gestão de referências na Biblioteca. Atualização seletiva/agrupada com CAS de Jornada e recurso, locks e transação. Sem novas migrações; V78 preservada. Sem atualização de Jornadas publicadas, GC, CAS global entre revisões ou refatoração Markdown. Próximos gates: seletor/preview de composição I5.2, entrega contextual I6 e política de retenção independente.

## I5.2 — seletor e composição visual

Implementado em rascunhos salvos, sob APP_INTERACTIVE_ENABLED. Seletor de revisões e prévia; edição conjunta do snapshot local e dos vínculos, sem alterar material original; múltiplas instâncias independentes, renderização inline em preview docente por mapa contextual explícito. V78 mantida. 13 unitários backend focados, 50 integrações, 641 unitários frontend, TypeScript/lint, builds Docker e quatro E2E (Chromium/WebKit mobile) aprovados. Restore sintético V78 com mídia pareada aprovado. Próxima fatia I6: entrega contextual, contratos de publicação, exportação/compartilhamento/offline e remoção dos bloqueios transitórios apenas após gates específicos.

## I6a e correções Arena — 26/11/2026

Leitura contextual incorporada ao DTO de etapa e ao leitor online, prévia autenticada e revisões fixadas. Entrega real a alunos continua bloqueada pelo gate V78. Offline recusado para Jornadas vinculadas. Próximo incremento: I6b (publicação segura, autorização contextual efetiva, compartilhamento e contratos de exportação).

Arena: alerta Web Audio local ao professor, cinco segundos finais, sinal distinto no término, preferência de som no navegador e continuidade com a ferramenta fechada durante a sessão. Sem áudio remoto, dependência ou migration. Autoplay e saída física dependem do navegador/dispositivo. Importador de atividades/questões usa a mesma normalização limitada de transporte para arquivo e colagem (BOM, whitespace, fence JSON único), preservando strings e rejeitando sintaxe inválida; limite de 1 MiB em UTF-8. Colar JSON no catálogo importa metadados e questões como rascunho. Nenhuma avaliação ou gravação automática.


### 12.6 Roteiro físico obrigatório (F04/F05/H04)

Executar no candidato final identificado por SHA/digests, em ambiente de homologação HTTPS com contas e dados sintéticos. Registrar operador, data/hora, modelo, SO, navegador/versão, modo navegador/PWA instalado, rede, SHA/versão, resultado por cenário, captura sem dados pessoais e defeito reproduzível. Não executar em produção sem autorização.

| Cenário | Procedimento | Resultado exigido |
|---|---|---|
| F04-1 teclado | Tab/Shift+Tab e Enter/Espaço do início ao fim do leitor, senha inválida/válida, concluir, descartar, bloquear, retornar ao pacote | Ordem e foco perceptíveis, sem armadilha, mensagem de erro e destino de foco coerentes |
| F04-2 tecnologias assistivas | VoiceOver no Safari/iOS e TalkBack no Chrome/Android; percorrer landmarks, título, etapa convencional/híbrida/online-only, status, erro, pendência, controles de mídia | Rótulos e estados inteligíveis, anúncio de mudança sem depender de cor; nenhuma conclusão indevida |
| F04-3 reflow | Claro/escuro, retrato/paisagem, tablet; zoom nativo 200% onde disponível, tamanho de fonte ampliado | Sem corte de controles/texto, rolagem horizontal apenas em componentes que precisam (tabelas/diagramas), foco não encoberto |
| F04-4 interatividade | Online abrir dois slots do mesmo simulador, alterar e resetar cada um via teclado/toque; repetir no projetor/participante | Instâncias independentes; nenhum efeito acadêmico implícito |
| F05-1 instalação e cold start | Instalar PWA nos dois dispositivos; baixar Jornada v3 com texto, mídia e híbrido; fechar totalmente e abrir em modo avião | Shell e conteúdo autorizado abrem, senha exigida, sem simulador nem dados de outra conta |
| F05-2 atualização | Instalar candidato anterior com pacote convencional v1/v2; atualizar para v3; tentar replay legado e novo | Leitura preservada, aviso de upgrade, pendência sem revisão não reenviada; sem cache de API |
| F05-3 rede degradada | Perda de conexão em download/replay, reabertura, retomada, edição/revogação enquanto offline e reconexão | Sem manifesto parcial, pendência não sobrescrita, revisão e autorização revalidadas, aviso explícito |
| F05-4 armazenamento | Quota insuficiente e recuperação; expiração com app aberto e suspenso | Falha compreensível, cópia autorizada preservada ou leitura bloqueada quando revogada; nenhum conteúdo expirado renderizado |
| H04 Arena | Dois projetores + aluno, áudio/mute real, troca/retirada/reconexão e encerramento | Autorização contextual, estado local independente, som audível quando autorizado, mute persistente, sem presença/XP duplicados |

Status inicial de cada cenário físico: NOT_VERIFIED. Automação fornece evidência complementar, não substitui este roteiro.
