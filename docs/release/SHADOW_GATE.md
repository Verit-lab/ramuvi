# Avaliador sombra do ADR-0106 (não normativo)

> **Sucedido** em 2026-12-11 pelo avaliador normativo [`release-governance.py`](../../scripts/release/release-governance.py) ([RELEASE_GOVERNANCE.md](RELEASE_GOVERNANCE.md)). O avaliador sombra permanece como referência histórica e biblioteca de verificação de integridade reutilizada pelo normativo.

`scripts/release/shadow-gate.py` avalia registros de evidência por critério contra a candidata exata e compara o resultado com o gate vigente (`v011-readiness.py`).

- **Nunca autoriza publicação.** Retorna sempre `authorizes: false` e sai com código 0.
- **Não está ligado** a `release-gate.sh` nem à CI de release. A integração só pode acontecer após aprovação formal da política, revisão e CI completa.

## Regras por critério

Um critério só fica PASS na sombra se **todas** as condições abaixo valerem:

| Regra | Rejeita |
|---|---|
| Evidência presente | registro ausente → PENDING |
| Resultado válido | valor fora de PASS/PARTIAL/FAIL/BLOCKED/PENDING → FAIL |
| Aprovação | `evidenceRef`, `verifiedBy` ou `verifiedAt` vazios |
| SHA | A: SHA diferente do da candidata. I/H: reuso sem PASS de origem, sem revisão de diff, sem `impactFree: true`, com SHA incompleto ou com SHA que não é ancestral da candidata |
| Validade | `verifiedAt` inválido, no futuro (mais de 5 min) ou expirado (A 7 d, I 30 d, H 90 d) |
| Skips | testes ignorados sem justificativa; contagem inválida |
| Dependências | impressão digital ausente (A/I) ou diferente da candidata (lockfile, pom, Dockerfiles, compose) |
| Flags | flag pretendida ausente ou com valor divergente |
| Rota histórica (H) | decisão sem nome/data válida; registro contraditório (não suportada + PASS) |
| Modo | modo desconhecido → FAIL |

## Regras agregadas

- **Catálogo:** IDs duplicados, modo ou controle inválido (G01–G12), e qualquer diferença em relação ao conjunto normativo da versão (ID ausente ou excedente).
- **Evidência:** registros duplicados (o critério vira FAIL) e evidência para critério inexistente.
- **Achados relatados:**
  - “DIVERGÊNCIA”, quando a sombra seria mais permissiva que o gate vigente;
  - “BLOQUEIO”, quando há uma tentativa de GO antes das verificações;
  - um PASS do atestado vigente que não se sustenta na sombra.
- **Falha no gate vigente:** se ele lançar exceção, a sombra o trata como não elegível (fail-closed).

## Testes

`scripts/release/tests/test_shadow_gate.py` tem 39 testes: os 20 originais e mais 19 de lacunas encontradas na revisão de 10/12. Entre eles há dois testes contra o catálogo real: 66 IDs, 12 famílias, distribuição A21/I41/H4 e igualdade com `required_for_version("0.14.0")`.

## Execução real (candidata 2798e311, 10/12)

O resultado foi `authorizes=false`, com sombra NO-GO e gate vigente NO-GO, e sem divergência permissiva. O único achado é que o PASS de `deployed_build_identity_frontend_backend_schema_matches_candidate` não se sustenta, porque é um critério pós-deploy.

## Revisão independente de 11/12

A referência de evidência exige arquivo relativo a uma raiz autorizada,
sem traversal ou symlink, com SHA-256 conferido; flags devem estar presentes
e ser booleanas; skips precisam ser inteiros não negativos; reuso exige
arquivo original íntegro, SHA e PASS declarados e ancestralidade comprovada.
Decisão histórica não pode ocultar FAIL/PARTIAL e exige evidência íntegra,
SHA e flags correspondentes e data não futura. O parâmetro
`--evidence-root` é obrigatório; registros antigos sem hashes ficam
pendentes/parciais, não recebem hashes ou PASS automaticamente.

Estas medidas comprovam integridade do arquivo, não a veracidade de seu
conteúdo ou a identidade do revisor. Ainda exigem revisão independente
e validação da origem e do escopo antes de adoção normativa. A fase
pré/pós-deploy está proposta em [PHASED_RELEASE_GATE_PROPOSAL.md](PHASED_RELEASE_GATE_PROPOSAL.md).
