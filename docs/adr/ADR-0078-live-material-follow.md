# ADR-0078 — Material da aula ao vivo com acompanhamento orientado

- Estado: aceito para implementação, homologação pendente
- Data: 2026-11-24

## Contexto
A Jornada é assíncrona, enquanto a Arena é conduzida pelo professor. O material
publicado era projetado exclusivamente para PROJECTOR; o participante recebia IDLE.
A apresentação usa snapshot imutável, publicação revogável, âncora canônica e
stageVersion; esses contratos não devem ser duplicados.

## Decisão
- Uma publicação ativa tem audiência BOTH (projetor e participantes).
- O participante consome o mesmo snapshot público, somente leitura e no-store,
  condicionado ao palco autenticado da sessão. Não expor APIs da Biblioteca,
  persistir cópias no dispositivo ou ampliar os dados retornados pelo endpoint.
- O projetor e o aluno em acompanhamento seguem a âncora canônica, nunca pixels.
- O aluno começa acompanhando o professor; pode escolher leitura independente
  explicitamente, navegar localmente e retornar à âncora atual com uma ação.
  Rolar dentro de uma seção não precisa suspender o acompanhamento.
- Uma nova publicação ou dinâmica substitui a anterior. A retirada ou término
  confirmado desmonta o leitor. Em desconexão, o aluno pode ler o snapshot em
  memória com estado de conexão explícito; reconexão revalida o snapshot.
  A projeção pública continua fail-closed quando desconectada.
- Não criar bloqueio de leitura, telemetria individual ou progresso de Jornada.
- Preferências de acessibilidade e layout são locais.
- Publicações anteriores com audiência PROJECTOR mantêm esse contrato até nova
  publicação; nenhuma migração de dados necessária.

## Aceite
Validar audiência, âncoras, publicação/revogação, ingresso tardio, leitura local,
retorno ao professor, reconexão, troca de dinâmica, isolamento de sessão,
renderização segura, responsividade e preferências. Não publicar antes da CI.
