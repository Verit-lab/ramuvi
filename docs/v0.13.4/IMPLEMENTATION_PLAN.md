# v0.13.4 — Interactive Learning | Plano de implementação vigente

- Revisão do planejamento: 2026-11-26.
- Baseline de código: bed2f36, feature/v0134-interactive-learning; produção anteriormente verificada na v0.13.3 (5146c7f).
- Schema implementado no código e validado em bancos PostgreSQL de integração: V81. Stack sintética persistente atualizada de V79 a V81 e restore PG17 V81 aprovado; upgrade V76 representativo e recuperação com binário compatível pendentes.
- Estado: EM DESENVOLVIMENTO. NO-GO para publicação em produção.
- Diretriz aprovada: concluir funcionalidades incrementalmente, congelar escopo, realizar auditoria global e corrigir achados antes de homologar.
- Governança: GitHub é a fonte técnica canônica; Notion guarda decisões e síntese, sem duplicar ADRs. Aplicar architecture-evolution por fatia, sem autorizar merge/deploy por este plano.

## 1. Objetivo e invariantes

Consolidar a Biblioteca como acervo vivo de recursos educacionais e a Jornada como experiência pedagógica autônoma. Suportar Markdown, mídia, simuladores independentes, materiais híbridos e atividades existentes no mesmo domínio. O original pode ser editado na Biblioteca; a Jornada preserva snapshot textual e referências a revisões imutáveis, sem duplicar JSON por uso. Atualizações são explícitas, com comparação/impacto e preservação do progresso. Estado de simulador local por instância; conclusão manual da etapa pelo mecanismo existente, sem nota, XP, presença ou progresso inferido da interação. Não alterar a semântica das atividades avaliativas existentes.

Sem execução de HTML/JS arbitrário, permissões globais por UUID, relaxamento de CSP, nova autenticação, editor genérico de blocos ou multi-tenancy nesta release. Sem exclusão automática de revisões, deduplicação física global ou refatoração de todo o Markdown. Não confundir feature flag de autoria/publicação com entrega de conteúdo existente. Preservar histórico, contratos anteriores, autorização por contexto, mídia e recuperação.

## 2. Roadmap vigente

| Incremento | Entrega | Estado |
|---|---|---|
| I0 | Diagnóstico e modelo de ameaça | Implementado localmente |
| I1 | Inspeção inerte | Implementado localmente |
| I2 | Contrato declarativo e investigação de isolamento | Declarativo implementado; JS arbitrário NO-GO |
| I3 | Revisões, persistência e API docente | Implementado localmente |
| I4 | Biblioteca e renderer | Implementado localmente |
| I5 | Composição, seletor, reuso e atualização explícita | Implementado localmente em rascunhos |
| I6a | DTO contextual e leitor/preview docente | Implementado localmente; publicação bloqueada |
| I6b | Publicação e estudo online | EM IMPLEMENTAÇÃO: V79 e entrega online validadas no escopo local; critérios residuais B01–B10 e recuperação pendentes |
| I6c | Autonomia e gestão das Jornadas | EM IMPLEMENTAÇÃO: edição local e estrutura segura validadas; composição publicada e demais aceites pendentes |
| I6d | Biblioteca multimodal e compartilhamento/exportação | Fluxos funcionais implementados e validados em integração/HTTP; E2E de composição e VIEW aprovado; concorrência específica, mídia não vazia e recuperação pendentes |
| I7 | Integração pedagógica/Arena, somente eventos necessários | Pendente; protocolo experimental não é requisito |
| I8 | Acessibilidade, mobilidade e offline seletivo | Parcial; pendente evolução |
| I9 | Integração, regressões, métricas e feature freeze | Pendente |
| I10 | Auditoria independente de segurança, arquitetura e operação | Pendente |
| I11 | Correções e refatoração orientada a achados | Pendente |
| I12 | CI, recuperação, aceite, merge, release e deploy | Pendente; autorizações separadas |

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

## 6. I7 — integração pedagógica e Arena

Projeção somente por contexto de sessão/material autorizado, conforme fronteiras existentes, sem reusar token docente no cliente projetor. Testar dois projetores, reconexão, sessão encerrada e troca de etapa. Definir se a interação ocorre no docente/projetor/aluno e se estados são locais; MVP: estados locais, sem sincronização automática e sem coleta adicional. Avaliar requisitos pedagógicos antes de novos eventos. Não promover protocolo experimental de iframe/MessageChannel para produção sem caso de uso. Não inferir nota/XP/presença/conclusão. Se projeção interativa não for autorizada, manter indicação explícita e conteúdo convencional funcional. Aceite E01–E02.

## 7. I8 — experiência, acessibilidade e offline seletivo

Aplicar ADR-0092. Preservar pacote convencional, cifragem, isolamento por conta e opt-in docente. Disponibilidade por etapa: texto/mídia liberados continuam baixáveis; etapa exclusivamente interativa indisponível offline; híbrida oferece texto/mídia com placeholder e indicação de conexão; nenhuma conclusão offline de etapa que exige simulador. Não reclassificar conteúdo bloqueado como disponível; não inserir JSON de simulador nos pacotes legados. Versionar contrato quando necessário; manter leitor legado de pacotes convencionais, política de pacote antigo, mudança de revisão e revalidação online. Pacotes já baixados não são revogáveis instantaneamente sem conexão; na reconexão invalidar/atualizar e impedir replay de progresso indevido. Não prometer revogação remota offline. Validar quotas e pacote parcial/armazenamento insuficiente. Acessibilidade: teclado, leitor de tela, foco, controles nativos, temas, zoom 200%, mobile e tablet. Aceite F01–F05.

## 8. I9 — integração funcional, medição e congelamento

Executar fluxos existentes de Arena (cronômetro, importação JSON, atividades), Learn/Teach, edição, biblioteca, compartilhamento, projeção e offline. Medir com fixture representativa (1/8 slots, 64 por Jornada; conteúdos curtos e próximos aos limites), registrar consultas por request, bytes serializados/comprimidos, latência p50/p95 em ambiente descrito, volume de revisões e backup, memória/renderização. Comparar com baseline convencional, sem prometer ganho; otimizar só se evidência justificar (ex.: mapa de documentos únicos por resposta mantendo instâncias separadas). Registrar limites verificáveis, orçamento e regressão aceita antes de congelar. Inventariar referências e bytes para política futura de retenção; GC e CAS global permanecem fora de escopo. Resolver aviso novo de lint do I6a ou justificar com evidência, sem mascarar baseline. Realizar piloto funcional. Fixar SHA de feature freeze e backlog de desvios; sem funcionalidades novas. Aceite G01–G03.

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
