# Ramuvi — Plano operacional de backup e recuperação do PostgreSQL

**Estado:** código em desenvolvimento local na trilha BAK-01–05. A VPS v0.13.4/V83 teve backup local pareado e restore de banco isolado comprovados em 28/11/2026, mas sem age/rclone, rotina automática, cópia externa, RPO/RTO ou recuperação externa de produção homologados. As unidades abaixo são modelos, não instaladas.

## Escopo e premissas

O banco PostgreSQL armazena turmas, matrículas, Jornadas, avaliações, progresso, XP e autenticação acadêmica. Um backup do banco **não** substitui controle de versão do código, exportação das credenciais/segredos necessários às integrações, certificados TLS e eventual conteúdo hospedado fora da aplicação. O repositório/Compose não deve armazenar dados reais de alunos nem chaves privadas de recuperação.

Objetivos a aprovar com o responsável operacional:
- **RPO:** backup diário sugere até 24 horas de risco de perda de gravações, mas não comprova garantia. Se o negócio exigir menor RPO, avaliar WAL/PITR e armazenamento contínuo.
- **RTO:** definir após ensaio com volume representativo, restauração de arquivos, configuração de serviços e login real.
- Retenção e exclusão: definir com avaliação LGPD e necessidade acadêmica, além de política do provedor offsite. Exemplo de **14 cópias locais** criptografadas não é política de retenção legal nem substitui política de remoto.

## Como funciona a proteção

1. `scripts/release/backup-postgres.sh` gera dump custom, com SHA-256 e arquivo restrito. Na configuração **BACKUP_REQUIRE_ENCRYPTION=1**, age é obrigatório e recebe pg_dump diretamente por pipe. Não existe cópia temporária descriptografada no host. Se pg_dump/age/checksum falhar, arquivos parciais são eliminados e nada é anunciado como backup concluído.
2. `scripts/release/backup-offsite.sh` recusa execução sem destinatário público age e remote rclone. Depois do dump cifrado, envia o TAR do volume imutável de mídia pelo validador `validate-media-stream.py` diretamente para age, sem TAR ou extração em claro em arquivo no host. O contrato é TAR sem compressão, diretórios canônicos `objects/aa/bb/hash`, arquivos regulares com SHA-256 igual ao nome, sem links, duplicações, extensões ou trailer não nulo. Leituras de até 64 KiB, teto de 200 mil entradas e limite configurável do TAR (4 GiB padrão, incluindo overhead). O staging privado contém apenas ciphertext e metadados; SIGKILL pode deixar parciais cifrados, nunca um TAR claro criado pelo fluxo. Swap, hibernação, core dump e segurança do host são controles operacionais separados; não alegar ausência de todo resíduo físico.
3. O marcador `<dump>.recovery.json` registra nomes, tamanhos e SHA-256 do dump, mídia e sidecars. É publicado por último, após verificação dos bytes remotos de todos os componentes via `rclone check --download`, e localmente somente após verificação do próprio marcador remoto. `recovery-point.py verify MARCADOR --require-media` valida o conjunto local sem chave privada. A vinculação é integridade/completude, **não assinatura, garantia de origem, prova de referência a cada objeto do dump ou restore**. Metadados de hashes/tamanho não são criptografados; não contêm bytes de mídia, mas podem revelar volume e fingerprints. Avaliar proteção adicional conforme classificação dos dados. Apenas marcadores completos e conjuntos sem arquivos compartilhados entram na retenção. `BACKUP_KEEP_LOCAL=0` é o padrão seguro e não rotaciona; N > 0 mantém N conjuntos completos mais recentes e revalida integralmente cada candidato no remoto antes de retirar primeiro o marcador local e depois seus arquivos. Falha não autoriza exclusão do remoto; legados e órfãos não marcados são preservados para inventário manual. Interrupção pode deixar órfãos locais, nunca anunciá-los como completos.
4. `scripts/release/verify-backup.sh` verifica o dump em PostgreSQL 17 isolado, com contêiner sem acesso à rede, conferindo tabelas, Flyway, constraints e colunas de contrato. `BACKUP_REQUIRE_CHECKSUM=1` proíbe arquivo sem manifesto.
5. `scripts/release/restore-postgres.sh` **é destrutivo**, exige `--confirm-replace`, confere checksum antes de tocar no banco, ensaia em PostgreSQL isolado e faz um backup de segurança do estado anterior. Arquivos sem checksum só podem ser recuperados com `BACKUP_ALLOW_UNVERIFIED=1`, exceção manual de alto risco. Falha durante a substituição mantém a aplicação parada para intervenção, sem declarar sucesso.

