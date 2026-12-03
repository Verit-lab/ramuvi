# I4c — Biblioteca e continuidade offline

Data: 03/12/2026. Baseline c70f581, PR #205. Escopo A2/L2, implementação incremental e publicação na branch do PR conforme continuidade autorizada. Skill architecture-evolution 0.2.1 experimental, gates G0–G5, revisão direta. Fontes: I2/I4b versionados, ADR-0076 D7–D9, ADR-0080/0081 e código. Figma e Notion não reconsultados; homologação visual não presumida.

## Diagnóstico e decisão

- O mapa docente já tem seleção/âncoras, painel lateral redimensionável, alternância compacta e navegação por teclado. Não reescrever. O botão sobreposto reservava largura de toda a área de leitura; mover para barra própria com título selecionado e alvos de 44 px.
- Minha Biblioteca do aluno redirecionava a cada abertura; o detalhe podia reter estado ao trocar a identidade. Reutilizar leitor único, instância por item, catálogo com busca local e seleção inline; em container >=850 px, lista e leitor simultâneos, abaixo disso alternância. Não criar rota/endpoint novo. Links canônicos e modificadores preservados; seleção não persiste no URL ou armazenamento.
- Snapshot congelado não expõe outline canônico. Não inventar mapa do aluno via heurística nem duplicar parser/contrato; mapa mental existente pertence ao Teach. Biblioteca pessoal continua dependente da conta e da API; offline existente de Jornadas não vira download da Biblioteca.
- Aplicar medida de leitura, rolagem local em tabela/código e foco preservando SegmentedMarkdown/SafeMarkdown, assets autenticados, proteção de cópia e dados interativos. Não mudar autenticação, formato, persistência, cache, dependências ou migração.
- Alternativas descartadas: manter redirecionamento como única interação; duplicar leitor; reescrever explorador; ampliar API para outline/novo offline nesta fatia. Reversão: revert do commit isolado.

## Critérios e evidências

- Lista, busca por título/descrição, vazio, seleção explícita, troca sem resposta obsoleta, retry, retorno com foco e abertura direta; salvar/remover continuam funcionando.
- E2E 6/6 Chromium/WebKit no build de produção local: dois casos aluno com endpoints de conta simulados e um mapa docente com backend real por navegador. Cenário novo: troca com GET atrasado, 404 e retry, região de código/tabela, URL inalterada, link direto, foco e ausência de overflow em 320/390/768/1024/1440. Não equivale a homologação de todos os temas, zoom ou dispositivo físico.
- 722/722 testes frontend, TypeScript, ESLint escopado, build e diff check aprovados.
- Regressão offline I8.2/I8.3 no novo build: 8 aprovados, 4 skips preexistentes dependentes do navegador. Sem novo formato ou mudança de política offline; não comprova OIDC real ou iPhone físico.
- CI anterior c70f581: 3/4 checks, falha persistente de geometria em journey-published-edit.spec.ts (Chromium, três tentativas). Tratar separadamente, sem afrouxar assertivas. Novo SHA exige CI integral e homologação; não houve merge/deploy.
