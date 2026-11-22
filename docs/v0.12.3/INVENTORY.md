# Inventário reproduzível — v0.12.3

Referência histórica para co-change: `87faaa516d5677fa151b103ab148313cc19040ca`. LOC da worktree atual; LOC não constitui defeito de arquitetura.

- React/TSX: **122** arquivos
- Java (produção): **509** arquivos
- CSS: **70** arquivos

## Maiores superfícies TSX/CSS
- `frontend/styles/arena-polish.css`: 4458 linhas
- `frontend/app/globals.css`: 2911 linhas
- `frontend/components/teacher/ArenaView.tsx`: 1717 linhas
- `frontend/components/MicrosoftIntegrationConsole.tsx`: 1373 linhas
- `frontend/components/SessionAccessCard.module.css`: 1250 linhas
- `frontend/components/LibraryWorkspace.module.css`: 1130 linhas
- `frontend/components/ProjectorView.module.css`: 1096 linhas
- `frontend/components/StudentJoinFlow.tsx`: 948 linhas

## Maiores superfícies Java
- `backend/src/main/java/br/com/arenadev/dynamic/MechanicsService.java`: 1072 linhas
- `backend/src/main/java/br/com/arenadev/stage/LiveStageService.java`: 683 linhas
- `backend/src/main/java/br/com/arenadev/journey/JourneyService.java`: 670 linhas
- `backend/src/main/java/br/com/arenadev/identity/account/ClassroomJoinLinkService.java`: 656 linhas
- `backend/src/main/java/br/com/arenadev/quiz/QuizService.java`: 598 linhas
- `backend/src/main/java/br/com/arenadev/interaction/LearningCheckService.java`: 598 linhas
- `backend/src/main/java/br/com/arenadev/integration/provider/microsoft/HttpMicrosoftGraphEducationClient.java`: 543 linhas
- `backend/src/main/java/br/com/arenadev/wordcloud/WordCloudService.java`: 540 linhas

## Histórico de alteração (100 commits, recorte Learn)
- `frontend/lib/study-api.ts`: 10 alterações registradas
- `frontend/app/learn/page.tsx`: 8 alterações registradas
- `frontend/app/learn/live/page.tsx`: 4 alterações registradas
- `frontend/components/study/MemberLiveClasses.tsx`: 1 alteração registrada

## Gate de interpretação
Candidatos exigem teste de comportamento, revisão de dependências e risco antes de refatorar.
