# I05.5 — Plano técnico: Learn, integridade do percurso e estados de leitura

06/12/2026. Base f894f089. Continuidade da auditoria transversal. Preservar identidade Learn, Lista/Trilha, marca, alvos e leitores compartilhados; não mudar backend, flags, esquema de pacotes, criptografia, autorização ou regras de progressão.

## Evidências e prioridades

- P1: o leitor valida o ID da Jornada retornada na conclusão, mas não confirma que o conteúdo correspondente está COMPLETED antes de emitir conquistas e navegar. Exigir confirmação do estado; manter material e recuperação GET sem repetir POST. Percurso também precisa validar o ID da resposta antes de mostrar dados.
- P1: atalhos ArrowLeft/Right do leitor podem navegar enquanto uma tabela/diagrama ampliado está aberto. Respeitar diálogos modais e regiões interativas; manter atalhos normais fora delas.
- P1: catálogo de Jornadas trata response.ok das capacidades offline como enabled, inclusive corpo disabled/incompatível. Usar contrato enabled + schemaVersions inclui 3, falhar fechado; manter leitura dos pacotes anteriores e link independente para o espaço offline.
- P2: catálogo de atividades usa serverNow estático; reavaliar prazo individual enquanto aberto, com âncora do relógio do servidor e tempo decorrido local monotônico; não autorizar tentativa pelo cliente (runner/API continuam fonte de verdade).
- P2: espaço offline confunde consulta inicial/falha IndexedDB com lista vazia e permite refresh concorrente. Estados explícitos de consulta, descarte de respostas antigas, retorno de foco e retry. Não ampliar acesso a dados ou mudar política de pacote protegido.
- P2: avisos de conquistas emitidos em sequência sobrescrevem o anterior e deixam timers antigos ativos. Exibir lote por fila FIFO, limpar timeout no unmount e usar aria-live sem interromper leitura; sem criar conquistas fictícias.

## Aceite

Testes de resposta incompatível, conclusão não confirmada, GET-only recovery, navegação modal, capacidade offline falsa/incompatível, prazo avançado sem refetch, erro e recuperação da lista local, avisos sucessivos. Regressões de conta/dispositivo, liberação, leitor, atividades/entregas, conquistas e pacote local. Unitários, TypeScript, lint, formatação, build e E2E Chromium/WebKit com APIs simuladas (offline real SW onde executável). Não declarar validação de servidor/identidade distribuída, dispositivos físicos, leitores de tela ou PWA iOS real. Rollback por revert, sem migração. Sem merge/deploy antes dos gates.

## Resultado da implementação

- Leitor valida confirmação COMPLETED antes de anunciar conquista/navegar; percurso rejeita resposta de outra Jornada. Erro de conclusão mantém material e exige GET de recuperação, sem replay. Atalhos horizontais respeitam modal aberto. Nenhuma alteração de regras de desbloqueio ou avaliação.
- Catálogo: relógio de apresentação ancorado em serverNow e performance.now, atualização a cada segundo e ao mudar visibilidade, sem consulta repetida. Runner e API seguem autoridade. Guarda de resgate contra comandos simultâneos; invalidação de consultas de catálogo no unmount.
- Offline: helper compartilhado exige enabled=true e schemaVersions contendo 3. Entrada para pacotes locais independente da elegibilidade de novos downloads. Lista diferencia carregamento, erro e vazio; protege contra respostas atrasadas. Não altera criptografia, validade, senha, armazenamento ou política de revogação. A falha da leitura de lista não altera resultado de uma escrita já confirmada.
- Conquistas: fila FIFO com limpeza de timeout; toast não intercepta cliques. Biblioteca recebe aria-current. Sem redesign, dependências ou migrações.

## Evidência e limites

- 764/764 unitários, TypeScript, ESLint sem warnings, formatação e build aprovados. 30 casos distintos E2E Learn (15 Chromium + 15 WebKit mobile) aprovados em duas rodadas: 28/30 inicial, 2/2 reexecutados após corrigir seletor de alert do teste (anunciador de rota do Next.js); não alegar rodada única. Novos casos cobrem confirmação inconsistente e GET-only, ID errado, modal, fila, capacidade v3, prazo e erro de armazenamento. Regressões de revogação, atalhos, leitor, avaliação automática, catálogo, conquistas e entregas.
- Suíte offline específica: 8 aprovados, 2 skips previstos por motor (mock de API via Service Worker não funciona em WebKit; cenário WebKit isolado não se aplica ao Chromium). IndexedDB/WebCrypto/Service Worker reais, API simulada onde aplicável; persistência local, download/sync, leitura em modo avião WebKit, axe nos dois temas. Não comprova cold-launch PWA iOS real. Seleção WebKit CI inclui Learn I05.5.
- Não executada integração completa com backend real, concorrência de identidade distribuída, todos os importadores, todos os testes offline, Firefox, leitores de tela ou dispositivos físicos. Plano de prazo é estimativa de apresentação, não garantia de sincronismo de relógio. CI e aceite da release são gates separados. Próxima fatia I05.6 Superfícies transversais.