## Configuração do agendamento (não instalada automaticamente)

Dependências no servidor de backup: Docker Compose, `age`, `rclone`, `flock`, `sha256sum`, Python 3 e permissão estritamente controlada de operar os contêineres PostgreSQL. Acesso a Docker equivale, na prática, a privilégio elevado: delimitar a conta do serviço e auditar suas credenciais.

- Gerar chave de cifragem com `age-keygen` em ambiente protegido. Guardar a **identidade privada fora da VPS**, em local controlado. O servidor recebe apenas o destinatário público `age1...`.
- Configurar um remote do rclone apontando para armazenamento **independente da VPS**, com credenciais limitadas e redundância. Proteger a configuração `/etc/ramuvi/rclone.conf` com permissão 0600.
- Preparar `/etc/ramuvi/backup.env` com as variáveis relevantes, sem compartilhar valores privados no Git:

```dotenv
COMPOSE_FILE=/opt/ramuvi/app/compose.yaml:/opt/ramuvi/app/compose.prod.yaml:/opt/ramuvi/app/compose.vps.yaml
COMPOSE_PROJECT_NAME=ramuvi
BACKUP_DIR=/opt/ramuvi/backups
BACKUP_AGE_RECIPIENT=age1...PUBLIC_KEY...
BACKUP_OFFSITE_REMOTE=remote-configurado:ramuvi/producao
BACKUP_KEEP_LOCAL=0
BACKUP_MEDIA_STREAM_MAX_BYTES=4294967296
RCLONE_CONFIG=/etc/ramuvi/rclone.conf
BACKUP_REQUIRE_ENCRYPTION=1
```

**Ajustar** `COMPOSE_FILE` e `COMPOSE_PROJECT_NAME` com os valores REAIS do deploy. Não utilizar o exemplo diretamente. Não guardar senha de banco aqui desnecessariamente; Docker Compose obtém a configuração existente da implantação segura.

- Arquivos de exemplo: `scripts/release/systemd/ramuvi-backup.service` e `ramuvi-backup.timer`. O serviço usa `WorkingDirectory=/opt/ramuvi/app` (symlink da release ativa) e `EnvironmentFile=/etc/ramuvi/backup.env`. Verificar localização da instalação, conta do serviço, permissões Docker e timezone do servidor.
- Somente após revisão de configuração e ensaio manual: instalar as unidades em `/etc/systemd/system`, fazer `systemctl daemon-reload`, testar uma execução manual, inspecionar logs e **então** habilitar o timer. Nada nesta PR instala ou habilita unidades automaticamente.
- Monitorar a última execução bem-sucedida e idade do último backup externo. Falhas de backup devem alertar o operador; um timer sozinho não assegura disponibilidade.

## Verificação periódica de recuperação

Foi incluído um **timer mensal opcional** para ensaio sintético:
- scripts/release/run-periodic-recovery.sh
- scripts/release/systemd/ramuvi-recovery-drill.service
- scripts/release/systemd/ramuvi-recovery-drill.timer

A unidade requer /etc/ramuvi/recovery.env contendo
RAMUVI_RECOVERY_TEST_JAR=/caminho/do/ramuvi-api-0.12.0.jar. Ela cria
contêineres isolados e os remove após o teste. **Não habilitar** sem
confirmar que o JAR da versão é compatível com Flyway no checkout e
que existe uma conta autorizada a usar Docker. Falhas devem gerar
alertas e acompanhamento do operador.

Esse teste **não utiliza backup real de produção**. A cada trimestre,
realizar adicionalmente em estação de recuperação autorizada a
restauração de um pacote cifrado baixado do offsite, com a chave privada
mantida fora da VPS; medir RTO e perda potencial de dados e registrar
o resultado. Nenhum timer foi instalado ou ativado nesta PR.

## Validação de restauração

### Sintética, automatizável e sem tocar produção

