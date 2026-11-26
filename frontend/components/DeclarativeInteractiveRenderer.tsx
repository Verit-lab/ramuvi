"use client";

import { useId, useMemo, useState } from "react";
import { decodeDeclarativeDocument, initialInteractiveState, interact, type DeclarativeDocument } from "../lib/declarative-interactive";
import styles from "./DeclarativeInteractiveRenderer.module.css";

/** Only validated JSON from the teacher/student API. Fail closed on invalid shape. */
export default function DeclarativeInteractiveRenderer({ documentJson, instanceKey }: { documentJson: string; instanceKey: string }) {
  const document = useMemo(() => {
    try { return decodeDeclarativeDocument(documentJson); }
    catch { return null; }
  }, [documentJson]);
  if (!document) return <p role="alert">Recurso interativo indisponível: documento inválido.</p>;
  // Separate sessions even when the same revision is shown in two independent surfaces.
  return <InteractiveSession key={instanceKey + ":" + documentJson} document={document} />;
}

function InteractiveSession({ document }: { document: DeclarativeDocument }) {
  const prefix = useId();
  const [state, setState] = useState(() => initialInteractiveState(document));
  const dispatch = (id: string, value?: unknown) => setState(current => interact(document, current, id, value));
  return <section className={styles.runtime} aria-label={document.title}>
    <h3>{document.title}</h3>
    {document.components.map(component => {
      if (component.kind === "text") return <p key={component.id} className={styles.literal}>{component.text}</p>;
      if (component.kind === "button") return <button key={component.id} type="button" onClick={() => dispatch(component.id)}>{component.label}</button>;
      const target = document.states.find(def => def.id === component.state);
      if (!target) return null;
      const value = state.get(target.id);
      const id = prefix + "-" + component.id;
      switch (component.kind) {
        case "range":
          if (target.kind !== "integer") return null;
          return <label key={component.id} htmlFor={id} className={styles.control}>{component.label}
            <input id={id} type="range" min={target.min} max={target.max} step={1} value={typeof value === "number" ? value : target.initial} onChange={event => dispatch(component.id, event.currentTarget.valueAsNumber)} />
            <output>{String(value)}</output>
          </label>;
        case "checkbox":
          return <label key={component.id} className={styles.check}><input id={id} type="checkbox" checked={value === true} onChange={event => dispatch(component.id, event.currentTarget.checked)} />{component.label}</label>;
        case "select":
          if (target.kind !== "choice") return null;
          return <label key={component.id} htmlFor={id} className={styles.control}>{component.label}
            <select id={id} value={typeof value === "string" ? value : target.initial} onChange={event => dispatch(component.id, event.currentTarget.value)}>
              {target.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>;
        case "value": {
          const display = target.kind === "choice" ? target.options.find(option => option.id === value)?.label ?? "" : typeof value === "boolean" ? (value ? "Sim" : "Não") : String(value);
          return <div key={component.id} className={styles.control}><span>{component.label}</span><output aria-live="polite">{display}</output></div>;
        }
      }
    })}
    <button type="button" className={styles.reset} onClick={() => setState(initialInteractiveState(document))}>Reiniciar interação</button>
  </section>;
}
