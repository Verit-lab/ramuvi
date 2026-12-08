# Consolidação mobile v0.14 — M0–M7

03/12/2026. Baseline 672d9b8, PR #205. Rodada aprovada pelo responsável: eliminar redundâncias e consolidar o que está implementado antes de expandir funcionalidades. Referência de produto: Rodada 02 no Notion (429f3eb1-98c3-8161-87d8-c1af5ca7ff12), consultada durante planejamento; decisões mais recentes sobre abas superiores prevalecem sobre hipóteses históricas de barra inferior. Código e CI consultados diretamente. Figma e Notion não revalidados durante esta execução. Nenhum novo contrato de API, migração, dependência ou flag.

| Incremento | Entrega | Estado |
| --- | --- | --- |
| M0 | Reflow Jornada, teste de projeção conforme breakpoint, ampliar CI WebKit | Implementado; CI integral do SHA novo pendente |
| M1 | Header de uma linha, símbolo oficial <=360px, manter Sou aluno/professor, CTAs Entrar como aluno/professor; texto conciso, remover dica redundante | Implementado |
| M2 | GESTÃO DE ENSINO + Turmas; orientação no vazio; métricas verticais compactas; filtro, busca e ordenação nativa com valor visível | Implementado |
| M3 | Identidade e sessão em seções irmãs, estado e presença, remover descrição e subtítulo repetidos; variantes hub/legado, manter bloqueio e explicação de turma inativa | Implementado |
| M4 | Safe area no shell da Arena, header sem moldura, menu/projeção preservados, heading compartilhado, Sorteio CTA integral e grid sem caixa externa | Implementado |
| M5 | Atualização Design System; reuso da identidade de build existente na configuração de serviços do Teach (UI e API separadas) | Implementado |
| M6 | Validação direcionada automatizada | Parcial; CI e dispositivos físicos pendentes |
| M7 | Candidata identificável, staging HTTPS, aceite e deploy | Pendente / NO-GO |

## Causa raiz e testes

- CI anterior run 47141205593: 3/4, journey-published-edit overflow 320px. Reflow módulo e releaseControls corrigidos; select WebKit com 14px excedentes confirmado por instrumentação. Sem ocultar overflow global.
- Projetor: o teste original exigia título sempre visível, mas ProjectorView.module.css omite o texto abaixo de 761px e o chrome pode recolher. Teste verifica superfície, conexão Sincronizado, existência do título, visibilidade conforme breakpoint/chrome e alternância/fechamento da janela real. Nenhuma mudança em ProjectorView ou mecanismo de projeção.
- 722/722 unitários, typecheck, build Next e diff check aprovados. ESLint escopado 0 erros / 6 avisos de hooks/memoização em código preexistente; sem ampliação de escopo para refatorá-los.
- 28/28 E2E Chromium/WebKit no build local combinado: edição publicada (sem overflow), projetor real, Home inativa/ativa após reload, turmas e filtros, 12 cenários públicos (incluindo axe sem achados sérios/críticos), navegação e hub simulados, Lista/Trilha simulada. Backend QA real nas operações professor; mocks explicitados nos respectivos specs. Ensaios prévios das sete dinâmicas e liberação gradual com backend real aprovados; não declarar que todos os testes de regressão foram reexecutados no build final.
- Build de trabalho foi produzido antes dos commits; não é artefato de release identificado pelo SHA final. A identidade usa a variável existente RAMUVI_BUILD_IDENTITY; não inventar ambiente ou versão RC.
- CI ampliada para os cenários pertinentes no WebKit. Acessibilidade física, zoom, VoiceOver, Android PWA, rede degradada, OIDC real, segurança/privacidade, backup/restore e rollback continuam gates do template formal. Template mantém NO-GO; nenhum resultado físico preenchido sem evidência.
- Não houve deploy. Endpoint de readiness do domínio das capturas retornou 401 durante o planejamento e HTML público não permitiu identificar o build nesta execução. Nenhum staging HTTPS isolado confirmado. Não desabilitar segurança, limpar caches/armazenamento dos alunos ou substituir produção para contornar.
- Revisão final: validar artefato imutável no SHA da CI, identificar frontend/backend/schema, manter flags vigentes e backups verificáveis; homologar com dados sintéticos em HTTPS antes de autorização de produção. Reversão por commits de escopo separados e procedimento de rollback existente.

## MOB16–MOB19 — segunda rodada de homologação visual (03/12/2026)

Base ed0fb55, implantada em ramuvi.verit.com.br. Captura física do responsável: navegação global apenas por ícones e “Turma ativa” redundante. Plano aprovado para execução.

