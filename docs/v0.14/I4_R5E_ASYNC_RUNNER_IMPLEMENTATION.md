# I4.R5e — Plano técnico executável do runner assíncrono

Base 0f864b7. Objetivo: mesmo runner e uma tentativa por atividade/matrícula; contextos de autorização distintos. Escopo desta execução: R5e.1 e fundação R5e.2, sem abrir escrita discente. ADR-0103 registra decisões, riscos e rollout.

| ID | Entrega técnica e dependência | Gate de aceite |
| --- | --- | --- |
| E1 | Proveniência de credenciais e revalidação HTTP/WS, V90 candidata | Credencial pré-vínculo recusada na mesma sessão; membro legítimo entra, token anterior não retorna; revogação e fechamento; migração preserva histórico |
| E2 | Contrato transacional interno NOWAIT e janela persistida | Sem transação ou matrícula/autorização inválida: negar; lock concorrente 409/rollback; tentativa alheia 404; prazo e estado válidos; nenhuma escrita |
| E3 | Extrair ActivityRunnerClient do StudentActivitiesPanel; manter adapter da Arena, testes de contrato por operação (listar, iniciar, resposta, envio, evidências), sem duplicar componente | Paridade visual e funcional do runner, regressão HTTP/WS e cronômetro; sem acesso async |
| E4 | Listagem Learn por conta e matrícula ativa, só janela disponível e atividade interna com questões; projeção segura sem gabarito; paginação; capability fail-closed | GET no-store, idor e revogação, vazio vs falha, nenhum start via GET, mobile e teclado |
| E5 | Iniciar/retomar usando a mesma chave de tentativa existente; lock Activity e identidade/janela; persistir min(prazo coletivo, início + tempo individual) apenas para tentativa nova; deadline antigo não muda | Duas abas/alternância Arena-Learn, idempotência, nenhum XP duplicado, prazo persistido e sem extensão |
| E6 | Adaptador transacional de salvar/excluir item, evidências e submit; CSRF; projeção de respostas e nota publicada compartilhada; nunca passar token de participante no Learn | Testes concorrentes de autorização com commit real, revogação simultânea, isolamento de itens, gabarito e notas, erro 409 previsível; retorno idempotente |
| E7 | Refatorar expiração REQUIRES_NEW antes da transação de mutação, revalidar prazo imediatamente antes de escrita; definir retirada vs fechamento vs prazo individual e finalização das respostas confirmadas; retry seguro | Relógio no servidor, troca de contexto não reinicia prazo; corrida envio/expiração; falha de rede, retorno, retirada; nenhuma perda silenciosa |
| E8 | Integrar catálogo e histórico em Atividades no Learn com acesso contextual no Início (4 destinos preservados); homologação end-to-end | CI integral, carga WS, dados reais isolados, acessibilidade, provedor OIDC externo e aceite físico; migrações reconciliadas, backup e rollback |

## Sequenciamento e gates

E1/E2 -> E3 -> E4 -> E5/E6/E7 (contratos e testes juntos; não expor escrita parcial) -> E8. E3 e E4 podem preparar-se sem escrita. Ativação exige concluir a autorização dentro de todas as mutações relevantes, inclusive as rotas legadas que compartilham tentativas. R5f integra Jornadas com fonte de conclusão única, R5g revisa snapshots, R5h segue frente visual independente; R6 mantém homologação integral. Nenhuma mudança de XP, esquema de submissão ou SubmissionSource autorizada implicitamente.

## Evidências e pontos de atenção
- Execução final: 34 testes de integração PostgreSQL real, sem falhas, incluindo V89->V90, ingresso HTTP antes/depois do vínculo, autorização concorrente e preservação de histórico. Testes de WebSocket unitários usam mocks; carga e navegador real não validados.
- Atualização da V90 tem impacto de reingresso para membros em sessões ativas com tokens de origem desconhecida; presença e histórico ficam intactos. V88 ainda em conflito; V89/V90 sem deploy. ADR-0053 mantém a fronteira docente única.
- E1 cobre recusas após vínculo/revogação e guard WS, não torna atômico todo comando legado em curso. E2 é pré-condição transacional testada, não escrita autorizada ponta a ponta; revisar lock order de correção objetiva, itens, avaliação e REQUIRES_NEW. Não abrir E5/E6 antes desses gates.
- E3 deve extrair primeiro os contratos do cliente, sem reescrever UI; usar Sonnet delimitado apenas se necessário, registrar tokens/custo reais, revisar diff/testes. Nesta fatia execução direta, sem Claude adicional. Não reconsultado Notion/Figma; fonte principal é ADR e código da branch.
- CI 0f864b7 consultada: backend e frontend FAILURE, E2E SKIPPED; passos não indicam falha executada na resposta disponível, causa não comprovada. CI integral permanece bloqueadora. Sem alteração de VPS, merge main ou release.

## E3–E4: execução subsequente

Contrato de transporte extraído e catálogo discente somente leitura implementado. Evidências e limites em [I4_R5E_3_4_RUNNER_AND_CATALOG.md](I4_R5E_3_4_RUNNER_AND_CATALOG.md). 348 unitários backend, 37 IT, 732 unitários frontend, 6 E2E mock, build/typecheck aprovados; paridade real do runner e CI integral pendentes. E5–E7 permanecem condicionados à autorização transacional e expiração. Sem deploy.

