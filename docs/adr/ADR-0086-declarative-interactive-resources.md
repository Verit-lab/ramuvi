# ADR-0086 — Recursos interativos declarativos (perfil v1)

- Status: Proposto; escopo de implementação declarativa aprovado em 26/11/2026. Ativação e modelo persistente ainda requerem seus gates.
- Relacionamento: restringe a ADR-0085; execução arbitrária permanece NO-GO. Preserva ADR-0080 a ADR-0084 e HTML estático.
- Risco: L3. Fatia A2: contrato, validadores e transições locais, sem endpoint.

## Decisão

Após egress UDP/WebRTC demonstrado, o MVP usa exclusivamente JSON como dado. O servidor valida bytes brutos antes de qualquer persistência futura e emite JSON compacto validado. O frontend revalida forma semântica e executa somente transições confiáveis. Renderer futuro usa componentes fixos e texto literal, nunca HTML, Markdown, URLs ou CSS interpretados. Nenhuma propagação de propriedades importadas para DOM, scripts, plugins, expressões ou dispatch genérico.

Estados locais e independentes. Catálogo fechado de seis componentes, três estados e quatro ações. Limites explícitos, referências obrigatórias, identificadores únicos e campos desconhecidos rejeitados.

O servidor é autoridade de importação: UTF-8 estrito, chaves duplicadas e tokens restantes rejeitados, sintaxe inteira e limites do parser. JSON.parse não detecta duplicatas lexicais nem preserva grafia numérica; cliente recebe somente representação validada pelo servidor. JSON compacto não equivale a canonicalização criptográfica: ordem de campos não normalizada.

## Alternativas e consequências

HTML/JS arbitrário em iframe permanece rejeitado para o MVP. DSL executável adiada. Execução remota efêmera permanece alternativa futura condicionada a rede, processo, quotas, custo e privacidade. O MVP não tem cálculos gerais, condições ou avaliação automática; evolução de capacidades exige versão de contrato e testes.

Nenhuma alteração em schema V76, autenticação, APIs, HTML estático ou CSP. Não conectar perfil experimental à aplicação. Próxima fatia: modelo persistente, autorização contextual e revisões; depois renderer confiável e testes E2E de literalidade, isolamento, abuso de recursos, tráfego, acessibilidade e lifecycle.

## Evidências

Contrato: docs/v0.13.4/DECLARATIVE_CONTRACT.md. Validadores: DeclarativeInteractiveContract.java e declarative-interactive.ts. Corpus único: frontend/tests/fixtures/declarative-interactive-v1.json. Evidências no plano da release.

## Continuidade

ADR-0087 especifica a persistência V77, revisão imutável, autorização administrativa e prévia React, sem mudar o perfil v1. A implementação do perfil declarativo foi expressamente autorizada; a ativação e entrega ao aluno continuam condicionadas aos gates posteriores. ADR-0085 permanece NO-GO para JavaScript arbitrário.
