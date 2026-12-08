# I08 — Landing Page Polish e iconografia Teach

07/12/2026. Baseline de aplicação em homologação: 215a5718. Escopo exclusivamente frontend e documentação, sem mudança de autenticação, dados, integrações, feature flags ou release formal.

## Decisões de design
- Menu oficial de dois traços assimétricos (18:12, alinhamento à direita), fechamento com close E Marco Segmentado. Disclosure nativo, Escape e retorno de foco preservados; transições respeitam reduced-motion.
- Access-caret é triângulo pequeno e preenchido no card, não o play operacional. Preservar CTA único, canto curvo, nome acessível e metadados. Abrir Arena navega, portanto usa entry; iniciar sessão usa play; retomar usa resume. Não mudar destinos ou iniciar sessões automaticamente.
- Landing: CTAs Sou aluno/Sou professor mantêm os destinos e a ordem anterior, conector Teach–Learn mais discreto, trilha ilustrativa vertical compacta, estados com texto e símbolos, legenda breve. Etapas sem destaque dourado ambíguo e conexão vertical mobile; FAQ disclosure nativo com símbolos oficiais. Tokens, textos factuais e links legais preservados.
- Família oficial passa de 48 para 50 símbolos (SVGs e catálogo TypeScript pareados). Sem dependências.

## Validação
- Lint, TypeScript, 773 testes unitários de frontend e build: aprovados. Logs /tmp/ramuvi-i08-{lint,type,test,build}.log.
- Playwright dirigido: 10/10 (5 Chromium + 5 WebKit mobile, 16,2 s). Landing anônima, destinos, teclado, menu, FAQ, geometria sem overflow em 320/375/390/430/768/1024/1440/1920 px, claro/escuro, cards e navegação Arena. Teach com APIs simuladas; não equivale a teste operacional real. Log /tmp/ramuvi-i08-e2e.log.
- Não realizada comparação visual física em iPhone, auditoria integral de contraste, métricas de campo ou gate global novo. A publicação exige candidata pareada e procedimento de homologação já estabelecido. Não alterar a homologação anterior sem autorização de publicação desta revisão; produção e OIDC preservados.
