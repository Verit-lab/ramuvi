# v0.13.1 — Operação, publicação e rollback

**Estado:** A4 autorizado pelo responsável em 2026-11-26. Execução e resultado registrados em `RELEASE_CANDIDATE.md` (nada é declarado executado aqui). Produção observada: **0.12.7** (`fe5728c`, schema V75 inferido). A v0.13.0 **não** foi implantada; a v0.13.1 a substitui como próxima candidata e inclui todo o seu conteúdo (V76, volume de mídia).

## 1. Ocupação do volume de mídia (novo)

`scripts/release/media-capacity.sh` — somente leitura. Uma linha `MEDIA_CAPACITY status=OK|WARN|CRIT used_pct=… free_bytes=… media_bytes=… objects=…`; saída 0/1/2 (3 = erro de medição, fail-closed).

- WARN: uso ≥ 80%. CRIT: uso ≥ 90% **ou** livre < 2 × `APP_MEDIA_MIN_FREE_BYTES` (o backend recusa uploads abaixo de 1 ×).
- Agendamento de exemplo: `scripts/release/systemd/ramuvi-media-capacity.{service,timer}` (horário). Não instalar sem revisar diretório e destino de alerta (`OnFailure=` ou monitoramento da VPS).
- Complementar: `media-inventory.sh` (órfãos, linhas sem arquivo — inclusive assets de prévias canceladas do Notion).

## 2. Backup e verificação (inalterados desde a v0.13.0)

Ordem: `backup-postgres.sh` → `backup-media.sh --paired-dump <dump>` → `verify-backup.sh` + `verify-media-backup.sh <tar> --dump <dump>`. Offsite: `backup-offsite.sh` (dump + mídia cifrados com `age`). Backup só é completo quando banco **e** mídia passam juntos.

## 3. Ensaio de recuperação integrado (novo)

`rehearse-recovery.sh --backend-jar <jar> --confirm-synthetic-only` cria um projeto Compose próprio e efêmero; a partir de V76 também grava um objeto de mídia sintético + linha `content_assets`, faz dump → backup de mídia → verificação cruzada → apaga **só** o diretório de mídia do ensaio → restaura banco e mídia → compara bytes. Nunca toca volumes de produção.

Evidência (2026-11-26, JAR 0.13.1): `RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=76 DATA_SYNTHETIC_RESTORED=1 MEDIA_SYNTHETIC_RESTORED=1`.

## 4. Publicação (preparação — não executar sem A4)

1. Confirmar SHA, CI 4/4 no SHA e estado real da VPS (`/api/health/ready`, `flyway_schema_history`).
2. Backup completo (§2) e verificação; registrar schema de origem (esperado V75).
3. Criar o volume `media_data` (primeira subida da linha 0.13) e conferir dono `arena`.
4. `git checkout <SHA>`; build com `RAMUVI_BUILD_SHA=<SHA>`; subir backend (Flyway V76 aditiva) e depois frontend.
5. Smoke: rotas públicas/protegidas do contrato; `/api/health/ready` com `version=0.13.1` e `buildSha`; upload autenticado; asset autorizado 200 / não autorizado 404; Biblioteca → Mapa → painel; Biblioteca → Criar Jornada (rascunho) em turma de teste; `media-capacity.sh` = OK.
6. `release-gate.sh final --ci-run-url … --backup … --media-backup … --attestation docs/v0.13.1/…` com o aceite preenchido.

## 5. Rollback

- **v0.13.1 → v0.13.0:** binários compatíveis (mesmo schema V76). Jornadas criadas pela Biblioteca continuam Jornadas comuns. Recursos estruturados mantêm `source_reference` (texto inofensivo para a v0.13.0).
- **→ v0.12.7 (pré-0.13):** schema V76 é aditivo; a configuração Flyway do projeto não altera `ignoreMigrationPatterns`, cujo padrão (`*:future`) aceita a V76 já aplicada como migração futura. **Confirmado em ensaio isolado (2026-11-26):** JAR 0.12.7 construído do SHA de produção `fe5728c` subiu pronto sobre V76 com dados preservados, e a 0.13.1 foi reaplicada (`ROLLBACK_DRILL_PASS=1`). Não remover a tabela. Consequências conhecidas: imagens não renderizadas; Mermaid como código; pacotes offline v2 inacessíveis até reaplicar 0.13.x (IndexedDB atualizado); publicação de materiais com imagens recusada. Avisar alunos para sincronizar pendências antes.
- **Nunca** no rollback: apagar volume `media_data`, tabela `content_assets` ou arquivos; restaurar banco antigo se houver operações posteriores ao backup.

## 6. Política de retenção — aprovada em 2026-11-26 (sem exclusão automática)

| Item | Proposta |
| --- | --- |
| Assets em uso (referenciados por qualquer corpo, inclusive snapshots) | Manter indefinidamente |
| Assets sem referência | Reportar mensalmente; elegíveis a exclusão manual após 180 dias sem referência e fora de qualquer backup retido |
| Prévias canceladas (Notion) | Mesma regra de "sem referência" (já inventariadas) |
| Revisões históricas / conteúdo arquivado | Manter (snapshots de Jornadas dependem deles) |
| Backups | Retenção atual da política de backup; mídia segue o dump pareado |
| Solicitação de exclusão (LGPD) | Procedimento manual: localizar referências, remover dos corpos editáveis, registrar; snapshots publicados exigem decisão do controlador; backups expiram pela retenção |

A aprovação **não** autoriza exclusão automática nem exclusão de arquivos reais: toda exclusão segue o procedimento manual acima, com registro.
