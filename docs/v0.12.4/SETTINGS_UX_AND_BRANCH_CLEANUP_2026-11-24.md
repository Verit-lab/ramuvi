# Ramuvi — Gerenciar turma e organização de branches

Data: 24/11/2026. Base: `v0.12.4-rc.1`, `main` em `31576977ff4c4c692550f90893b3b4ba7961417f`.

## 1. Problema observado

A tela `Gerenciar turma` agrupava identificação, aparência, ingresso e estudo em uma coluna, e status/arquivamento/exclusão em uma segunda coluna. A referência do GitHub Settings prioriza **navegação lateral por assunto, um conteúdo principal legível e zona de risco ao final**, sem promover exclusão ao mesmo nível das opções usuais.

O redesenho usa a referência de **arquitetura da informação**, não replica as cores ou o branding do GitHub. Preserva a Ramuvi.

## 2. Entrega da interface

- Navegação sem novas rotas/API: **Identificação, Aparência, Primeiro acesso, Jornadas dos alunos**, grupo **Administração** com **Status, Arquivamento, Zona de risco**.
- Desktop: menu à esquerda, conteúdo em uma só coluna com separadores. Mobile: navegação horizontal acessível, sem rolagem horizontal da página.
- Destaque de seção atual por `IntersectionObserver`; navegação por botão/teclado com `scrollIntoView`, `aria-current=location`, estado de foco e preferência de movimento reduzido. Chamada externa para excluir uma turma mantém o foco na zona de risco e a confirmação exigida.
- Primeiro acesso continua restrito a `Gerenciar turma`/Alunos: geração, QR, link, aprovação/revogação e pedidos. Se o recurso estiver desativado, a seção mostra um estado informativo, nunca um item de navegação que leva ao vazio.
- Código administrativo esclarecido como **não equivalente ao ingresso**. Nome, código, cores, ícone, publicação de Jornadas, regras de arquivamento, exclusão e conferência do nome são preservados.
- Exclusão permanente permanece separada, com confirmação exata, contagem de vínculos/atividades/sessões/eventos e bloqueio enquanto existe aula ativa. O botão de perigo não ocupa toda a largura no desktop.
- CSS consolidado perto do bloco de gerência de turma no arquivo de estilos existente, sem injeções de CSS no runtime. Nenhuma migration, alteração de tabela ou contrato de API.

## 3. Evidências locais

- `npm run typecheck`: passou.
- `npm test`: **513/513** testes unitários aprovados sobre o código final.
- `npm run build`: compilação de produção aprovada.
- `npm run lint`: zero erros; ~100 warnings legados.
- `npm run format:check`: aprovado.
- Playwright com backend Spring real e PostgreSQL 17 **isolado**, `classroom-settings-navigation.spec.ts`: **6/6** (3 Chromium + 3 WebKit-mobile), reexecutados após o ajuste final da seção vazia/estilos. Validou 320/390/430/768/1024/1440/1920 px; menu lateral/horizontal; ausência de overflow; estado de ingresso OFF; código administrativo; persistência de edição; exclusão exige nome exato e cancelamento não remove turma. Nenhum teste foi executado contra produção.
- A segunda execução gerou capturas locais de desktop/mobile para revisão visual. Não registram usuários reais.

## 4. Limpeza segura de Git, já executada

Critérios: excluir somente branch **ancestral de `origin/main`**, sem PR aberta usando-a como head ou base, e worktree sem alterações locais nem arquivos privados de ambiente. Branches com código não integrado permaneceram intactas.

- **25 worktrees locais removidas**, sem falhas.
- **13 branches remotas removidas**, sem falhas. Entre elas: features já incorporadas à v0.12.4, branch de integração da RC e históricos obsoletos da v0.12.1.
- PRs [#149](https://github.com/Verit-lab/ramuvi/pull/149) e [#153](https://github.com/Verit-lab/ramuvi/pull/153) encerradas com comentário, pois head e base já estavam no histórico de `main`.
- GitHub `delete_branch_on_merge=true` habilitado para reduzir recorrência de branches obsoletas. Default `main` e opções de merge existentes preservadas.
- Repositório principal local `/home/wesscosta/Develop/arena-dev` atualizado por fast-forward para a `main` da RC1, sem sobrescrever `.env`.

### Worktrees preservadas deliberadamente

1. `arena-dev`: repositório principal, `main`.
2. `arena-dev-vps-staging`: checkout destacado histórico, não apagado por falta de vínculo automático à `main`.
3. `ramuvi-adr-v0122`: PR [#155](https://github.com/Verit-lab/ramuvi/pull/155), ainda não integrada.
4. `ramuvi-recovery`: PR [#151](https://github.com/Verit-lab/ramuvi/pull/151), ainda não integrada.
5. `ramuvi-v0124-live-join-security`: contém modificações locais e não foi tocada.
6. `ramuvi-classroom-settings-ux`: worktree desta revisão.

### Branches remotas preservadas

Seis Dependabot com PRs abertas (#129, #130, #131, #132, #157, #158), `docs/adr-0076-v0122-classroom-session-library` (#155) e `fix/recovery-encrypted-backup-gates` (#151), além de `main`.

**Não integrar #151 ou Dependabot sem validação própria**: backup/recovery e dependências são frentes sensíveis e não fazem parte da alteração visual.

## 5. Publicação

A alteração é exclusivamente frontend, sem nova migration e sem mudanças de autorização. Usar PR, CI no SHA da branch e, após revisão, build de release versionada, backup, smoke HTTPS/401 e possibilidade de rollback. Não interpretar este relatório como autorização para promover automaticamente a release candidate a estável.
