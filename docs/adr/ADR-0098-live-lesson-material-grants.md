# ADR-0098 — Materiais disponíveis durante a aula, independentes do palco

- Status: Proposto; implementação candidata autorizada no incremento de UX. Não é aceite de release.
- Baseline: PR #193, f45d3c1; V83. V84 reservada no PR #189. V85 candidata, não implantar isoladamente antes da integração da V84 e revisão da linhagem de release.
- Escopo L3: autorização de leitura, persistência e entrega; sem alteração em Jornada, avaliação, Biblioteca pessoal ou autorização pública do projetor.

## Decisão e critérios

Professor disponibiliza explicitamente um recurso canônico da Biblioteca à sessão ativa e pode retirar a concessão sem interferir no palco. Vincular, apresentar, disponibilizar e retirar são operações distintas. A sessão pode receber até 20 materiais simultâneos. Reutilizar snapshot imutável de learning_resource_snapshots e seus vínculos interativos; não emitir link público, não copiar a Biblioteca nem criar Jornada. Somente uma concessão ativa por origem/sessão; republicar revisão explicitamente substitui a concessão anterior. Repetir a mesma concessão é idempotente. Sem concessões implícitas para materiais legados.

Aluno precisa de código válido, token correspondente à sessão, matrícula ativa na turma e sessão ativa. Listagem contém apenas metadados; corpo/mídia exigem autorização da concessão exata. Recursos arquivados/privados são recusados; arquivar revoga concessões de modo permanente, restaurar não reativa. Encerrar a sessão invalida todas as leituras; histórico permanece. Sem persistência offline, URLs com token, ou acesso pós-aula. Revogação impede novas requisições, mas não recolhe dados já recebidos pelo dispositivo. A leitura usa snapshot e renderer já existentes; flags interativas e política de cópia continuam respeitadas.

## Alternativas

Manter material apenas no palco: não atende ao fluxo. Reusar link público: amplia audiência e validade, não respeita contexto. Persistir corpo duplicado ou criar Jornada: duplica domínio. Concessão independente sobre snapshot existente: menor mudança de dados que preserva autorizações. Reutilizar o serviço de snapshots no mesmo pacote nesta fatia; extração de serviço genérico somente se houver evidência posterior.

## Aceite

- Disponibilizar sem projetar; alternar dinâmica mantém concessão; retirar não altera palco.
- Vínculo docente sozinho não concede acesso; código sem token, token de outra turma, matrícula inativa, sessão encerrada, material retirado/arquivado e ativo não referenciado são recusados.
- Edição do recurso não altera snapshot; republicação substitui explicitamente; restore não reativa concessão revogada.
- Migração V85 aditiva; testar PostgreSQL isolado. V83→V85 com lacuna só é ensaio da candidata, não roteiro de atualização suportado em produção. Rebase e ensaio V83→V84→V85 obrigatórios antes de merge/deploy. Não alterar migração publicada nem a V84 de outra PR.
- Compatibilidade: endpoints existentes preservados. Se voltar versão, deixar tabela inerte; não remover snapshots nem dados. CI obrigatória, navegador e revisão de concorrência antes de merge. Deploy separado.
