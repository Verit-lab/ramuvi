# v0.13.0 — Operação de mídia

**Estado:** plano. Nada aqui foi aplicado em produção (A4 não autorizado). Implementação de scripts no I10.

## 1. Volume

- Volume nomeado dedicado `ramuvi_media` montado em `/var/lib/ramuvi/media` **somente no backend** (`compose.yaml`; herdado por `compose.prod.yaml`).
- `backend/Dockerfile` cria o diretório e o entrega a `arena` antes de `USER arena`; o Docker copia essa posse para o volume vazio na primeira montagem. O container continua sem root.
- Layout: `objects/ab/cd/<sha256>` (somente leitura após finalizar, modo `0440`) e `tmp/` (escrita temporária no mesmo filesystem, condição para `ATOMIC_MOVE`).
- Configuração: `APP_MEDIA_ROOT`, `APP_MEDIA_MAX_RASTER_BYTES`, `APP_MEDIA_OWNER_QUOTA_BYTES`, `APP_MEDIA_MIN_FREE_BYTES`. Sem segredos.
- Monitoramento: `/api/health/ready` passa a falhar se o diretório não for gravável; ocupação exposta só ao professor.
- **Redeploy:** `docker compose down` preserva volumes nomeados; **nunca** usar `down --volumes` fora de projetos descartáveis (os scripts de ensaio já usam nomes de projeto próprios).

## 2. Backup

Ordem obrigatória (consistência sem transação comum):

1. `backup-postgres.sh` (dump) — registra a cabeça do schema.
2. Cópia dos objetos de mídia **depois** do dump. Como objetos são imutáveis e nunca apagados nesta release, todo `content_assets.sha256` presente no dump existe na cópia.
3. Manifesto `media-manifest.tsv` (`sha256<TAB>bytes`) + `.sha256` do manifesto + versão da aplicação e schema.
4. Cifragem `age` e envio offsite como hoje (`backup-offsite.sh`); objetos podem ser enviados de forma incremental por nome (o nome é o hash).

## 3. Restauração e verificação

`verify-backup.sh` (estendido): restaura o dump isolado, extrai a lista de `content_assets`, confere que cada hash existe no conjunto de mídia e que `sha256(arquivo) == nome`. Reporta ausentes e excedentes. `rehearse-recovery.sh` (estendido): cria um asset sintético antes do backup e lê pelo endpoint após restaurar.

**Backup só é "completo" quando banco e mídia passam juntos.**

## 4. Inventário de órfãos

Comando dry-run (I10) que lista: linhas sem arquivo (crítico), arquivos sem linha (lixo de upload interrompido), assets sem referência em nenhum corpo. Não apaga nada.

## 5. Deploy (preparação — não executar)

1. Backup completo (§2) e verificação (§3) na VPS.
2. `git checkout <SHA>`; build com `RAMUVI_BUILD_SHA`.
3. Subir backend: Flyway aplica V76 (aditiva). Volume criado vazio na primeira subida.
4. Smoke: rotas do I0 §29 + `POST` de upload autenticado, `GET` de asset autorizado (200) e não autorizado (404), `/api/health/ready` com `version=0.13.0` e `buildSha`.
5. **Rollback:** voltar binários para v0.12.7 é seguro para o schema (V76 só acrescenta tabela), mas o frontend v0.12.7 **não renderiza imagens** (descarta `img`) e o leitor antigo mostra Mermaid como código: conteúdo rico continua legível como texto, não exibido. Não apagar o volume nem a tabela no rollback.
