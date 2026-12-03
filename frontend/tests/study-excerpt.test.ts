import test from "node:test";
import assert from "node:assert/strict";
import { isExcerptOfBody, studyExcerpt, contentStudyExcerpt } from "../lib/study-excerpt";

test("study excerpt drops image references left by captures and Notion exports", () => {
  assert.equal(studyExcerpt("Veja !972efa96-1a1a-4c99-bc3e-108135b83103.webp o diagrama ![captura](img/tela.png) abaixo."), "Veja o diagrama abaixo.");
  assert.equal(studyExcerpt("Atenção! O arquivo foto.png é !important."), "Atenção! O arquivo foto.png é !important.");
});

test("study excerpt removes HTML residue but keeps the text between tags", () => {
  const value = '<div class="a>b"><p>Texto <strong>importante</strong>.</p><!-- nota --><script>alert(1)</script><style>p{}</style></div>';
  assert.equal(studyExcerpt(value), "Texto importante.");
  assert.equal(studyExcerpt('Início <span style="color:'), "Início");
});

test("study excerpt keeps legitimate code and comparisons", () => {
  assert.equal(studyExcerpt("Use `<div>` com List<String> quando a < b."), "Use <div> com List<String> quando a < b.");
});

test("a repeated title is removed only with clear evidence", () => {
  assert.equal(contentStudyExcerpt("Modelo lógico: tabelas e chaves.", "Modelo lógico"), "tabelas e chaves.");
  assert.equal(contentStudyExcerpt("Modelo lógico Nesta aula veremos chaves.", "Modelo lógico"), "Modelo lógico Nesta aula veremos chaves.");
  assert.equal(contentStudyExcerpt("Modelo lógico\nNesta aula veremos chaves.", "Modelo lógico"), "Nesta aula veremos chaves.");
  assert.equal(contentStudyExcerpt("Git e GitHub !972efa96-1a1a-4c99-bc3e-108135b83103.webp <aside> ⚡ Consulta rápida sem perder profundidade.</aside>", "Git e GitHub"), "⚡ Consulta rápida sem perder profundidade.");
  assert.equal(contentStudyExcerpt("Modelo lógico", "Modelo lógico"), "");
  assert.equal(contentStudyExcerpt("Variáveis são espaços de memória.", "Variáveis"), "Variáveis são espaços de memória.");
  assert.equal(contentStudyExcerpt("Javascript é uma linguagem.", "Java"), "Javascript é uma linguagem.");
});

test("study excerpt removes fenced code instead of flattening it into the preview", () => {
  const value = "Dentro do diretório da UC, criar:\n\n```text\ndesenvolver_algoritmos/\n├── modulo_01/\n└── projetos/\n```\n\nUse nomes simples.";
  assert.equal(studyExcerpt(value), "Dentro do diretório da UC, criar: Use nomes simples.");
});

test("study excerpt removes common markdown decoration and truncates cleanly", () => {
  const value = "### Objetivo\n- **Criar variáveis** com nomes adequados.\n- [Consultar referência](https://example.com)";
  const excerpt = studyExcerpt(value, 55);
  assert.equal(excerpt.length, 55);
  assert.match(excerpt, /^Objetivo Criar variáveis com nomes adequados\./);
  assert.doesNotMatch(excerpt, /[#*\[\]()]/);
});

test("study excerpt drops Markdown table rows instead of showing raw pipes", () => {
  const body = "| Capítulo | Tema |\n| --- | --- |\n| 01 | Introdução |\n\nTexto depois da tabela.";
  assert.equal(studyExcerpt(body), "Texto depois da tabela.");
});

test("a description that only repeats the opening of the body is recognised", () => {
  const body = "| Capítulo | Tema | Descrição |\n| --- | --- | --- |\n| 01 | Introdução a Banco de Dados | Dados e informação |";
  const importedDescription = "| Capítulo | Tema | Descrição | | --- | --- | --- | | 01 | Introdução a Banco de Dados | Dados e…";
  assert.equal(isExcerptOfBody(importedDescription, body), true);
  const mer = "- **MER — Modelo Entidade-Relacionamento:** representa entidades, atributos e regras.\n- **DER**";
  assert.equal(isExcerptOfBody("MER — Modelo Entidade-Relacionamento: representa entidades, atributos e regras. DER…", mer), true);
});

test("a description written by the teacher is kept above the body", () => {
  assert.equal(isExcerptOfBody("Objetivo: diferenciar modelo conceitual e lógico.", "# MER\n\nO modelo entidade-relacionamento..."), false);
  assert.equal(isExcerptOfBody("Curto", "Curto e mais texto"), false);
});
