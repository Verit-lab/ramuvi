# v0.14 — MOB07 e PUB01–PUB04

03/12/2026. Baseline e1b53bd, PR #205. Escopo A2/L1–L2, continuidade da rodada aprovada. Skill architecture-evolution v0.2.1 experimental consultada. Capturas iPhone: perfil coberto, card aninhado, baixa densidade, barra inferior, landing com cabeçalho em duas linhas, demonstração e benefícios redundantes. As correções MOB01–MOB06 já estão em 8d059f0; não foram reimplementadas. SHA da VPS não verificado.

## Decisão e implementação

- MOB07: substitui decisão histórica da barra inferior (I2.1) por abas superiores em fluxo normal em todas as larguras. Abaixo de 1024px, cinco destinos visíveis em grid de 52px, indicador na base e alvos >=44px. Sem barra fixa, padding compensatório ou offset do rodapé de edição. Preserva uma árvore, mesmos handlers, rotas, seleção e destinos contextuais, Arena sem iniciar sessão. A navegação rola com o conteúdo; não introduzir sticky extra que reduza a área útil. Header/perfil e correções MOB anteriores preservados.
- PUB01: cabeçalho em uma linha no mobile, 44px por link, marca vetorial oficial e acessos preservados. Entrada por código após a chamada inicial e antes da demonstração no mobile, GET /join e validação original intactos.
- PUB02/PUB03: combinar demonstração e apresentação dos ambientes, remover cards repetidos. Teach descreve organização da aula; Learn mostra exemplo estático com três estados da Trilha (um concluído, um em andamento, um bloqueado), com legenda explícita de exemplo ilustrativo. Sem dados reais, telemetria, API, novo JS cliente ou promessa de recursos condicionados.
- PUB04: reduzir espaçamento de fases/FAQ/rodapé; manter FAQ nativo, textos de privacidade, links legais, títulos e âncoras. Sem reescrever o conteúdo jurídico.
- MOB08/QA01 continuam parciais: ampliar homologação transversal e dispositivos físicos antes do release. Figma e Notion não consultados nesta rodada; nenhuma afirmação de aceite visual. Reversão por commit isolado.

## Evidência

- 722/722 testes unitários, typecheck, lint escopado, build Next e diff check. O contrato estático anterior exigia barra fixa; atualizado para novo requisito sem remover verificações de geometria ou destinos.
- 12/12 E2E públicos Chromium/WebKit: links e rotas, teclado 320px, header <=68px e alvos >=44px em larguras compactas, código antes do exemplo, exemplo da Trilha, FAQ, formulário GET e zero overflow em 320–1920px, claro/escuro; axe WCAG 2.2 AA sem achados sérios/críticos nos cenários com FAQ aberto. Não é certificação WCAG.
- 2/2 E2E MOB07 Chromium/WebKit com endpoints de apresentação simulados: 320/390/430/768/1023/1440, claro/escuro, ordem/alvos/posição/overflow, troca de Jornada e Início, hit-test do menu e Escape/foco. Primeira rodada falhou por mock ausente de /api/integrations/connections (500 do backend não executado); corrigida fixture, guard de browser intacto. Teste real classroom-home-responsive atualizado, não reexecutado com backend nesta rodada; não comprova sessão ativa ou todos os editores.
- Build/testes executados com quatro arquivos de patch anterior I4b presentes na árvore, não incluídos no commit MOB/PUB; CI do SHA publicado é gate. Sem merge main ou deploy.
