# Teach — hierarquia visual, Biblioteca e Jornadas
Data: 2026-12-04. Base 2184d92f. Aceite: proposta B (Signature), toolbar Biblioteca, edição dedicada em telas compactas.
## Auditoria
- Signature: mistura de 52% da cor, grafismos fortes, CTA decorativo 60px. Personalização deve identificar turma, não substituir tema. Reusar tokens de tema e cor acessível, preservar estado live independente, nome e contagens. Aplicar na mesma Signature usada na criação e na prévia compacta de aparência.
- Biblioteca: busca, situação e quatro selects permanentes; ordenação confundida com filtro. Reusar LibraryDialog para filtros compostos e StatusFilter para sort; aplicar/limpar explicitamente, manter consulta/facetas/flags. Erros de listagem não equivalem a catálogo vazio. Evitar resposta antiga sobrescrever consulta nova.
- Jornadas: editorEmpty min-height 30rem; grid desktop empilhado abaixo de 70rem. Sem seleção, lista ocupa a largura, painel ausente em telas compactas. Com seleção, editor dedicado (mesmo componente, sem duplicação); retorno restaura foco e rolagem e preserva busca/filtro. Confirmar descarte quando draft diverge do registro salvo ou liberação ainda não aplicada; bloquear troca/fechamento durante operação. Manter deep links e fluxo de criação existentes. Não prometer proteção de saída global do Teach, que é questão separada.
## Critérios
UX01–03: fundo neutro igual entre oito cores, faixa/ícone/CTA localizados, grafismo discreto, preview coerente, temas claro/escuro, texto legível, alvo card integral, sem overflow.
UX04–05: toolbar busca+filtro+sort na mesma linha; filtros de situação/assunto/tag/idioma acessíveis com estado aplicado, cancelamento sem mutação, reset independente de sort, valores reais e flags preservados, vazio compacto sem CTA repetido.
UX06–08: lista sem painel vazio em até 70rem, seleção abre editor em largura integral, retorno preserva pesquisa, foco/scroll, confirmação de descarte e proteção busy; desktop duas colunas e placeholder compacto; nenhuma mudança de progressão/publicação.
UX09–10: documentação, typecheck, unit, lint escopado, build, E2E Chromium/WebKit com mocks (320–1440px, temas, filtros, teclado, navegação e regressão). API real, CI integral e aceite físico como gates separados. Promoção somente frontend preview se gates locais aprovados. Rollback da imagem eaba13e7. Sem migração, dependência, nova entidade ou alteração de produção.

## Evidências da implementação
- TypeScript aprovado; 734/734 unitários; lint dos componentes alterados sem erros (6 avisos, incluindo invalidação intencional da sequência de requisições da Biblioteca na limpeza do efeito).
- Build Docker candidato aprovado. Cenário novo 2/2 e regressão completa teach-mobile-top-nav 28/28 (14 Chromium, 14 WebKit), com mocks. Oito cores testadas em 320, 390, 768 e 1440 px nos dois temas; filtros compostos aplicados/cancelados, ordenação independente, estado arquivado, foco, ausência do painel vazio e confirmação de descarte em Jornadas. Não equivale a auditoria WCAG integral nem a execução das suítes com backend real. Seletores legados adaptados à nova interface, sem alegar execução dessas suítes.
- Sem alteração de API, dependência, banco ou regra de negócio. O retorno explícito protege o rascunho local; não introduz interceptação global de navegação ou persistência automática. CI integral, aceite físico e promoção definitiva à main continuam pendentes.

### Ação integrada — validação
- Opção 2 aprovada pelo usuário. TypeScript e 734 testes unitários aprovados; build candidato e 4/4 E2E direcionados (Chromium/WebKit) aprovados com mocks, incluindo geometria do canto, oito cores, temas e 320–1440 px. CI integral, API real e aceite físico não verificados. Rollback previsto: f02c53b7.
