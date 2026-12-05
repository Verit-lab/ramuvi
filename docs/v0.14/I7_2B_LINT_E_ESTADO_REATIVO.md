# I7.2b — Lint e estado reativo

Base fe6dcea. Continuidade autorizada pelo responsável. Refatoração local, com Claude Code nos domínios Learn/Jornadas/avaliações e revisão complementar dos demais componentes. Sem alteração de backend, esquema, flags, regras ESLint, dependências ou deploy.

## Implementação

- Elimina os 73 avisos restantes (baseline original 98). ESLint global sem erros/avisos. O script npm run lint passa a exigir --max-warnings=0; o gate técnico local já o invoca. Sem novas supressões ou exclusões.
- Learn: catálogo e conta revalidam identidade, ignoram leituras ultrapassadas, mantêm confirmação explícita de ingresso; captura do fragmento na checagem assíncrona da sessão, não no render. Jornada inicia com preferência Lista/Trilha e capítulos concluídos recolhidos; resgate via URL mantém guarda de execução ativa e limpeza antes do POST.
- Avaliações: componentes vinculados à atividade e entrega; estados iniciais de carregamento, descarte de leituras desmontadas, notas e rubricas separadas. Não constitui garantia integral de concorrência de comandos; abertura de revisão pode repetir no StrictMode de desenvolvimento, comportamento preexistente. Provedor real de IA não exercitado.
- Arena/gestão: timer e alertas por identidade, seleção de questão derivada, quiz mantém formulário se preparação falhar; sessões, sorteio, convites, biblioteca e painéis pedagógicos protegem contextos e retornos de leitura. Não foi ampliado o escopo funcional da Arena.
- Projetor/participante: inicialização cliente/SSR separada, validação da sessão nos frames, material do projetor condicionado à autorização e publicação atuais; participante exige AUTH_OK e snapshot antes de indicar online, limpa estados privados ao trocar acesso. Ainda necessária regressão integral de troca de identidade e reconexão real.
- Ajustes de testes estáticos ao contrato reativo e de E2E ao editor dedicado de Jornada e role alert de indisponibilidade. Preservadas verificações de bloqueio de fallback, persistência, publicação, liberação, texto e responsividade.

## Evidências

- Baseline de lint: 98 -> 73 -> 25 -> 0. Medição global final e npm run lint com limite zero concluídos com código 0.
- Frontend: 750/750 unitários, TypeScript, build de produção e format:check (escopo configurado) aprovados. Contrato V92 aprovado, aceite operacional NO-GO. Reexecução unitária/typecheck/lint/build após ajuste final de captura do convite também aprovada.
- E2E intermediário: 36/36 Chromium/WebKit (Arena, timer, roleta, biblioteca, gestão, convites, curadoria e equipes); precede parte das alterações desta etapa.
- E2E ampliado: 118 aprovados, 4 falhas, 8 ignorados, de 130 instâncias. Falhas em ambos navegadores: teste de edição publicada esperava catálogo simultâneo ao editor dedicado; teste de indisponibilidade esperava status em vez de alert. Testes atualizados, não homologados após correção: execução complementar bloqueada pelo controle de segurança da ferramenta antes de iniciar. Não contabilizar como aprovados os quatro casos.
- Último ajuste de captura de convite posterior à rodada ampliada: unitários/lint/typecheck/build aprovados, revalidação de navegador pendente. Não somar rodadas como suíte única nem afirmar aprovação no SHA final.
- Logs locais: /tmp/ramuvi-i72b-unit-final2.log, /tmp/ramuvi-i72b-build-final2.log, /tmp/ramuvi-i72b-lint-final.json, /tmp/ramuvi-i72b-strict-lint.log, /tmp/ramuvi-i72b-e2e1.log, /tmp/ramuvi-i72b-e2e-final.log. Evidências em ambiente sintético, sem alteração de produção.

## Próximos gates

I7.2b: objetivo de lint atingido; homologação de navegador complementar pendente, particularmente edição publicada, indisponibilidade e captura de convite. Revisar avaliação real e concorrência de comandos. I7.2c continua aberto (autorização contextual, política de credenciais pós-rollback, recuperação cifrada/offsite, acessibilidade/carga). I7.3 deve executar o gate técnico integral em árvore limpa e regressão de navegador. Não liberar candidata, CI remota, merge, tag ou VPS antes do aceite.
