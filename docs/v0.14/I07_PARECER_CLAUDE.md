# I07 — Parecer independente Claude Code e checkpoint de fechamento

06/12/2026. Candidata de aplicação/testes f182d2b0afd376f75a65f080858e4313fe3db415; HEAD documental inicial 6a27b416d5acdc5edaae2207bba7c7d972bf9740. O orquestrador confirmou Git e equivalência de fontes, sem mudança de código, testes ou dependências. Claude Code 2.1.332, autenticação Claude.ai Pro verificada sem exibir credenciais, modelo reportado `claude-sonnet-5-5`. CLI local com inferência hospedada; não é sessão `--cloud` com checkout remoto. Escopo congelado, A0/A1 local sintético, NO-GO de publicação. Contrato: [I07_HANDOFF_CLAUDE.md](I07_HANDOFF_CLAUDE.md).

## Parecer e telemetria

A0 audit documental: exit 0, 139073ms, 31 turnos, 16 tokens de entrada sem cache, 50152 criação de cache, 234624 leituras de cache, 20781 saída (4763 thinking), US$0,4319124 equivalente de tabela, limite configurado US$1,50. Claude confirmou template, manifesto, sw.js e lacunas, mas não teve Bash, não consultou Notion/Figma e não revisou o código nesta fase. Notion planejamento e catálogo consultados pelo orquestrador. Nenhum aceite aprovado. A observação de audit.json vazio era estado de arquivo durante a execução, não defeito.

Revisão estática separada: 11 arquivos versionados (auth rate limit, logs, health, gateway, SW, três Dockerfiles, backup/restore/drill), pacote 56129 bytes; sem ferramentas, exit 0, 82595ms, 2 tokens entrada sem cache, 29261 criação, 649 leitura, 10303 saída (8023 thinking), US$0,2201429 equivalente, limite US$0,35. Nenhum P0/P1 demonstrado nos trechos; não equivale a auditoria de toda a aplicação. H1 restore mídia: runbook `docs/v0.13.0/OPERATIONS.md` §3 e `scripts/release/rehearse-recovery.sh` já documentam/executam restauração de volume; recuperação cifrada offsite real segue pendente. H2 `NEXT_PUBLIC_PREVIEW_BASIC_AUTH` é flag booleana (frontend/lib/auth-api.ts), não credencial demonstrada. H3 `TeacherAuthController.loginRateLimitKey` inclui IP e usuário; premissa de bloqueio só por username não confirmada. H4 `frontend/public/offline-journeys.html` é HTML estático com redirect JS; não redirect HTTP demonstrado. Socket handler atribui autorização por papel antes de registrar e chama touch na conexão; interceptor vincula docente à sessão HTTP. Não abrir novos incrementos por essas hipóteses. Limites conhecidos de concorrência/observabilidade e validação operacional continuam documentados.

A1 Claude invocou exatamente o executor Bash autorizado em segunda sessão com effort low e apenas Bash permitido, sem leitura de logs pelo modelo; `--max-budget-usd 0.25`. Claude CLI exit 0 significa execução da solicitação, NÃO aprovação do Playwright (exit 130). Duração CLI 381046ms, 4 tokens entrada sem cache, 4027 criação, 8272 leitura, 396 saída, US$0,0209032 equivalente. Total das três sessões: US$0,6729585 equivalente de tabela, 31480 tokens de saída, 83440 criação de cache, 243545 leitura, 22 entrada sem cache. Não é cobrança adicional confirmada na assinatura nem comparação controlada com outros modelos. A auditoria inicial ainda carregou contexto demais; utilizar pacote fechado e shell determinístico daqui em diante. Sem nova instalação, bypass de permissões, GitHub Actions ou push.

## Execução da cobertura restante

Seleção inicial 318/53 arquivos validada pelo Playwright; mesmo SHA no frontend e backend, Postgres oficial local ID fa7e2700e906190f900a3c9d47e87f9032cfa38b60d9ac25129a357f85c2da8c, novo DB sintético, loopback, flags padrão, 1 worker/retries=0. O orquestrador interrompeu somente PID Playwright próprio por pressão de recursos da máquina compartilhada (SwapFree chegou a 140KiB; MemAvailable observado 3,6GiB), preservando relatório. Não houve OOM confirmado. Cleanup verificado (portas 3321/18170/15500 livres, container próprio removido). 361,496s Playwright, 53 PASS, 7 FAIL, 1 interrompido e 257 não executados. JSON agrega os últimos 258 como skipped; não são skips condicionais comprovados. Conciliação por identidade de projeto/arquivo/linha/coluna/título no JSON validou as 318 instâncias. O parser inicial baseado só nos símbolos do log confundiu interrupção e skips; descartado, corrigido usando JSON.

