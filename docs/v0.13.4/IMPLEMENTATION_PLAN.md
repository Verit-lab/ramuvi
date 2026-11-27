# v0.13.4 — Interactive Learning

Baseline: 5146c7f, v0.13.3 integrada. Escopo aprovado: iniciar desenvolvimento dos simuladores autocontidos, sem antecipar identidade, IA ou redesign global. Fonte canônica técnica: GitHub. Governança documental consultada no Notion (404f3eb198c381938ac5da64f51c18b1). ADR-0085 proposta.

| Incremento | Entrega | Estado |
|---|---|---|
| I0 | Auditoria, modelo de ameaça, ADR proposta | Implementado neste incremento |
| I1 | Contrato inicial: arquivo UTF-8 único, hash, relatório de compatibilidade | Inspeção inicial, sem persistência |
| I2 | Fronteira declarativa e avaliação de sandbox arbitrário | Contrato declarativo v1 implementado; JS arbitrário continua NO-GO |
| I3 | Persistência e revisão imutável; API professor | Implementado; autorização aluno depende de I5/I6 |
| I4 | Preview/gerenciamento Biblioteca | Implementado sob flag OFF; validação integrada |
| I5 | Reuso e snapshots em Jornada | Pendente |
| I6 | Leitor do aluno, acesso e fallback offline | Pendente |
| I7 | Eventos versionados e controlados, sem avaliação confiável | Contrato/validador preliminar, transporte pendente |
| I8 | Acessibilidade/responsividade | Pendente |
| I9 | CI, auditoria, rollback e homologação | Pendente |

## Critérios para I1

- Não executar, buscar URLs ou reescrever o documento. SHA-256 sobre bytes originais.
- Recusar tamanho acima do limite, UTF-8 inválido e conteúdo vazio.
- Relatar dependências declaradas externas e elementos incompatíveis.
- A inspeção não analisa semanticamente CSS/JavaScript e não prova segurança; compatibilidade não é aprovação de execução.
- Nenhum endpoint, migration, nova dependência, CSP alterada ou mudança de versão nesta fatia.

## Critérios de release

- Contratos anteriores preservados; origem e política de runtime autorizadas.
- E2E real de isolamento, privacidade, comunicação, reuso, mobilidade, leitor e fallback offline.
- CI oficial verde no SHA definitivo; backup, rollback e aceite humano. Não antecipar tag/versão do produto antes do fechamento.

## Evidências iniciais

26/11/2026: `mvn -B -ntp -Dtest=InteractiveDocumentInspectorTest,HtmlStaticPolicyTest test`: 8/8 aprovados (4 novos testes e 4 do contrato HTML estático). Não equivale a validação de sandbox. Nenhum HTML ativo é servido pela aplicação.

## I2 — evidência e decisão de contenção

Laboratório local com duas origens HTTP sintéticas (hosts 127.0.0.1 e localhost, portas efêmeras), iframe sandbox allow-scripts, CSP própria e frame-src exato no pai. Chromium e WebKit mobile (Playwright 1.62.1), 6/6 caracterizações aprovadas. DOM pai, acesso JS a cookie, storage, fetch e imagem externa bloqueados nos casos ensaiados; cookie sintético host-only do pai não observado pelo runtime. Navegação para origem da aplicação não observada; navegação para a própria origem permitida chegou ao servidor nos dois motores. O teste positivo de navegação é um achado, não aprovação de segurança. Não há garantia de egress zero, isolamento de processo, contenção de loops ou proteção contra todos os canais. Origem registrável separada, TLS, redirects, logs, DNS, rede, cookies de domínio e limites de recursos não foram homologados.

**NO-GO para JavaScript arbitrário em produção.** Manter runtime desconectado da aplicação. Próxima decisão: avaliar runtime declarativo restrito versus execução arbitrária com isolamento de rede realmente demonstrável. Não diminuir requisitos de segurança, nem trocar silenciosamente o escopo. I3 depende de contrato de modelo/armazenamento e política de execução definidos.

