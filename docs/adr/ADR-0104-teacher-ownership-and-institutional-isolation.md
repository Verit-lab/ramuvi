# ADR-0104 — Identidade docente, propriedade e isolamento institucional

- Estado: **Proposto**, não implementado, não substitui ADR-0053 até aceite e migração verificada.
- Data: 2026-12-06. Relacionados: ADR-0002, ADR-0053, ADR-0103.

## Contexto e restrição

O monólito modular possui um operador docente global por implantação. ROLE_TEACHER não comprova propriedade de uma turma. Contas de alunos, matrículas, credenciais de sessão, autorização transacional e isolamento de projeções já existem, mas não são uma fronteira entre professores independentes. SaaS por assinatura demanda essa fronteira. Um tenant não deve ser confundido com turma nem com função de usuário.

## Decisão proposta

Manter um monólito e PostgreSQL. Separar identidade autenticada (`teacher_account` com identidade externa estável, issuer+subject) de participação (`workspace_membership`, papel e estado) e de recurso (workspace/owner). Cada professor individual começa com um workspace pessoal; instituição pode possuir workspace com membros explicitamente convidados. Administrador do workspace não é administrador global. Cobrança pertence ao workspace, não autoriza acesso a dados por si. Modelo final e recuperação de conta exigem aceite do titular. Não criar um tenant universal de fallback em produção.

Fronteiras a inventariar antes da migração: turmas e matrículas, biblioteca pessoal e compartilhada, jornadas e revisões publicadas, atividades e entregas, sessão Arena e projetor, ranking/evidência, mídia e hashes, compartilhamento, credenciais e conexões externas, exportação, jobs assíncronos, logs e backups. Referências entre recursos precisam provar escopo em uma mesma transação. Hash de mídia não é autorização. Publicações e links de visualização têm concessões revogáveis, não acesso indireto ao workspace. Identidade de aluno pode existir em múltiplas turmas/workspaces sem dar acesso a outros vínculos.

## Estratégia incremental e gates

1. Inventário de agregados e comandos/queries com uma matriz de proprietário, ação, audiência e invariantes. Decidir ownership legado, compartilhamento e retenção antes de persistir. Produção segue single operator. Definir cenários sintéticos com dois docentes e dois workspaces, um aluno com vínculos distintos, links, mídia e sessões.
2. Introduzir tabelas/colunas aditivas de identidade, workspace, memberships e ownership em uma release separada (migrações forward-only). Backfill transacional explícito, auditável e idempotente para workspace legado identificado; relatório de órfãos/conflitos; nunca atribuir recursos automaticamente a um usuário recém-autenticado. Constraint de integridade e NOT NULL após validar todos os registros. Não executar contra banco real neste incremento.
3. Aplicar escopo de consulta e comando no serviço/repositório; autorização central para permissões, contextual para agregados. Default deny, validar vínculo e estado, impedir referências cruzadas e revogar concessões. Não confiar em workspaceId recebido do cliente. Não usar RLS como único controle; avaliar defesa em profundidade com testes de pooling/contexto. Evitar propagação implícita via ThreadLocal em jobs/WS. Sessão docente e socket carregam identidade e workspace verificados; revalidar associação após revogação, preservar contratos de audiência existentes.
4. Migração de domínios em ordem de dependências, sem habilitar registro de múltiplos docentes até todos os comandos, consultas, URLs de mídia, exports, integrações, jobs, caches e eventos terem testes negativos cross-tenant. Testar IDs de outros tenants, papel removido, troca de workspace, corrida de revogação, compartilhamento explícito, exclusão, restore e logs. Testar concorrência de dois workspaces. Não liberar API pública por flag parcial.
5. Release dedicada, backup cifrado e rollback compatível; política de convite, recuperação, desativação, auditoria, incidentes, retenção, LGPD e billing aprovadas. Piloto controlado; somente depois revogar formalmente a restrição ADR-0053. Nenhuma autorização de produção neste documento.

## Alternativas

- Banco por docente: isolamento operacional forte, mas custo de provisionamento, migrações e suporte; útil como oferta dedicada inicial, não default SaaS.
- Schema por tenant: mais isolamento nominal, complexidade de pooling e migrações; não justificado nesta etapa.
- Multi-tenant compartilhado: menor custo operacional, maior exigência de disciplina de autorização e integridade. Preferido como hipótese a validar, não decisão irreversível.
- Microserviços ou somente filtro no frontend: rejeitados. O primeiro não resolve propriedade, o segundo não é controle de segurança.
