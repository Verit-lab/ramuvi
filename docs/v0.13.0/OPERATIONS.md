# v0.13.0 — Operação de mídia

**Estado:** scripts implementados e testados (I10); nada aplicado em produção (A4 não autorizado).

## 1. Volume

- Volume nomeado dedicado `media_data` montado em `/var/lib/ramuvi/media` **somente no backend** (`compose.yaml`; herdado por `compose.prod.yaml`).
- `backend/Dockerfile` cria o diretório e o entrega a `arena` antes de `USER arena`; o Docker copia essa posse para o volume vazio na primeira montagem. O container continua sem root.
- Layout: `objects/ab/cd/<sha256>` (marcado somente leitura após finalizar) e `tmp/` (escrita temporária no mesmo filesystem, condição para `ATOMIC_MOVE`).
- Configuração: `APP_MEDIA_ROOT`, `APP_MEDIA_MAX_RASTER_BYTES`, `APP_MEDIA_OWNER_QUOTA_BYTES`, `APP_MEDIA_MIN_FREE_BYTES`. Sem segredos.
- Monitoramento: **não implementado nesta release** — a gravação falha com erro explícito quando o volume não é gravável ou o espaço livre fica abaixo de `APP_MEDIA_MIN_FREE_BYTES`; ocupação do disco deve ser acompanhada pelo monitoramento da VPS (pendência operacional).
- **Redeploy:** `docker compose down` preserva volumes nomeados; **nunca** usar `down --volumes` fora de projetos descartáveis (os scripts de ensaio já usam nomes de projeto próprios).

## 2. Backup

Ordem obrigatória (consistência sem transação comum):

1. `backup-postgres.sh` (dump) — registra a cabeça do schema.
2. Cópia dos objetos de mídia **depois** do dump. Como objetos são imutáveis e nunca apagados nesta release, todo `content_assets.sha256` presente no dump existe na cópia.
3. Manifesto `<arquivo>.manifest` (`sha256<TAB>bytes`, com o dump pareado no cabeçalho) e `<arquivo>.tar.sha256`.
4. Cifragem `age` e envio offsite como hoje (`backup-offsite.sh`); objetos podem ser enviados de forma incremental por nome (o nome é o hash).

Comandos (I10): `scripts/release/backup-postgres.sh` → `scripts/release/backup-media.sh --paired-dump <dump>` (gera `.tar`, `.manifest`, `.sha256`; recusa objeto cujo hash difere do nome).

## 3. Restauração e verificação

Comando (I10): `scripts/release/verify-media-backup.sh <media.tar> --dump <dump>` — confere checksum, hash de cada objeto, manifesto exato e que toda linha de `content_assets` do dump tem seu objeto (pg_restore isolado, sem rede). `release-gate.sh final` exige `--media-backup` quando o schema de origem é V76+. Restauração do volume: com o backend parado, extrair o `.tar` no volume `media_data` (`tar -C /var/lib/ramuvi/media -xf`) e devolver a posse ao usuário do backend (`docker compose run --rm --user root backend chown -R arena:arena /var/lib/ramuvi/media`), antes de subir o backend.

`verify-backup.sh` confere que o dump restaurado (V76+) contém `content_assets`; a correspondência banco × arquivos é feita por `verify-media-backup.sh`. `rehearse-recovery.sh` **não** foi estendido para mídia (pendência; ensaio de mídia registrado no checkpoint).

**Backup só é "completo" quando banco e mídia passam juntos.**

## 4. Inventário de órfãos

Comando (I10): `scripts/release/media-inventory.sh` (somente leitura; sai com código 2 se houver linha sem arquivo).

Lista: linhas sem arquivo (crítico), arquivos sem linha (lixo de upload interrompido) e assets sem referência em nenhum corpo (busca textual conservadora). Não apaga nada.

## 5. Deploy (preparação — não executar)

1. Backup completo (§2) e verificação (§3) na VPS.
2. `git checkout <SHA>`; build com `RAMUVI_BUILD_SHA`.
3. Subir backend: Flyway aplica V76 (aditiva). Volume criado vazio na primeira subida.
4. Smoke: rotas do I0 §29 + `POST` de upload autenticado, `GET` de asset autorizado (200) e não autorizado (404), `/api/health/ready` com `version=0.13.0` e `buildSha`.
5. **Rollback:** voltar binários para v0.12.7 é seguro para o schema (V76 só acrescenta tabela), mas o frontend v0.12.7 **não renderiza imagens** (descarta `img`) e o leitor antigo mostra Mermaid como código: conteúdo rico continua legível como texto, não exibido. Não apagar o volume nem a tabela no rollback.
6. **Rollback e offline (revisão I11, P2-2):** o leitor v0.13 atualiza o IndexedDB `ramuvi-offline-v1` para a versão 2 (store de mídia). Após voltar para v0.12.7, o leitor estático antigo abre o banco na versão 1 e recebe `VersionError`: pacotes baixados (inclusive conclusões pendentes) ficam inacessíveis **até reaplicar a v0.13**; nada é apagado. Orientação: antes de um rollback, avisar alunos a sincronizar pendências; a publicação de materiais com imagens também volta a ser recusada pela política da v0.12.7.
