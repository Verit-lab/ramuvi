# Ramuvi v0.14 — handoff da Rodada 02

**Estado:** EM AUDITORIA / DESIGN. 01/12/2026. Documento de referência para I0; não autoriza alteração de código, homologação, merge de implementação ou deploy.

A fonte de escopo, decisões e aceite de produto é a [página vigente no Notion](https://app.notion.com/p/429f3eb198c3816187d8c1af5ca7ff12). O briefing Rodada 02 substitui a Rodada 01 para discussão. O [Figma](https://www.figma.com/design/gWMkarPwmeFY15jr0Tr6DN) é fonte de design somente mediante aprovação explícita. Este handoff complementa, não substitui, os ADRs, contratos e evidências de runtime.

## Baseline comprovada em 01/12/2026

| Item | Referência |
| --- | --- |
| Runtime de referência | [v0.13.7-rc.4](https://github.com/Verit-lab/ramuvi/releases/tag/v0.13.7-rc.4), SHA `91351337e1f8fcacd6a9a8a3688b1fb5b9d8bbf3` |
| CI do runtime | [46628157483](https://github.com/Verit-lab/ramuvi/actions/runs/46628157483), success, headSha correspondente |
| Produção | [readiness](https://ramuvi.io/api/health/ready) consultada às 18:27:57 UTC: 0.13.7, status UP, database UP, mesmo SHA |
| Referência documental | [v0.13.7-rc.5](https://github.com/Verit-lab/ramuvi/releases/tag/v0.13.7-rc.5), SHA `dce5e5cadba855a42c3002967ac4e68d9096f56b` (main observada) |
| Persistência e aceite | [STATUS_ATUAL.md](../STATUS_ATUAL.md): Flyway V86, aceite operacional NO-GO |
| Limites | RC4 e RC5 são pré-releases; nenhuma deve ser chamada estável homologada. Readiness não comprova todos os fluxos nem aceite. |

A branch local `feat/v014-learn-navigation` possuía alterações de frontend/testes não commitadas na consulta. Não foram modificadas ou analisadas funcionalmente neste handoff; reconciliar com I0/I2 sem sobrescrever trabalho em andamento. Revalidar SHA, CI, versão implantada e alterações posteriores antes de executar I0.

## Objetivo e limites de implementação

Identidade e experiência integrada entre Teach, Learn e Arena; ciclo Preparar → Conduzir → Analisar; Jornada, Atividades e Biblioteca conectadas. Preservar contratos, autorizações, privacidade, PWA e comportamento vigente. Sem troca de framework, reforma ampla de backend, novo modelo de domínio, novas integrações ou cobrança nesta proposta. Não confundir XP, progresso e evidência de competência. Preservar ranking configurável e política vigente, sem exposição individual pública; propostas de alteração exigem aceite separado.

**Identidade C4.3: aceita pelo responsável do produto em 01/12/2026 (DECLARADO).** Paleta, símbolo Marco, palavra-marca e tipografia: carbono `#171A1C`, marfim `#F5F4EF`, petróleo `#075F60` (escuro `#3CC7BF`), ouro `#E8B354` (marca sobre claro `#A87A1E`), foco `#205DE0`/`#8AB0FF`; Bricolage Grotesque (títulos, números grandes, projetor), Inter (interface e leitura), JetBrains Mono (código); essência “Cada passo importa.”. O aceite da marca não aprova telas, fundamentos no Figma nem implementação: esses gates continuam separados.

Contraste: a matriz `tokens/contraste.md` do kit C4.3 registra 148 de 148 pares aprovados em WCAG AA nos temas claro e escuro (VERIFICADO por cálculo). Não equivale a conformidade WCAG integral: falta validar pares de uso real (hover, selecionado, desabilitado, avisos, conteúdo importado) e o projetor físico.

Estado no código em 01/12/2026 (VERIFICADO em `dce5e5c`):

- `frontend/styles/theme.css` ainda usa a paleta anterior (accent `#22b978` no claro, `#58f3a7` no escuro); a C4.3 não está aplicada.
- Nenhuma fonte é carregada (sem `@fontsource` nem `next/font`); Inter é declarada, mas o navegador usa a fonte do sistema.
- A escala de `docs/DESIGN_SYSTEM.md` (12, 13, 15, 16, 18, 20, 24, 30 px) conflita com a escala C4.3 (12, 14, 16, 18, 20, 24, 32, display 40 a 56 px). Decidir antes de trocar valores dos tokens.
- Adoção: preservar o contrato `--theme-*`, trocar valores e carregar as fontes pela própria instalação; não copiar o HTML de referência para produção nem substituir cores por busca textual.

## I0 — matriz de revalidação

Os achados de 23/11 são históricos. Para cada ID, registrar papel, rota, passos, esperado/real, SHA, evidência, prioridade e estado (resolvido, parcial, persistente, regressão, não reproduzido ou não verificável). Nenhum item abaixo foi revalidado funcionalmente neste documento.

| ID | Achado a revalidar |
| --- | --- |
| P1 | Aprovação e feedback ao aluno |
| P2 | Acesso aos estudos e estados vazios |
| P3 | Ingresso, autenticação e vínculo |
| P4 | Ingresso compacto na Home |
| P5 | Código curto, link, QR, validade e revogação |
| P6 | Conta e configurações |
| P7 | Vocabulário de aula e sessão |
| P8 | Estado inicial, dinâmicas, timer e projeção |
| P9 | Hierarquia da Home, contagens e largura útil |
| P10 | Logout, expiração, revogação e rede |

## Não regressão

Verificar capacidades e preservar as efetivamente existentes e aprovadas. Não transformar itens ausentes em funcionalidades automaticamente autorizadas.

| ID | Contrato de preservação |
| --- | --- |
| N01 | OIDC/Google, identidade, login/logout e retorno autorizado |
| N02 | Convite por link/QR, validade, aprovação/recusa e separação entre ingresso da turma e aula. Código curto de turma não encontrado no código em 01/12: pendência, não requisito de preservação |
| N03 | Jornada sequencial, liberação/bloqueio de capítulos, retomada e offline |
| N04 | Controles independentes de cópia e menu de código, sem interceptação global de atalhos. Especificado no Notion; implementação não encontrada no código em 01/12 |
| N05 | Biblioteca, mapa mental, split, zoom, criação de jornada e formatos conforme suporte/sanitização reais |
| N06 | Atividades, entrega, avaliação, devolutiva, permissões e prazos |
| N07 | Arena, quantidade de inputs e termos da nuvem, timer/áudio, projeção, reconexão e duração por turma (4 h como padrão discutido) |
| N08 | Navegação compacta/inferior, shells retráteis, configuração e largura útil, validar destinos aprovados |
| N09 | Visibilidade, sincronização vigente e fronteiras de professor/aluno/projetor |
| N10 | Persistência, links, configuração, PWA, cache e rollback |

## Sequência proposta (revisar após I0)

| ID | Entrega | Gate de saída |
| --- | --- | --- |
| I0 | Inventário, baseline, P/N, escopo e reconciliação de trabalho local | Evidência e escopo aceitos |
| I1 | Fundação mínima da C4.3 em piloto (marca já aceita) | Decisão de escala, fundamentos aceitos, ativos e contrastes de uso real |
| I2 | Arquitetura da informação, navegação e fluxo de maior atrito | Figma aceito, handoff e regressão do fluxo |
| I3 | Teach: preparar, conduzir, analisar | Tarefas docentes, contratos e testes |
| I4 | Learn: retomada, Jornada, Atividades, Biblioteca e leitura | Mobile/desktop, offline, continuidade |
| I5 | Arena: controle, participação e projeção | Privacidade, sala real e reconexão |
| I6 | Landing, conta, configurações, mensagens e tokens remanescentes | Cobertura e testes sem duplicidade |
| I7 | Homologação e release | Aceite, SHA/CI/tag/release, smoke tests e rollback |

Não implementar biblioteca de componentes especulativa; priorizar fatias verticais. Aprovação de marca, fundação, fluxo Figma, implementação e release são gates independentes. Não inferir autorização de produção a partir de mockups. Evitar sobreposição entre I2 e I3–I5.

## Critérios de aceite rastreáveis

| ID | Evidência mínima proposta |
| --- | --- |
| A01 | Tarefas docentes e discentes contínuas, comparação antes/depois |
| A02 | Destinos essenciais, contexto ativo, nenhuma ação órfã |
| A03 | 320/360/390/768/1024/1366–1440/1920 CSS px; largura útil e reflow |
| A04 | Claro/escuro, contraste real, foco, teclado, leitor de tela, zoom 200/400%, alvos e movimento reduzido |
| A05 | Loading, vazio, erro, permissão, espera, reconexão e offline |
| A06 | Projetor real, conteúdo longo legível, timer/som, equipes e privacidade |
| A07 | Mapeamento de tokens, ativos/fontes, componentes/estados e Figma |
| A08 | N01–N10 exercitados; autorização e contratos preservados |
| A09 | Piloto exploratório proposto: 3 docentes e 5 alunos, se disponíveis; tarefas, erros, tempo, observações, reteste de falhas graves |
| A10 | Aceite de frames, PR/CI, ambiente homologado, backup e rollback verificados |

A proposta de testes, critérios de desempenho, variantes de projeção e nomenclatura Arena/Ao vivo exige validação; Q1–Q15 e decisões de produto permanecem na página do Notion. Não declarar aprovação de testes não executados.

## Handoff por incremento

Registrar problema, IDs, frame/versão aprovada, arquivos reais, contratos, testes unitários/integração/E2E conforme risco, segurança, acessibilidade manual, comparação visual e reversibilidade. Usar skills pertinentes e versionadas. ADR somente se decisão arquitetural relevante; não duplicar ADR no Notion. I0 registrado em [I0_REVALIDACAO.md](I0_REVALIDACAO.md) (01/12/2026). Decisões de 01/12 em [DECISOES_2026-12-01.md](DECISOES_2026-12-01.md). O próximo passo é o I1 (fundamentos) e a prototipação do I2, começando pela Home da turma, sem liberar mudanças de runtime antes dos gates.
