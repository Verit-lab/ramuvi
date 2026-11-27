/**
 * Declarative interactive profile v1. Input is canonical JSON validated by the server.
 * The client independently checks the shape, limits, references and local transitions.
 * This module has no DOM, network, evaluation or persistence capabilities.
 */
const MAX_BYTES = 64 * 1024;
const MAX_NUMBER = 1_000_000;
const ID = /^[a-z][a-z0-9_]{0,31}$/;
const RESERVED = new Set(["constructor", "prototype", "__proto__"]);
type Scalar = number | boolean | string;
type IntegerState = Readonly<{ id: string; kind: "integer"; min: number; max: number; initial: number }>;
type BooleanState = Readonly<{ id: string; kind: "boolean"; initial: boolean }>;
type ChoiceState = Readonly<{ id: string; kind: "choice"; initial: string; options: readonly Readonly<{ id: string; label: string }>[] }>;
export type StateDefinition = IntegerState | BooleanState | ChoiceState;
export type DeclarativeAction =
  | Readonly<{ kind: "set"; state: string; value: Scalar }>
  | Readonly<{ kind: "step"; state: string; delta: number }>
  | Readonly<{ kind: "toggle" | "reset"; state: string }>;
export type DeclarativeComponent =
  | Readonly<{ id: string; kind: "text"; text: string }>
  | Readonly<{ id: string; kind: "range" | "checkbox" | "select" | "value"; label: string; state: string }>
  | Readonly<{ id: string; kind: "button"; label: string; action: DeclarativeAction }>;
export type DeclarativeDocument = Readonly<{
  version: 1; title: string; states: readonly StateDefinition[]; components: readonly DeclarativeComponent[];
}>;
export type InteractiveState = ReadonlyMap<string, Scalar>;
type RecordValue = Record<string, unknown>;

function requireValid(condition: unknown, path: string): asserts condition {
  if (!condition) throw new Error("Recurso interativo inválido: " + path + ".");
}
function object(value: unknown, path: string): RecordValue {
  requireValid(value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype, path);
  return value as RecordValue;
}
function exact(record: RecordValue, path: string, ...keys: string[]) {
  requireValid(Object.keys(record).length === keys.length &&
    keys.every(key => Object.prototype.hasOwnProperty.call(record, key)), path);
}
function array(value: unknown, path: string, min: number, max: number): unknown[] {
  requireValid(Array.isArray(value) && value.length >= min && value.length <= max, path);
  return value;
}
function id(value: unknown, path: string): string {
  requireValid(typeof value === "string" && ID.test(value) && value.trim() === value && !RESERVED.has(value), path);
  return value;
}
function integer(value: unknown, path: string, min: number, max: number): number {
  requireValid(typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max, path);
  return value;
}
function text(value: unknown, path: string, max: number): string {
  requireValid(typeof value === "string" && value.length <= max && /[^ \t\r\n]/.test(value), path);
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    requireValid(!(c < 32 && c !== 9 && c !== 10) && !(c >= 127 && c <= 159), path);
    if (c >= 0xd800 && c <= 0xdbff) {
      const low = value.charCodeAt(++i);
      requireValid(low >= 0xdc00 && low <= 0xdfff, path);
    } else requireValid(!(c >= 0xdc00 && c <= 0xdfff), path);
  }
  return value;
}
function fits(def: StateDefinition, value: unknown): value is Scalar {
  switch (def.kind) {
    case "integer": return typeof value === "number" && Number.isSafeInteger(value) && value >= def.min && value <= def.max;
    case "boolean": return typeof value === "boolean";
    case "choice": return typeof value === "string" && def.options.some(option => option.id === value);
  }
}

