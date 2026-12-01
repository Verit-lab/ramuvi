# Ramuvi

**Aprendizagem contínua, atividades e aulas interativas em uma única plataforma.**

Ramuvi é uma plataforma educacional proprietária, self-hosted, que conecta a preparação do professor, a condução da aula e a continuidade do estudo pelo aluno. Não pretende substituir um LMS completo: seu foco é a experiência pedagógica, a participação e as evidências de aprendizagem.

[Aplicação](https://ramuvi.io) · [Releases](https://github.com/Verit-lab/ramuvi/releases) · [Documentação](docs/DOCUMENTATION_INDEX.md) · [Estado técnico](docs/STATUS_ATUAL.md)

## Produto

| Ambiente | Finalidade |
| --- | --- |
| [Ramuvi Teach](https://ramuvi.io/teach) | Planejar aulas, gerenciar turmas, biblioteca, jornadas, atividades e Arena. |
| [Ramuvi Learn](https://ramuvi.io/learn) | Estudar, acompanhar o progresso, entregar atividades e participar de aulas. |
| [Entrada ao vivo](https://ramuvi.io/join) | Participar de uma sessão por código ou QR, conforme as regras de ingresso. |
| [Projetor](https://ramuvi.io/projector) | Exibir materiais, dinâmicas e informações públicas da sessão. |

### Capacidades

- **Turmas:** matrículas, convites, aprovação de ingresso, presença e histórico.
- **Jornadas:** módulos e conteúdos ordenados, desbloqueio, progresso e estudo offline quando autorizado.
- **Biblioteca:** acervo reutilizável, importação de Markdown e documentos, imagens, diagramas, leitura estruturada e mapa de conteúdos.
- **Atividades:** autoria, submissões, correção objetiva e manual, rubricas, revisão de gabaritos e devolutivas.
- **Arena:** quiz, votação, nuvem de palavras, sorteio, timer, grupos, buzzer e Boss Battle; sessões de até quatro horas.
- **Projeção:** publicação de materiais versionados, navegação sincronizada, reconexão e revogação de acesso.

Integrações, recursos interativos declarativos e sugestões assistidas por IA dependem da configuração e das permissões do ambiente. A avaliação e a publicação do feedback permanecem sob responsabilidade do professor. XP e ranking não substituem a avaliação pedagógica.

## Versão e qualidade

| Item | Estado verificado em 01/12/2026 |
| --- | --- |
| Aplicação em produção | **0.13.7** · [health](https://ramuvi.io/api/health/ready) |
| Baseline de runtime | [9135133](https://github.com/Verit-lab/ramuvi/commit/91351337e1f8fcacd6a9a8a3688b1fb5b9d8bbf3) · [RC4](https://github.com/Verit-lab/ramuvi/releases/tag/v0.13.7-rc.4) |
| Banco de dados | PostgreSQL 17 · Flyway V86 |
| CI da baseline | [4/4 jobs aprovados](https://github.com/Verit-lab/ramuvi/actions/runs/46628157483) |
| Aceite operacional | Ainda não concluído; consulte o [estado técnico](docs/STATUS_ATUAL.md). |

A série 0.13 está em fechamento técnico. As alterações documentais posteriores à baseline não modificam o runtime. A versão em execução é identificada pelo SHA retornado no endpoint de readiness, não pelo último commit do README.

## Arquitetura

Monólito modular, com frontend independente, API autoritativa e persistência relacional.

```mermaid
flowchart LR
    U["Teach / Learn / Join / Projetor"] --> F["Next.js 16 · React 19"]
    F -->|"REST"| B["Java 21 · Spring Boot 4.1"]
    F <-->|"WebSocket"| B
    B --> D["PostgreSQL 17 · Flyway V86"]
    B --> M["Volume de mídia"]
```

| Camada | Tecnologias |
| --- | --- |
| Interface | Next.js, React, TypeScript, PWA |
| Backend | Java 21, Spring Boot, Spring Security |
| Dados | PostgreSQL, Flyway |
| Comunicação | REST, WebSocket |
| Qualidade | Maven, Testcontainers, Playwright, ESLint |
| Operação | Docker Compose, HTTPS, GitHub Actions |

**Princípios:** autorização no servidor; sessões e progresso persistidos; integração por adapters; snapshots versionados; avaliação separada do ledger de XP; evolução incremental sem infraestrutura distribuída desnecessária.

## Estrutura do repositório

```text
ramuvi/
├── backend/       # API, domínio, persistência, migrations e testes
├── frontend/      # interfaces, componentes, clientes HTTP e E2E
├── scripts/       # instalação, operação, backup e gates de release
├── docs/          # decisões, contratos e documentação por versão
├── .github/       # automação e CI
├── compose.yaml   # ambiente local
└── compose.*.yaml # perfis de sala, HTTPS e produção
```

## Desenvolvimento local

Requisitos: Git, Docker com Compose v2; Java 21/Maven e Node.js 22/npm para executar os testes diretamente no host. O acesso ao repositório e ao software depende de autorização.

```bash
git clone https://github.com/Verit-lab/ramuvi.git
cd ramuvi
scripts/arena.sh install --no-start
docker compose up -d --build
docker compose ps
```

Acesse [localhost:3000](http://localhost:3000). A API local usa [localhost:8080](http://localhost:8080/api/health/ready). O ambiente padrão limita a exposição das portas à interface de loopback; não use os segredos de exemplo em produção.

### Verificações

```bash
# Backend
(cd backend && mvn -B -ntp verify)

# Frontend
(cd frontend && npm ci && npm audit --audit-level=moderate \
  && npm test && npm run typecheck && npm run lint && npm run build)

# Contrato da release
scripts/release/verify-v0.13.7-contract.sh
```

O CI também valida Compose, fluxos E2E Chromium/WebKit e segurança do navegador. A aprovação automatizada não equivale à homologação em dispositivos físicos.

## Operação e segurança

Para uma instalação em sala, use `scripts/arena.sh install`; consulte `scripts/arena.sh --help` para status, backup, upgrade e restauração. Para produção, use HTTPS e o perfil de produção, com origens autorizadas, segredos externos ao Git e portas internas restritas.

Backups incluem dados pessoais e mídia. Exija criptografia, retenção definida, cópia externa e ensaios periódicos de recuperação; consulte o [runbook de backup](docs/ops/BACKUP_RECOVERY.md). O suporte técnico a esses mecanismos não significa que estejam configurados em todo ambiente.

## Documentação

| Referência | Conteúdo |
| --- | --- |
| [Estado técnico](docs/STATUS_ATUAL.md) | Baseline, CI, produção e pendências. |
| [Notas da v0.13.7](docs/v0.13.7/RELEASE_NOTES.md) | Escopo e evidências do fechamento técnico. |
| [Índice documental](docs/DOCUMENTATION_INDEX.md) | Contratos e histórico por versão. |
| [ADRs](docs/adr/README.md) | Decisões arquiteturais. |
| [Design system](docs/DESIGN_SYSTEM.md) | Padrões de interface. |
| [Acessibilidade](docs/ACCESSIBILITY.md) | Critérios de experiência inclusiva. |
| [Aceite operacional](docs/v0.13.7/RELEASE_ACCEPTANCE_TEMPLATE.json) | Gates formais de homologação. |

O produto se chamava Arena Dev até a série 0.12; referências antigas são mantidas apenas por compatibilidade e rastreabilidade histórica.

## Licença

Software proprietário. A utilização, reprodução e distribuição dependem de autorização do titular. Consulte [LICENSE](LICENSE) e [histórico de licenciamento](LICENSING_HISTORY.md); o histórico comunitário MIT das versões 0.1–0.4 não se estende às versões proprietárias posteriores.
