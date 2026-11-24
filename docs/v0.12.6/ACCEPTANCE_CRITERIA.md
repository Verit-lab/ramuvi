# v0.12.6 — Critérios de aceite

Estado: `[ ]` pendente · `[x]` verificado com evidência (ver [RELEASE_CANDIDATE.md](RELEASE_CANDIDATE.md)) · `[~]` parcial/documentado.

## Navegação (I1/I4/I5)

- [ ] Uma única fonte (`arena-navigation.ts`) define grupos e entradas para desktop e mobile.
- [ ] Grupos: Conteúdo · Interações · Gamificação · Condução (+ Acompanhamento e Sessão/conta já existentes).
- [ ] Sorteio, Presença, Timer e Organizar turma em Condução; Boss, Ranking e Pontuação em Gamificação; Quiz, Enquete, Nuvem e Buzzer em Interações.
- [ ] Todas as telas anteriores continuam alcançáveis; nenhuma navegação paralela.
- [ ] Teclado: ordem de foco e `aria-current` corretos; menu mobile com foco preso e Escape.

## Quiz e Verificar aprendizagem (I2)

- [ ] Uma entrada "Quiz" com modalidades Competitivo (XP, questões da Atividade, projetável) e Formativo (Verificar aprendizagem, objetivo, evidência, sem XP).
- [ ] Seletor acessível (radiogroup, setas, foco visível) e estado ativo da outra modalidade sinalizado.
- [ ] Modalidade Formativo informa que não é exibida no projetor (A-02).
- [ ] Quiz: gabarito protegido até reveal; XP no lock; histórico e projetor inalterados.
- [ ] Verificação: evidência sem XP, confiança, repetição, Peer Instruction inalterados.
- [ ] Atalho "Evidências → Verificar aprendizagem" continua funcionando.

## Enquete e respostas abertas (I3)

- [ ] "Enquete" no professor (navegação e cabeçalho) e no projetor; API/eventos `POLL_*` inalterados.
- [ ] Nuvem descrita como respostas abertas; limites, moderação, anonimato e duplicatas inalterados.

## Ciclo compartilhado (I6)

- [ ] `lib/interaction-lifecycle.ts` é a única definição de fase para Quiz, Enquete, Nuvem e Verificação no professor e no projetor.
- [ ] Testes de unidade cobrem todos os estados.

## Preservação v0.12.5

- [ ] `projector-immersive.spec.ts` verde (barras por intenção, título único, QR, fullscreen, encerramento).
- [ ] Material ↔ interação ↔ retomada sem regressão nos E2E críticos.

## Gates técnicos

- [ ] `mvn -B -ntp verify` verde.
- [ ] `npm ci`, `typecheck`, `test`, `lint` (sem novos avisos), `format:check`, `build`, `npm audit --omit=dev --audit-level=high`.
- [ ] E2E Chromium (suíte do CI) sem novas falhas em relação à baseline; cenários WebKit do CI.
- [ ] Viewports 320–1920 sem overflow na navegação da Arena; zoom 200%; movimento reduzido.
- [ ] CI oficial da PR 4/4.
- [ ] Auditoria independente sem P0/P1 abertos no escopo.
- [ ] Rollback: revert do merge (sem schema).
