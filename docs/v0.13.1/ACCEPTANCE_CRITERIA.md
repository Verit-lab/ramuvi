# v0.13.1 — Critérios de aceite

Estado de cada critério registrado em `RELEASE_CANDIDATE.md`. Aprovação automatizada **não** substitui homologação humana.

## Mind Map Explorer

- [ ] Selecionar um nó mantém o mapa visível, destaca o nó (`aria-current`) e abre a seção no painel lateral.
- [ ] Expansão, zoom e rolagem do mapa preservados ao abrir/fechar/maximizar o painel e ao alternar Mapa/Conteúdo no celular.
- [ ] O painel reutiliza `AnchoredMarkdown`/`SafeMarkdown` (sem novo renderizador) e mostra imagens, Mermaid, HTML estático, tabelas e código autorizados.
- [ ] Fechar, maximizar, restaurar, redimensionar (mouse e teclado), seção anterior/próxima.
- [ ] Nós homônimos pai/filho exibidos uma vez sem perda de âncora ou conteúdo; irmãos homônimos preservados.
- [ ] Material sem títulos e âncora indisponível com feedback claro.
- [ ] Âncoras v1 e v2 continuam válidas (contrato v0.13.0, fixtures de paridade).
- [ ] Teclado, leitor de tela, zoom 200%, movimento reduzido, áreas de toque — **homologação humana**.

## Biblioteca → Jornada

- [ ] "Criar Jornada" na Biblioteca e "Da Biblioteca" no assistente, mesma lógica.
- [ ] Modos integral e estruturado; prévia editável (título, descrição, reordenar, mover entre módulos, agrupar, remover, granularidade, cancelar).
- [ ] Jornada criada como **rascunho**; nada persistido antes da confirmação.
- [ ] Mídia, diagramas, HTML estático, código, tabelas, destaques e links preservados por etapa.
- [ ] Origem e revisão preservadas; revisão alterada após a prévia é recusada.
- [ ] Material original intacto; alteração posterior não muda Jornada publicada sem ação explícita.
- [ ] Vínculos forjados, mídia inexistente, material arquivado ou não-Biblioteca recusados.
- [ ] Progresso/matrículas/resultados nunca copiados.

## Importação

- [ ] Notion com imagens via Biblioteca (opt-in explícito); relatório sem URLs.
- [ ] Imagens externas nunca carregadas; feedback no leitor e no editor; substituição por upload.
- [ ] Allowlist sem endpoint S3 genérico; SSRF IPv6 ampliado.

## Operação e governança

- [ ] Versão 0.13.1 em pom/package/lock; schema V76 sem migration nova.
- [ ] Contrato v0.13.1 executa a cadeia histórica inteira; v0.13.0 só aceita 0.13.1 como herdeira registrada.
- [ ] Template de aceite v0.13.1 inicia NO-GO.
- [ ] Ensaio de recuperação banco + mídia em stack isolado.
- [ ] Sinal de ocupação do volume de mídia.
- [ ] CI oficial 4/4 no SHA final.
- [ ] Deploy e rollback documentados (`OPERATIONS.md`).
