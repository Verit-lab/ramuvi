# ADR-0096 — Backup cifrado por streaming e pontos de recuperação pareados

- Status: Proposto (implementação local BAK-02–04; aceite operacional pendente).
- Data: 2026-11-28.
- Relacionados: ADR-0081 (mídia imutável), ADR-0090, I12-A/H03, SEC-01–03. ADR-0095 está reservado à avaliação V84 no PR #189.

## Contexto

O wrapper offsite produzia e extraía TAR de mídia em claro antes de cifrar, com risco de resíduos em falhas. A rotação independente de dump e mídia podia remover conjuntos inconsistentes. V83 exige recuperação pareada e preservação de histórico. Chave privada age não pertence à VPS.

## Decisão proposta

Validar TAR canônico do volume imutável e cifrar os mesmos bytes em pipeline com pipefail, sem arquivos claros no host de backup. Limitar bytes e entradas; staging privado só de ciphertext/metadados. Conservar scripts legados de backup manual. Publicar marcador de recuperação v1 após upload e verificação de todo conjunto, vinculando dump, mídia e sidecars por nomes, tamanhos e SHA-256. Rotacionar apenas conjuntos completos, não compartilhados, após revalidação integral do remoto; retirar marcador local antes dos arquivos. Cópias antigas sem marcador e órfãos são preservados. Nenhuma exclusão remota.

Validação do marcador sem chave não prova autenticidade de origem ou capacidade de restaurar. Chave privada em estação separada; verificar ciphertext, descriptografar em volume privado protegido, revalidar TAR/manifesto, cruzar referências do dump e restaurar banco isolado. RPO/RTO, identidade de origem, políticas de swap/core dump, armazenamento remoto, metadados visíveis, alertas e retenção exigem decisão operacional.

## Alternativas

- Manter TAR temporário em disco: risco de resíduos após crash; rejeitado.
- tmpfs: consome memória proporcional ao volume, pode paginar para swap; rejeitado como default.
- Diretórios remotos transacionais ou novo serviço: custo adicional; marker last em armazenamento atual é suficiente como índice de completude, não transação distribuída.
- Cópia sem marcador ou rotação por arquivo: não comprova par; rejeitado.

## Compatibilidade e recuperação

Sem migration, alteração de API, flag, chave ou dependência de aplicação. Python 3 e age/rclone são dependências operacionais; scripts e nomes legados seguem legíveis. Marcador incompleto não é elegível; falhas podem deixar ciphertext órfão para inventário manual. Não retornar ao wrapper antigo após ativação sem decisão, pois perde a semântica de retenção. Desabilitar rotina nova preserva backups existentes; nunca restaurar banco real automaticamente. Aceite requer teste sintético real, restore externo autorizado, CI exata e políticas humanas.
