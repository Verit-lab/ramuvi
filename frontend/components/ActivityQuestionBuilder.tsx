"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildQuestionPrompt,
  EMPTY_QUESTION_COUNTS,
  parseQuestionPackage,
  validateQuestionPackage,
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABEL,
  QUESTION_PRESETS,
  QUESTION_TYPE_LABEL,
  QUESTION_TYPES,
  type QuestionCounts,
} from "@/lib/activity-questions";
import { uid } from "@/lib/store";
import type { ActivityQuestion, QuestionDifficulty, QuestionType } from "@/lib/types";
import type { Notify } from "@/components/ui";

type Tab = "manual" | "import" | "ai";

export default function ActivityQuestionBuilder({
  questions,
  setQuestions,
  defaultTheme,
  notify,
  onPendingManualChange,
}: {
  questions: ActivityQuestion[];
  setQuestions: (questions: ActivityQuestion[]) => void;
  defaultTheme: string;
  notify: Notify;
  onPendingManualChange?: (pending: boolean) => void;
}) {
  const [tab, setTab] = useState<Tab>("manual");
  const [manualType, setManualType] = useState<QuestionType>("MULTIPLE_CHOICE");
  const [manualDifficulty, setManualDifficulty] = useState<QuestionDifficulty>("INTERMEDIATE");
  const [manualStatement, setManualStatement] = useState("");
  const [manualPoints, setManualPoints] = useState(3);
  const [manualAnswer, setManualAnswer] = useState("");
  const [manualExplanation, setManualExplanation] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualLanguage, setManualLanguage] = useState("");
  const [manualCriteria, setManualCriteria] = useState("");
  const [manualOptions, setManualOptions] = useState(["", "", "", ""]);
  const [correctOption, setCorrectOption] = useState("A");

  const [jsonInput, setJsonInput] = useState("");
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [lastImportedCount, setLastImportedCount] = useState(0);

  const [theme, setTheme] = useState(defaultTheme);
  const [context, setContext] = useState("");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>("INTERMEDIATE");
  const [counts, setCounts] = useState<QuestionCounts>({ ...QUESTION_PRESETS.Revisão });
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [generatedPrompt, setGeneratedPrompt] = useState("");

  const totalRequested = useMemo(
    () => QUESTION_TYPES.reduce((sum, item) => sum + counts[item.value], 0),
    [counts],
  );

  const hasPendingManual = Boolean(manualStatement.trim() || manualAnswer.trim() || manualExplanation.trim()
    || manualCode.trim() || manualLanguage.trim() || manualCriteria.trim()
    || manualOptions.some((option) => option.trim()));
  const hasPendingQuestion = hasPendingManual || Boolean(jsonInput.trim());
  useEffect(() => { onPendingManualChange?.(hasPendingQuestion); }, [hasPendingQuestion, onPendingManualChange]);

  function resetManual() {
    setManualStatement("");
    setManualAnswer("");
    setManualExplanation("");
    setManualCode("");
    setManualLanguage("");
    setManualCriteria("");
    setManualOptions(["", "", "", ""]);
    setCorrectOption("A");
  }

  function addManualQuestion() {
    if (!manualStatement.trim()) {
      notify("Informe o enunciado da questão.");
      return;
    }

    let options: ActivityQuestion["options"];
    let answer: ActivityQuestion["answer"] = manualAnswer.trim() || undefined;
    if (manualType === "MULTIPLE_CHOICE") {
      if (manualOptions.some((option) => !option.trim())) {
        notify("Preencha as quatro alternativas.");
        return;
      }
      options = manualOptions.map((text, index) => ({ id: String.fromCharCode(65 + index), text: text.trim() }));
      answer = correctOption;
    }
    if (manualType === "TRUE_FALSE") answer = manualAnswer === "false" ? false : true;

    const criteria = manualCriteria.split("\n").map((item) => item.trim()).filter(Boolean);
    const question: ActivityQuestion = {
      id: uid("question"),
      type: manualType,
      difficulty: manualDifficulty,
      points: Math.max(0, manualPoints),
      statement: manualStatement.trim(),
      options,
      answer,
      expectedAnswer: ["OPEN", "ANALYSIS", "SCENARIO", "BUG_FIX"].includes(manualType) ? manualAnswer.trim() || undefined : undefined,
      explanation: manualExplanation.trim() || undefined,
      code: manualCode.trim() ? manualCode : undefined,
      language: manualCode.trim() ? manualLanguage.trim() || undefined : undefined,
      expectedOutcome: manualType === "PRACTICAL" ? manualAnswer.trim() || undefined : undefined,
      evaluationCriteria: criteria.length ? criteria : undefined,
    };
    const validated = validateQuestionPackage({ version: "1.0", questions: [question] });
    if (!validated.package) { notify(validated.errors[0], "error"); return; }
    if (!Number.isInteger(question.points) || question.points > 2147483647) { notify("XP da questão deve ser um inteiro não negativo.", "error"); return; }
    setQuestions([...questions, question]);
    resetManual();
    notify("Questão adicionada à atividade.");
  }

  function importJson() {
    const result = parseQuestionPackage(jsonInput);
    setImportErrors(result.errors);
    setImportWarnings(result.warnings);
    if (!result.package) {
      setLastImportedCount(0);
      return;
    }
    const importedCount = result.package.questions.length;
    setQuestions([...questions, ...result.package.questions]);
    setJsonInput("");
    setImportErrors([]);
    setLastImportedCount(importedCount);
    notify(`${importedCount} questão(ões) adicionada(s) ao rascunho da atividade.`);
  }

  function readJsonFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json") || file.size > 1024 * 1024) { notify("Envie um arquivo .json de até 1 MB.", "error"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setJsonInput(String(reader.result ?? ""));
      setImportErrors([]);
      setImportWarnings([]);
    };
    reader.onerror = () => notify("Não foi possível ler o arquivo JSON.", "error");
    reader.readAsText(file);
  }

  function applyPreset(name: keyof typeof QUESTION_PRESETS) {
    setCounts({ ...QUESTION_PRESETS[name] });
  }

  function generatePrompt() {
    const promptTheme = theme.trim() || defaultTheme.trim();
    if (!promptTheme) {
      notify("Informe o tema da atividade.");
      return;
    }
    if (!totalRequested) {
      notify("Solicite pelo menos uma questão.");
      return;
    }
    setGeneratedPrompt(buildQuestionPrompt({
      theme: promptTheme,
      context,
      difficulty,
      counts,
      additionalInstructions,
    }));
  }

  async function copyPrompt() {
    const prompt = generatedPrompt || buildQuestionPrompt({
      theme: theme.trim() || defaultTheme.trim(),
      context,
      difficulty,
      counts,
      additionalInstructions,
    });
    if (!(theme.trim() || defaultTheme.trim()) || !totalRequested) {
      notify("Informe tema e quantidade antes de copiar.");
      return;
    }
    try {
      await navigator.clipboard.writeText(prompt);
      setGeneratedPrompt(prompt);
      notify("Prompt copiado. Cole na IA de sua preferência.");
    } catch {
      notify("Não foi possível copiar automaticamente. Selecione o prompt e copie manualmente.", "error");
    }
  }

  return (
    <div className="question-builder">
      <div className="activity-question-methods" role="group" aria-label="Escolha a forma de preparar as questões">
        <button type="button" aria-pressed={tab === "manual"} className={tab === "manual" ? "active" : ""} onClick={() => setTab("manual")}><strong>Criar manualmente</strong><span>Escreva uma questão e suas respostas.</span></button>
        <button type="button" aria-pressed={tab === "import"} className={tab === "import" ? "active" : ""} onClick={() => setTab("import")}><strong>Adicionar via JSON</strong><span>Valide e adicione questões prontas.</span></button>
        <button type="button" aria-pressed={tab === "ai"} className={tab === "ai" ? "active" : ""} onClick={() => setTab("ai")}><strong>Preparar com IA</strong><span>Monte um prompt e depois importe o resultado.</span></button>
      </div>

      {tab === "ai" && (
        <div className="question-tool-body">
          <p className="tool-note">A plataforma prepara um prompt para usar na IA de sua escolha, mas não gera questões automaticamente. Depois, importe o JSON retornado.</p>
          <div className="prompt-presets">
            <span>Modelo rápido</span>
            {Object.keys(QUESTION_PRESETS).map((name) => (
              <button key={name} onClick={() => applyPreset(name as keyof typeof QUESTION_PRESETS)}>{name}</button>
            ))}
            <button onClick={() => setCounts({ ...EMPTY_QUESTION_COUNTS })}>Personalizado</button>
          </div>
          <div className="form-two">
            <label>Tema<input className="input" value={theme} onChange={(event) => setTheme(event.target.value)} placeholder={defaultTheme || "Ex.: DHCP, porcentagem, cultura organizacional..."} /></label>
            <label>Nível<select className="select full" value={difficulty} onChange={(event) => setDifficulty(event.target.value as QuestionDifficulty)}>{QUESTION_DIFFICULTIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          </div>
          <label>Objetivo / contexto<input className="input" value={context} onChange={(event) => setContext(event.target.value)} placeholder="Ex.: revisão antes da prática; diagnóstico inicial; aplicação em situação real..." /></label>
          <div className="question-count-grid">
            {QUESTION_TYPES.map((item) => (
              <label key={item.value}>
                <span>{item.label}</span>
                <input className="input compact" type="number" min="0" max="20" value={counts[item.value]} onChange={(event) => setCounts((current) => ({ ...current, [item.value]: Math.max(0, Math.min(20, Number(event.target.value) || 0)) }))} />
              </label>
            ))}
          </div>
          <div className={totalRequested > 15 ? "prompt-total warning" : "prompt-total"}>
            <strong>Total: {totalRequested} questões</strong>
            <span>{totalRequested > 15 ? "Pacote extenso — considere dividir em duas atividades." : "Faixa recomendada para uma atividade rápida: 6–10 questões."}</span>
          </div>
          <label>Orientações adicionais<textarea className="input textarea" rows={3} value={additionalInstructions} onChange={(event) => setAdditionalInstructions(event.target.value)} placeholder="Opcional. Ex.: foque em for e while; não cobre subnetting ainda; use situações de atendimento ao cliente..." /></label>
          <div className="inline-actions solid-actions">
            <button className="button" onClick={generatePrompt}>Gerar prompt</button>
            <button className="button primary" onClick={copyPrompt}>Copiar prompt</button>
          </div>
          {generatedPrompt && <><textarea className="input textarea prompt-output" rows={10} readOnly value={generatedPrompt} aria-label="Prompt gerado" /><button type="button" className="button" onClick={() => setTab("import")}>Já tenho o resultado. Importar JSON →</button></>}
        </div>
      )}

      {tab === "import" && (
        <div className="question-tool-body">
          <p className="tool-note">Cole o JSON da IA, compacto, formatado ou em um único bloco de código, ou selecione um arquivo <b>.json</b>. A Ramuvi valida o pacote antes de adicionar as questões ao rascunho.</p>
          <textarea className="input textarea json-area" aria-label="JSON das questões" spellCheck={false} rows={12} value={jsonInput} onChange={(event) => { setJsonInput(event.target.value); setImportErrors([]); setImportWarnings([]); setLastImportedCount(0); }} placeholder={'{\n  "version": "1.0",\n  "questions": [...]\n}'} />
          {importErrors.length > 0 && <div className="validation-box" role="alert"><strong>Revise antes de importar</strong>{importErrors.map((error) => <span key={error}>{error}</span>)}</div>}
          {importWarnings.length > 0 && <div className="validation-box" role="status"><strong>{lastImportedCount > 0 ? "Importado com avisos" : "Avisos"}</strong>{importWarnings.map((warning) => <span key={warning}>{warning}</span>)}</div>}
          {lastImportedCount > 0 && (
            <div className="inline-note">
              <strong>{lastImportedCount} questão(ões) adicionada(s) ao rascunho.</strong>
              <span>Agora use <b>Salvar atividade</b> para persistir o rascunho.</span>
            </div>
          )}
          <div className="inline-actions solid-actions">
            <label className="button file-button">Carregar .json<input type="file" accept="application/json,.json" onChange={(event) => readJsonFile(event.target.files?.[0])} /></label>
            <button type="button" className="button ghost" disabled={!jsonInput.trim()} onClick={() => { setJsonInput(""); setImportErrors([]); setImportWarnings([]); }}>Limpar JSON</button>
            <button className="button primary" onClick={importJson} disabled={!jsonInput.trim()}>Validar e importar</button>
          </div>
        </div>
      )}

      {tab === "manual" && (
        <div className="question-tool-body">
          <div className="form-two">
            <label>Tipo<select className="select full" value={manualType} onChange={(event) => setManualType(event.target.value as QuestionType)}>{QUESTION_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label>Dificuldade<select className="select full" value={manualDifficulty} onChange={(event) => setManualDifficulty(event.target.value as QuestionDifficulty)}>{QUESTION_DIFFICULTIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          </div>
          <label>Enunciado<textarea className="input textarea" rows={3} value={manualStatement} onChange={(event) => setManualStatement(event.target.value)} /></label>
          <label>XP sugerido<input className="input compact" type="number" min="0" value={manualPoints} onChange={(event) => setManualPoints(Math.max(0, Number(event.target.value) || 0))} /></label>

          {manualType === "MULTIPLE_CHOICE" && (
            <div className="manual-options">
              {manualOptions.map((option, index) => {
                const id = String.fromCharCode(65 + index);
                return <label key={id}><span>{id}</span><input className="input" value={option} onChange={(event) => setManualOptions((current) => current.map((value, optionIndex) => optionIndex === index ? event.target.value : value))} /><input type="radio" name="correct-option" checked={correctOption === id} onChange={() => setCorrectOption(id)} aria-label={`Marcar alternativa ${id} como correta`} title="Alternativa correta" /></label>;
              })}
            </div>
          )}

          {manualType === "TRUE_FALSE" && <label>Resposta<select className="select full" value={manualAnswer || "true"} onChange={(event) => setManualAnswer(event.target.value)}><option value="true">Verdadeiro</option><option value="false">Falso</option></select></label>}

          {["OPEN", "ANALYSIS", "SCENARIO", "BUG_FIX", "PRACTICAL"].includes(manualType) && (
            <label>{manualType === "PRACTICAL" ? "Resultado esperado" : "Resposta esperada"}<textarea className="input textarea" rows={3} value={manualAnswer} onChange={(event) => setManualAnswer(event.target.value)} /></label>
          )}

          <div className="form-two"><label>Linguagem <small>opcional</small><input className="input" value={manualLanguage} onChange={(event) => setManualLanguage(event.target.value)} placeholder="java, python, javascript..." /></label><label>Código <small>opcional, exibido abaixo do enunciado</small><textarea className="input textarea code-area" rows={5} value={manualCode} onChange={(event) => setManualCode(event.target.value)} /></label></div>

          {["OPEN", "ANALYSIS", "SCENARIO", "PRACTICAL"].includes(manualType) && <label>Critérios de avaliação <small>um por linha</small><textarea className="input textarea" rows={3} value={manualCriteria} onChange={(event) => setManualCriteria(event.target.value)} /></label>}
          <label>Explicação / apoio ao professor<textarea className="input textarea" rows={2} value={manualExplanation} onChange={(event) => setManualExplanation(event.target.value)} /></label>
          <div className="inline-actions solid-actions"><button type="button" className="button ghost" disabled={!hasPendingManual} onClick={resetManual}>Limpar questão</button><button className="button primary" onClick={addManualQuestion}>Adicionar questão</button></div>
        </div>
      )}

      <div className="questions-preview" id="activity-existing-questions">
        <div className="attendance-head"><strong>Questões da atividade</strong><span>{questions.length} questão(ões)</span></div>
        {questions.map((question, index) => (
          <div className="question-preview-card" key={question.id}>
            <div className="question-order">{String(index + 1).padStart(2, "0")}</div>
            <div className="grow">
              <div className="question-meta"><span>{QUESTION_TYPE_LABEL[question.type]}</span><span>{QUESTION_DIFFICULTY_LABEL[question.difficulty]}</span><span>{question.points} XP</span></div>
              <strong>{question.statement}</strong>
              {question.code && <pre>{question.code}</pre>}
            </div>
            <button className="icon-button danger" title="Remover questão" aria-label={`Remover questão ${index + 1}`} onClick={() => setQuestions(questions.filter((item) => item.id !== question.id))}>×</button>
          </div>
        ))}
        {!questions.length && <div className="mini-empty">Adicione manualmente, importe JSON ou gere um prompt para sua IA preferida.</div>}
      </div>
    </div>
  );
}
