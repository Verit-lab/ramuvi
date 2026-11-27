# ADR-0087 — Persistência e autorização dos recursos interativos

- Status: Proposto; implementação incremental I3/I4 aprovada em 26/11/2026. Ativação e I5/I6 dependem dos gates.
- Base: ADR-0086, perfil declarativo v1. Execução arbitrária continua NO-GO.
- Risco L3: nova fronteira de persistência e autorização.

## Decisão

Biblioteca interativa separada, sem transformar documentos históricos em recursos executáveis. V77 cria interactive_resources e interactive_resource_revisions, sem alterar linhas antigas. Escopo de titularidade segue o operador professor único existente (ADR-0053): owner_ref teacher resolvido no servidor, jamais recebido do cliente. Não representa isolamento multi-tenant. A API administrativa exige ROLE_TEACHER e CSRF do SecurityConfig. Feature flag APP_INTERACTIVE_ENABLED=false por padrão, descoberta por capabilities; nenhum endpoint de aluno, público ou compartilhamento nesta fatia.

Revisão inicial 1; atualização exige expectedRevision, lock transacional por proprietário e lock da linha, rejeita edição concorrente desatualizada. Payload idêntico na revisão esperada não cria nova revisão. SHA-256 e size_bytes cobrem exatamente o JSON compacto UTF-8 validado, não JSON canônico criptográfico. Leitura verifica hash, tamanho e revalida o contrato; falha de integridade, ausência e recurso de outro proprietário retornam 404. Trigger proíbe UPDATE e DELETE nas revisões, FK sem cascata. Arquivar/restaurar não altera revisões. Limites iniciais: 256 recursos por operador, 128 revisões por recurso, 64 MiB de documentos no total, 64 KiB por revisão. Arquivados contam para quotas. Sem exclusão automática; recuperação de espaço exige futura política explícita.

## Vinculação à Jornada (decisão para I5/I6)

Uma etapa deverá referenciar exatamente (resource_id, revision), com FK composta para a revisão; não seguir latest. Autorização de acesso do professor deve validar o destino real; leitura do aluno deve resolver turma/matrícula, Jornada publicada e disponibilidade da etapa por serviços existentes antes de resolver a revisão vinculada. Não aceitar resourceId/revision arbitrários do aluno. Vínculo novo somente em rascunho autorizado e recurso ativo; arquivamento não invalida revisões já vinculadas. Mudanças de etapa preservam snapshots antigos; alteração explícita de revisão será operação distinta. Não permitir vínculo público nem por URL/markup. O modelo de vinculação e o controle concorrente com publicação ainda precisam de testes; nenhuma rota de entrega do aluno implementada nesta fatia.

## Renderer

Catálogo fixo React, texto em nós de texto, controles nativos, reducer local e chave de instância/revisão. Sem interpretação de markup, props arbitrárias, URL, rede iniciada pelo documento, storage, eventos de avaliação ou pontuação. Prévia do professor apenas após validação e persistência pelo servidor; edição não executa o texto cru. Flag não autoriza HTML arbitrário.

## Alternativas

Reutilizar LearningResource.body para JSON: rejeitado neste incremento, pois mistura autorização e contratos de exportação/offline dos materiais históricos. Tabela independente evita mudança no leitor legado. Armazenar revisões mutáveis: rejeitado por inconsistência em Jornadas. Persistir JSONB exclusivamente: rejeitado porque a identidade do hash é dos bytes compactos validados. Usar arquivos de mídia: desnecessário para payloads pequenos e dificultaria atomicidade do backup.

## Reversão e aceite

V77 somente aditiva; rollback de aplicação sem remoção da migration ou restauração destrutiva do banco. Compatibilidade do binário anterior com V77 precisa de ensaio. Backup inclui tabela e trigger; verificador confere hashes de revisões restauradas. Testes reais de autenticação, CSRF, imutabilidade, concorrência, negação por contexto, renderização literal, isolamento por instância e recuperação. Vínculos e leitura do aluno permanecem bloqueados até I5/I6. Não publicar sem CI e aceite da release.

## Refinamento

ADR-0088 evolui o vínculo único para posições ordenadas por etapa, sem duplicar payloads. A atualização automática e a eliminação de revisões continuam não autorizadas. A proposta de deduplicação de texto e política de atualização será avaliada separadamente.

## Política aprovada de reutilização e atualização

A ADR-0089 refina a política dos simuladores: importação equivalente a recurso ativo reutiliza o original; edição equivalente não cria revisão; alterações geram alerta e atualização explícita das referências em rascunhos. Markdown não muda. Descarte de revisões continua condicionado a inventário e retenção aprovados.

## Revisão do planejamento

ADR-0090 propõe contrato de publicação/entrega e recuperação; ADR-0091 propõe ampliação das relações de composição. V77/V78 e autorização docente permanecem inalteradas; sem ativação.
