# Candidata v0.13.3

Em desenvolvimento. Código parte de v0.13.2, schema V76. Correções de ingestão e Notion, novos modos de organização e revisão manual.

Não há credenciais OAuth/token nem conexão ativa do Notion na produção observada em 26/11/2026. Não criar ou copiar segredos. Configuração requer aplicação autorizada, redirect HTTPS e chave de criptografia já gerenciada pelo operador. Validar com páginas explicitamente compartilhadas.

Nenhum merge, deploy, teste físico ou aceite estável declarado. Template NO-GO.

## Evidências locais (26/11/2026)

- Suíte ampla em revisão intermediária: 308 unitários backend e 298 IT PostgreSQL, sem falhas. Revisão final: 55 testes específicos e 3 IT de materialização, incluindo preservação de 80 parágrafos.
- Frontend final: TypeScript e 631 testes unitários aprovados; lint sem erros, 91 avisos de baseline na última verificação; formatação aprovada. Build Docker final dos dois serviços concluído, stack isolado saudável.
- Contrato V76 e 82 testes dos scripts de release aprovados. E2E dos novos fluxos Chromium/WebKit aprovados em stack sintético; não equivale a teste OAuth real ou homologação física.
- Material original informado à IA fica disponível somente na revisão, não é enviado como campo extra na materialização. IA pode resumir/reorganizar; comparação humana necessária.
- Limitações: conversão Notion não é cópia perfeita do layout; bases, subpáginas e anexos não suportados exigem tratamento separado. Divisão manual precisa respeitar limites de blocos Markdown. Fallback integral em materiais excessivamente fragmentados. Multiworkspace/escopo por professor e rotação de credenciais ficam fora deste incremento.
- Pendente: CI oficial no SHA final, credenciais e workspace real, material específico reportado pelo usuário, homologação e autorização de publicação desta release.
