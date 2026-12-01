# Ramuvi — estado técnico atual

**Atualizado em 01/12/2026.** A baseline v0.13.7 RC4 foi integrada, implantada e aprovada nos quatro jobs do CI. A organização documental posterior não altera código, dependências, configuração ou migrations.

| Item | Evidência |
| --- | --- |
| Runtime em produção | [91351337e1f8fcacd6a9a8a3688b1fb5b9d8bbf3](https://github.com/Verit-lab/ramuvi/commit/91351337e1f8fcacd6a9a8a3688b1fb5b9d8bbf3) |
| CI da baseline | [46628157483: 4/4 aprovados](https://github.com/Verit-lab/ramuvi/actions/runs/46628157483) |
| Release de runtime | [v0.13.7-rc.4](https://github.com/Verit-lab/ramuvi/releases/tag/v0.13.7-rc.4) |
| VPS | [Readiness](https://ramuvi.io/api/health/ready): versão 0.13.7, banco UP, SHA da RC4 |
| Persistência | Flyway V86; backup do PostgreSQL e mídia verificados antes do deploy |
| Aceite formal | NO-GO até evidências operacionais e aprovação do responsável |

## Fechamento técnico

- Correção das vulnerabilidades npm identificadas no ciclo, dos seletores de retomada da Arena e da transição de rede do teste WebKit de dois projetores.
- Deploy da RC4 em 01/12/2026, com os três serviços saudáveis e endpoints públicos HTTP 200.
- Restauração isolada do backup V86 aprovada; imagens de rollback preservadas.
- Revisão documental autorizada sem exigência de reexecução do CI; nenhuma equivalência de SHA é presumida sem comparar o diff.

## Pendências operacionais

A aprovação automatizada não substitui os testes físicos em Safari/iOS e Android, a validação institucional de acessibilidade e rede, o piloto docente, a revisão de segurança/privacidade e os requisitos de recuperação criptografada e externa. A configuração de criptografia e a ativação de alertas Dependabot não foram confirmadas. O [template de aceite](v0.13.7/RELEASE_ACCEPTANCE_TEMPLATE.json) permanece incompleto; não se registra GO artificial.

## Fontes

[Notas da v0.13.7](v0.13.7/RELEASE_NOTES.md) · [Índice documental](DOCUMENTATION_INDEX.md) · [Runbook de recuperação](ops/BACKUP_RECOVERY.md) · [ADRs](adr/README.md).

Os estados históricos de 17/11/2026 e anteriores continuam disponíveis no Git e nos documentos por versão; não representam a situação corrente.
