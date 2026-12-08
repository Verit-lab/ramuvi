# I5.2a — Curadoria da Arena e piloto de Lousa

Data: 04/12/2026. Base: 548b2cc6. Estado: avanço da auditoria e piloto autorizado; classificação de produto proposta, sem descontinuação aprovada. Fonte: planejamento v0.14 no Notion e registro `frontend/components/arena/live/arena-navigation.ts` (11 entradas mais ações contextuais). Sem telemetria de frequência; hipóteses de valor, não resultado de pesquisa com usuários.

## Decisão em avaliação

Arena = conduzir, engajar, avaliar e acompanhar. Não aumentar o catálogo por inércia. Preservar D8 (equipes e privacidade), D17 (Arena/sessão), opção D (navegação), N07/N09 e histórico. Não remover dados, rotas, componentes ou contratos nesta fatia.

| Recurso existente | Proposta |
|---|---|
| Presença e acesso | manter como operação |
| Sorteio | manter como seleção |
| Organizar turma | evoluir para Equipes |
| Timer | transversal, sem exigir troca de contexto |
| Quiz / verificação de aprendizagem | manter fluxo integrado, não confundir avaliação e opinião |
| Enquete | manter, diagnóstica/sem XP |
| Nuvem de palavras | manter, ideação e diagnóstico |
| Buzzer | manter no piloto, avaliar uso contextual em interações |
| Boss Battle | candidato a sair da navegação primária, não remover backend/histórico |
| Ranking | integrar ao placar coletivo e opção individual privada/anônima conforme D8 |
| Pontuação rápida | contextual a aluno/equipe/interação |
| Materiais / roteiro / evidências | preservar; não duplicar Biblioteca, Jornada ou Atividades |
| Lousa | validar em piloto isolado |

Antes de ocultar recursos, obter feedback docente por tarefa e mapear dependências em roteiros/links, palco, rotas, WebSocket, XP e histórico. Medir sucesso, tempo até primeira ação, erros, uso repetido, necessidade de ferramentas externas. Sem meta quantitativa fictícia. Preservar acesso a sessões históricas e opção reversível.

## Lousa — piloto de design

`design/arena-lousa/index.html`: HTML/SVG/JS sem dependências novas. Professor edita; aluno e projetor somente leitura no UI. Uma página 16:9 com coordenadas lógicas, caneta, marca-texto, linha, seta, retângulo, elipse, texto, borracha por objeto, undo/redo, limpeza confirmada, descrição textual e exportação SVG. Tema do sistema na interface, fundo da lousa branco. Identidade aproximada C4.3, não assets finais. Protótipo não integrado ao Figma.

Transmissão BroadcastChannel entre abas da mesma origem/perfil de navegador, snapshot completo em commit e prévia por frame. Sem servidor, persistência, credenciais, acesso real do aluno, garantia de autorização, armazenamento na Biblioteca ou dados reais. Recarregar o editor perde o estado; reconectar a aba de leitura enquanto editor está ativo recupera snapshot. Não usar com turma real. Limites de piloto: 500 objetos, 3 mil pontos por traço, 100 estados de undo. Não equivale a orçamento de produção.

Teste: `node design/arena-lousa/smoke.mjs` (Playwright existente, servidor loopback efêmero). Chromium e WebKit aprovados: desenho, texto literal, retângulo/borracha, undo/redo, notas, sincronização local, reconexão da leitura, exportação, limpeza, sem overflow em 320/390/768 px, escuro e ausência de pageerror. Não testa toque/caneta física, acessibilidade integral, desempenho sob carga ou rede remota.

## Próximos gates

1. Validar protótipo e classificação com professor, comparar com tarefas em aula; Figma/HTML conforme governança.
2. Concluir Teams Teach/Projetor/Learn e homologação (I5.2b/I5.3/I5.4/I5.5) sem expandir release automaticamente.
3. Se aprovada, Lousa nativa em fatia própria com flag OFF: estágio de projeção existente, autorização por sessão, um escritor, validação de payload (sem SVG arbitrário), operações versionadas/idempotentes, snapshots limitados, reconexão e fim de sessão. Cliente leitor não envia edição; testes 401/403/404 e isolamento de sessão.
4. Persistência limitada e publicação explícita de snapshot sanitizado na Biblioteca, em incremento posterior. Medir throughput, memória, latência, concorrência, compatibilidade mobile, contraste e acessibilidade; evitar CRDT e canvas infinito sem requisito.
5. CI anterior do PR #212 (47415433226) falhou em cerca de dois segundos; causa não comprovada. Não promover ambiente compartilhado.

Sem alteração de runtime, SQL, flags, dependências, main, VPS ou remoção funcional. O piloto não é critério de aceite da v0.14 até decisão de escopo.
