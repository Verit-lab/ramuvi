# Auditoria Teach — incremento 04, consolidação do design system

05/12/2026. Base b43cfcf5, publicada em homologação. Escopo: ownership CSS do catálogo, consistência documental, regressão de navegação e verificação da integração remota. Não reabrir paleta nem arquitetura de domínio. Sem alteração de API, banco ou contratos de sessão.

## CSS e contratos

- Centralizar regras de composição do catálogo em classroom-overview.css; eliminar regras de grid anteriores e do filtro segmentado que já não existe. Manter StatusFilter, sem alterações no componente compartilhado. Remover conflito de flex-grow no legado, conservar breakpoints e limites do incremento 03. Teste estático impede novo ownership concorrente.
- Manter variantes de interface, C4.3, Marco Segmentado, Signature, Home 60/40 e layout compacto. Paridade dos 48 símbolos operacionais validada pelos unitários. Não migrar outros glyphs de forma indiscriminada.
- Reconciliar referência Figma: pranchas 2:2 e 2:53 ainda têm sidebar global antiga; anotação 57:153 criada no canvas 0:1, sem sobrescrever as pranchas. Fonte de implementação: código e decisões aprovadas. Não equivale a nova prancha de alta fidelidade nem a aceite final.

## Validação e débitos

- TypeScript, ESLint, build, formatação do gate e 762/762 unitários. A primeira rodada E2E ampliada obteve 20/28: oito casos sintéticos de Arena pré-v0.14 falharam também contra o CSS exato da baseline. Substituição por teste na rota real com os mesmos critérios geométricos, incluindo rail oculto, acesso a presença e QR, desktop e retorno; passou nos dois navegadores, API simulada. Não houve mudança no CSS da Arena.
- Rodada após substituição: 23/24; uma falha do teste de gesto WebKit ocorreu ao alterar navigator.standalone artificialmente e redimensionar duas vezes em sequência. O teste passou a esperar a transição real de media query antes de redimensionar novamente; seis reexecuções (três Chromium e três WebKit) passaram. Sem modificar o mecanismo de gestos. 24 casos distintos aprovados ao longo das rodadas. A matriz WebKit da CI passa a incluir os refinamentos e gestos.
- History API instrumentada em teste sem mudar código de produção: 16 mudanças de aba em ambos os navegadores geram 16 pushState e 15 replaceState no Chromium / 16 replaceState no WebKit. Nenhum push adicional ao clicar aba selecionada; Back/Forward aprovado. A hipótese de escrita adicional do Next.js ganha suporte quantitativo; limite extremo >100 chamadas/10s ainda não resolvido. Não mascarar erros, nem remover histórico para passar stress test. Manter débito separado.
- PR de integração existente #212 (draft), referência remota f2a7b3e7 antes da consolidação, 36 commits locais à frente da remota. Última CI 47428718624 falhou antes de registrar etapas dos jobs; logs indisponíveis. Sincronizar a branch por fast-forward, sem merge ou deploy automático. Só declarar CI aprovada por resultado explícito do SHA.
- Pendentes: aceite físico/visual, Firefox, leitores de tela, auditoria dos demais módulos, resolução de History API sob stress, Figma editável e CI integral. Não alterar produção. Esta fatia é consolidação incremental; não substitui I7 integral nem atestação da release.