Contrato de eventos preliminar (I7): versão 1, ready, resize (160–1600 px), completed, limite 10 mensagens por janela de 1 s, descarte de payloads extras, duplicados e pós-dispose. Não vinculado a MessageChannel nem a dados persistidos; evento completed permanece não confiável para nota, XP, presença ou progresso.


## I2 — sandbox aninhado e limite demonstrado (26/11/2026)

Perfil experimental centralizado em frontend/lib/interactive-sandbox-profile.ts. Origem de incorporação exata, HTTPS fora do laboratório, limite UTF-8 512 KiB, escape de atributo, CSP HTTP do shell incluindo frame-src none, sandbox allow-scripts em ambas as camadas, referrer-policy no-referrer, no-store, nosniff, DNS prefetch desabilitado e Permissions-Policy restritiva. Sem rota ou integração com a aplicação. A origem do shell ainda precisa ser provisionada separadamente e não deve aceitar código, segredos ou URLs por query string.

Testes reais em Chromium e WebKit mobile (Playwright 1.62.1): 6/6 caracterizações do perfil aninhado, além das 6 anteriores. Nenhuma requisição HTTP canário observada para fetch, img, beacon, WebSocket, popup ou navegação HTTP interna; nenhum acesso a DOM pai/top, armazenamento ou cookies sintéticos. A primeira versão do teste marcou o simples retorno da propriedade cookie no WebKit como acesso: corrigido para verificar leitura/escrita de valores sentinela e persistência, sem confundir comportamento de API com exposição. TypeScript e 636 unitários passaram antes do último ensaio de canais.

Achado P0 de arquitetura: RTCPeerConnection com STUN exclusivamente loopback e servidor UDP descartável recebeu 3 datagramas em Chromium e 3 em WebKit, sem tráfego externo ou dados reais. O teste de caracterização passa ao registrar a observação, não ao provar egress zero. Permissions-Policy para câmera/microfone não bloqueia necessariamente WebRTC de dados. Não tentar mitigar com sobrescrita de APIs JS ou filtros textuais como fronteira de segurança. CSP/frame-src none não substitui isolamento de rede.

Parecer: NO-GO para HTML/JS arbitrário no navegador do aluno. Dois caminhos: (A) componentes declarativos estritos com execução apenas de código confiável da Ramuvi, sem eval, HTML arbitrário, URLs ou expressões executáveis; (B) execução remota em ambiente efêmero com controle de egress na camada de rede, isolamento de processo e quotas, transmitindo somente apresentação/interação, com custo e complexidade maiores. A é recomendação de MVP, B exige avaliação de infraestrutura, privacidade e custo. Não substituir silenciosamente o escopo de compatibilidade com HTML importado. Preservar o inspetor como diagnóstico inerte. Nenhuma aprovação de produção inferida.

Antes de qualquer nova integração: validar política de runtime e modelo de ameaça revisados, bridge com identidade de instância e descarte, autorização contextual, backups, limites de CPU/memória e homologação em dispositivos reais.


## I2-D — contrato declarativo aprovado

ADR-0086 proposta. Validadores Java e TypeScript, transições locais e corpus compartilhado. Especificação DECLARATIVE_CONTRACT.md. Sem dependências novas, rotas, migrações, alterações de CSP ou execução de código importado. Próxima fatia: I3 (modelo persistente e autorização contextual), seguida de renderer confiável I4. Limites de 64 KiB, 32 estados, 64 componentes, números inteiros e catálogo fechado são escolhas iniciais de contenção, a validar com simuladores didáticos reais. Não converter automaticamente HTML em código executável.

Evidências finais I2-D, 26/11/2026: 39 vetores compartilhados (3 válidos, 36 inválidos) avaliados pelos dois validadores; 12/12 testes backend focados (4 contrato declarativo, 4 inspetor HTML, 4 HTML estático); 640/640 unitários frontend, TypeScript aprovado; lint sem erros (91 avisos de baseline). Nenhum renderer declarativo, API ou persistência integrado. Corpus Java executado a partir do checkout completo; build Docker continua sem testes conforme contrato existente. GO para prosseguir com a próxima fatia local; NO-GO para ativar HTML/JS arbitrário; CI oficial desta branch e homologação de runtime ainda não verificadas.


