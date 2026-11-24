# v0.12.6 — Critérios de aceite

Estado: `[ ]` pendente · `[x]` verificado com evidência (ver [RELEASE_CANDIDATE.md](RELEASE_CANDIDATE.md)) · `[~]` parcial/documentado.

## Navegação (I1/I4/I5)

- [x] Uma única fonte (`arena-navigation.ts`) define grupos e entradas para desktop e mobile.
- [x] Grupos: Conteúdo · Interações · Gamificação · Condução (+ Acompanhamento e Sessão/conta já existentes).
- [x] Sorteio, Presença, Timer e Organizar turma em Condução; Boss, Ranking e Pontuação em Gamificação; Quiz, Enquete, Nuvem e Buzzer em Interações.
- [x] Todas as telas anteriores continuam alcançáveis; nenhuma navegação paralela.
- [x] Teclado: ordem de foco e `aria-current` corretos; menu mobile com foco preso e Escape.

## Quiz e Verificar aprendizagem (I2)

- [x] Uma entrada "Quiz" com modalidades Competitivo (XP, questões da Atividade, projetável) e Formativo (Verificar aprendizagem, objetivo, evidência, sem XP).
- [x] Seletor acessível (Tabs do Design System: setas, Home/End, foco visível) e rodada ativa na outra modalidade sinalizada.
- [x] Re-selecionar "Quiz" não troca a modalidade; abrir "Quiz" com apenas a verificação ativa leva ao Formativo.
- [x] Modalidade Formativo informa que não é exibida no projetor (A-02).
- [x] Quiz: gabarito protegido até reveal; XP no lock; histórico e projetor inalterados.
- [x] Verificação: evidência sem XP, confiança, repetição, Peer Instruction inalterados.
- [x] Atalho "Evidências → Verificar aprendizagem" continua funcionando.

## Enquete e respostas abertas (I3)

- [x] "Enquete" no professor (navegação e cabeçalho) e no projetor; API/eventos `POLL_*` inalterados.
- [x] Nuvem descrita como respostas abertas; limites, moderação, anonimato e duplicatas inalterados.

## Ciclo compartilhado (I6)

- [x] `lib/interaction-lifecycle.ts` é a única definição de fase para Quiz, Enquete, Nuvem e Boss no professor e no projetor, com saída idêntica à baseline (Verificação mantém rótulos próprios).
- [x] Testes de unidade cobrem todos os estados.

## Preservação v0.12.5

- [x] `projector-immersive.spec.ts` verde (barras por intenção, título único, QR, fullscreen, encerramento).
- [x] Material ↔ interação ↔ retomada sem regressão nos E2E críticos.

## Gates técnicos

- [x] `mvn -B -ntp verify` verde.
- [x] `npm ci`, `typecheck`, `test`, `lint` (sem novos avisos), `format:check`, `build`, `npm audit --omit=dev --audit-level=high`.
- [x] E2E Chromium (suíte do CI) sem novas falhas em relação à baseline; cenários WebKit do CI.
- [~] Viewports 320–1920 sem overflow na navegação da Arena (verificado por E2E); zoom 200% real e dispositivos físicos não executados; movimento reduzido coberto pelo projetor.
- [ ] CI oficial da PR 4/4.
- [x] Auditoria independente sem P0/P1 abertos no escopo.
- [x] Rollback: revert do merge (sem schema).