```bash
scripts/release/rehearse-recovery.sh \
  --backend-jar backend/target/ramuvi-api-0.12.0.jar \
  --confirm-synthetic-only
```

O ensaio cria projeto Compose, porta TCP e volume efêmeros próprios, sobe a API apenas contra esse PostgreSQL, aplica Flyway, insere marcador sintético, executa os **scripts reais** de backup/verificação/restauração e confere marcador + versão Flyway; ao sair, remove contêineres, volume e dumps de teste. Não aponte esse ensaio para dados de produção. A versão do JAR precisa corresponder ao schema a verificar.

Resultado em 19/11: `RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=68 DATA_SYNTHETIC_RESTORED=1`, após cerca de 37 s no notebook conectado. **Esse tempo não é RTO de produção.**

### Cópias reais, em estação isolada, após autorização operacional

1. Baixar do remoto o marcador `.recovery.json` e todos os cinco arquivos nomeados nele, em estação de recuperação autorizada. Conferir o conjunto com `python3 scripts/release/recovery-point.py verify MARCADOR --require-media`. Marcador ausente/incompleto não é um ponto aceito.
2. Preparar diretório de trabalho de propriedade do operador, modo 0700, em volume protegido e com espaço suficiente; manter a chave privada somente nessa estação. A verificação escreve dump e TAR descriptografados temporariamente nesse volume. Garantir política de swap/core/criptografia de disco, não usar diretório público ou de produção.
3. Executar, com versão do checkout/schema compatível: `BACKUP_AGE_IDENTITY=/caminho/protegido/identity.txt ARENA_SCHEMA_VERSION=83 scripts/release/verify-recovery-point.sh MARCADOR DIRETORIO_PRIVADO --confirm-isolated`. O script valida ciphertext, descriptografa, revalida TAR canônico e manifesto, cruza content_assets do dump com mídia, e verifica restauração em PostgreSQL temporário sem rede. Não altera banco ativo. O comando só imprime RECOVERY_POINT_RESTORE_VERIFIED depois de todos os passos.
4. Em ensaio autorizado e isolado, verificar também aplicação compatível, login, consistência de notas/progresso/XP e arquivos de configuração recuperáveis. Para recuperação efetiva seguir plano de substituição específico; a verificação não restaura a aplicação em produção.
5. Workspace é limpo em saída e sinais tratáveis; crash e SSD podem preservar resíduos, por isso volume protegido e política de descarte são obrigatórios. Documentar RPO/RTO observados, responsável, data, versão, digest e risco de gravações posteriores.

**Nunca executar `restore-postgres.sh` no ambiente de produção sem autorização explícita, janela de manutenção, ponto de retorno e rollback aprovado.**

## Limites e riscos residuais

- Não foi configurado remote real, timer na VPS, chave pública age de produção ou rotina de alertas; não declarar configuração/aceite. Iniciar com BACKUP_KEEP_LOCAL=0 até validar a recuperação externa e aprovar retenção. Google Drive pessoal é opção registrada no PR #151; consultar [guia de preparação](GOOGLE_DRIVE_GMAIL.md).
- Em 19/11 foi feita **validação integrada local com age v1.3.1 e rclone reais** (instalados temporariamente no notebook), chave age temporária, PostgreSQL simulado sem dados pessoais e destino rclone local isolado: cifragem em streaming, cópia externa, leitura remota, SHA-256 e descriptografia do arquivo sintético passaram. A chave privada sintética e os arquivos foram descartados após o teste. **Não foi validado o provedor de armazenamento externo da VPS**, nem o age instalado no servidor.
- Os testes unitários da rotina usam age/rclone simulados para falhas e cleanup; complementarmente, o teste acima comprovou comportamento com os binários reais. O rclone --download transfere os bytes cifrados novamente para comparação, com potencial custo do provedor.
- Retenção remota, imutabilidade, versionamento, proteção anti-ransomware e escrows de segredos precisam de decisões da Verit.
- `BACKUP_KEEP=14` da instalação de sala é legado e não torna cópias necessariamente criptografadas. Em produção o fluxo recomendado é `backup-offsite.sh`, que mantém os backups até comprovar o destino externo.
- A conclusão do ensaio isolado e a aprovação dos testes locais **não** significam que a recuperação externa de produção da VPS está homologada; esse gate permanece aberto.