## E5–E7a: fundação transacional supervisionada

[I4_R5E_5_7A_SUBMISSION_TRANSACTION_CORE.md](I4_R5E_5_7A_SUBMISSION_TRANSACTION_CORE.md): núcleo MANDATORY sem expiração REQUIRES_NEW, início/retomada com prazo preservado, inserção explícita de itens e proteção de evidência. Claude Code + supervisão; 352 unitários e 36 IT aprovados localmente. E5–E7 parcialmente implementados; adaptador OIDC, projeção/alternativas, idempotência, concorrência completa, regras de retirada e frontend ainda pendentes. Sem rotas novas, commit/push ou deploy.

## E5b–E6b: adaptador interno e projeção

[I4_R5E_5_6B_OIDC_RUNNER_PROJECTION.md](I4_R5E_5_6B_OIDC_RUNNER_PROJECTION.md). Adaptador OIDC e projeção compartilhada implementados, sem exposição HTTP. Claude Code e supervisão: 352 unitários + 39 IT aprovados; igualdade de timestamp após retry corrigida e comprovada. E6b ainda tem gates de atomicidade legada/colisão concorrente; E7b decisão temporal/recuperação e concorrência sweep/submit. Sem ativação ou deploy.

## Entrega vertical R5e — integração funcional (03/12/2026)

Substitui o fracionamento das etapas restantes por critérios de produto: publicar no Teach, listar e iniciar no Learn, salvar/retomar, enviar, avaliar/publicar devolutiva, recuperar histórico. Base local consolidada em 340aa38. O mesmo ActivityRunner e ParticipantActivityProjection são usados em Arena e Learn. Nova API GET individual (read-only, sem enunciado antes do início), POST start, PUT item, POST submit/paste, condicionada às quatro flags existentes. CSRF e escopo OIDC, janela persistida, no-store, tentativa única. Sem endpoint DELETE novo (não utilizado pelo runner). Browser mantém a conta selecionada no catálogo; cabeçalho opcional de consistência não concede autorização. Retirada/fechamento impedem operações Learn, não apagam entregas; tentativa Arena mantém prazo; recuperação via histórico. GET não finaliza tentativa. Em perda de resposta de submit, consultar situação explicitamente, sem reenvio automático; rascunhos não confirmados podem ser perdidos por logout, revogação ou navegação/reload. Não prometer persistência offline.

Revisão: escritas acadêmicas Arena (start, save, submit, paste) agora revalidam credencial e matrícula sob locks de Activity/identidade/matrícula/sessão na mesma transação de mutação; expiração independente antecede os locks. Não equivale à atomicidade de todos os comandos WebSocket. NOWAIT para conflito na autorização; teste de corrida dedicado para todos os comandos e colisão simultânea de itens ainda não realizado. Manter gates de carga e aceite real.

Migrações: V87 símbolos aplicada em homologação; produção em V86; tabela de equipes ausente em ambos. #210 renumerado V87->V91, SQL idêntico, commit 3841d45, sem merge. V88 não mais reservada. #205 deve preceder #210. Dois IT de migração com V91 temporária no classpath de teste passaram (V87/V89/V90/V91); recurso removido do build. Não incluir equipes na candidata. Upgrade e rollback de dados reais ainda sujeitos a pré-flight.

Validação da árvore final: Maven verify 352 unitários + 85 IT, PostgreSQL real/OIDC fake, sem falhas. IT HTTP cobre publicar, GET sem criar tentativa, CSRF, troca de conta, iniciar, salvar, recuperar, enviar/retry, corrigir e publicar feedback, retirar e consultar histórico. Regressão de Arena e Jornadas aprovada. Frontend 732 unitários, TypeScript e build Next.js aprovados; lint 0 erros/2 avisos preexistentes no runner; 10/10 E2E direcionados Chromium/WebKit com API simulada, incluindo perda de resposta de submit e retomada. Não somar reexecuções. Ainda não é E2E navegador contra backend real, autenticação externa, carga ou aceite físico.

Claude Code 2.1.332, Sonnet medium, brief limitado a 8 arquivos, sem Bash/git/deploy/MCP. Telemetria reportada: success, 150326 ms, 67 turnos (max-turns solicitado 25, não equivale ao contador), 16 input, 83475 cache creation, 311402 cache read, 24842 output (5869 thinking incluídos), 419735 agregados, US$ 0.6134922 a preço de tabela, não cobrança comprovada. Princípios das skills architecture-evolution, agentic-engineering-sdd, context-token-engineering, arena-dev-uiux, release-validacao selecionados no briefing; revisão/debug pelo supervisor. Claude não compilou/testou; supervisão realizou testes e correções. Sem inferir economia causal.
Gate de promoção: candidata publicada no PR #205, flag OFF por padrão; CI integral do SHA e validação integrada em homologação obrigatórias antes de declarar R5e encerrado. Não promover automaticamente com CI reprovada. Produção fora de escopo.
