# Arena — opção D (04/12/2026)
Base: 57baa6bd. Aprovação explícita do seletor de dinâmicas em largura integral, projeção compacta abaixo e contexto da turma no header.
## Plano e critérios
- Mobile até 48rem: símbolo à esquerda mantém retorno a Turmas, nome da turma à direita com retorno explícito à turma (mesmo callback existente); título completo, quebra natural. Remover segundo header desktop do fluxo móvel.
- Seletor destacado 58px mínimos, largura integral, nome da dinâmica atual derivado do registry; abre sheet existente. Projeção secundária em largura integral com alvo mínimo de 44px, mantendo contrato e estado. Sem duplicar ações visíveis.
- Preservar categorias, QR, código, ferramentas, conteúdo, encerramento, foco, Escape, inert, scroll e navegação. Não alterar regras de sessão ou projeção.
- Desktop e tablet acima de 48rem: preservar rail persistente e header operacional horizontal, evitando duplicar seletor. Este ajuste da proposta é deliberado diante da arquitetura atual.
- Retirar categoria genérica redundante do DynamicHeader; categorias específicas explícitas (evidência) permanecem.
- Validar TypeScript, unit, E2E reais de interface com mocks, geometria em larguras 320–768, ambos os temas, projeção visível, seleção, foco/retorno, sheet e desktop. CI integral/API real/aceite físico são gates separados.
- Versionar e promover apenas frontend preview; rollback para 57baa6bd. Sem dependência/API/banco.

## Evidências
- TypeScript, lint dos componentes alterados e 734/734 unitários aprovados. Build candidato aprovado. 44/44 cenários de regressão em Chromium/WebKit (22 por navegador), incluindo 14 casos de geometria sintética 320–1440 px e testes da aplicação com mocks; seleção de dinâmica, foco, código de ingresso, contexto, retorno, temas, altura e largura dos controles, transição desktop e regressão Teach. CI integral, API real, projetor físico e aceite em iPhone pendentes.
