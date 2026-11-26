# Candidata v0.13.2 — Content Explorer UX Refinement

Estado: em validação. Inclui correções de backup do commit 31d79ad, interface compacta, ações sob demanda, canvas, leitor sincronizado e preferências locais. Schema V76 preservado.

A4 autorizado para o escopo pela solicitação do responsável, condicionado aos gates. Nenhum merge, deploy, homologação física ou aceite estável é declarado neste registro. Verificar CI, backup pareado e smoke no SHA final.

## Evidências locais — 26/11/2026

- Typecheck, build Docker frontend/backend e contratos históricos: aprovados.
- Frontend: 629 testes unitários; lint sem erros (91 avisos preexistentes); formatação aprovada; npm audit de produção sem vulnerabilidades reportadas.
- Scripts operacionais: 82 testes aprovados, incluindo regressões de readiness PostgreSQL e manifesto de mídia vazio.
- E2E em stack isolado: 36/36 (18 Chromium e 18 WebKit), cobrindo explorador, Biblioteca, conteúdo com imagens e fluxos v0.12.2.
- Restauração sintética V76 e backup pareado: 4 objetos de mídia, 4 referências verificadas.
- Não houve alteração do schema ou do Markdown histórico. A projeção preserva as âncoras originais. Preferências locais de visualização e proporção; estado do canvas preservado ao alternar modos do material aberto.
- Homologação visual/física em dispositivos reais e CI oficial do commit final pendentes neste registro. O template operacional permanece NO-GO até evidência e aceite.
