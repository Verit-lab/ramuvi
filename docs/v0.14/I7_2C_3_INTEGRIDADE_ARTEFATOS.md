# I7.2c.3 — Integridade dos artefatos de recuperação

05/12/2026. Base fbca02e0. Execução supervisionada do plano diretor I7.

## Achados e decisões

- Um sidecar SHA-256 contendo o nome de outro arquivo íntegro podia passar em sha256sum --check, sem comprovar os bytes do artefato escolhido pelo operador. O helper verify-artifact-checksum.py exige exatamente um registro canônico do basename, calcula o SHA-256 do artefato selecionado e recusa symlinks e arquivos não regulares nos componentes finais. Não abre caminhos indicados pelo sidecar. Aceita modo texto/binário do sha256sum e nomes com espaços. Mantém as exceções legadas explícitas existentes, sem promovê-las a gate.
- verify-backup.sh já comparava a lista exata de versões, mas não os checksums SQL. Agora confere CRC32 assinado de todas as migrations da linhagem até a versão esperada, com UTF-8/BOM e normalização das quebras de linha, preservando o gap V88 e históricos registrados. Não prova que o schema não sofreu alterações manuais após as migrations; as verificações estruturais existentes continuam necessárias.
- verify-media-backup.sh extraía TAR antes de validar entradas. Agora usa --inspect do validador canônico de streaming existente, sem abrir caminhos de membros. Rejeita entradas não canônicas, links, dispositivos, duplicatas, padding/trailing data indevido, inconsistência de hash e ausência de objects/. Mantém comparação ao manifesto e referências do dump. Limite padrão de 4 GiB, configurável por BACKUP_MEDIA_STREAM_MAX_BYTES, alinhado ao caminho cifrado. TARs antigos não canônicos podem exigir recuperação controlada; não relaxar validação automática. O produtor legado backup-media.sh ainda usa extração de seu próprio TAR: não é um verificador genérico de arquivos externos.
- restore-postgres.sh conserva caminho absoluto do arquivo escolhido antes de mudar para PROJECT_ROOT. Não altera semântica de substituição, flags ou serviços.

## Evidências

115/115 testes dos scripts na rodada final (/tmp/ramuvi-i7-recovery-final-suite.log). Primeira rodada iniciada antes da atualização da fixture Flyway apresentou duas falhas por consultas não representadas no mock; suíte direcionada 6/6 e nova rodada completa aprovadas. 12/12 testes direcionados de mídia também passaram; não somar subconjuntos. Canários sintéticos incluem sidecar válido de arquivo diferente, múltiplos registros, links e arquivos especiais, versão Flyway correta com checksum diferente. Contrato V92 e diff check aprovados.

Dois ensaios reais de PostgreSQL com projetos descartáveis, sem dados reais. Primeiro com binário da baseline fbca02e0 e novos checksums; segundo com todas as alterações de recuperação e binário final da fatia acadêmica SHA-256 e1936da6c2ce8518b669621b9225728d78dd53c6faf71341628c91b1817e4c0c. Ambos RECOVERY_DRILL_PASS=1 FLYWAY_VERSION=92 DATA_SYNTHETIC_RESTORED=1 MEDIA_SYNTHETIC_RESTORED=1; segundo log /tmp/ramuvi-i7-recovery-final-drill.log. Containers próprios limpos ao término. Não é ensaio cifrado, offsite ou medição RPO/RTO real.

## Limites / gates

O checksum não é assinatura autenticada do produtor, nem protege contra alteração concorrente de arquivos depois da verificação. A recuperação requer diretório privado, artefatos imutáveis durante o procedimento e cadeia de custódia confiável. age indisponível; não houve instalação, criação de chave real, acesso a armazenamento externo ou descarte de backups. A política de revogação pós-rollback continua P0: não expor versão restaurada antes de invalidação/reconciliação das credenciais, claims, sessões e vínculos potencialmente reintroduzidos. Escopo institucional, RPO/RTO, custódia, retenção e restauração externa requerem aceite operacional. Gate v0.14 permanece NO-GO. Nenhum deploy nem mudança de infraestrutura.
