# v0.14.x — Acesso institucional Microsoft e refinamento da landing

06/12/2026. Escopo aprovado pelo responsável: habilitação do login discente Microsoft e refinamento visual leve da landing. Branch isolada `feat/v0141-institutional-entry-refinement`, base `7295d0fa` (aplicação homologada `f182d2b0`). Não reabrir o escopo da v0.14.0, alterar identidade C4.3 ou antecipar arquitetura multi-tenant. Header mobile reservado à sugestão do responsável. Sem mudança da versão formal, migrations, dependências, produção ou CI remota.

## OIDC: reaproveitamento, não reconstrução

ADR-0069 e `docs/v0.12/STUDENT_OIDC_I1.md` documentam a implementação existente. A configuração atual exige tenant UUID específico, Authorization Code, PKCE, state, nonce e cookie seguro em HTTPS; identidade `issuer + sub`, ROLE_STUDENT e matrícula autorizada separadamente. Não usar e-mail ou domínio como autorização. O login de aluno e as credenciais Teams/Graph delegadas continuam separados. A opção Microsoft já é renderizada conforme `/api/student-account/providers`; ingresso por código permanece.

Alteração focal em SecurityConfig: adicionar `prompt=select_account` somente à autorização Microsoft, preservando PKCE e fluxo Google. Favorece seleção explícita de conta em computadores compartilhados, mas não encerra a sessão Microsoft nem exige nova senha. Requer piloto físico, logout Ramuvi, troca de conta e orientação para usar perfis de navegador separados/sessão privativa no laboratório. Não associar automaticamente contas a matrículas, nem promover docente por claims externos.

## Ativação em homologação: dependência externa

Estado observado antes desta alteração: APP_STUDENT_OIDC_ENABLED=false, study-session/enrollment-claim/classroom-join-links true no backend de homologação. Nenhum segredo consultado ou alterado. Não ligar a flag com valores fictícios: startup fail-closed.

TI do Senac/administrador autorizado: registrar app Web Ramuvi Learn (single-tenant), restringir ao grupo piloto autorizado quando suportado pela política do diretório (inclusive consentimento e atribuição), informar Tenant ID e Client ID e provisionar segredo diretamente em armazenamento seguro do servidor, com expiração/rotação. Não enviar segredo por chat, e-mail, Git, log, screenshot ou frontend. URI de retorno exata:

`https://ramuvi.verit.com.br/api/student-oidc/callback/microsoft`

Somente escopos OIDC `openid profile email`. Não solicitar acesso a caixas postais, arquivos, Teams, turmas Graph nem permissões de aplicação para este login. Revisar permissões padrão do registro e consentimento com TI. O app single-tenant também pode aceitar convidados no diretório; atribuição ao piloto e autorização interna continuam necessárias. Avaliar tratamento de dados e termos com a instituição antes de contas reais. Manter o mesmo app registration ao mudar domínio, para preservar o identificador sub; cadastrar novo callback exato e testar migração, sem vínculo por e-mail.

Variáveis previstas no Compose (exemplo sem credenciais reais; não ativar até autorização):

```dotenv
APP_STUDENT_OIDC_ENABLED=true
APP_STUDENT_OIDC_PUBLIC_BASE_URL=https://ramuvi.verit.com.br
APP_SESSION_COOKIE_SECURE=true
APP_STUDENT_OIDC_MICROSOFT_TENANT_ID=<TENANT_UUID>
APP_STUDENT_OIDC_MICROSOFT_CLIENT_ID=<CLIENT_ID>
APP_STUDENT_OIDC_MICROSOFT_CLIENT_SECRET=<SECRET_INJETADO_COM_SEGURANCA>
```

Preservar quaisquer configurações Google já autorizadas. Configurar exclusivamente homologação; validar callback, proxy, cookie Secure/HttpOnly/SameSite=Lax, estado de sessão e ausência de segredo no frontend. Se houver erro, restaurar configuração/imagens anteriores e validar ingresso por código. Desligar OIDC pode bloquear alunos autenticados; preservar dados e planejar comunicação/retomada. Não usar desligamento como revogação automática de todas as sessões.

