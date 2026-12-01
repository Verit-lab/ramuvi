# Ramuvi v0.13.7 — fechamento técnico

## Baseline

- Runtime: [9135133](https://github.com/Verit-lab/ramuvi/commit/91351337e1f8fcacd6a9a8a3688b1fb5b9d8bbf3), publicado como [RC4](https://github.com/Verit-lab/ramuvi/releases/tag/v0.13.7-rc.4).
- [CI oficial](https://github.com/Verit-lab/ramuvi/actions/runs/46628157483): quatro jobs concluídos com sucesso (backend, frontend, Compose/E2E e stack isolada Chromium/WebKit).
- Produção em 01/12/2026: v0.13.7, mesmo SHA da RC4, schema V86, readiness UP.

## Correções acumuladas

| Candidata | Entrega |
| --- | --- |
| RC1 | Atualização transitiva TypeScript ESLint/minimatch, gate de auditoria moderada e seletor de prévia da nuvem. |
| RC2 | Correção dos três seletores de retomada restantes; oito testes direcionados aprovados em Chromium e WebKit. |
| RC3 | Cross-spawn 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m); zero ocorrências no npm audit à época. |
| RC4 | Transição offline/reconexão no teste de dois projetores, com asserções fail-closed e três execuções WebKit consecutivas sem retry. |

Não foram adicionadas migrations após V86. A auditoria de dependências inclui a árvore de desenvolvimento. O histórico de falhas e correções permanece nas releases candidatas e nos PRs #197–200.

## Operação

O backup V86 de 01/12 foi restaurado em PostgreSQL 17 isolado e a mídia pareada foi validada. A VPS executa a RC4 com as imagens anteriores preservadas para rollback. A revisão exclusivamente documental posterior não requer novo build/deploy; seu CI não é condição de publicação documental, conforme autorização do responsável.

## Aceite e limites

O CI automatizado está aprovado no SHA do runtime, mas o [aceite operacional](RELEASE_ACCEPTANCE_TEMPLATE.json) continua NO-GO enquanto faltarem evidências físicas, revisão de segurança/privacidade e recuperação criptografada/externa de produção. O registro de uma release candidata ou documental não equivale à promoção do aceite formal.
