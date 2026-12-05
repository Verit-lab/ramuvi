# I7.2c.2b — Fatia 04: fronteiras de conteúdo e importação

05/12/2026. Base 8272a207. Execução direta, escopo SEC-09 e evidências complementares SEC-05/08. Sem alteração de schema V92, dependências, flags, design ou infraestrutura.

## Correções

- Mermaid: allowlist passa a exigir propriedade própria do objeto, não nomes herdados do prototype (constructor, toString, valueOf etc.). Tipos suportados e fallback de código continuam iguais. HTML estático: validação de atributos também exige elemento próprio da allowlist; chamadas com nomes herdados não disparam TypeError nem autorizam atributos.
- Office: preflight de DOCX/PPTX antes do Tika/POI, com leitura incremental dos dados descompactados do pacote externo, sem extração de arquivos em disco. Recusa partes repetidas, mais de 4096 entradas, mais de 32 MiB por parte, mais de 100 MiB no conjunto e ausência de Content_Types e parte principal convencional correspondente à extensão. O limite anterior de 20 MiB comprimidos e 1 milhão de caracteres permanece. Fecha stream de extração explicitamente. Limites são orçamento inicial escolhido pelo implementador, não capacidade homologada; pode recusar documentos legítimos excepcionalmente grandes ou com localização não convencional da parte principal. Não muda suporte a PDF/DOC/PPT/TXT/Markdown.
- Preflight usa ZipInputStream e cabeçalhos locais. Não é validação completa do diretório central OPC, arquivos embutidos, expansão recursiva, complexidade de XML ou tempo/memória de todos os parsers. Tika/POI continuam responsáveis pela validação do formato e proteções próprias. Não alegar proteção integral contra ZIP bombs ou execução isolada. Considerar limites de concorrência, orçamento de tempo e processo dedicado mediante evidência; não expandir escopo implicitamente.

## Auditoria e contrato preservado

| Superfície | Fronteira inspecionada | Evidência / limite |
|---|---|---|
| HTML estático | allowlist backend + reconstrução React, sem innerHTML | leitura e recusa de elementos/atributos ativos testadas |
| Markdown | raw HTML histórico não interpretado; assets gerenciados | regressões do leitor e HTML estático; não auditoria completa de todos os plugins |
| Mermaid | tipos próprios, tamanho/linhas, config estrita, SVG como imagem | render/fallback/zoom em dois motores; timeout não interrompe trabalho síncrono e não garante isolamento/serialização após timeout |
| Notion/media | HTTPS/allowlist/DNS público/redirect validado, SVG reconstruído | unitários existentes; não integração Notion real ou verificação de todas as topologias DNS |
| Declarativo | contrato 64 KiB e modos AUTHORING/DELIVERY, ROLE_TEACHER e autorização contextual | unitários + IT; não habilitar flags nesta fatia |
| HTML executável | shell/iframe experimental, origem opaca | canários de fetch, beacon, WS, popup, DOM/storage; navegação na origem permitida observada e WebRTC UDP residual (3 pacotes em cada motor). Não demonstra confinamento de rede. Permanecer experimental, fora de rotas de produção |
| HTTP | SecurityConfig: /api/join, /api/learn, /api/projector e WS públicos na camada de filtro; autorização contextual nos serviços; /api/student-account ROLE_STUDENT; demais /api ROLE_TEACHER | inspeção de fronteiras e testes dirigidos; ainda falta inventário completo de endpoints, cobertura negativa de cada rota e política de isolamento docente |

CSP atual mantém unsafe-inline para bootstrap do Next; nonce e migração de renderização continuam risco residual/gate específico. Não foi relaxada. Não liberar HTML/JS arbitrário com base em sandbox; não expor origem de execução com credenciais da aplicação.

## Evidências

- Backend: 58/58 unitários (4 novos OfficePackageLimitsTest; extrações DOCX/PPTX reais geradas por POI, PDF e texto legado; HTML, SVG, SafeMediaFetcher, Notion, declarativo) + 25/25 IT PostgreSQL (InteractiveResourceIT 10, ContentMediaIT 9, ContentIngestionMaterializationIT 3, LibraryInteractiveCompositionIT 3). BUILD SUCCESS.
- Frontend: 758/758 unitários (2 novos), lint estrito 0 erros/avisos, TypeScript e build de produção aprovados.
- Navegador: 16/16 nos cenários Mermaid e sandbox experimental (Chromium/WebKit). A execução conjunta de HTML estático falhou na preparação em cada motor porque o backend não estava iniciado; dois casos dependentes não executados. Reexecução com Spring e PostgreSQL real, dados sintéticos e build desta fatia, 4/4 HTML estático aprovados, sem alteração das asserções. Total 20 cenários distintos aprovados, sem contar reexecuções.
- Total 861 casos distintos nesta rodada (58+25+758+20). Contrato V92 e git diff --check aprovados. Logs /tmp/ramuvi-i72-content-security.log, /tmp/ramuvi-i72-content-unit.log, /tmp/ramuvi-i72-content-lint.log, /tmp/ramuvi-i72-content-type.log, /tmp/ramuvi-i72-content-build.log, /tmp/ramuvi-i72-content-browser.log e /tmp/ramuvi-i72-content-real.log.

## Pendências

SEC-09 avançado, não encerrado: documentos embutidos e complexidade de parsers, timeout Mermaid, política CSP e sandbox real. SEC-01/06/07/08/10 ainda exigem matriz de acesso, modelo docente formal, revisão de entradas de escrita internas, configuração de transporte e PII nos logs. I7.2c.3 sem recuperação cifrada/offsite homologada. I7.2d e I7.2e seguem parciais. Próxima fatia SEC-01/07/10, inventário de autorização e privacidade com correções reproduzíveis. NO-GO mantido; não iniciar release, ativar flags, publicar ou alterar VPS. Nenhum Claude nesta fatia; revisão direta e testes reais.
