# Aceite v0.13.4 — critérios vigentes e verificáveis

Estado: NO-GO para produção. Baseline Git local 609837fe36c7c64c9dd5e355a0cf63af70842a79, com alterações I7–I8.3 não commitadas. V82 validada em integração e restore sintético populado; recuperação binária compatível, CI no SHA final e aceite físico pendentes. Critérios abaixo permanecem obrigatórios e desmarcados até evidência integral. Consultar seção 12 do IMPLEMENTATION_PLAN.md para sequência de fechamento e RELEASE_CANDIDATE.md para evidências. Estado atual da VPS não reconfirmado.

## Invariantes herdados

Contrato declarativo v1 fechado, validação de bytes, SHA-256 e imutabilidade das revisões, quotas e concorrência, autorização contextual, CSRF/no-store, renderização literal, isolamento por instância, CSP preservada, sem execução de código importado. Preservar regressões convencionais, identidade, proteção de cópia, mídia, notas, XP e progresso. Validar upgrade e restauração de banco/mídia e CI no SHA exato.

## I6b — publicação e estudo online

- [ ] B01 — PostgreSQL e HTTP: publicação convencional, independente e híbrida; rejeitar slot ausente/extra/duplicado, revisão inexistente/corrompida, limite excedido e conclusão incompatível. Nenhuma alteração parcial.
- [ ] B02 — HTTP com conta OIDC sintética vinculada, sem vínculo, revogada, outra turma e IDs de etapa cruzados; draft/arquivada não entregam payload. Etapa bloqueada não pode ler/start/complete; etapa liberada entrega só slots associados.
- [ ] B03 — Device claim legado válido conforme política, token inválido/expirado/revogado e tentativa de bootstrap 410; sem fallback implícito ou ampliação de permissão. Professor preview autorizado; aluno sem API global de Biblioteca interativa.
- [ ] B04 — Matriz de modos operacionais: default sem criação/publicação, autoria sem publicação, enabled, delivery-only e suspensão. Flag de autoria OFF não remove conteúdo publicado; suspensão comunica indisponibilidade, convencional permanece utilizável.
- [ ] B05 — HTTP e E2E: indisponibilidade, renderer inválido e capítulo bloqueado não geram conclusão/nota/XP/presença; interação local não altera progresso; conclusão manual existente funciona quando autorizado.
- [ ] B06 — PostgreSQL: corrida publicação/vínculo, alteração/revogação durante leitura conforme ponto de autorização documentado; locks/CAS e rollback; sem delete/mudança não autorizada de referência publicada.
- [ ] B07 — E2E Chromium/WebKit: etapa independente/híbrida, dois simuladores iguais com estado e reset independentes, revisão arquivada preservada, original atualizado não modifica etapa, navegação/logout/troca de conta sem payload antigo.
- [ ] B08 — Inspecionar respostas: no-store/private, nenhuma carga interativa no índice ou SW, só payload contextual; testar limite de slots/revisão e tamanho serializado representativo (8×64 KiB + escaping/Markdown/metadados), com limite explícito e sem truncamento silencioso.
- [ ] B09 — Operações não suportadas (exportar/reconstruir/compartilhar/projetar/download interativo) retornam erro/orientação antes de perder vínculos ou gravar parcialmente; operações convencionais continuam funcionando; preferência offline preservada.
- [ ] B10 — Upgrade V76→V78→V79 quando implementada, dados representativos, trigger/linhagem/restore atualizados e verificados; binário antigo não publica; simular recuperação compatível sem perda de escritas, com bloqueio operacional de binários incompatíveis após publicação.

## I6c — autonomia

- [ ] C01 — Salvamento normal, renomeação, inclusão e reordenação permitidas quando seguras; IDs/vínculos/revisões preservados.
- [ ] C02 — Editar etapa convencional/híbrida não altera original nem outra Jornada; atualizar do original é explícito e preserva mídia/proveniência; comparação/confirmar sobreposição.
- [ ] C03 — Remoção, revinculação, reconstrução/overwrite e mudança de regras com progresso: preservar dados e vínculos ou rejeitar especificamente; rollback integral em conflito.
- [ ] C04 — Atualização publicada só se ausência de estudo verificável e serializada com início/conclusão; caso contrário bloqueio explícito e alternativa. Rascunho e lote preservados, sem regressão de concorrência.
- [ ] C05 — Testes de regressão de edição de Jornada convencional, proteção contra cópia, origem arquivada e mídia.

## I6d — Biblioteca multimodal

