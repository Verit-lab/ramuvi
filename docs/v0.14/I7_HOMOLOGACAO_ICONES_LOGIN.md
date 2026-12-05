# Homologação v0.14 — ícones de controle e acesso

05/12/2026. Base 6c301bb0. Refinamento autorizado após avaliação de Teach e Learn.

- Ramuvi Interface: 48 SVGs; oito novos símbolos canônicos (play, pause, stop, resume, home, eye, eye-off, live). Mesma grade e traço; paridade automatizada; marca institucional e Classroom preservados.
- Card da turma: ação de navegação única, marco curvo e forward preservados; estado de sessão independente, texto compacto, feedback de hover/pressed sem mudar semântica. Arena e hub reutilizam play/resume/stop; cronômetro utiliza play/pause/stop. Confirmação de encerramento existente preservada. Sem estado PAUSED para sessão e sem alteração de API ou dados.
- Login público Teach/Learn: marca linka landing, retorno explícito no rodapé, troca de ambiente, controles com alvo de 44px. Senha inicialmente mascarada; toggle acessível compartilhado entre login e reautenticação. Fluxos OIDC e autenticação permanecem.
- Evidências locais: lint, TypeScript e build aprovados; 758 unitários; 10 E2E selecionados em Chromium e WebKit móvel com API simulada (login, geometria dos cards, hub e CTA). Primeira rodada de login docente falhou por API local indisponível; teste anônimo passou ao simular HTTP 401, sem flexibilizar guarda de erros. Seletores de senha agora usam correspondência exata. Testes físicos, CI integral e deploy não verificados nesta fatia.
