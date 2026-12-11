# Retenção de recuperação — planejador revisado, somente dry-run

O planejador original por proximidade temporal podia associar a mesma mídia
a dois dumps. O novo `scripts/release/plan-recovery-retention.py` usa
o marcador canônico e verifica arquivos, tamanhos, hashes, manifesto e
pareamento por meio de recovery-point.py. Recusa inventário incompleto,
arquivos compartilhados, mídia adulterada e pins desconhecidos. O resultado
lista apenas os marcadores; não tem operação de exclusão.

Proposta única: 28 pontos recentes, um por cada uma das quatro semanas ISO
anteriores (quando disponíveis) e pins explícitos pré-migração, com política
de expiração dos pins a aprovar. Nenhuma exclusão nesta release. A cobertura
de mídia não vazia e inventário remoto completo exigem ensaio adicional.
BACKUP_KEEP_LOCAL=0 permanece sem rotação; não trocar por 28 enquanto
a estratégia de pontos semanais e pins não estiver implementada no serviço.

Uso local: fornecer diretório com todos os pontos cifrados e marcadores.
Listagens de nomes do Drive não são prova de integridade. Obter cópias
autorizadas e verificar primeiro. Não usar a saída como comando de remoção.