Aceite real: 2 contas institucionais de teste autorizadas, uma não atribuída ou tenant externo negado conforme política; duas turmas, ingresso aprovado e negado, logout/troca de conta, retorno do progresso após login, tentativa de acesso docente negada; desktop compartilhado, iOS e Android; callback HTTPS legítimo. Registro e piloto são pendentes. Testes sintéticos não validam MFA, consentimento, Conditional Access ou comportamento do tenant real. Referências oficiais:
- https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app
- https://learn.microsoft.com/pt-br/entra/identity-platform/v2-protocols-oidc
- https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference

## Landing: refinamento limitado

CSS local da página pública: gradiente sutil de continuidade com tokens C4.3; formulário de código sem caixa adicional; aproximação visual Teach/Learn com cantos de transição e conector; remoção de bordas redundantes em fluxo e FAQ; ritmo de espaçamento ajustado. Conteúdo, semântica, CTAs, header, logos, ordem, formulário GET e ausência de JS adicional preservados. Sem comparação interativa, parallax, novo layout ou rebranding. Header mobile será tratado separadamente após a sugestão do responsável.

## Evidências locais

Backend: 8 unitários OIDC e 5 IT HTTP/PostgreSQL aprovados, incluindo novo `StudentMicrosoftOidcRoutesIT` (redirect tenant específico, PKCE, nonce, state, prompt e ausência de segredo). Não chama Microsoft real. Frontend: teste de provedor Microsoft exclusivo e fallback por código; lint, TypeScript e build aprovados. Logs `/tmp/ramuvi-v0141-{oidc-test,lint,typecheck,build,browser}.log`. Resultados Playwright serão registrados após término. Gate completo da v0.14.0 permanece separado.

Resultado Playwright: 24/24 aprovados (12 Chromium + 12 WebKit mobile, 39,5s), sem retries, servidor local e APIs mockadas nos fluxos de conta. Landing sem overflow nos oito breakpoints 320–1920px em ambos os temas, contraste axe WCAG 2.2 AA sem achados graves/críticos com FAQ aberta, navegação por teclado, header atual preservado, formulário por código e provedor Microsoft exclusivo. Testes direcionados, não equivalem à regressão integral ou inspeção estética humana. Servidor de QA encerrado. Próximos passos: sugestão do header mobile e aprovação visual; registro Entra autorizado, ativação em homologação e piloto. Não houve deploy ou push.

## Continuidade de identidade e header (segunda fatia)

ADR-0105 registra a nova direção: provedores opcionais, conta Ramuvi independente e integrações acadêmicas separadas. V68 já permite N identidades por conta. Operação interna `linkVerifiedOidcIdentity`, inicialmente limitada a conta com aluno ativo, recusa identidade vinculada a outra conta ou revogada, preserva matrícula e histórico, não expõe rota pública. Testes com revogação local da credencial Microsoft, identidade pessoal e vínculos externos sintéticos Teams/Classroom. OIDC de vinculação com dupla prova, recuperação supervisionada e homologação real pendentes. Não usar a credencial discente como autorização de Graph/Classroom. Nenhuma importação adicional executada; Classroom discovery existente, paridade de importação de entregas não confirmada. Sem migrations ou dependências.

Header público sem linha divisória, fundo compartilhado, marca completa e margens do hero, menu de dois traços (disclosure nativo com pequeno componente cliente, Escape/seleção, área de toque >=44px), sem alterações da navegação logada. Perfil mostra provedor ativo e orientação de continuidade. O refinamento usa a referência fornecida pelo responsável, não redesenha o hero; header deixa de ser fixo. Figma não alterado, validação estética/física pendente.

Validação dirigida: 7 unitários (OIDC e regressões de importação Microsoft/descoberta Google), 12 IT PostgreSQL (11 foundation, 1 contrato Microsoft), 20/20 Playwright (10 Chromium, 10 WebKit mobile), lint, TypeScript, build. Testes em base sintética, conta mockada no navegador; revogação externa real não comprovada. Logs `/tmp/ramuvi-v0141-identity-final.log`, `/tmp/ramuvi-v0141-mobile-{lint,type,build,browser}.log`. Não é gate integral. Servidor local encerrado. Sem push, deploy, ativação real de OIDC ou alteração de flags.
