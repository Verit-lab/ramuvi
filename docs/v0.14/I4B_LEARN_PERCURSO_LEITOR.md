# I4b — Percurso de aprendizagem e leitor
Data: 02/12/2026. Baseline 698a4b116837029b720f6f202df7102270df551a, PR #205. Status: plano técnico em execução incremental; não homologado.
Fontes: Rodada 02 Notion 429f3eb1-98c3-8161-87d8-c1af5ca7ff12; D17; docs/v0.14/I2_TEACH_HOME_PILOT.md; JourneyStudyService.project/summary; páginas Learn e testes existentes. Figma/protótipo não inspecionado nesta rodada; não presumir aprovação visual.

## Problema, alternativas e decisão
O aluno deve localizar a próxima etapa, entender a restrição de acesso, ler e concluir deliberadamente, revisar e retomar. O I4a já resolve catálogo e classificação de início vs conclusão; não duplicar. O servidor projeta CURRENT (próximo elegível, não necessariamente iniciado), AVAILABLE (liberado), LOCKED e COMPLETED. No modo de liberação por capítulo, o gate prevalece sobre o estado visual de conclusão, mas o histórico permanece gravado. Percentual acadêmico não é posição ordinal, XP ou evidência de competência.
Manter sem mudanças conserva ambiguidades e problemas de ciclo de vida. Reescrever o leitor em arquitetura nova elevaria custo e risco sem evidência. Decisão técnica: correções verticais localizadas, reutilizar renderizador e contratos existentes. Nenhuma nova ADR necessária nesta fatia: não muda domínio, persistência ou autenticação. L2/A2; commit/push somente branch corrente conforme fluxo já autorizado; merge/deploy separados.

## Auditoria G0/G1
| ID | Evidência | Impacto | Tratamento |
| --- | --- | --- | --- |
| B01 | detalhe JourneyStudyPage não limpa journey/error/collapse na troca de identidade da rota | estado obsoleto, especialmente preview vs aluno | I4b.1, chave do componente por journeyId/preview |
| B02 | filter().map() calcula fallback de módulo sem ID após filtrar | recolhe capítulo errado | I4b.1, index original |
| B03 | CURRENT recebe Em andamento/Continuar apesar de view não expor started | falsa retomada | I4b.1, Próximo conteúdo/Abrir conteúdo, sem inferir início |
| B04 | studyProgressTrack sem role progressbar | leitura assistiva incompleta | I4b.1, reutilizar progressBarAttributes |
| B05 | previousHref não verifica LOCKED | link incoerente com projeção possível | I4b.2, validar adjacência e estado, sem pular bloqueio |
| B06 | leitor sem recuperação explícita de erro inicial e escrita tardia pode navegar fora da rota | atrito e race | I4b.2, estado por rota, retry explícito, sem retries de POST |
| B07 | posição ordinal mostrada sem contexto suficiente | confusão com progresso | I4b.2, capítulo e posição explícitos |
| B08 | leitor e offline reutilizam JourneyContentReader | alterações de renderização têm alcance compartilhado | I4b.3, caracterizar antes; não mudar sanitização |
B01/B02/B03/B04 confirmados por inspeção. B05/B06: hipótese de ocorrência em runtime, validar com fixture; servidor segue autoridade. Não atribuir falha de segurança sem evidência.

## Caso de estudo sintético: Banco de Dados
Turma TDS, jornada Fundamentos de Banco de Dados, 3 capítulos, 2 conteúdos cada: C1 Modelo relacional/Chaves; C2 SELECT/Filtros; C3 JOIN/Prática integradora. Aluno A inicia 0/6; CURRENT primeiro, demais LOCKED no modo automático. Concluir primeiro gera 1/6 (~17%), próximo elegível; leitura/revisão não implica conclusão. Docente libera dois capítulos: conteúdos 1–4 elegíveis conforme projeção, 5–6 bloqueados; acesso direto bloqueado deve ser negado pela API. Após concluir um conteúdo do capítulo 2, docente reduz liberação a 1: histórico persiste, capítulo 2 fica bloqueado; restaurar liberação recupera estado conforme servidor. Aluno revisa concluído permitido sem novo POST de conclusão; professor pré-visualiza sem start/complete; segunda conta não recebe conteúdo nem tokens de A. Cenário de falha GET: erro + retry explícito; falha POST: não confirmar sucesso, nem reenviar automaticamente; voltar durante resposta tardia não navegar novamente. Simular conteúdo Markdown com tabela larga, imagem autorizada, código, link externo e interativo indisponível. Offline: leitura de pacote existente segue contratos de I4c, sem mudança de formato/cache.
Indicadores propostos (não resultados): identificar próxima ação em até 5 s como hipótese; sucesso de tarefas críticas, erros de navegação/estado, tempo de retomada, ocorrências de overflow e chamadas por tarefa. Piloto 3 professores/5 alunos se disponíveis; amostra exploratória, sem inferência estatística.

