# Ramuvi v0.14 | I0 com flags de produção e risco de personificação no /join

**Data:** 01/12/2026. **Código:** `dce5e5c` (runtime igual ao da v0.13.7-rc.4). Banco novo (Flyway V86), OIDC simulado, dados fictícios. Capturas (prefixo `PROD-`) mantidas fora do repositório, na pasta do projeto.

## 1. Configuração usada (equivalente à produção)

Estas são as flags informadas pelo responsável do produto a partir da consulta à VPS. Elas não foram lidas diretamente da VPS nesta sessão. Decisão de 01/12/2026: **manter assim em produção até avaliar dependências, riscos e critérios de ativação.**

| Habilitadas (9) | Desabilitadas (9) |
|---|---|
| `APP_STUDENT_OIDC_ENABLED` | `APP_STUDENT_IDENTITY_INVITATION_ISSUANCE_ENABLED` |
| `APP_STUDENT_IDENTITY_CLASSROOM_JOIN_LINKS_ENABLED` | `APP_JOIN_LINK_RECOVERY_ENABLED` |
| `APP_STUDENT_IDENTITY_ENROLLMENT_CLAIM_ENABLED` | `APP_STUDENT_IDENTITY_AUTO_EMAIL_LINK_ENABLED` |
| `APP_STUDENT_IDENTITY_STUDY_SESSION_ENABLED` | `APP_STUDENT_IDENTITY_OFFLINE_DOWNLOAD_ENABLED` |
| `APP_LIVE_MEMBER_JOIN_ENABLED` | `APP_CLASSROOM_HUB_ENABLED` |
| `APP_STUDY_LEGACY_DEVICE_CLAIMS_STUDY_ENABLED` | `APP_LIBRARY_PERSONAL_ENABLED` |
| `APP_LEARNING_CORE_QUIZ_SHADOW_ENABLED` | `APP_LIBRARY_SHARING_ENABLED` |
| `APP_LEARNING_CORE_POLL_SHADOW_ENABLED` | `APP_INTERACTIVE_ENABLED` |
| `APP_LEARNING_CORE_WORD_CLOUD_SHADOW_ENABLED` | `APP_STUDY_LIVE_DEVICE_CLAIM_STUDY_ENABLED` |

## 2. O que muda em relação à primeira rodada (flags todas ligadas)

| ID | Com flags de produção | Mudança |
|---|---|---|
| P1 | **Todos** os três alunos de teste foram para a fila. Carla tem e-mail igual ao do cadastro e entrou como `EMAIL_REVIEW` (o vínculo automático está desligado). Daniel e Ana entraram como `POSSIBLE_DUPLICATE`. A aba Alunos mostra a fila com "Vincular ao cadastro" e "Aprovar como novo". O aluno vê a aprovação sozinho (Carla em 16 s). A Home não menciona pedidos. | Pior: em produção, nenhum aluno entra direto numa turma que tenha cadastros sem e-mail |
| P4 | A Home tem outro layout com o hub desligado: "AULA AO VIVO · Nenhuma sessão em andamento · Iniciar Arena · Criar uma nova sessão agora". Não há convite nem pedidos na Home. | Igual no conteúdo; layout diferente do visto com hub ligado |
| P5 | O link é mostrado uma única vez. Ao recarregar: "Este link não pode ser exibido novamente. Para compartilhar outra vez, gere um novo link." `reveal` responde 409 `NOT_RECOVERABLE`. Sem código curto. | **Persiste em produção.** "Recuperar link" só existe com a flag de recuperação |
| P7 | "Iniciar Arena", "Abrir nova sessão", "Título da sessão", "Encerrar sessão". A tela de abertura fala em "Registre XP" e "Boss Battle... competição". | **Pior em produção**: a linguagem de aula some e o texto incentiva competição, contra o posicionamento |
| P8 | Iniciar passa por uma tela intermediária ("Abrir nova sessão", presença pré-marcada) e abre no Sorteio. Encerrar usa `window.confirm`. | Persiste; um passo a mais que com hub ligado |
| Entrada de aluno com conta | Carla entra na aula pelo Learn ("Entrar na aula") sem digitar o código. | Igual |