## I3/I4 — persistência e renderer

ADR-0087 proposta. Migração V77 aditiva, API professor e Biblioteca interativa por capacidade (APP_INTERACTIVE_ENABLED=false). Revisões com hash, limites, CAS, bloqueio de mutação SQL, revalidação em leitura. Prévia React de revisão salva; estados por instância, texto literal. Limites por operador são provisórios e seguem o modelo single-operator existente, não multi-tenant. Não há leitura por aluno ou vinculação à Jornada ainda. Registro de versão 0.13.4 e contrato V77 iniciados; aceite NO-GO. Sem alteração de produção.

Evidências I3/I4: ver RELEASE_CANDIDATE.md. Testes locais específicos, E2E nos dois motores, recuperação sintética V77 e contratos operacionais aprovados. Próxima fatia I5: resolver a associação etapa→revisão imutável e concorrência com publicação; I6 deve reutilizar a autorização de estudo existente e negar todas as referências fora do contexto. Não liberar endpoints globais para aluno.


## I5 — composição de recursos (fatia backend)

ADR-0088 aprovada quanto à composição. V78 aditiva, preserva V77: vínculos por posição local e revisão fixa; modalidades independente e híbrida, API docente sob flag OFF, CAS e locks, proteção contra publicação prematura e alteração de snapshots vinculados. Limites iniciais oito posições por etapa e 64 por Jornada. 16 testes unitários focados, 44 de integração (incluindo JourneyCoreIT e os testes novos), 82 operacionais, contrato de release V78 aprovados. A interface do seletor, preview contextual e renderização inline, autorização aluno, recuperação V78 e contratos offline/exportação ainda pendentes. Sem mudanças em produção. Otimização de armazenamento/alertas de revisão proposta, sem alteração de política de retenção.

## I5.4 — reutilização e atualização explícita

ADR-0089: reutilizar importação JSON equivalente ativa, no-op em edição equivalente, alertas e gestão de referências na Biblioteca. Atualização seletiva/agrupada com CAS de Jornada e recurso, locks e transação. Sem novas migrações; V78 preservada. Sem atualização de Jornadas publicadas, GC, CAS global entre revisões ou refatoração Markdown. Próximos gates: seletor/preview de composição I5.2, entrega contextual I6 e política de retenção independente.

## I5.2 — seletor e composição visual

Implementado em rascunhos salvos, sob APP_INTERACTIVE_ENABLED. Seletor de revisões e prévia; edição conjunta do snapshot local e dos vínculos, sem alterar material original; múltiplas instâncias independentes, renderização inline em preview docente por mapa contextual explícito. V78 mantida. 13 unitários backend focados, 50 integrações, 641 unitários frontend, TypeScript/lint, builds Docker e quatro E2E (Chromium/WebKit mobile) aprovados. Restore sintético V78 com mídia pareada aprovado. Próxima fatia I6: entrega contextual, contratos de publicação, exportação/compartilhamento/offline e remoção dos bloqueios transitórios apenas após gates específicos.

## I6a e correções Arena — 26/11/2026

Leitura contextual incorporada ao DTO de etapa e ao leitor online, prévia autenticada e revisões fixadas. Entrega real a alunos continua bloqueada pelo gate V78. Offline recusado para Jornadas vinculadas. Próximo incremento: I6b (publicação segura, autorização contextual efetiva, compartilhamento e contratos de exportação).

Arena: alerta Web Audio local ao professor, cinco segundos finais, sinal distinto no término, preferência de som no navegador e continuidade com a ferramenta fechada durante a sessão. Sem áudio remoto, dependência ou migration. Autoplay e saída física dependem do navegador/dispositivo. Importador de atividades/questões usa a mesma normalização limitada de transporte para arquivo e colagem (BOM, whitespace, fence JSON único), preservando strings e rejeitando sintaxe inválida; limite de 1 MiB em UTF-8. Colar JSON no catálogo importa metadados e questões como rascunho. Nenhuma avaliação ou gravação automática.
