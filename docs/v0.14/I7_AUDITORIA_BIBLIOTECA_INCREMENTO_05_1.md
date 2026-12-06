# Auditoria transversal — Biblioteca, incremento 05.1

05/12/2026. Base `5f493e39`. Foco: catálogo Teach, leitor e estados assíncronos de uso/reutilização. Sem backend, migração, dependência nova ou alteração de contrato de conteúdo. Sem publicação automática.

## Achados e correções

| Achado | Correção |
| --- | --- |
| Uso em Jornadas podia exibir dados do material anterior durante consulta; erro e ausência confundidos | Estado por ID/revisão, geração de requisições e descarte de respostas obsoletas; carregando/erro/vazio/resultado explícitos, retry. |
| Reutilização mantinha opções antigas durante consulta e não distinguia falha | Reset do catálogo de destinos, geração por abertura/fechamento, estados explícitos e ação de escrita bloqueada até resultado válido. |
| Consulta complementar de facetas podia reportar falha após persistência | Tratamento independente de refresh de facetas e uso, inclusive importação, arquivo/restauro; retry de facetas. |
| Catálogo podia mostrar dados da busca anterior durante debounce | Chave da consulta concluída e invalidação visual imediata. |
| Compacto ocultava origem, revisão, data e truncava título longo | Metadados em segunda linha, quebra de título; busca até 42rem e ações compactas. |
| Texto simples e link herdavam visualização estrutural anterior | Leitura direta por formato sem redefinir preferência Markdown. |
| Tabela larga exigia scroll sem ampliação docente | Reuso de ReaderTable com estilos locais; preserva região acessível, scroll e modal nativo. |
| Foco desaparecia após retry e Escape não fechava diálogo | Foco no diálogo antes de substituir controle assíncrono; linhas intrínsecas e scroll interno para conteúdo longo. |

## Evidências

- 762/762 testes unitários, TypeScript, ESLint sem warnings, formatação do gate e build de produção aprovados.
- Rodada final: 8/8 E2E Teach e 4/4 E2E Learn (Chromium/WebKit, APIs simuladas). Biblioteca: falhas 503 controladas, retry e Escape com retorno de foco, busca e filtros, uso por material/revisão, reutilização, metadados e geometria de 320–3440px em ambos temas, tabela ampliada, formato LINK e preferência de mapa. Learn: tabela de duas colunas, ampliação, mídia/diagrama, código e política de conteúdo. Testes Teach e Learn integrados à seleção WebKit da CI.
- Rodadas iniciais detectaram inicialização do servidor antes do fim do build e foco perdido após retry. Servidor iniciado após build na rodada final; foco corrigido sem relaxar critérios. A interface real e a política de segurança de mídia permaneceram intactas nos casos simulados.
- CI anterior bloqueada pelo GitHub Actions por cobrança/limite de gastos (run 47575219467); confirmar nova execução após push. Não presumir aprovação de testes reais. Pendentes: CI integral, Firefox, dispositivos físicos, leitor de tela e aceite visual autenticado. Não alterar homologação `b43cfcf5` ou produção antes dos gates.

Próxima fatia: I05.2 Jornadas, autoria/edição/publicação/progressão, preservando snapshots e contratos existentes. O incremento atual não conclui a auditoria transversal nem a release.