| Cobertura acumulada | Total |
|---|---:|
| PASS distintos | 403 |
| SKIP condicional anterior | 24 |
| FAIL concluído | 7 |
| Pendente, incluindo interrompido | 258 |
| Catálogo | 692 |

Não somar testes dirigidos anteriores/36 perfis adicionais novamente. Zero casos verdes reexecutados pela seleção de retomada. Sete falhas novas em quatro arquivos, ainda não equivalem a sete defeitos P0/P1; nenhum retry, correção ou alteração de asserções nesta rodada:
- `accessibility-wcag-aa.spec.ts:168`: dois temas, status Sincronizado presente no DOM, oculto; revisar contrato de ocultação/fixação das barras, não concluir falha de sincronismo ou contraste.
- `arena-session-ranking.spec.ts:165,235`: dois timeouts aguardando botão Ranking; confrontar navegação aprovada e fixture compacta.
- `arena-shell.spec.ts:966`: aviso de reconciliação não apareceu; verificar perda real da resposta e estado autoritativo/XP, sem presumir duplicação.
- `arena-tool-drawer-scroll.spec.ts:12` em 390px: geometria esperada >1812, recebida 1692; em 1440px em projeto WebKit mobile, mouse.wheel não suportado; separar defeito de rolagem de limitação do instrumento. Não enfraquecer asserções.

Evidências completas privadas em `$HOME/.cache/ramuvi-evidence/i07-claude/`: `audit.json`, `audit.md`, `code-review.json`, `code-review.md`, `execute-webkit.json`, `run-webkit.sh` (executor daquela rodada), `webkit.SplCsABK/results.json`, `playwright.log`, `completed-core-tests.tsv`, `sha.txt`, `remaining-core-tests.txt` (258/45 arquivos), `failed-core-tests.txt` (7/4 arquivos), `next-core-tests.txt` (265/49 arquivos), todos manifestos conferidos com Playwright --list. O executor original é one-shot com guardas da primeira revisão documental; não o relançar cegamente. Retomar com stack sintética equivalente, manifesto atualizado, nova sessão ou execução shell direta supervisionada, somente pendentes; reexecutar as 7 falhas uma vez em condições equivalentes antes de classificar. Se mudar código/fixture, invalidar cobertura impactada e justificar. Sem processos pendentes ou execução automática após esta rodada.

## Conclusão de governança

NO-GO. Cinco bloqueios técnicos do parecer: T1 matriz, T2 gate integral na candidata final, T3 imagens/scan depois do worker c43-3, T4 revisão independente de risco (agora parcial em 11 arquivos), T5 mapa gate→evidência→SHA (triagem abaixo, associação específica ainda incompleta). Não marcar 60 PENDING como defeitos; 37 parciais, 20 humanos/ambiente, 3 técnicos diretos. A hipótese NA do consentimento de IA (gate 51) não foi assumida; confirmar comportamento e flags existentes. Template intocado. Soak longo, recuperação externa, piloto físico, jurídico/PI, CI e aceite humano dependem de ambiente/autorização. ADR-0053 vigente, ADR-0104 proposto e fora do rollout single-operator. Não iniciar I08, alterações de visibilidade, merge, tag, release ou deploy. Para a próxima rodada usar ambiente com memória suficiente e manter checkpoint de cobertura por teste, sem repetir aprovados. Métricas de eficiência são propostas, não prova de que Claude é mais eficiente que outro agente.

# I07 — Triagem dos 60 critérios (não é aceite formal)

Fonte: parecer A0 do Claude e revisão do orquestrador. Classificação preliminar de aplicabilidade/evidência; nenhum critério oficial foi aprovado. Revisão de aplicação f182d2b0, HEAD documental 6a27b416. A coluna evidencia apenas fonte candidata ou lacuna, não prova rastreabilidade completa. PENDENTE_HUMANO inclui verificações de ambiente que dependem de autorização. Gate 51 permanece técnico até confirmação do recurso; NA não se presume. Template oficial permanece 60 PENDING.