**Classificação revisada para produção:** os resolvidos seguem P2, P6 e P10. P5 passa de parcial para **persistente**, porque a recuperação está desligada. P1, P3 e P4 seguem parciais, e P7, P8 e P9 seguem persistentes. Resultado: 3 resolvidos, 3 parciais, 4 persistentes. A tabela do I0 com flags ligadas continua válida para aquela configuração.

## 3. Risco de personificação no /join

### Comportamento verificado

| Tentativa no `/join` com o código projetado | Resultado |
|---|---|
| Nome de aluno com conta vinculada ("Carla Mendes") | Recusado, mesma mensagem de "não encontrado" (sem enumerar) |
| E-mail de aluno com conta vinculada | Recusado |
| Nome parcial ("Bruno") | Recusado |
| Nome completo de aluno **sem conta** ("Ana Ribeiro") | **Entra como a Ana**, com presença marcada |
| Mesmo nome, com "Lembrar neste dispositivo" | **Recebe um token de dispositivo válido por 180 dias** |
| A Ana real vincula a conta (pedido aprovado); na aula seguinte, o impostor tenta pelo nome | Recusado |
| Na mesma aula seguinte, o impostor usa o **token lembrado** | **Entra como a Ana** (HTTP 200), mesmo com a conta dela já vinculada |

Também verificado no código (`SessionJoinService`):
- o primeiro dispositivo que entra trava o participante ("Este aluno já possui um dispositivo conectado"). Se o impostor chega antes, o aluno real fica bloqueado até o professor liberar o dispositivo;
- há limite de 10 falhas por minuto por IP e código, o que não impede quem sabe o nome.

### Avaliação

| Aspecto | Avaliação |
|---|---|
| Quem pode explorar | Qualquer pessoa com o código da aula (está no projetor) que saiba o nome completo de um colega sem conta |
| Impacto | Respostas, presença e XP atribuídos à pessoa errada; o aluno real é bloqueado na aula. Com o dispositivo lembrado, o efeito dura até 180 dias e **sobrevive ao vínculo da conta**, contrariando a ADR-0076 D5. O token de aula não dá acesso a estudo (`LIVE_DEVICE_CLAIM_STUDY` desligado). |
| Probabilidade | Média em sala (colegas se conhecem pelo nome); baixa fora dela |
| Severidade proposta | **P1 (segurança e integridade)** para o token lembrado que sobrevive ao vínculo. **P2** para a entrada por nome de quem não tem conta, que é limitação do modelo de identidade declarada |

### Mitigações propostas (decisão do responsável; nada foi implementado)

1. **Ao vincular uma conta a um cadastro, revogar os tokens de dispositivo de aula desse cadastro**, e recusar `joinRememberedDevice` para aluno com conta ativa (mesma regra já aplicada à entrada por nome). Correção pequena, só no backend, com teste de regressão. **Recomendada já, fora da v0.14.**
2. Mostrar ao professor, na lista de presença, como cada aluno entrou (conta, dispositivo lembrado ou nome digitado), com ação para liberar o dispositivo.
3. Opção por turma: "Exigir conta para entrar nas aulas", que desliga a entrada por nome. Faz sentido quando a turma inteira já tiver conta.
4. Reduzir a validade do token de aula de 180 dias para o semestre letivo ou menos.

## 4. Decisão sobre duplicidade (01/12/2026)

Registrada para a thread de implementação. Esta thread não implementa:

- Aluno já vinculado à turma: acesso direto.
- Possível correspondência de nome ou identidade ambígua: análise do professor.
- Nenhuma correspondência: respeitar a configuração de aprovação do convite.
- Aprovação obrigatória ligada: todo ingresso novo vai para análise.
- Nunca vincular ou mesclar cadastros automaticamente só porque os nomes coincidem.
- Preservar a integridade dos registros acadêmicos, as restrições de acesso e os contratos de identidade; criar testes de regressão.

Ponto para a implementação: hoje a regra dispara quando **existe qualquer cadastro sem e-mail** na turma (`entry.email() == null` em `hasPossibleDuplicate`). A decisão pede que dispare apenas com **correspondência de nome ou identidade ambígua**.