- [ ] D01 — Criar material híbrido, importar integral/estruturado e visualizar; preservar ordem, slots, revisões, mídia e estados independentes.
- [ ] D02 — Vínculos em material/snapshot/Jornada com FK; alteração só de composição avança revisão/identidade de snapshot; nenhum JSON duplicado por posição; snapshot salvo não segue latest.
- [ ] D03 — Round-trip exportar/importar mantém composição e texto, remapeia colisões deterministamente; simulador isolado não vira material vazio; falhas atômicas.
- [ ] D04 — Compartilhamento VIEW/SAVE e Biblioteca pessoal: conta autorizada/titular, token expirado/revogado, permissão incorreta e outra conta; itens salvos respeitam política vigente; nenhum acesso global, sem efeitos acadêmicos.
- [ ] D05 — Regressão de compartilhamento convencional, concorrência, mídia e restore das novas referências; linhagem/schema atualizados se houver migration.

## I7 — integração pedagógica/Arena

- [ ] E01 — Projeção por contexto autorizado; dois projetores, reconexão, troca de etapa, sessão encerrada; sem token docente no projetor ou acesso a conteúdo fora do contexto.
- [ ] E02 — Estados locais e ausência de efeitos acadêmicos indevidos; caso de uso e evidência antes de infraestrutura de eventos. Sem iframe/JS arbitrário.

## I8 — experiência e offline

- [ ] F01 — Pacote convencional e texto/mídia de etapas liberadas em Jornada mista disponíveis conforme opt-in; etapa independente online-only, híbrida com indicação visível; sem JSON interativo legado.
- [ ] F02 — Bloquear conclusão offline de etapa que exige simulador, não desbloquear capítulo indevidamente; reconexão/replay revalidam autorização, revisão e liberação.
- [ ] F03 — Pacotes antigos convencionais legíveis; troca de conta, revogação na reconexão, adulteração, falta de espaço/download parcial e quotas testados; sem promessa de revogação instantânea desconectada.
- [ ] F04 — Teclado, leitor de tela, foco, zoom 200%, temas, tablet/mobile e estado/reset de instância; não depender só de cor.
- [ ] F05 — Safari/iOS e Android físico, instalação/upgrade PWA, cold start e rede degradada; evidências reais, não confundir emulação com dispositivo físico.

## I9 — integração e congelamento

- [ ] G01 — Regressões frontend/backend, Arena (JSON compacto/fenced, áudio e mute), biblioteca, Learn/Teach, projeção, compartilhamento e offline; piloto funcional; nenhum erro novo de lint, avisos justificados.
- [ ] G02 — Registrar fixture, ambiente, consultas, bytes, p50/p95, memória e tamanho de banco/backup com 1/8 slots e 64/Jornada; comparar baseline, documentar orçamento/limites e decisão sobre otimização; sem métricas inventadas.
- [ ] G03 — SHA de feature freeze, rastreabilidade R01–R11, pendências e riscos; nenhum P0/P1 funcional aberto sem bloqueio/decisão formal.

## I10–I12 — auditoria, correções e homologação

- [ ] H01 — Auditoria independente no SHA congelado; achados classificados e reproduzíveis, segurança/arquitetura/código/operação; escopo congelado.
- [ ] H02 — Correções P0/P1 e riscos aceitos pelo responsável; testes e revisão independente no SHA final; CI oficial verde.
- [ ] H03 — Restore PostgreSQL/mídia pareados, checksums/integridade, upgrade representativo e recuperação compatível com conteúdo publicado, RPO/RTO observados e aprovados; rollback sem downgrade destrutivo. Gate por versão/schema/SHA.
- [ ] H04 — Gates herdados e novos satisfeitos com evidências, piloto/aceite físico (inclui som real), decisão humana, autorizações separadas de merge/release/deploy; confirmação de saúde e identidade após publicação.

## Mapeamento dos gates automatizados atuais

- v0134_declarative_contract_renderer_and_instance_isolation: B07/B08, E02, F04.
- v0134_immutable_revisions_authorization_and_restore: B01/B03/B06/B10, D02/D05, H03.
- v0134_journey_snapshot_and_student_access: B02/B04/B05/B07/B09, C01–C05, D01–D05, E01, F01–F03.

No incremento que alterar o schema/contrato, atualizar verificador de release, restore e testes de linhagem. No I9/I12, avaliar adição de gates executáveis específicos sem remover os anteriores. Todos os critérios documentais acima integram o aceite, mesmo que ainda não exista ID de attestation individual. Não marcar PASS sem referência de evidência, responsável e data.
