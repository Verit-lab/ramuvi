# ADR-0085 — Isolamento de recursos interativos

- Status: Proposto (implementação inicial A2 autorizada em 26/11/2026; ativação em produção depende do gate de segurança).
- Base: v0.13.3, commit 5146c7f.
- Risco: L3/L4 (nova fronteira de execução de código não confiável).

## Contexto

O professor precisa reutilizar simuladores HTML/CSS/JS. ADR-0082 mantém HTML estático sem scripts, ADR-0081 controla ativos de mídia, ADR-0083 protege pacotes offline. Não reinterpretar HTML histórico nem relaxar CSP global para acomodar código importado.

## Proposta

- Perfil inicial: documento único UTF-8, até 512 KiB, CSS e JS inline, sem dependências externas declaradas. Sem ZIP, CDN, npm, upload dentro do simulador ou editor de código próprio. A inspeção é diagnóstica de compatibilidade, não sanitização de JavaScript.
- Recurso interativo explícito, imutável por revisão/hash; reutilização por referência contextual, com snapshot na Jornada. Avaliar tabela aditiva separada e marcador explícito no conteúdo, sem mudar a enumeração de formatos ou as constraints históricas. Não incluir HTML executável na API de mídia existente. Não criar migração antes de fechar o modelo e autorização de acesso.
- O navegador só executa o documento em iframe com sandbox allow-scripts, sem allow-same-origin, forms, popups, downloads, top-navigation ou permissões privilegiadas, servido por origem independente, sem cookies da aplicação. Preferir outro domínio registrável. Sem URL pública navegável que devolva HTML ativo fora da política. A página principal conserva CSP atual salvo frame-src para uma origem HTTPS exata, após testes de injeção.
- Política própria de execução: default-src none; script-src unsafe-inline; style-src unsafe-inline; connect-src none; object-src none; base-uri none; form-action none; frame-src none; worker-src none; mídia/imagem restrita a fontes locais necessárias. Política efetiva imposta pelo runtime, não pelo documento importado. Não usar unsafe-eval nem permitir CDN. O shell confiável não compartilha segredos com o documento.
- A CSP não é garantia geral de bloqueio de navegação ou exfiltração via JS. Testar navegação do próprio frame, redirects, URLs data/blob, formulários, recursos SVG, tentativa de requests internos e canais de rede. Se houver canal de saída incompatível com o modelo de ameaça, não ativar código arbitrário em produção; limitar runtime a componentes declarativos ou outra sandbox com bloqueio de rede comprovado.
- Bridge mínimo e versionado por instância: ready/resize/completed, validação de source e porta dedicada (MessageChannel), esquema e tamanho, rate limit, cancelamento quando fechar. Sem tokens, identificação pessoal, APIs genéricas ou escrita arbitrária. Evento completed é autodeclarado, não comprova avaliação nem concede nota, XP ou presença.
- Preview somente por ação explícita do professor; aluno só acessa revisão publicada e autorizada. Erros reiniciáveis e fallback legível. Inicialmente online; offline mostra aviso sem tentar execução. Sem mudança na semântica do leitor canônico.
- Gate de execução: domínio/TLS/DNS autorizados, testes negativos reais Chromium e WebKit, validação de CSP, tentativas de DOM/cookie/storage, navegação, comunicação, vazamento de dados e degradação por loop. A análise do HTML não autoriza renderização. Nenhum endpoint de execução neste primeiro incremento.

## Alternativas

1. Liberar HTML global ou JS no renderizador atual: rejeitado por XSS e quebra de contratos.
2. Usar iframe externo arbitrário: rejeitado por privacidade, dependências e navegação.
3. Componentes declarativos restritos: alternativa preferencial caso não seja possível satisfazer isolamento/egress do HTML arbitrário. Menor risco, menor compatibilidade.
4. Runtime isolado: candidato para compatibilidade com simuladores autocontidos, sujeito aos gates acima.

## Referências

- ADR-0080 a ADR-0084, documentação de segurança do navegador.
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox
- https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage

## Evidência posterior e bloqueio de ativação

Em 26/11/2026, o ensaio com shell separado e iframe interno srcdoc reduziu os canais HTTP: nenhum canário HTTP observado nos fluxos testados de Chromium/WebKit, inclusive navegação anteriormente permitida. Entretanto, ambos enviaram datagramas UDP a um servidor STUN sintético loopback (3 por motor). Portanto, a proposta de executar JavaScript arbitrário no navegador permanece NO-GO. A CSP não garante isolamento de rede; não confundir inspeção de compatibilidade com segurança. A decisão entre perfil declarativo e execução remota com egress/quotas deve ser registrada antes da ativação. Evidências e comandos em docs/v0.13.4/IMPLEMENTATION_PLAN.md.

## Reversão

Primeiro incremento não modifica schema, endpoints ou renderização. Futuras mudanças aditivas precisam de ensaio de rollback e backups.
