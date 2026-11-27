# ADR-0089 — Reutilização e atualização explícita de simuladores

- Status: decisão de escopo aprovada em 26/11/2026; implementação local em validação. Não autoriza publicação.
- Refina ADR-0087 e ADR-0088.
- Risco L3: identidade de recurso compartilhado, atualização concorrente e retenção.

## Decisão

A Biblioteca é o acervo original. A inclusão de simulador em Jornada fixa (resource_id, revision), sem copiar JSON. O professor atualiza o recurso diretamente na Biblioteca. Importações cujo JSON validado seja igual à revisão atual de um recurso ativo reutilizam essa identidade (HTTP 200); novos recursos retornam 201. Comparação semântica JSONB após validação estrita preserva ordem de arrays e ignora formatação e ordem de propriedades. Se houver mais de um original ativo idêntico, seleciona o mais antigo, com desempate por ID. Lock transacional do proprietário serializa importações. Não reativar automaticamente recursos arquivados nem fundir identidades existentes. Salvar JSON equivalente na revisão atual é no-op. Alterações reais criam revisão imutável; SHA-256 continua cobrindo os bytes compactos armazenados.

## Atualizações

Listagem paginada de posições das Jornadas por recurso, com revisão fixada, revisão mais recente, estado e versão da Jornada. UI docente na Biblioteca sinaliza atualizações disponíveis e permite selecionar até 64 posições por operação. Atualização confirmada, individual ou em lote, exige rascunho, recurso ativo, revisão atual esperada, versão da Jornada e referência anterior esperadas. Locks de Jornadas em ordem determinística antes do lock do recurso; qualquer conflito desfaz o lote integralmente. Somente a referência muda, sem copiar documento, editar Markdown ou conceder progresso. Atualizações publicadas dependem de política pedagógica, autorização e entrega contextual do aluno; não são liberadas nesta fatia. API docente sob a flag existente, CSRF, no-store e parser fechado.

## Limites e retenção

Esta fatia não é CAS físico global entre revisões: reverter ao conteúdo histórico ou editar recursos distintos até torná-los iguais pode manter payloads duplicados; importar conteúdo de recurso arquivado cria nova identidade. Não migrar Markdown, nem alterar V77/V78. Quotas e trigger de imutabilidade permanecem vigentes. A limpeza de revisões sem uso exige inventário completo de referências, inclusive futuros snapshots históricos, compartilhamentos e offline, política de retenção aprovada, backup restaurável e nova decisão de migração. Até isso, não excluir dados. Medir bytes e crescimento antes de introduzir tabela compartilhada por hash ou armazenamento externo.

## Aceite

Reutilização de importações concorrentes, no-op semântico, histórico preservado, atualização seletiva e atômica, conflito quando Biblioteca/Jornada muda, recurso arquivado protegido, autorização HTTP. UI de uso e atualização em Chromium/WebKit; entrega do aluno, seletor de composição, política de descarte e homologação continuam gates separados.

## Revisão do planejamento

ADR-0091 propõe estender as referências fixadas a materiais e snapshots da Biblioteca, manter atualização explícita e condicionar revisão de etapa publicada à prova de ausência de estudo e concorrência segura. Nenhuma alteração executável nesta revisão. Deduplicação global e descarte continuam fora do escopo.