| # | ID canônico | Triagem | Evidência candidata / condição |
|---:|---|---|---|
| 1 | `ios_safari_physical` | PENDENTE_HUMANO | Dispositivo físico/VoiceOver/rede real não comprovados. |
| 2 | `android_pwa_upgrade` | PENDENTE_HUMANO | Dispositivo físico/VoiceOver/rede real não comprovados. |
| 3 | `voiceover_keyboard_zoom` | PENDENTE_HUMANO | Dispositivo físico/VoiceOver/rede real não comprovados. |
| 4 | `network_degraded_two_projectors` | PENDENTE_HUMANO | Dispositivo físico/VoiceOver/rede real não comprovados. |
| 5 | `teacher_pedagogical_pilot` | PENDENTE_HUMANO | Piloto docente/projetores/cross-surface; 40/46 também exigem revisão e CI. |
| 6 | `backup_restore_rollback` | PARCIAL | Ensaios sintéticos anteriores: I7_1_RECUPERACAO_E_BASELINE.md e I7_PLANO_TECNICO_SEGURANCA_INCREMENTO_06_2.md; restore representativo/offsite real faltam. |
| 7 | `security_privacy_authorization` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 8 | `release_owner_go_nogo` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 9 | `student_oidc_disabled_or_verified_providers` | PENDENTE_HUMANO | Decidir OIDC OFF ou validar provedores reais; OIDC sintético não substitui. |
| 10 | `v68_representative_restore` | PARCIAL | Ensaios sintéticos anteriores: I7_1_RECUPERACAO_E_BASELINE.md e I7_PLANO_TECNICO_SEGURANCA_INCREMENTO_06_2.md; restore representativo/offsite real faltam. |
| 11 | `public_https_routing_and_secure_session` | PENDENTE_HUMANO | Exige ambiente autorizado HTTPS/identidade implantada/volume. |
| 12 | `offline_journey_safari_android_cold_start_sync_revocation` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: OIDC simulado, offline e async; físico/HTTPS real faltam. |
| 13 | `onboarding_verified_google_scoped_join_link_xp_continuity` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: OIDC simulado, offline e async; físico/HTTPS real faltam. |
| 14 | `v71_v72_representative_backup_restore` | PARCIAL | Ensaios sintéticos anteriores: I7_1_RECUPERACAO_E_BASELINE.md e I7_PLANO_TECNICO_SEGURANCA_INCREMENTO_06_2.md; restore representativo/offsite real faltam. |
| 15 | `legacy_device_claim_revocation_rollout_decision` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 16 | `join_link_google_oidc_https_csrf_and_teacher_approval` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: OIDC simulado, offline e async; físico/HTTPS real faltam. |
| 17 | `teacher_classroom_authorization_scope_decision` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 18 | `v73_representative_backup_restore_and_binary_rollback` | PARCIAL | Ensaios sintéticos anteriores: I7_1_RECUPERACAO_E_BASELINE.md e I7_PLANO_TECNICO_SEGURANCA_INCREMENTO_06_2.md; restore representativo/offsite real faltam. |
| 19 | `classroom_hub_session_lifecycle_pilot_teacher` | PENDENTE_HUMANO | Piloto docente/projetores/cross-surface; 40/46 também exigem revisão e CI. |
| 20 | `live_member_join_real_oidc_https_two_devices` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: OIDC simulado, offline e async; físico/HTTPS real faltam. |
| 21 | `library_share_token_privacy_copyright_review` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 22 | `personal_library_cross_device_lgpd_retention_decision` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 23 | `v0122_flags_off_until_cohort_acceptance` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: perfis OFF/ON e testes anteriores; completar matriz e verificar escopo de rollout. |
| 24 | `verified_account_live_session_isolation_shared_browser` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: perfis OFF/ON e testes anteriores; completar matriz e verificar escopo de rollout. |
| 25 | `no_implicit_device_fallback_revocation_and_guest_choice` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: perfis OFF/ON e testes anteriores; completar matriz e verificar escopo de rollout. |
| 26 | `v0123_architectural_audit_regression_and_release_ci` | PENDENTE_TECNICO | Auditoria documental/trechos concluída; revisão e CI finais incompletas. |
| 27 | `v74_v75_representative_backup_restore_and_binary_rollback` | PARCIAL | Ensaios sintéticos anteriores: I7_1_RECUPERACAO_E_BASELINE.md e I7_PLANO_TECNICO_SEGURANCA_INCREMENTO_06_2.md; restore representativo/offsite real faltam. |
| 28 | `deployed_build_identity_frontend_backend_schema_matches_candidate` | PENDENTE_HUMANO | Exige ambiente autorizado HTTPS/identidade implantada/volume. |
| 29 | `formative_check_projector_pilot_two_projectors_reconnect` | PENDENTE_HUMANO | Piloto docente/projetores/cross-surface; 40/46 também exigem revisão e CI. |
| 30 | `teacher_socket_role_and_account_device_isolation_shared_browser` | PARCIAL | I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md: perfis OFF/ON e testes anteriores; completar matriz e verificar escopo de rollout. |
| 31 | `v0127_independent_review_regression_and_release_ci` | PENDENTE_TECNICO | Auditoria documental/trechos concluída; revisão e CI finais incompletas. |
| 32 | `v76_database_and_media_backup_restore_with_hash_verification` | PARCIAL | Ensaios sintéticos anteriores: I7_1_RECUPERACAO_E_BASELINE.md e I7_PLANO_TECNICO_SEGURANCA_INCREMENTO_06_2.md; restore representativo/offsite real faltam. |
| 33 | `media_contextual_authorization_cross_class_revocation_projector` | PARCIAL | IT/unit anteriores; associar testes específicos e gate integral antes do aceite. |
| 34 | `media_upload_validation_polyglot_bomb_svg_active_content` | PARCIAL | IT/unit anteriores; associar testes específicos e gate integral antes do aceite. |
| 35 | `notion_import_ssrf_controls_and_temporary_url_internalization` | PARCIAL | IT/unit anteriores; associar testes específicos e gate integral antes do aceite. |
| 36 | `mermaid_and_static_html_without_csp_relaxation` | PARCIAL | IT/unit anteriores; associar testes específicos e gate integral antes do aceite. |
| 37 | `offline_package_v2_media_account_isolation_quota` | PARCIAL | IT/unit anteriores; associar testes específicos e gate integral antes do aceite. |
| 38 | `media_retention_lgpd_policy_human_decision` | PENDENTE_HUMANO | Decisão de titular/privacidade/PI/retencao; PUBLICATION_GATE.md e ADR-0053. |
| 39 | `production_media_volume_persistence_permissions_and_disk_monitoring` | PENDENTE_HUMANO | Exige ambiente autorizado HTTPS/identidade implantada/volume. |
| 40 | `v0130_cross_surface_pilot_and_independent_review_release_ci` | PENDENTE_HUMANO | Piloto docente/projetores/cross-surface; 40/46 também exigem revisão e CI. |
| 41 | `mind_map_explorer_side_reading_keyboard_mobile_and_zoom_200` | PARCIAL | Matriz Chromium e auditorias anteriores, WebKit pendente; I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md. |
| 42 | `library_to_journey_whole_and_structured_draft_review_and_publish` | PARCIAL | Matriz Chromium e auditorias anteriores, WebKit pendente; I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md. |
| 43 | `library_reuse_revision_isolation_media_preservation_and_no_silent_update` | PARCIAL | Matriz Chromium e auditorias anteriores, WebKit pendente; I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md. |
| 44 | `notion_with_media_into_journey_and_external_image_feedback` | PARCIAL | Matriz Chromium e auditorias anteriores, WebKit pendente; I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md. |
| 45 | `media_capacity_signal_and_integrated_db_media_recovery_rehearsal` | PARCIAL | Recuperação e mídia: I7_PLANO_TECNICO_PERFORMANCE_INCREMENTO_06_3.md; evidência pareada final pendente. |
| 46 | `v0131_cross_surface_pilot_and_independent_review_release_ci` | PENDENTE_HUMANO | Piloto docente/projetores/cross-surface; 40/46 também exigem revisão e CI. |
| 47 | `v0132_explorer_viewport_pan_zoom_menu_scrollspy_and_keyboard` | PARCIAL | Matriz Chromium e auditorias anteriores, WebKit pendente; I7_ESTABILIZACAO_OFFLINE_REGRESSAO.md. |
| 48 | `v0132_backup_readiness_and_empty_media_backup_regressions` | PARCIAL | Recuperação e mídia: I7_PLANO_TECNICO_PERFORMANCE_INCREMENTO_06_3.md; evidência pareada final pendente. |
| 49 | `v0133_import_integrity_irregular_markdown_files_and_manual_review` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 50 | `v0133_notion_authorized_workspace_oauth_and_block_pagination` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 51 | `v0133_explicit_ai_consent_and_deterministic_fallback` | PENDENTE_TECNICO | Não aceitar NA por ausência de nova IA: conferir feature existente, flags e testes de consentimento/fallback. |
| 52 | `v0134_declarative_contract_renderer_and_instance_isolation` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 53 | `v0134_immutable_revisions_authorization_and_restore` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 54 | `v0134_journey_snapshot_and_student_access` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 55 | `v0135_objective_key_revision_integrity` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 56 | `v0135_live_round_snapshot_and_recovery` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 57 | `v0136_live_lesson_grants_and_expiry` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 58 | `v0136_word_cloud_capacity_and_mobile` | PARCIAL | Contratos e IT/unit relatados em releases anteriores; mapear evidência específica e revisão final. |
| 59 | `v0136_ordered_migration_and_encrypted_recovery` | PARCIAL | Recuperação e mídia: I7_PLANO_TECNICO_PERFORMANCE_INCREMENTO_06_3.md; evidência pareada final pendente. |
| 60 | `v0137_dependency_audit_and_browser_regression` | PARCIAL | Scan de imagens anterior ao worker c43-3; rebuild/scan e WebKit faltam. |

Contagens exatas: PARCIAL=37, PENDENTE_HUMANO=20, PENDENTE_TECNICO=3.

Os gates parciais exigem associação do teste específico, revisão, comando/log/digest e responsável antes de promover status. Nenhum dado de verificador ou data foi inventado.