| ID | Contrato | Arquivos |
| --- | --- | --- |
| MOB16 | Até 768px, duas linhas compactas: marca/perfil e duas opções textuais com ícones. Alvos >=44px, estado corrente, sem moldura de grupo; desktop preservado. | mobile-reflow.css, classroom-overview.css |
| MOB17 | Nome da turma junto do símbolo, sem truncamento, aproveitando o espaço anteriormente ocupado pelo kicker. Card único clicável, mesmos metadados, integração, seta e prévia de criação. | ClassroomSignature.tsx, classroom-overview.css |
| MOB18 | Remover estado ativo repetido; inatividade explícita e sessão em andamento preservadas. Descrição acessível do estado; esconder contagem visual quando não houver busca, sem perder aria-live nem limpar filtros. | ClassroomSignature.tsx, OverviewView.tsx |
| MOB19 | Revalidar navegação, criação, gerenciamento, filtros, geometria e perfil; incluir MOB16 no gate WebKit. | classroom-overview-mvp.spec.ts, testes unitários, CI |

Decisões: navegação global em fluxo normal, evitando ocupar espaço permanentemente em conjunto com as cinco abas contextuais; card com altura orientada pelo conteúdo, não aumento artificial. A opção inativa permanece identificável em Todos e Inativas, inclusive sem depender da cor. Sem alterações de API, persistência, regras de sessão ou dependências. Figma/Notion não reconsultados nesta rodada.

Evidência local: 722/722 unitários, TypeScript, lint escopado e build aprovados; 14/14 E2E direcionados Chromium/WebKit. Cinco cenários por navegador com backend QA real (navegação Biblioteca/Turmas, gerenciamento ativo/inativo, MOB16 em 320/375/390/430, filtros compactos, criação com prévia), dois com mocks (MOB07 e MOB14). Alvos >=44px, header <=112px, nome ao lado do símbolo e zero overflow nos cenários. CI integral do novo SHA e validação física ainda pendentes. Não houve nova auditoria global.

## MOB20–MOB22 — refinamento de identidade e contexto

Base 7b77502, captura desktop do responsável. Manter Turmas/Biblioteca agrupadas e perfil independente; contexto da turma deslocado para a direita com controle de troca identificado por símbolo temático. Corrigir recorte do popover e restaurar foco ao fechar via Escape/seleção. Preservar navegação mobile de duas linhas aprovada. A Home substitui marca-d’água de 7% de opacidade por símbolo em fluxo com fundo temático, 64px desktop/48px mobile, SVG 36/28px. Cards em contêiner desktop estreito passam de 48 para 56px, sem alterar mobile nem aumentar altura artificialmente. Mesmos IDs de símbolos, rotas, dados e regras.

Arquivos: ClassroomContextSwitcher.tsx/.module.css, ClassroomHome.tsx/.module.css, classroom-overview.css. Testes H06, MOB20 e contrato estático atualizados para nova decisão; cobertura WebKit ampliada. Build, typecheck, 722 unitários e lint escopado aprovados (aviso preexistente de setState em efeito do switcher corrigido). 16/16 E2E direcionados Chromium/WebKit; cinco cenários por navegador com backend QA real, três simulados. Matriz MOB20: 320–1920px e dois temas, alinhamento dos controles, símbolo correto, abertura e hit-test do seletor, Escape e foco. Figma/Notion e dispositivos físicos não revalidados. Sem mudança de API, dependência ou schema.

CI anterior de 7b77502 (run 47153817075, job 144427826482) permanece 3/4: teste isolado arena-navigation-drawer em cinco larguras móveis; reproduzido localmente em ambos os navegadores. Investigação preliminar encontrou expectativa fixa de largura 106px do projetor anterior à compactação, além de leitura instável da visibilidade na fixture. Não corrigido neste escopo; não declarar CI integral aprovada. Nenhum release estável autorizado.

## MOB23 — ajuste fino do símbolo decorativo da Home (03/12/2026)

A captura da homologação esclareceu que o elemento alvo era a marca-d’água na região de Gerenciar turma/Arena, não o monograma do seletor ou do card. Substitui somente a decisão de MOB21 que transformava esse símbolo em bloco opaco ao lado do título. Preserva a opacidade anterior de 7%, cor temática, posição à direita, sem moldura ou coluna dedicada. Escala de 88–112px no desktop e 72px no mobile (SVG 1em); altura mínima da seção dimensionada para evitar corte. Conteúdo em camada superior, símbolo aria-hidden e pointer-events:none. Preserva MOB20 e MOB22, rotas, sessão, esquema e APIs.

Validação local: typecheck, lint escopado, 722/722 unitários, build e diff check aprovados; 6/6 E2E Chromium/WebKit com endpoints simulados, incluindo MOB20/MOB23 em 320–1920px, ambos os temas, opacidade, tamanho, ausência de colisão título/ação, hit-test de Gerenciar turma, perfil e seletor. H06 de backend real ajustado ao novo contrato, não reexecutado nesta rodada. CI integral e validação física continuam pendentes. Sem consulta nova ao Figma/Notion. Não declarar release estável.
