# Aceite v0.13.4

- Perfil declarativo v1 fechado; importação bruta validada, referências e limites; nenhum código importado executado.
- V77 aditiva, revisão imutável, SHA-256 dos bytes UTF-8 persistidos e revalidação na leitura; concorrência, quotas e arquivamento.
- API exclusivamente professor, CSRF, no-store; flag OFF por padrão; UI descobre capacidade. Sem identificador global público para aluno.
- Renderer confiável: texto literal, controles nativos, ações fixas, estado por instância; testes reais de navegador e acessibilidade.
- Jornada fixa revisão e autorização contextual de aluno; negar acesso fora de turma, etapa bloqueada e revisão não autorizada. Não inferir nota, XP ou progresso da interação.
- Recuperação V76→V77 e rollback de binários em ambiente isolado, backups de banco/mídia, CI e aceite humano. Template NO-GO; nenhuma aprovação de publicação presumida.
