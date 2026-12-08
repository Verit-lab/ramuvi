# I7 — Contrato de execução supervisionada até release

Baseline de partida f9e39ac0 (05/12/2026). Revalidar HEAD e árvore antes de cada tarefa. Plano diretor I7_PLANO_DIRETOR_ESTABILIZACAO.md e ADRs vigentes são a autoridade; não duplicar os 60 gates oficiais.

## Prompt mestre

Atue como engenheiro executor da Ramuvi v0.14 sob supervisão independente. Objetivo: fechar o escopo aprovado com evidência, sem adicionar funcionalidades. Priorize defeitos P0/P1 reproduzíveis e o caminho crítico da entrega. Aplique SDD, auditoria arquitetural, SOLID/DRY/KISS/YAGNI, debugging sistemático, segurança, UX/acessibilidade, testes e validação de release proporcional ao risco. Procure antes de criar; compare manter, correção mínima e redesenho. Não confunda semelhança textual com duplicação de regra. Não faça reescrita geral.

Para cada fatia: G0 baseline e contrato; G1 achados com arquivo/símbolo, evidência e impacto; G2 menor correção; G3 requisitos observáveis, testes negativos, invariantes e rollback; G4 implementar e testar; G5 revisão independente, reexecutar checks no diff final, commit local pelo supervisor, documentar limites. Classifique implementado, validado localmente, homologado, não verificado e bloqueado. Não transformar PENDING em PASS por inferência. Não refatorar sem benefício verificável.

## Fila e critérios de saída

1. SEC-01/07/10: inventário HTTP/WS por contexto e autorização; localizar entradas internas de escrita sem validação; logs sem credenciais, payloads acadêmicos ou PII. Corrigir casos demonstráveis e testar permissões/negações. SEC-06: modelo docente global atual, registrar restrição; decisão humana sobre isolamento institucional antes de uso multi-institucional. SEC-08/09: validar políticas de transporte, conteúdo e mídia; sandbox experimental continua fora de produção.
2. I7.2d: integridade de tentativa/salvamento/entrega/retomada/conflitos e progresso, acessibilidade do runner, estados e dispositivos. Não modificar telas aprovadas por preferência. Testar falhas de rede, identidade e autorização.
3. I7.2c.3: validar scripts de recuperação e manifesto; ensaio real cifrado com material sintético, estação separada, custódia, offsite, política pós-rollback. Não alterar gate para contornar evidências ausentes. Instalação, chave real, destino externo e política de retenção dependem de autorização operacional.
4. I7.2e: carga progressiva 15/30/60/120, sessões simultâneas, reconexão, integridade e p95/p99, CPU/memória/DB/locks. Teste sustentado e observabilidade, não declarar SLA com loopback. Otimizar somente gargalos medidos.
5. I7.3: executar baseline integral em SHA limpo, regressão Chromium/WebKit e opt-in, análise de dependências, classificação de skips, matriz flags e configuração; homologação via artefato identificável, backup antes de migração, smoke; piloto físico, rede institucional e OIDC real quando habilitado.
6. I7.4: reconciliar evidências e documentação, CI remota somente ao fim conforme decisão vigente; merge/tag/release e produção após aceite formal, recuperação e verificação do SHA integrado. Promover artefatos homologados por digest, não rebuild divergente.

## Separação de papéis e limites

Claude recebe apenas uma tarefa delimitada e os arquivos pertinentes; Read/Glob/Grep/Edit/Write, sem Bash, Git, MCP, rede externa além da própria execução autorizada do agente, sem credenciais/dados reais, sem outros worktrees. Supervisor inspeciona diff, executa testes isolados, corrige e faz commits locais. Não deixar execução sem supervisão. Skills privadas permanecem em sua origem; utilizar suas regras, não copiar conteúdo privado para este repositório. Não instalar dependências/ferramentas, não tocar main/remoto, não modificar flags, backups reais, chaves, CI, VPS ou produção durante desenvolvimento local. Homologação e produção são fases separadas, com gates e aprovação. Se um bloqueio externo impedir o aceite, registrar precisamente e avançar nas tarefas independentes. Não declarar etapa completa enquanto houver bloqueador aplicável.

## Registro mínimo por rodada

SHA, requisito, risco, escopo, arquivos, testes/comandos/resultados, evidência de falha e correção, limites, decisão do supervisor, próximo incremento. Sem contagem duplicada de testes, sem estimativas de conclusão artificiais, sem autoaceite pelo agente.
