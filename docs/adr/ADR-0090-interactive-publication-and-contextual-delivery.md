# ADR-0090 — Publicação, entrega contextual e recuperação de Jornadas interativas

- **Status:** Proposto; escopo de planejamento revisado autorizado pelo responsável. Implementação e aceite de ativação pendentes.
- **Data:** 2026-11-26
- **Escopo:** arquitetura · autorização · persistência · operação (L3)
- **Baseline:** bed2f36 / V78.

## Contexto

V78 bloqueia a publicação de etapas vinculadas por trigger; I6a entrega revisões no detalhe da etapa, mas ainda não foi homologado com Jornadas publicadas. JourneyStudyService entrega lista vazia quando APP_INTERACTIVE_ENABLED está OFF. Binários antigos ignoram slots. A leitura por conta verificada pode participar de uma transação externa com isolamento diferente do solicitado. Os contratos de exportação, projeção e offline ainda não são equivalentes.

## Decisão proposta

1. Reusar autenticação e autorização de estudo existentes: identidade resolvida no servidor, Jornada publicada, vínculo autorizado, etapa pertencente à Jornada, disponibilidade pedagógica e revisão exata. Contas OIDC seguem matrícula autorizada; device claims válidos seguem a política legada, sem bootstrap por código, fallback implícito ou consulta global de recursos. Compartilhamento e projeção têm autorizações próprias.
2. Separar capacidades de autoria, publicação e entrega por política central, sem multiplicar flags. Modos semânticos propostos: DISABLED, AUTHORING, ENABLED, DELIVERY_ONLY e DELIVERY_SUSPENDED; mapear a configuração mínima necessária e definir transições. Default seguro; flag de autoria OFF não interrompe automaticamente entrega de publicados. Modo de suspensão retorna indisponibilidade explícita, bloqueia start/complete da etapa afetada e preserva progresso e conteúdo convencional. Não prometer retirar dados já entregues.
3. Evoluir a proteção de publicação por migration aditiva V79, sem alterar V77/V78. Validar slots e revisão/hash/contrato, elegibilidade, limites e concorrência na mesma transação sob lock da Jornada. Proposta de marcador de versão de publicação gravado pelo serviço e verificado pelo trigger; validar contra binário antigo. Marcador não substitui autorização. Proteger alterações e remoções de vínculos publicados; não permitir bypass por caminhos alternativos.
4. Preservar DTO aditivo de detalhe e renderer declarativo, com no-store/private, isolamento transacional efetivo na fronteira de leitura, nenhuma carga de simuladores no índice de Jornada. Medir tamanho serializado e estabelecer limite compatível com 8 posições de 64 KiB; não criar protocolo genérico de eventos. Sem nota, XP, presença ou conclusão pela interação.
5. Até os contratos específicos existirem, recusar operações incompatíveis antes de gravação: exportação com perda de vínculos, reconstrução não compatível, compartilhamento fora de contexto, projeção e download interativo. A restrição é por operação e será retirada nos incrementos correspondentes.
6. Recuperação: antes da primeira publicação incompatível, ensaiar upgrade representativo, restore pareado e binário de recuperação que conheça o contrato, ou manutenção que bloqueie todos os acessos antigos. Depois da primeira publicação, impedir deploy de binário incompatível. Priorizar roll-forward/DELIVERY_ONLY/DELIVERY_SUSPENDED. Restauração de dump só em incidente com RPO e perda potencial de escritas aprovados. Atualizar linhagem, restore, gates e CI junto à migration real. Nenhuma aprovação de produção presumida.

## Alternativas rejeitadas

- Remover trigger sem substituto: versões antigas podem publicar ou ler incorretamente.
- Uma única flag com desligamento silencioso: pode produzir etapas vazias e progresso inválido.
- API pública por UUID: rompe a fronteira contextual.
- Rollback destrutivo de schema: perda de dados e histórico.

## Consequências

Compatibilidade e autorização passam a integrar o contrato de ativação. Exige testes PostgreSQL/HTTP, E2E de alunos autorizados e negativos, ensaio de recuperação e controles operacionais. Mantém escopo single-operator; não resolve multi-tenancy.

## Critérios de validação

B01–B10, H03 do ../v0.13.4/ACCEPTANCE_CRITERIA.md. V79 ainda não criada.

## Relações

Refina ADR-0079, ADR-0086, ADR-0087 e ADR-0088; não substitui a política de identidade das ADR-0074/0075 nem autoriza ativação. ADR-0091 e ADR-0092 tratam integrações posteriores.

## Evidência parcial I6b.0 — 27/11/2026

Implementação local da política central com flag legada de autoria e modo opcional APP_INTERACTIVE_MODE, consistência de configuração fail-closed, DTO de disponibilidade, bloqueio de start/complete, no-store/private e isolamento efetivo de leitura verificada. V78 continua bloqueando publicação; ENABLED representa capacidade sem autorização de publicação até V79. Critérios B01–B10 não concluídos; entrega efetiva de revisões publicadas e recuperação ainda exigem validação. Ver RELEASE_CANDIDATE.md. Sem ativação.

## Evidência I6b.1–3 — 27/11/2026

V79 implementada e validada no ambiente sintético. A opção adotada é reconhecimento transacional por ID da Jornada (set_config local), com versão persistida pelo trigger ao publicar, sem tratar o reconhecimento como segredo ou autorização. Revisões fixadas validadas pelo serviço, SQL legado sem reconhecimento rejeitado, DELETE/transferência de vínculo publicado rejeitados. Leitura online efetiva demonstrada por integração e E2E. Modos DELIVERY_ONLY/SUSPENDED exercitados com fixtures de estado já publicado, exportação incompatível recusada. Backup/restore V78 e V79 aprovados em PG17. Recuperação por binário compatível, upgrade V76 completo, medição de payload e demais integrações ainda pendentes; status Proposto, NO-GO produção. Evidências em RELEASE_CANDIDATE.md.
