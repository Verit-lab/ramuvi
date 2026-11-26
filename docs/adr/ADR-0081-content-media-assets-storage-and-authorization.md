# ADR-0081 — Assets de mídia: armazenamento, referência e autorização contextual

- **Status:** Aceito pelo responsável do projeto em 2026-11-26 (fechamento da v0.13.1, autorização A4). Proposta de retenção (`docs/v0.13.1/OPERATIONS.md` §6) **aprovada sem autorizar exclusões automáticas**; criação do volume `media_data` em produção autorizada (A4) — execução registrada em `docs/v0.13.1/RELEASE_CANDIDATE.md`.
- **Data:** 2026-11-24
- **Decisores:** equipe Ramuvi
- **Escopo:** arquitetura · dados · segurança

## Contexto

Materiais precisam de imagens (e, adiante, SVG e diagramas) que funcionem igualmente na Biblioteca, Jornada, Arena, projetor e offline, sem expor caminhos de disco nem tornar URLs credenciais. O container do backend não tem volume e não roda como root; backups cobrem só PostgreSQL; a implantação é de operador docente único (ADR-0053). Detalhes e alternativas: `docs/v0.13.0/MEDIA_SECURITY.md`.

## Decisão

1. **Referência lógica** `ramuvi-asset:<uuid>` no Markdown; UUID aleatório; o SHA-256 é só chave física.
2. **Metadados** em `content_assets` (V76, aditiva): id, proprietário, sha256, mime, bytes, largura, altura, criado em. **Bytes** em volume persistente endereçado por hash, gravados em arquivo temporário e finalizados com movimento atômico; a linha só é inserida depois que o arquivo existe com o hash verificado.
3. **Associação derivada do corpo imutável**: cada cópia congelada (estágio, snapshot, publicação, pacote offline) já contém o corpo que referencia os assets. Gravações que referenciam assets inexistentes ou de outro proprietário são recusadas.
4. **Acesso mediado pelo backend, por contexto**: um endpoint de leitura por superfície reaproveita a decisão que já autoriza o corpo naquele contexto e exige que o corpo autorizado referencie o asset. 404 uniforme. `Cache-Control: private, no-store`, `nosniff`, CSP `sandbox`.
5. **Imutabilidade**: asset nunca é sobrescrito; trocar imagem gera novo asset. Deduplicação física por hash é invisível ao cliente.
6. **Sem exclusão automática** nesta release; inventário de órfãos apenas em dry-run.
7. **Cliente** resolve referências por `fetch` autenticado → `blob:`; a CSP não muda.

## Consequências

### Positivas

- Revogação imediata (sem URLs com prazo); nenhum segredo de assinatura.
- Migração futura para S3 é cópia por nome (hash).
- Nenhum novo serviço de infraestrutura.

### Custos e riscos

- Todo acesso a mídia passa pela JVM (aceitável no piloto; reavaliar com métricas).
- `no-store` aumenta tráfego em releituras; o leitor mantém blobs em memória por página.
- Crescimento do volume e do backup sem política de retenção aprovada.
- Rollback para v0.12.7 deixa imagens não exibidas (texto preservado).

## Alternativas consideradas

- **Tabela `resource_revision_assets`:** duplicação do que os corpos congelados já registram; adiada até haver exclusão protegida ou inventário caro.
- **BLOB no PostgreSQL**, **MinIO**, **S3 gerenciado**, **URLs assinadas:** ver `MEDIA_SECURITY.md` §1.

## Critérios de validação

- [ ] IT: integridade, escrita interrompida, concorrência, quota, 404 uniforme por contexto.
- [ ] Backup + restauração de banco e mídia ensaiados.
- [ ] Aprovação humana da retenção antes de produção.

## Relações

- ADRs relacionados: ADR-0053, ADR-0073, ADR-0078, ADR-0080.
- Substitui: nenhum
- Substituído por: nenhum
