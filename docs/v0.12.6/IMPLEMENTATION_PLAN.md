# v0.12.6 — Plano de implementação

Princípio: **consolidar antes de expandir**. Todas as fatias abaixo são de apresentação/aplicação no frontend, reversíveis por revert do merge da fatia. **Sem migração, sem novo endpoint, sem mudança de contrato realtime, pontuação ou autorização.**

## Branches

```text
integration/v0126-arena-consolidation      ← base origin/main a4fd022; recebe as fatias com merge --no-ff
├── feat/v0126-arena-navigation            I1 + I4 + I5 (grupos e posicionamento na fonte canônica)
├── feat/v0126-quiz-consolidation          I2 (entrada única Quiz, modalidades)
├── feat/v0126-poll-responses              I3 (Enquete; Nuvem como respostas abertas)
├── refactor/v0126-interaction-flow        I6 (regra de fase compartilhada)
└── test/v0126-regression                  I7 (ajuste de specs + evidências)
```

Ajuste de planejamento: `refactor/v0126-arena-tools` e `refactor/v0126-score-ranking` **não foram criadas** — a auditoria não encontrou refatoração justificada em Sorteio/Buzzer/Boss nem em Ranking/Pontuação além do reposicionamento na navegação, feito em `feat/v0126-arena-navigation` (AUDIT §3–4).

## Fatias e registros de refatoração

### I1/I4/I5 — Navegação por função pedagógica

1. **Problema:** agrupamento técnico (Dinâmicas × Ferramentas) mistura condução, interação e gamificação (A-04).
2. **Evidência:** `arena-navigation.ts`.
3. **Responsabilidades:** definição canônica de entradas (dados) × renderização (`ArenaSidebar`).
4. **Alternativas:** (a) manter; (b) quatro menus expansíveis; (c) grupos rotulados na lista existente.
5. **Mínima:** (c) — `ARENA_NAV_GROUPS` na fonte canônica; `ArenaSidebar` itera grupos; uma entrada pode cobrir várias telas (`covers`).
6. **Caracterização:** teste de unidade da estrutura de grupos; E2E de navegação existentes.
7. **Impacto:** ordem/rótulos de grupos; mesmos destinos.
8. **Reversão:** revert do merge da fatia.

### I2 — Quiz e Verificar aprendizagem

1. **Problema:** duas entradas para "fazer uma pergunta", sem explicar a diferença (A-01).
2. **Evidência:** ver AUDIT A-01; D12-DYN-01; Notion Conduzir ("D01 só na interface").
3. **Responsabilidades:** escolha de modalidade (UI) × domínios `quiz` e `interaction` (inalterados).
4. **Alternativas:** (a) manter; (b) migrar Quiz para `InteractionRun` (bloqueado: sem shadow/equivalência); (c) entrada única com seletor de modalidade sobre os painéis existentes.
5. **Mínima:** (c) — `QuizModeSwitch` acima de cada painel, reutilizando o `Tabs` do Design System (tablist com setas/Home/End); indica rodada ativa na outra modalidade; aviso de que a modalidade Formativo não é projetada (A-02). Revisão independente: a entrada "Quiz" preserva a modalidade atual ao ser re-selecionada e abre no Formativo quando só a verificação está ativa (`quizEntryMode`).
6. **Caracterização:** E2E críticos de Quiz e Verificação passam pela nova entrada.
7. **Impacto:** professor chega à Verificação por "Quiz → Formativo"; atalho de "Evidências" continua abrindo direto.
8. **Reversão:** revert; nenhum dado afetado.

### I3 — Enquete e respostas abertas

1. **Problema:** nome "Votação" (A-05); Nuvem sem enquadramento como respostas abertas.
2. **Mínima:** rótulos e descrições no professor e no projetor. API, eventos, histórico (`SessionEvent.summary` gravado) **inalterados** — o histórico antigo continua dizendo "Votação" porque é dado persistido.
3. **Reversão:** revert.

### I6 — Regra de fase compartilhada

1. **Problema:** tabela status→fase duplicada professor/projetor (A-03).
2. **Alternativas:** (a) manter; (b) componente universal de ciclo (rejeitado: `DynamicHeader` já cobre o visual; props em cascata); (c) módulo puro `lib/interaction-lifecycle.ts`.
3. **Mínima:** (c) — funções por domínio (`quizPhase`, `pollPhase`, `wordCloudPhase`, `bossPhase`) retornando a fase conceitual; consumidas por painéis, `ArenaView` e projetor. **Saída idêntica** à baseline. A Verificação mantém seus rótulos granulares e o Buzzer mantém a redação própria do projetor (não são o mesmo conhecimento).
4. **Caracterização:** testes de unidade cobrindo todos os estados de cada domínio, escritos antes da troca.
5. **Reversão:** revert.

### I7 — Homologação

Stack Compose isolado (`ramuvi-v0126`, portas 3126/8126/55126), suíte Chromium do CI + cenários WebKit, comparação com a baseline; backend `mvn -B -ntp verify`; frontend gates completos; auditoria independente em contexto separado.

## Fora de escopo confirmado

Projetor para a Verificação (A-02), migração Quiz→`InteractionRun`, renomear Timer, refatorar `ArenaView`, elevar metadados de versão (ver AUDIT §6).
