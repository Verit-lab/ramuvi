import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseActivityImport } from "../lib/activity-import";

const questions = [
  { type: "MULTIPLE_CHOICE", statement: "Qual é o resultado de SELECT 1?",
    difficulty: "EASY", points: 2, options: ["A", "B", "C", "D"].map(id => ({ id, text: "Alternativa " + id })), answer: "A" },
  { type: "OPEN", statement: "Explique a normalização dos dados.",
    difficulty: "INTERMEDIATE", points: 3, expectedAnswer: "Separar entidades e dependências." },
];

test("importa metadados e questões validadas como rascunho, nunca cria uma atividade automaticamente", () => {
  const parsed = parseActivityImport(JSON.stringify({ version: "1.0", activity: { title: "SQL", topic: "Modelagem" }, questions }), "outro.json");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.activity?.title, "SQL");
  assert.equal(parsed.activity?.topic, "Modelagem");
  assert.equal(parsed.activity?.questions.length, 2);
  assert.notEqual(parsed.activity?.questions[0].id, undefined);
});

test("arquivo de questões sem título usa nome; rejeita pacotes vazios ou malformados", () => {
  assert.equal(parseActivityImport(JSON.stringify({ version: "1.0", questions }), "Minha atividade.json").activity?.title, "Minha atividade");
  assert.match(parseActivityImport("not-json", "x.json").errors[0], /JSON inválido/);
  assert.match(parseActivityImport(JSON.stringify({ version: "1.0", questions: [] }), "x.json").errors[0], /não contém questões/);
  assert.match(parseActivityImport(JSON.stringify({ version: "2.0", questions }), "x.json").errors[0], /version/);
  assert.match(parseActivityImport("x".repeat(1024 * 1024 + 1), "x.json").errors[0], /1 MB/);
  const invalidAnswer = [{ ...questions[0], answer: "Z" }];
  assert.match(parseActivityImport(JSON.stringify({ version: "1.0", questions: invalidAnswer }), "x.json").errors[0], /answer/);
});

test("editor docente é página de trabalho, com importação JSON distinta da cópia entre turmas", () => {
  const source = readFileSync("components/teacher/ActivitiesView.tsx", "utf8");
  assert.match(source, /editorOpen && <section className="activity-editor-page"/);
  assert.doesNotMatch(source, /<Modal open=\{modal === "editor"/);
  assert.match(source, /Importar JSON/);
  assert.match(source, /Copiar de outra turma/);
  assert.match(source, /closeEditor/);
  assert.match(source, /editorBaseline.current/);
});


test("clipboard and file accept the same compact, indented, BOM and single fenced JSON", () => {
  const payload = {version:"1.0",activity:{title:"SQL",topic:"Consultas"},questions};
  const compact = JSON.stringify(payload);
  for (const text of [compact, JSON.stringify(payload,null,2), "\uFEFF \n"+compact, "```json\n"+compact+"\n```", "~~~JSON\n"+compact+"\n~~~", "````json\r\n"+compact+"\r\n````"]) {
    const result=parseActivityImport(text,"x.json");
    assert.equal(result.errors.length,0,text);
    assert.equal(result.activity?.title,"SQL");
    assert.equal(result.activity?.questions.length,questions.length);
  }
});
test("malformed JSON and ambiguous wrappers fail closed without changing questions", () => {
  const compact=JSON.stringify({version:"1.0",questions});
  for (const text of ["Aqui está:\n"+compact,compact+compact,"```json\n"+compact+"\n~~~", "```js\n"+compact+"\n```",compact.replace('"version"','version')]) {
    const result=parseActivityImport(text,"x.json");
    assert.ok(result.errors.length);
    assert.equal(result.activity,undefined);
  }
  assert.match(parseActivityImport("é".repeat(600000),"x.json").errors[0],/1 MB/);
});

test("rich clipboard import: standalone single hard-break marker and whitespace entities", () => {
  const raw = JSON.stringify({ version: "1.0", activity: { title: "SQL" }, questions }, null, 2);
  const singleBreak = raw.replace("{\n", "{\\\n");
  const decorated = raw.split("\n").map((line, i, lines) =>
    line.replace(/^ +/, spaces => "&#x20;".repeat(spaces.length)) + (i < lines.length - 1 ? "\\" : "")
  ).join("\r\n");
  for (const input of [singleBreak, decorated, "```json\n" + decorated + "\n```",
    raw.replace(/^ +/gm, "&#160; "), raw.replace(/^ +/gm, "&#xA0; ")]) {
    const result = parseActivityImport(input, "x.json");
    assert.deepEqual(result.errors, []);
    assert.equal(result.activity?.title, "SQL");
    assert.equal(result.activity?.questions.length, questions.length);
    assert.match(result.warnings.join(" "), /Formatação externa/);
  }
});

test("rich clipboard import: reject extra suffix and never repair invalid string escapes", () => {
  const raw = JSON.stringify({ version: "1.0", questions }, null, 2);
  const decorated = raw.replace(/^ +/gm, "&#x20; ");
  for (const invalid of [
    decorated + "\\",
    decorated.replace('"version": "1.0",', '"version": "1.0",\\\\'),
    decorated.replace("Explique a normalização", "Explique\\\n&#x20; a normalização"),
    decorated.replace('"points": 2', '"points": 2&#x20;'),
    decorated.replace('"points": 2', '"points": \u0001 2'),
    "Texto antes:\n" + decorated,
  ]) {
    const result = parseActivityImport(invalid, "x.json");
    assert.equal(result.activity, undefined, invalid);
    assert.match(result.errors.join(" "), /JSON inválido/);
  }
});

test("rich clipboard import preserves literal entities, paths and legitimate escapes in all question fields", () => {
  const literal = 'Texto &#x20; &#32; &nbsp; &#160; &#xA0; C:\\temp\\dados "aspas"';
  const code = 'print("&#x20;")\n    # tab\t' + literal + "\n\\";
  const raw = JSON.stringify({version:"1.0",activity:{title:literal,topic:literal},questions:[
    {type:"ANALYSIS",difficulty:"EASY",points:5,statement:literal,expectedAnswer:literal,code,language:"python",evaluationCriteria:[literal]},
  ]},null,2);
  const decorated = raw.split("\n").map((line,i,lines) =>
    line.replace(/^ +/, "&#x20; ") + (i < lines.length-1 ? "\\" : "")
  ).join("\n");
  const before = parseActivityImport(raw,"x.json");
  const after = parseActivityImport(decorated,"x.json");
  assert.deepEqual(after.errors, []);
  assert.equal(after.activity?.title, literal);
  assert.equal(after.activity?.topic, literal);
  assert.deepEqual(after.activity?.questions.map(({id: _id,...q}) => q),before.activity?.questions.map(({id: _id,...q}) => q));
  assert.doesNotMatch(before.warnings.join(" "), /Formatação externa/);
  assert.match(after.warnings.join(" "), /Formatação externa/);
  const invalidSchema = parseActivityImport(decorated.replace('"points": 5','"points": -5'),"x.json");
  assert.equal(invalidSchema.activity,undefined);
  assert.match(invalidSchema.errors.join(" "), /points/);
});
