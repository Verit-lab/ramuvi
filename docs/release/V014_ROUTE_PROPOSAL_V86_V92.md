# Proposta de rota operacional da v0.14.0: V86 → V92

**Estado:** proposta para decisão do responsável. Não normativa e não altera o gate vigente.
**Candidata:** `2798e311` · **Produção atual:** 0.13.7 / `91351337` / Flyway V86.

## Proposta

A implantação da v0.14.0 tem **uma única rota operacional suportada: V86 → V87, V89, V90, V91, V92** (V88 é reservada e não existe). É a rota que a produção vai percorrer. Ela já tem evidência no SHA candidato: `v014_v86_v92_upgrade_binary_rollback_and_credential_invalidation` e o ensaio de recuperação cifrada no esquema V86.

## O que a proposta NÃO faz

- **Não marca como PASS** os quatro critérios de rota histórica (H):
  - `v68_representative_restore`
  - `v71_v72_representative_backup_restore`
  - `v73_representative_backup_restore_and_binary_rollback`
  - `v74_v75_representative_backup_restore_and_binary_rollback`

  Eles continuam com o resultado que a evidência sustenta.
- **Não remove nem renomeia** IDs. Os 66 identificadores e as 12 famílias são preservados, e o avaliador sombra verifica isso contra `required_for_version("0.14.0")`.
- **Não altera** contratos, migrations, hashes Flyway nem os scripts `verify-v0.*-contract.sh` das versões anteriores. Os contratos históricos continuam verificados em toda CI.
- **Não contorna o gate vigente.** `v011-readiness.py` continua exigindo PASS para os quatro IDs. Enquanto a política não for aprovada **e** implementada com revisão e CI, o gate vigente permanece NO-GO para esses critérios. Esta decisão não pode ser usada para preencher PASS no atestado.

## Efeito no avaliador sombra (somente informativo)

Com a decisão registrada (`routeDecision: "UNSUPPORTED"`, `decidedBy` e `decidedAt` válidos, resultado diferente de PASS), cada critério H passa a `NOT_APPLICABLE_BY_DECISION` **apenas na sombra**. O avaliador rejeita:

- decisão sem nome ou sem data válida;
- registro contraditório (rota não suportada com resultado PASS);
- aplicação do mesmo tratamento a critérios A ou I.

## Justificativa

1. **Produção:** está em V86 desde 0.13.7. Nenhuma instalação em V68–V75 é mantida pela operação de docente único: há uma só instância e um só banco.
2. **Pontos de recuperação existentes:** todos estão em V86 (Drive, 5 pontos de 09–10/12). Nenhum ponto anterior a V86 é restaurável pela política proposta de retenção.
3. **Origem anterior a V86:** o caminho suportado seria intermediário (restaurar, subir 0.13.7 para chegar a V86, depois seguir a rota V86 → V92). Ele exigiria um ensaio próprio antes de uso.

## Decisão necessária

O responsável deve registrar, em documento privado de aceite (fora deste repositório):

- a rota suportada V86 → V92;
- os quatro IDs H como “rota não suportada nesta release”, com nome e data;
- a ciência de que o gate vigente seguirá exigindo esses critérios até a adoção formal do ADR-0106.
