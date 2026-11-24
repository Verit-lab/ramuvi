# Ramuvi v0.12.5 — experiência integrada da aula ao vivo

**Estado:** candidata. Não implica homologação operacional ou release estável.
Base: main 138665c, PRs #175 e #176, ADR-0078. Escopo incremental de frontend.

## Contrato
- Configurações gerais e da turma em página contínua, navegação por scrollspy.
- Cronômetro da sessão sem legenda redundante; materiais BOTH, âncoras canônicas, leitura independente e retorno ao professor, superfície mobile.
- Projetor: barras recolhem após 5 s sem interação durante o palco ativo ou encerrado, exceto se fixadas ou houver problema de conexão; mouse, toque, roda e teclado reexibem. Foco de teclado mantém controles acessíveis; movimento reduzido respeitado.
- QR independente; nunca exibido após encerramento confirmado. Status Encerrada. Enquanto aguarda, barras visíveis por padrão.
- Título real do material, revisão discreta, escala de texto local de 85% a 175%, preservação da leitura durante reflow e timer pedagógico no palco.
- Sem alteração de backend, autenticação, contrato público ou schema nesta fatia. As preferências de escala e fixação ficam no dispositivo.

## Evidências e gates
- Baseline 138665c: CI da main 45439752511 aprovada, correções anteriores implantadas.
- Validação local da implementação: 520 testes unitários, TypeScript, build e 7 cenários Chromium e 1 cenário de toque WebKit com snapshot/socket simulados aprovados. Esses testes não substituem a regressão com backend real.
- CI da PR e verificação da árvore final na main são necessárias antes do deploy.
- Preservar backup, imagens anteriores, configurações e PostgreSQL; testar HTTPS, prontidão e autorização; validar fisicamente o projetor, aluno e professor.
- A tag candidata segue a convenção de v0.12.4 RC. Metadados internos permanecem 0.12.3 enquanto os verificadores de release estável ainda restringem a versão e o schema; não enfraquecer gates para criar tag estável.
- Aceites operacionais históricos pendentes (OIDC real, dispositivos físicos, Figma, recuperação representativa) não são automaticamente encerrados.
- Consolidação das dinâmicas v0.12.6 fora do escopo.
