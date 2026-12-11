# Reconciliação normativa dos 66 critérios — v0.14.0 (2026-12-11)

Gerada por `release-governance.py report` e `prepare` (política ADR-0106 normativa) sobre a main
`c802925c` (CI exata [48860363201](https://github.com/Verit-lab/ramuvi/actions/runs/48860363201), 4/4),
baseline de produção `91351337` (V86). O registro de evidências é privado e contém somente arquivos
existentes, verificados por SHA-256. Nenhum PASS, N/A, revisor ou data foi criado para esta reconciliação.

## Resultado

- **PREPARE: NO_GO_PREPARE** (77 bloqueios). Nenhuma implantação, tag ou publicação é autorizada.
- Critérios: PARTIAL 9, PENDING 57. Nenhum FAIL; nenhum critério é PASS no SHA atual.
- Impacto 91351337 → c802925c: 735 arquivos; domínios transversais build, dependencies, flags, infra, security. Toda revalidação I é aplicável.
- Impacto 2798e311 → c802925c: apenas `docs` e `release-scripts` (sem runtime). Evidência I de 2798e311
  pode ser reutilizada com revisão nomeada do reuso; evidência A precisa ser renovada no SHA final.

## Bloqueios transversais

1. Autorização `DEPLOY` vinculada ao SHA e ao ambiente: a autorização registrada em 11/12 é do
   proprietário e acompanha decisão técnica NO-GO; não tem escopo, SHA final nem ambiente.
2. Manifesto de artefatos verificado (imagem, revisão, buildSha, imagens de rollback) e backup V86
   fresco com restauração verificada: não produzidos nesta execução.
3. A E2E principal da CI usa flags diferentes das pretendidas para produção
   (`APP_LIVE_MEMBER_JOIN_ENABLED`, `APP_STUDENT_OIDC_ENABLED`, `APP_STUDENT_IDENTITY_CLASSROOM_JOIN_LINKS_ENABLED`,
   `APP_STUDENT_IDENTITY_ENROLLMENT_CLAIM_ENABLED`, `APP_STUDENT_IDENTITY_STUDY_SESSION_ENABLED`,
   `APP_STUDY_LIVE_DEVICE_CLAIM_STUDY_ENABLED`). Toda evidência CI fica PARTIAL até haver execução no perfil pretendido.
4. Evidências A (restore 09/12, ensaio V86→V92/rollback, Trivy 10/12, matriz de flags) são de 2798e311.
5. Rotas H sem decisão registrada (SUPPORTED/UNSUPPORTED com responsável e revisor distinto).
6. Evidências físicas, de provedor real (Google OIDC, Notion), piloto docente, revisões e decisões de
   política (LGPD/retenção, escopo docente, RPO/RTO) inexistentes ou apenas declaratórias.

## Critérios

| Classe | Critério | Fases | Status | Pendências por fase/tipo |
|---|---|---|---|---|
| I | `ios_safari_physical` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `android_pwa_upgrade` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `voiceover_keyboard_zoom` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `network_degraded_two_projectors` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `teacher_pedagogical_pilot` | PRE | PARTIAL | PRE.PHYSICAL PARTIAL (evidência parcial) |
| A | `backup_restore_rollback` | PRE/DEP | PENDING | DEP.RECOVERY PENDING (sem evidência); PRE.RECOVERY PARTIAL (evidência em 2798e311, exige SHA exato) |
| A | `security_privacy_authorization` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SCAN PARTIAL (evidência em 2798e311, exige SHA exato); PRE.REVIEW PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| A | `release_owner_go_nogo` | PRE/PUB | PENDING | PRE.DECISION PARTIAL (evidência em 2798e311, exige SHA exato); PUB.DECISION PENDING (sem evidência) |
| I | `student_oidc_disabled_or_verified_providers` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PROVIDER PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| H | `v68_representative_restore` | PRE | PENDING | PRE.RECOVERY PENDING (sem evidência); sem decisão de rota |
| A | `public_https_routing_and_secure_session` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); VER.RUNTIME PENDING (sem evidência) |
| I | `offline_journey_safari_android_cold_start_sync_revocation` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `onboarding_verified_google_scoped_join_link_xp_continuity` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PROVIDER PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| H | `v71_v72_representative_backup_restore` | PRE | PENDING | PRE.RECOVERY PENDING (sem evidência); sem decisão de rota |
| I | `legacy_device_claim_revocation_rollout_decision` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.DECISION PENDING (sem evidência) |
| I | `join_link_google_oidc_https_csrf_and_teacher_approval` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PROVIDER PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| A | `teacher_classroom_authorization_scope_decision` | PRE | PENDING | PRE.DECISION PENDING (sem evidência); PRE.REVIEW PENDING (sem evidência) |
| H | `v73_representative_backup_restore_and_binary_rollback` | PRE | PENDING | PRE.RECOVERY PENDING (sem evidência); sem decisão de rota |
| I | `classroom_hub_session_lifecycle_pilot_teacher` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `live_member_join_real_oidc_https_two_devices` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PROVIDER PENDING (sem evidência); PRE.PHYSICAL PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| I | `library_share_token_privacy_copyright_review` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| I | `personal_library_cross_device_lgpd_retention_decision` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.DECISION PENDING (sem evidência); PRE.PHYSICAL PENDING (sem evidência) |
| A | `v0122_flags_off_until_cohort_acceptance` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PARTIAL (evidência em 2798e311, exige SHA exato); VER.RUNTIME PENDING (sem evidência) |
| I | `verified_account_live_session_isolation_shared_browser` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `no_implicit_device_fallback_revocation_and_guest_choice` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção) |
| A | `v0123_architectural_audit_regression_and_release_ci` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| H | `v74_v75_representative_backup_restore_and_binary_rollback` | PRE | PENDING | PRE.RECOVERY PENDING (sem evidência); sem decisão de rota |
| A | `deployed_build_identity_frontend_backend_schema_matches_candidate` | VER | PENDING | VER.RUNTIME PENDING (sem evidência) |
| I | `formative_check_projector_pilot_two_projectors_reconnect` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `teacher_socket_role_and_account_device_isolation_shared_browser` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| A | `v0127_independent_review_regression_and_release_ci` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| A | `v76_database_and_media_backup_restore_with_hash_verification` | PRE/DEP | PENDING | DEP.RECOVERY PENDING (sem evidência); PRE.RECOVERY PARTIAL (evidência em 2798e311, exige SHA exato) |
| I | `media_contextual_authorization_cross_class_revocation_projector` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); VER.RUNTIME PENDING (sem evidência) |
| I | `media_upload_validation_polyglot_bomb_svg_active_content` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| I | `notion_import_ssrf_controls_and_temporary_url_internalization` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| I | `mermaid_and_static_html_without_csp_relaxation` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); VER.RUNTIME PENDING (sem evidência) |
| I | `offline_package_v2_media_account_isolation_quota` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| A | `media_retention_lgpd_policy_human_decision` | PRE | PENDING | PRE.DECISION PENDING (sem evidência) |
| A | `production_media_volume_persistence_permissions_and_disk_monitoring` | PRE/VER | PENDING | PRE.OPERATIONS PARTIAL (evidência em 2798e311, exige SHA exato); VER.RUNTIME PENDING (sem evidência) |
| A | `v0130_cross_surface_pilot_and_independent_review_release_ci` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência); PRE.PHYSICAL PENDING (sem evidência) |
| I | `mind_map_explorer_side_reading_keyboard_mobile_and_zoom_200` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `library_to_journey_whole_and_structured_draft_review_and_publish` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SYNTHETIC PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| I | `library_reuse_revision_isolation_media_preservation_and_no_silent_update` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção) |
| I | `notion_with_media_into_journey_and_external_image_feedback` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PROVIDER PENDING (sem evidência) |
| A | `media_capacity_signal_and_integrated_db_media_recovery_rehearsal` | PRE | PENDING | PRE.RECOVERY PENDING (sem evidência); PRE.OPERATIONS PENDING (sem evidência) |
| A | `v0131_cross_surface_pilot_and_independent_review_release_ci` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência); PRE.PHYSICAL PENDING (sem evidência) |
| I | `v0132_explorer_viewport_pan_zoom_menu_scrollspy_and_keyboard` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção) |
| A | `v0132_backup_readiness_and_empty_media_backup_regressions` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.RECOVERY PARTIAL (evidência em 2798e311, exige SHA exato) |
| I | `v0133_import_integrity_irregular_markdown_files_and_manual_review` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| I | `v0133_notion_authorized_workspace_oauth_and_block_pagination` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PROVIDER PENDING (sem evidência) |
| I | `v0133_explicit_ai_consent_and_deterministic_fallback` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.REVIEW PENDING (sem evidência) |
| I | `v0134_declarative_contract_renderer_and_instance_isolation` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SYNTHETIC PENDING (sem evidência) |
| I | `v0134_immutable_revisions_authorization_and_restore` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção) |
| I | `v0134_journey_snapshot_and_student_access` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SYNTHETIC PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| I | `v0135_objective_key_revision_integrity` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SYNTHETIC PENDING (sem evidência) |
| I | `v0135_live_round_snapshot_and_recovery` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção) |
| I | `v0136_live_lesson_grants_and_expiry` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção) |
| I | `v0136_word_cloud_capacity_and_mobile` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| A | `v0136_ordered_migration_and_encrypted_recovery` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.RECOVERY PARTIAL (evidência em 2798e311, exige SHA exato); VER.RUNTIME PENDING (sem evidência) |
| A | `v0137_dependency_audit_and_browser_regression` | PRE | PARTIAL | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SCAN PARTIAL (evidência em 2798e311, exige SHA exato) |
| A | `v014_v86_v92_upgrade_binary_rollback_and_credential_invalidation` | PRE/VER | PENDING | PRE.RECOVERY PARTIAL (evidência em 2798e311, exige SHA exato); VER.RUNTIME PENDING (sem evidência) |
| A | `v014_encrypted_offsite_recovery_station_measured_rpo_rto` | PRE | PENDING | PRE.RECOVERY PARTIAL (evidência em 2798e311, exige SHA exato); PRE.DECISION PENDING (sem evidência) |
| I | `v014_teams_scope_xp_activity_authorization_and_flag_rollout` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.DECISION PENDING (sem evidência) |
| I | `v014_arena_timer_mobile_dock_and_cross_device_pilot` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.PHYSICAL PENDING (sem evidência) |
| I | `v014_institutional_identity_linking_and_provider_flag_decision` | PRE/VER | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.DECISION PENDING (sem evidência); VER.RUNTIME PENDING (sem evidência) |
| A | `v014_exact_candidate_container_security_and_release_regression` | PRE | PENDING | PRE.CI PARTIAL (perfil de flags da CI ≠ produção); PRE.SCAN PARTIAL (evidência em 2798e311, exige SHA exato); PRE.ARTIFACT PENDING (sem evidência) |

Status de evidência: PASS por tipo não aparece na última coluna. RUNTIME (VER) só pode existir após a
implantação; DEPLOY só na janela. Ver [RELEASE_GOVERNANCE.md](RELEASE_GOVERNANCE.md).
