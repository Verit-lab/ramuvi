# MOB24–25 / MAT01–05 — participante e materiais da Arena

Base c6a372b. Diagnóstico da homologação por leitura: sessão ativa e participante matriculado/presente, zero vínculos e zero grants elegíveis. Não foi identificado qual ação anterior o professor usou; não concluir que havia grant nem conceder acesso retroativo. Publicação de Jornada, link de compartilhamento e grant de sessão são contratos diferentes.

## Alterações

- MOB24–25: shell de ingresso permanece centralizado. Após ingresso, alinhamento superior, marca Arena e conexão agrupadas, contexto/saída em linha, áreas seguras, navegação estável e texto neutro quanto a dispositivo.
- MAT02: explicitar destinos no menu da Biblioteca, diálogo de compartilhamento e Biblioteca da sessão; estado de grant explícito após selecionar material. Vincular não libera; liberar disponibiliza na aba Materiais; apresentar controla o palco. Sem concessão automática, mudança no backend ou alteração de dados existentes.
- MAT03–04: um polling serial de metadados por participante conectado (8s após resposta), mesmo fora da aba Materiais; contagem acessível, aviso em região viva e ação Ver materiais. Sem navegação forçada, persistência ou pré-carregamento de conteúdo. Ao desconectar/encerrar, limpar catálogo e desmontar leitor. Requisições abortadas ao mudar escopo; erro de catálogo esvazia lista; revogação fecha leitor na próxima resposta. Reautorização e snapshots continuam no servidor; limite vigente de 20 grants. Custos: cerca de 7,5 consultas/minuto por participante conectado em regime de baixa latência; monitorar em turmas grandes antes de generalizar para produção. Polling não equivale a notificação instantânea.
- MAT05: E2E real existente ampliado para liberar com Dinâmica ativa, aguardar aviso/contagem, abrir leitura e revogar sem botão Atualizar; mantém comparação de palco. Cenário novo simulado cobre reconexão e encerramento, 320–1920px e ausência de leitura antecipada. WebKit CI inclui ambos.

## Evidência e limites

722/722 testes unitários, TypeScript e build aprovados; lint escopado sem erros, avisos preexistentes nos componentes maiores. 2/2 E2E Chromium/WebKit no build local com API e WebSocket simulados, liberação, leitura, revogação, offline/reconexão e encerramento; não comprova autorização real. A ferramenta bloqueou a tentativa de executar E2E autenticado real; não contornar bloqueio. CI do commit anterior c6a372b: 2/4 (backend e frontend aprovados; duas suites E2E reprovadas). Nova CI pendente. Nenhuma mudança de API, schema ou dependência, nem revisão adicional no Figma/Notion. Não é release estável: homologação física e fluxo real professor/aluno ainda necessários.
