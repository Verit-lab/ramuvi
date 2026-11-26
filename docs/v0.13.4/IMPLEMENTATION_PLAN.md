# v0.13.4 — Interactive Learning

Baseline: 5146c7f, v0.13.3 integrada. Escopo aprovado: iniciar desenvolvimento dos simuladores autocontidos, sem antecipar identidade, IA ou redesign global. Fonte canônica técnica: GitHub. Governança documental consultada no Notion (404f3eb198c381938ac5da64f51c18b1). ADR-0085 proposta.

| Incremento | Entrega | Estado |
|---|---|---|
| I0 | Auditoria, modelo de ameaça, ADR proposta | Implementado neste incremento |
| I1 | Contrato inicial: arquivo UTF-8 único, hash, relatório de compatibilidade | Inspeção inicial, sem persistência |
| I2 | Runtime isolado, origem própria e testes de segurança | Laboratório concluído; gate de ativação NO-GO |
| I3 | Importação e armazenamento com autorização contextual | Pendente |
| I4 | Preview/gerenciamento Biblioteca | Pendente |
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
