# Destino de backup externo — Google Drive pessoal Verit (preparação)

Origem: PR #151 (8fe480f). Recuperada somente a configuração documental, sem incorporar a branch histórica. Remote proposto: `gdrive-ramuvi:Backups/Ramuvi`. Não autorizado/ativado nesta implementação.

## Preparar acesso

No navegador do responsável, configurar projeto Google Cloud dedicado, Drive API, consentimento OAuth e cliente Desktop próprio. Preferir escopo drive.file; verificar as condições vigentes de autorização e validade antes de operação contínua. Referência: [rclone Drive](https://rclone.org/drive/#making-your-own-client-id). Não enviar senha, token, segredo OAuth ou rclone.conf pelo chat, Git ou logs.

Autorizar `rclone config` com a conta Verit no computador confiável, nome gdrive-ramuvi, tipo drive, drive.file e sem service account/Shared Drive para conta pessoal. Consultar `rclone about gdrive-ramuvi:` e `rclone lsd gdrive-ramuvi:` apenas após autorização. A pasta pode precisar ser criada pelo próprio cliente dentro do escopo drive.file.

## Preparar operação na VPS (autorização A4 separada)

Usar o modelo de ambiente em BACKUP_RECOVERY.md; COMPOSE_FILE e WorkingDirectory apontam para /opt/ramuvi/app, com três overrides efetivos. Manter /etc/ramuvi/backup.env e rclone.conf em 0600, destinatário público age somente na VPS, identidade privada em custódia fora dela. Inicialmente BACKUP_KEEP_LOCAL=0. Instalar age/rclone e unidades systemd somente em janela autorizada. Provar upload e download de dado sintético; então criar ponto completo real autorizado, verificar cópia remota e restauração isolada com a chave em estação separada. Aprovar RPO/RTO, alertas e retenção antes de habilitar timer/rotação. Verificar capacidade e política de acesso/MFA.

Arquivos enviados: dump e mídia cifrados, checksums, manifesto de mídia (hashes/tamanhos) e marcador de conjunto por último. Metadados visíveis são classificação a aprovar; não enviar objetos claros. O Drive pessoal não oferece, por si só, garantia de imutabilidade contra credencial comprometida; manter uma segunda cópia independente conforme política. Não excluir arquivos remotamente nesta implementação. Sem OAuth, credenciais, agendamento ou produção alterados.
