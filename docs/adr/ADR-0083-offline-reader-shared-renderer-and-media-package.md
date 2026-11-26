# ADR-0083 — Leitor offline com o renderizador compartilhado e pacote v2 com mídia

- **Status:** Aceito pelo responsável do projeto em 2026-11-26 (fechamento da v0.13.1, autorização A4). Implementado na v0.13.0 (I8). Compatibilidade Safari/iOS offline depende de homologação física.
- **Data:** 2026-11-25
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura · offline · segurança

## Contexto

O leitor offline (ADR-0073) era uma página estática com renderizador próprio, linha a linha: sem tabelas, links, listas, H5/H6, imagens ou diagramas (v0.12.7 F-09). Com a v0.13 (imagens, SVG, Mermaid, HTML estático), manter um segundo renderizador significaria reimplementar e manter em paridade toda a política de conteúdo. A lista de pacotes também mostrava os pacotes de todas as contas do dispositivo (F-10).

## Decisão

1. O leitor offline passa a ser a página Next **pré-renderizada** `/learn/offline`, que usa o mesmo `SafeMarkdown` dos leitores online. `/offline-journeys.html` vira um redirecionamento mínimo (links e apps instalados).
2. A lógica de pacote vai para `lib/offline-store.ts` (TypeScript, testável): mesmo banco `ramuvi-offline-v1`, mesma derivação PBKDF2-SHA256 (250k) → AES-GCM-256 com senha local; pacotes v1 continuam legíveis.
3. **Pacote v2:** o servidor lista as imagens referenciadas pelos capítulos **liberados** (`assets[]`: capítulo, id, tipo, tamanho; teto de 50 MB). O cliente as baixa pelo endpoint autorizado do capítulo (ADR-0081), confere o tamanho e as guarda **cifradas com a mesma chave** em um store próprio. A linha do pacote é gravada por último — download interrompido não deixa pacote parcial visível; remoção apaga pacote e mídia juntos. Espaço é verificado com `navigator.storage.estimate()`.
4. **Service Worker:** pré-armazena `/learn/offline` (página estática, sem dados acadêmicos) e os chunks que ela referencia; atualiza essa cópia quando visitada online. `/api` e `/ws` continuam nunca interceptados; pacotes e mídia vivem só no IndexedDB cifrado. A biblioteca Mermaid é pré-carregada online quando o pacote tem diagramas, para ficar no cache estático.
5. **Isolamento (F-10):** com a conta conhecida (online), a lista mostra só os pacotes dela; offline, sem identidade disponível, a lista é genérica e cada pacote só abre com a senha de quem o criou.

## Consequências

### Positivas

- Um único renderizador: paridade imediata com imagens, SVG, Mermaid, HTML estático, tabelas, links e âncoras.
- Lógica criptográfica testada em unidade; mídia sob a mesma proteção do texto.

### Custos e riscos

- O primeiro acesso offline depende de o Service Worker já ter instalado a página (como antes com o leitor estático).
- Abrir o banco na versão 2 bloqueia enquanto houver uma aba antiga com o leitor v0.12 aberta (mensagem explícita).
- Revogação continua dependente de reconexão; expiração ainda usa o relógio local (F-11, aceito).

## Alternativas consideradas

- **Evoluir o renderizador estático:** duplicaria toda a política de conteúdo.
- **Pré-renderizar no servidor:** o backend não possui o renderizador.
- **Guardar mídia no Cache API do Service Worker:** ficaria em claro e fora do isolamento por conta.

## Critérios de validação

- [x] Testes unitários do pacote (v1/v2, senha errada, adulteração, troca de conta, mídia cifrada).
- [x] IT: pacote v2 lista só mídia de capítulos liberados.
- [ ] E2E Chromium/WebKit: fluxos existentes + leitura offline de conteúdo rico.

## Relações

- ADRs relacionados: ADR-0058, ADR-0073, ADR-0080, ADR-0081, ADR-0082.
