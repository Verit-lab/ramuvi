# I4.R5e — Homologação local de atividades assíncronas

04/12/2026. Base local b8cddbd7. Estratégia LOCAL_CONSOLIDATION: commits locais, auditoria remota ao concluir a candidata. Não ativar flags compartilhadas.

## Entrega

Novo teste opt-in AsyncActivityBrowserIT, executado em Chromium e WebKit, contra Spring Boot e PostgreSQL 17 reais em Testcontainers, frontend Next.js em modo produção, provedor OIDC sintético (login, state, nonce, PKCE, assinatura, callback e vínculo à turma reais na aplicação). Um proxy descartável loopback roteia HTTP sem mocks de endpoints da aplicação. Credenciais e registros sintéticos; contextos docente e discente separados.

- Professor abre editor da atividade e publica pela UI da etapa Conferir e salvar; rubrica definida explicitamente pela API antes de iniciar. Sem criação implícita de tentativa no catálogo ou no detalhe.
- Aluno aceita vínculo, abre, inicia, salva, recarrega, retoma com mesma tentativa e deadline, envia pela UI. Testa ausência de overflow em 320/390/768/1440 px. Anônimo 401 e docente 403 na API de runner.
- Correção e publicação da devolutiva por API docente real; feedback privado não aparece antes da publicação. Interface discente atualiza devolutiva e mostra resposta bloqueada para edição. Retirada pelo Teach, detalhe retorna 404, histórico mantém resultado publicado.
- Confirmação no PostgreSQL: uma tentativa, um item, um evento SUBMITTED, conteúdo persistido e estado GRADED. Nenhuma rota ou contrato de domínio novo. Preservados ledger, regras de tempo, migrações e flags.
- O caso de perda da resposta de submit permanece coberto no teste Playwright simulado anterior; aqui não se injeta perda de rede. Avaliação docente por API não equivale a homologar toda a interface de correção.
- SelectiveOfflineBrowserIT anteriormente opt-in pendente executado com Chromium: login/vínculo, manifesto seletivo, download criptografado, guard de versão, leitura offline, revisão conflitante/replay e revogação. Provedor externo real, Safari físico, rede institucional e HTTPS operacional continuam pendentes.

## Reproduzir

Com frontend de produção local em loopback, a partir de backend:

```bash
RAMUVI_ASYNC_BROWSER_FRONTEND=http://127.0.0.1:3312 \
RAMUVI_OFFLINE_BROWSER_FRONTEND=http://127.0.0.1:3312 \
mvn -B -ntp -Dit.test=AsyncActivityAvailabilityHttpIT,AsyncActivityBrowserIT,SelectiveOfflineBrowserIT verify
```

A imagem Playwright v1.62.1-noble e dependências travadas devem estar disponíveis. Não rodar com dados reais. O gate remoto futuro foi preparado localmente no workflow existente; sem executar Actions.

## Ajustes observados durante a execução

- As primeiras tentativas do harness tinham navegação incompleta na etapa do editor e rubrica ausente; a API recusou concluir a correção (409), como esperado. Corrigidas as precondições do teste, não relaxado o backend.
- Colisão de porta entre proxy e servidor efêmero: proxy escolhe porta loopback livre fora da faixa efêmera Linux usual. A verificação de disponibilidade não é uma reserva atômica; caso de colisão residual deve falhar, nunca encerrar serviço alheio.
- Encerramento demorado do proxy após asserções completas. Rastreamento explícito de sockets/requests para fechar somente ao final; preservado o encaminhamento HTTP durante o teste. Uma tentativa de otimizar o encaminhamento gerou erros WebKit de acesso a recursos RSC; revertida essa alteração do transporte, sem silenciar pageerrors. Não atribuir causalidade definitiva à aplicação sem reprodução fora do harness.

Próxima etapa local: I4.R5f, unificação da semântica de conclusão e projeção do progresso entre JourneyService, JourneyStudyService e AchievementService. Não mudar RETURNED ou realizar backfill automático sem decisão. Gate operacional de provedor externo real e release continuam separados. Sem push, merge, tag, deploy ou modificação de VPS.

## Resultado verificado

8/8 unitários de autorização, 8/8 IT HTTP, 2/2 IT de navegador (Chromium e WebKit, última rodada 24,30 s, BUILD SUCCESS) e 1/1 IT de Jornada offline (Chromium). Total 19 testes distintos aprovados, sem somar reexecuções; contrato V92 aprovado. Suíte integral do produto não reexecutada neste incremento de testes. A execução anterior de 2/2 também passou, mas demorou 141,1 s no encerramento; a rodada final não apresentou pageerrors.
