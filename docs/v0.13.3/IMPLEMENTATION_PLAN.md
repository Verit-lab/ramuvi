# v0.13.3 — Content Ingestion & Notion Reliability

Baseline: b71389a, v0.13.2 em produção. V76 preservado. Ingestão e organização pedagógica não são o mesmo problema. Segundo Cérebro/H2-H3 é um perfil, não um requisito.

- Corrigir perda silenciosa de texto, preservar whitespace Markdown, validar limites de título e oferecer fallback integral.
- Modos de importação: AUTO, WHOLE, CUSTOM, AI_ASSISTED. AUTO não chama IA; AI_ASSISTED é opt-in e pode reescrever/resumir, com revisão. Falha do provedor mantém sugestão determinística.
- Reutilizar revisão existente; divisão manual no cursor, sem descarte de caracteres, agrupamento e reordenação. Snapshots vinculados à Biblioteca não são editáveis.
- Notion: URL moderna, OAuth JSON, busca paginada, conversão básica de rich text, tabelas, código, callout e aviso de blocos não suportados. Subpáginas/bases independentes não são copiadas automaticamente.
- Limites de recurso continuam explícitos; fallback integral para mais de 40 etapas propostas em Markdown e textos muito fragmentados. Sem novo schema, sem dependências novas. Não modificar documentos armazenados ou relaxar SSRF/CSP.
- Preservar fontes existentes; rollback binário 0.13.2, mesma V76. Credenciais reais e autorização da página são pré-requisitos externos.

Roadmap: 0.13.3 confiabilidade; 0.13.4 Interactive Learning; 0.13.5 Identity & Access; 0.13.6 Connected Workspace; 0.14 redesign.
