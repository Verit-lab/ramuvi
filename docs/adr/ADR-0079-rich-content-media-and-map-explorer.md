# ADR-0079 — Conteúdo rico e exploração integrada da Biblioteca

- **Status:** Aceito para implementação; homologação pendente
- **Data:** 2026-11-24
- **Escopo:** conteúdo, mídia, segurança, UX, importação e offline

## Contexto

A Biblioteca usa Canonical Markdown e revisões de LearningResource; o mapa e a estrutura são projeções do outline. SafeMarkdown descarta imagens e HTML deliberadamente; MaterialPresentationSafetyPolicy rejeita imagens Markdown em publicações. A navegação do mapa muda a visualização para Leitura e desmonta o mapa.

## Decisão

- Markdown continua sendo a fonte canônica; mídias e Mermaid integram o corpo sem criar capítulos. Não criar um novo domínio de mapas ou duplicar conteúdo.
- Usar um pipeline compartilhado de renderização com políticas explícitas por audiência. Preservar restrições de links do projetor, impedir execução arbitrária e preservar os contratos de snapshot e revogação (ADR-0078).
- Imagens PNG, JPEG e WebP gerenciadas; SVG somente com validação e sanitização robusta ou conversão segura para raster. Não servir SVG não confiável como documento ativo.
- Preferir referências estáveis de mídia gerenciada; aceitar URL externa por importação explícita e controlada, não por carregamento remoto silencioso. Se a ingestão falhar, informar motivo e permitir correção. Não introduzir proxy aberto.
- Autorizar acesso a mídia pela audiência e revisão correspondente; não tornar os arquivos privados públicos. O projetor/participante recebe somente mídia de publicação ativa, conforme seu contrato. Não reutilizar permissões docentes.
- Persistência independente de containers, limites de tamanho e quota, metadados, integridade, política de retenção e backup coordenado com o banco. Reusar a infraestrutura existente quando adequada. Não introduzir S3/MinIO sem necessidade demonstrada.
- Mermaid como code fence, renderização local sem CDN, configuração restritiva, sem interações executáveis ou links externos automáticos; erro localizado com fallback textual. Limites de complexidade e recursos.
- HTML estático apenas por lista de elementos/atributos permitidos, sanitização estrutural e política de URLs; HTML/JS interativo fora desta release. Exemplos HTML em fences permanecem código.
- Importação Notion autorizada preserva imagens, copia arquivos antes de expirar a URL e informa falhas por item; não gerar capítulos a partir de mídia.
- Offline vincula mídia à revisão autorizada e à política do aluno/turma; download verificável, remoção, atualização e limpeza de dados de conta. Não prometer revogação imediata de cópias enquanto desconectado.
- Mind Map Explorer: mapa e leitor da mesma revisão lado a lado no desktop; mobile alterna entre as duas superfícies. Seleção de nó destaca a âncora e rola o painel de leitura; manter expansão, posição e preferências durante navegação. Estrutura textual continua alternativa acessível. Não introduzir endpoints sem necessidade.
- Mudanças incrementais; nenhuma integração em main ou deploy sem autorização de release.

## Alternativas

- HTML arbitrário ou iframe de terceiros: execução e isolamento adicionam uma fronteira de segurança distinta; adiado.
- Hotlink direto de qualquer URL: rastreamento do aluno, disponibilidade e offline imprevisíveis; rejeitado como padrão.
- Novo editor ou grafo persistente independente: duplica fontes de verdade e aumenta manutenção; rejeitado.

## Validação

Aplicar os gates e critérios definidos em docs/v0.12.6/IMPLEMENTATION_PLAN.md, incluindo ataques XSS/SSRF, isolamento entre turmas, projeção, cache, compatibilidade e regressões.