/** Reject on any unknown property. Do not accept arbitrary objects from plug-ins or DOM. */
export function decodeDeclarativeDocument(canonicalJson: string): DeclarativeDocument {
  requireValid(typeof canonicalJson === "string" && canonicalJson.length <= MAX_BYTES &&
    new TextEncoder().encode(canonicalJson).length <= MAX_BYTES, "document");
  let raw: unknown;
  try { raw = JSON.parse(canonicalJson); }
  catch { throw new Error("Recurso interativo inválido: JSON."); }
  const doc = object(raw, "document");
  exact(doc, "document", "version", "title", "states", "components");
  requireValid(doc.version === 1, "version");
  const title = text(doc.title, "title", 180);
  const states = new Map<string, StateDefinition>();
  for (const [index, item] of array(doc.states, "states", 0, 32).entries()) {
    const path = "states[" + index + "]";
    const node = object(item, path);
    const name = id(node.id, path + ".id");
    requireValid(!states.has(name), path);
    let state: StateDefinition;
    switch (node.kind) {
      case "integer": {
        exact(node, path, "id", "kind", "min", "max", "initial");
        const min = integer(node.min, path + ".min", -MAX_NUMBER, MAX_NUMBER);
        const max = integer(node.max, path + ".max", min, MAX_NUMBER);
        state = { id: name, kind: "integer", min, max, initial: integer(node.initial, path + ".initial", min, max) };
        break;
      }
      case "boolean":
        exact(node, path, "id", "kind", "initial");
        requireValid(typeof node.initial === "boolean", path + ".initial");
        state = { id: name, kind: "boolean", initial: node.initial };
        break;
      case "choice": {
        exact(node, path, "id", "kind", "initial", "options");
        const seen = new Set<string>();
        const options = array(node.options, path + ".options", 2, 12).map((value, i) => {
          const optionPath = path + ".options[" + i + "]";
          const option = object(value, optionPath);
          exact(option, optionPath, "id", "label");
          const optionId = id(option.id, optionPath + ".id");
          requireValid(!seen.has(optionId), optionPath);
          seen.add(optionId);
          return Object.freeze({ id: optionId, label: text(option.label, optionPath + ".label", 180) });
        });
        const initial = id(node.initial, path + ".initial");
        requireValid(seen.has(initial), path + ".initial");
        state = { id: name, kind: "choice", initial, options: Object.freeze(options) };
        break;
      }
      default: throw new Error("Recurso interativo inválido: " + path + ".kind.");
    }
    states.set(name, Object.freeze(state));
  }

  function reference(value: unknown, path: string): StateDefinition {
    const state = states.get(id(value, path));
    requireValid(state, path);
    return state;
  }
  function action(value: unknown, path: string): DeclarativeAction {
    const node = object(value, path);
    const target = reference(node.state, path + ".state");
    switch (node.kind) {
      case "set":
        exact(node, path, "kind", "state", "value");
        requireValid(fits(target, node.value), path + ".value");
        return Object.freeze({ kind: "set", state: target.id, value: node.value });
      case "step": {
        exact(node, path, "kind", "state", "delta");
        requireValid(target.kind === "integer", path);
        const delta = integer(node.delta, path + ".delta", -1000, 1000);
        requireValid(delta !== 0, path + ".delta");
        return Object.freeze({ kind: "step", state: target.id, delta });
      }
      case "toggle":
      case "reset":
        exact(node, path, "kind", "state");
        requireValid(node.kind === "reset" || target.kind === "boolean", path);
        return Object.freeze({ kind: node.kind, state: target.id });
      default: throw new Error("Recurso interativo inválido: " + path + ".kind.");
    }
  }

  const seen = new Set<string>();
  const components = array(doc.components, "components", 1, 64).map((value, index): DeclarativeComponent => {
    const path = "components[" + index + "]";
    const node = object(value, path);
    const name = id(node.id, path + ".id");
    requireValid(!seen.has(name), path);
    seen.add(name);
    switch (node.kind) {
      case "text":
        exact(node, path, "id", "kind", "text");
        return Object.freeze({ id: name, kind: "text", text: text(node.text, path + ".text", 2000) });
      case "range":
      case "checkbox":
      case "select":
      case "value": {
        exact(node, path, "id", "kind", "label", "state");
        const target = reference(node.state, path + ".state");
        requireValid(node.kind === "value" || (node.kind === "range" && target.kind === "integer" && target.min < target.max)
          || (node.kind === "checkbox" && target.kind === "boolean") || (node.kind === "select" && target.kind === "choice"), path + ".state");
        return Object.freeze({ id: name, kind: node.kind, label: text(node.label, path + ".label", 180), state: target.id });
      }
      case "button":
        exact(node, path, "id", "kind", "label", "action");
        return Object.freeze({ id: name, kind: "button", label: text(node.label, path + ".label", 180), action: action(node.action, path + ".action") });
      default: throw new Error("Recurso interativo inválido: " + path + ".kind.");
    }
  });
  return Object.freeze({ version: 1, title, states: Object.freeze([...states.values()]), components: Object.freeze(components) });
}

/** Each session starts independently. No state is persisted or sent to a service. */
export function initialInteractiveState(doc: DeclarativeDocument): InteractiveState {
  return new Map(doc.states.map(state => [state.id, state.initial]));
}

/**
 * Local transition via a declared component, never an externally supplied action.
 * Invalid event/value/state is a no-op; step outside bounds is rejected, not clamped.
 * Only the chosen state changes. Input map is never mutated.
 */
export function interact(doc: DeclarativeDocument, state: InteractiveState, componentId: string, value?: unknown): InteractiveState {
  if (state.size !== doc.states.length || doc.states.some(def => !fits(def, state.get(def.id)))) return state;
  const component = doc.components.find(item => item.id === componentId);
  if (!component || component.kind === "text" || component.kind === "value") return state;
  const target = doc.states.find(def => def.id === (component.kind === "button" ? component.action.state : component.state));
  if (!target) return state;
  const previous = state.get(target.id);
  let next: unknown;
  if (component.kind === "button") {
    if (value !== undefined) return state;
    const action = component.action;
    switch (action.kind) {
      case "set": next = action.value; break;
      case "step": next = typeof previous === "number" ? previous + action.delta : undefined; break;
      case "toggle": next = typeof previous === "boolean" ? !previous : undefined; break;
      case "reset": next = target.initial; break;
    }
  } else next = value;
  if (!fits(target, next) || next === previous) return state;
  const result = new Map(state);
  result.set(target.id, next);
  return result;
}
