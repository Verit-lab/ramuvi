# v0.13.0 — Plano de implementação

Branch de integração: `integration/v0130-rich-content-media` (a partir de `origin/main` `fe5728c`). Cada incremento entra como commit(s) independente(s) com testes; branches de fatia só quando houver PR separada. Risco segundo a skill architecture-evolution: L2 (funcional) salvo indicação.

| Inc. | Entrega | Depende de | Risco | Gate (ver `ACCEPTANCE_CRITERIA.md`) |
| --- | --- | --- | --- | --- |
| I0 | Auditoria, especificação, ADR-0080/0081 | — | L0 | AC-I0 |
| I1 | Parser `arena-outline-v2` (commonmark-java), fixtures de paridade compartilhadas, plano de âncoras no leitor (`lib/content-anchors.ts`), sincronização por `id`, remoção do slug do frontend | I0 | L3 (contrato de âncoras) | AC-I1 |
| I2 | V76 `content_assets`; `MediaStore` (filesystem por hash, escrita atômica); serviço de upload com validação, quota e deduplicação por proprietário; validação de referências na gravação; endpoints de leitura por contexto; volume Compose | I1 (parser para extrair referências) | L3 (persistência + autorização) | AC-I2 |
| I3 | PNG/JPEG/WebP com re-encode; `img` no `SafeMarkdown` via resolvedor de contexto; figura, legenda, ampliação acessível, placeholder; ação de imagem no editor (upload, colar, substituir, remover, alt) | I2 | L2 | AC-I3 |
| I4 | Cliente HTTP anti-SSRF; internalização de arquivos do Notion; relatório por item (importado/ignorado/revisar); validação por assinatura no `file-preview` | I2, I3 | L3 (rede de saída) | AC-I4 |
| I5 | Sanitizador SVG por allowlist (parser XML endurecido) ou desabilitado | I2 | L3 | AC-I5 |
| I6 | Mermaid local, carregado sob demanda, `strict`, exibido como imagem `blob:` | I1 | L2 | AC-I6 |
| I7 | HTML estático: ADR própria, allowlist, capacidade explícita por conteúdo | I1 | L3 | AC-I7 |
| I8 | Pacote offline v2 (assets cifrados, v1 legível), renderizador offline com paridade, isolamento por conta (F-10), expiração | I2, I3, I6 | L3 | AC-I8 |
| I9 | Material sintético completo; E2E entre superfícies (Biblioteca, Jornada, Teach, Learn, Arena, Projetor, offline) | I3–I8 | L2 | AC-I9 |
| I10 | Backup/restauração de mídia, inventário dry-run, linhagem 0.13.0, contrato, gates, template NO-GO | I2 | L2 | AC-I10 |
| I11 | Revisão independente + CI | todos | — | AC-I11 |

**Ordem ajustada:** I10 (governança de versão) pode avançar em paralelo assim que V76 existir, porque o contrato v0.12.7 falha em qualquer migration além de V75 (`verify-v0.12.7-contract.sh:54-55`). A primeira migration (I2) precisa trazer junto o registro da herdeira 0.13.0, ou a CI ficará vermelha.

## Condições de parada

- Qualquer teste histórico de âncora/sincronização (projetor, follow, Biblioteca) regredir → reverter a fatia.
- Sanitização SVG sem prova de segurança → I5 entrega "desabilitado" (permitido pelo critério).
- Necessidade de relaxar a CSP → parar e registrar decisão humana.
- Produção, volumes reais, retenção, merge e tag → A4, fora desta execução.

## Estado

Ver `RELEASE_CANDIDATE.md` (checkpoint atualizado a cada incremento).
