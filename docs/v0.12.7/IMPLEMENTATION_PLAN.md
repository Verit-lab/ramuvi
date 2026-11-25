# v0.12.7 — Plano de implementação (executado)

Incrementos consolidados quando compartilhavam arquivos/contratos. Cada fatia: hipótese → evidência → teste → menor mudança → commit.

| Incr. | Fatia | Commit | Rollback |
| --- | --- | --- | --- |
| I5 | Canal docente do WebSocket exige `ROLE_TEACHER` | `f23d369` | revert (só backend) |
| I4 | Conta verificada não recorre a credenciais DEVICE de Jornadas | `ff70c2d` | revert (só frontend) |
| I1 R-1 | Contrato público aditivo do Formativo + broadcast ao projetor | `f548e44`, `4d87e37` | revert; campo é aditivo, clientes antigos o ignoram |
| I1 R-1/R-4, I6 | Projetor renderiza o Formativo; `Tabs` com `tabpanel` | `945d6a9` | revert (só frontend) |
| I1 R-3 | Mensagens Enquete; busca de histórico com os dois termos | `e74864b` | revert |
| I7 | Capacidades: requisição em voo compartilhada + StudyShell fornece via contexto | `47f7a18`, `fd35ab2` | revert |
| I8 | Código morto apontado pelo lint (102 → 91) | `6bbe5d0` | revert |
| I3 | Política de URL única dos leitores | `d2379a8` | revert |
| I5 | Quiz `READY` sem alternativas públicas | `ea16fae` | revert |
| I9 | Linhagem, contrato v0.12.7, gate V75, CI, metadados 0.12.7, identidade do build, ADR-0079 | `9fe08c2`, `8e49d4d`, `981ec85` | revert; nenhuma tag/release criada |
| I0/I10/I11 | Documentação, readiness v0.13, revisão independente | idem | — |

## I8 — classificação dos 91 avisos restantes

| Regra | Qtde | Classificação | Decisão |
| --- | --- | --- | --- |
| `react-hooks/set-state-in-effect` | 59 | Sincronização de estado a partir de fontes externas (storage, props, timers). Conversão exige reestruturar componentes | Adiar; tratar por componente quando houver mudança funcional nele |
| `react-hooks/exhaustive-deps` | 24 | Dependências omitidas deliberadamente em parte dos casos (efeitos por identidade de sessão) | Revisar caso a caso com teste de caracterização; não suprimir em massa |
| `@next/next/no-img-element` | 4 | Imagens já sem otimizador (`images.unoptimized`) | Rever na v0.13 (mídia) |
| `react-hooks/purity` | 1 | **Falso positivo**: `Date.now()` em handler assíncrono (`TimerPanel`) | Manter, sem supressão |
| outros | 3 | `preserve-manual-memoization`, navegação por `location.assign` em fluxo de ingresso | Manter |

## Alternativas rejeitadas

- Biblioteca global de estado para capacidades (cache entre contas é risco de isolamento).
- Extrair `ArenaView` (sem dor de mudança demonstrada; NO REFACTOR).
- Componente universal de leitor (o `SafeMarkdown` já é o núcleo comum).
- Atualizar dependências major (Tika 4, ESLint 10) junto com refatorações.