## Plano e critérios verificáveis
| Fatia | Escopo | Aceite |
| --- | --- | --- |
| I4b.1 | detalhe do percurso, CSS escopado, testes de contrato | identidade rota/preview não conserva estado anterior; fallback módulo usa índice original; estados CURRENT/AVAILABLE/LOCKED/COMPLETED distinguíveis sem cor; progresso ARIA e retorno ao catálogo; retry GET; nenhuma nova consulta/autorização |
| I4b.2 | controlador leitor | anterior/próximo elegíveis por projeção; concluir é ação deliberada; sem double submit/navegação tardia; erros diferenciados; posição vs progresso; preview preservado |
| I4b.3 | apresentação do leitor, responsividade e a11y | conteúdo confortável, tabelas/código com scroll local, zoom/reflow, foco, temas C4.3 e SVG oficial; manter renderizador seguro, interativos e proteção de cópia (restrição UI, não DRM) |
| I4b.4 | regressão vertical | backend real gradual-release + conta/dispositivo/preview; autorização direta, progresso preservado, bloqueio, interação indisponível; offline regressão antes de I4c |
| I4c | Biblioteca split e offline | fora do escopo atual; compatibilidade explicitamente testada, sem novo formato |
Aceite transversal: 320/360/390/768/1024/1440/1920, claro/escuro, teclado, 200/400% zoom/reflow, foco, alvos 44px onde aplicável, movimento reduzido, contraste AA e gates mais estritos existentes. Testes automatizados + avaliação manual. Não transformar percentuais em XP, nem simular progresso, nem criar recursos que servidor não suporta. Sem mudança em rotas, APIs, flags, esquema, OIDC, armazenamento, renderizador seguro ou tema global. Figma/protótipo e piloto reais pendentes.

## Delegação e gates
Supervisor define hipótese, escopo, caminhos, testes e invariantes; Claude executa uma fatia pequena low, contexto reduzido, limite pretendido 8 turnos e edição só dos arquivos autorizados, sem Bash/rede/commit/deploy. Não atribuir economia sem comparação controlada. Medir turnos/tokens/tempo reais, revisar diff, testar por separado. Skill architecture-evolution G0–G5; no agente, brief explícito suficiente sem reler biblioteca inteira. Gate: typecheck + unitários + lint escopado + build + E2E Chromium/WebKit; CI integral e homologação visual independentes. Parar em regressão de autorização, escrita acadêmica ou navegação. Reversão por git revert do commit isolado, não reset destrutivo. Não publicar VPS nem integrar main sem aceite específico.

## Evidências de execução — I4b.1
Claude Code low: 7 turnos de 8 pretendidos; 8420 tokens de saída (1411 thinking), 28208 criação de cache e 127673 leitura cumulativa; 67,89s. Supervisor revisou diff, retirou rótulo bloqueado duplicado, preservou contraste/foco e retorno, evitou conclusão falsa por arredondamento, guardou consulta posterior ao unmount e adicionou cenários. I4b.1 não modifica contratos API/auth, renderizador ou persistência.
Validação: typecheck, 708/708 testes, build, lint escopado 0 erros/1 aviso de set-state-in-effect na inicialização do colapso (padrão anterior). E2E verified-journey-i3 Chromium e WebKit 20/20 na repetição final; primeira execução 17/20, três falhas de seletores (alerta concorrente do Next e nome acessível de botão dependente de contagem escondida no mobile), corrigidas com seletores semânticos mantendo as asserções. Fixtures simuladas cobrem estados, módulo sem ID, bloqueio, progresso ARIA, retry GET, retorno, isolamento de identidade e conclusão cross-browser simulada; não equivalem a integração real de liberação ou homologação visual. Geometria 320/390/768/1440 testada no novo cenário.
Nota pedagógica: o caso automático bloqueia conteúdos posteriores até conclusão; na liberação docente, todos os conteúdos dos capítulos liberados podem ser elegíveis (CURRENT/AVAILABLE). Não misturar regras de ambos os modos na interface. O estudo de caso é referência de teste, não medida observada de aprendizado. CI integral, I4b.2–4, I4c, Figma e piloto continuam pendentes. Sem merge main ou deploy.
