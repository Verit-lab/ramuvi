import { useRef, useState } from "react";
import { type Notify } from "@/components/ui";
import { ArenaApiError, createClassroom as createClassroomApi } from "@/lib/classroom-api";
import { errorMessage } from "./format";
import { Modal } from "./ui";
import { ClassroomSignature } from "./ClassroomSignature";
import { ClassroomSymbol } from "@/components/ui/ClassroomSymbol";
import { CLASSROOM_VISUAL_CATEGORIES, CLASSROOM_THEME_ICONS, CLASSROOM_THEME_COLORS } from "@/lib/classroom-theme";
import type { Classroom, ClassroomThemeIcon, ClassroomThemeColor } from "@/lib/types";

export function ClassroomCreateModal({ onClose, onCreated, notify, refreshClassroomDomain }: {
  onClose: () => void;
  onCreated: (classroomId: string) => void;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState<ClassroomThemeIcon>("project");
  const [themeIcon, setThemeIcon] = useState<ClassroomThemeIcon>("project");
  const [themeColor, setThemeColor] = useState<ClassroomThemeColor>("emerald");
  const [customize, setCustomize] = useState(false);
  const [created, setCreated] = useState<Classroom>();
  const createdRef = useRef<Classroom | undefined>(undefined);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [failure, setFailure] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const formLocked = busy || Boolean(created) || uncertain;
  const selectedIcon = CLASSROOM_THEME_ICONS.find(option => option.id === themeIcon)!;

  function close() { if (!submitting.current) onClose(); }

  async function create() {
    if (submitting.current || uncertain || (!createdRef.current && !name.trim())) return;
    submitting.current = true;
    setBusy(true);
    setFailure("");
    try {
      let classroom = createdRef.current;
      if (!classroom) {
        try {
          classroom = await createClassroomApi({ name: name.trim(), code: code.trim(), themeIcon, themeColor });
        } catch (error) {
          if (!(error instanceof ArenaApiError && error.status >= 400 && error.status < 500)) {
            setUncertain(true);
            setFailure("Não foi possível confirmar a criação. Volte à lista e atualize as turmas antes de tentar novamente.");
          } else {
            setFailure(errorMessage(error));
          }
          return;
        }
        createdRef.current = classroom;
        setCreated(classroom);
      }
      try {
        await refreshClassroomDomain(classroom.id);
        notify("Turma criada.");
        onCreated(classroom.id);
      } catch {
        setFailure("A turma foi criada, mas não foi possível atualizar a lista. Tente atualizar novamente, sem criar outra turma.");
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal open title="Nova turma" subtitle="Defina a identificação e a aparência da sua turma." onClose={close} size="large" bodyClassName="classroom-create-modal" initialFocusRef={nameRef} busy={busy}>
      <form onSubmit={event => { event.preventDefault(); void create(); }} aria-busy={busy}>
        <div className="classroom-create-layout">
          <div className="classroom-create-fields">
            <h3>Identificação</h3>
            <label className="field"><span>Nome da turma</span><input ref={nameRef} className="input" required disabled={formLocked} value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Serviços de Vigilância" /></label>
            <label className="field"><span>Área de ensino (identidade visual)</span>
              <select className="input" value={category} disabled={formLocked} onChange={event => {
                const option = CLASSROOM_VISUAL_CATEGORIES.find(entry => entry.icon === event.target.value);
                if (option) { setCategory(option.icon); setThemeIcon(option.icon); }
              }}>
                {CLASSROOM_VISUAL_CATEGORIES.map(option => <option key={option.icon} value={option.icon}>{option.label}</option>)}
              </select>
            </label>
            <label className="field"><span>Código interno (opcional)</span><input className="input" disabled={formLocked} value={code} onChange={event => setCode(event.target.value)} placeholder="Ex.: 2026.19.123" /><small>Identificador administrativo, não é código de ingresso.</small></label>
            <button type="button" className="classroom-create-customize" aria-expanded={customize} aria-controls={customize ? "classroom-create-appearance" : undefined} onClick={() => setCustomize(value => !value)}>
              Personalizar aparência <span aria-hidden="true">{customize ? "−" : "+"}</span>
            </button>
            {customize && <div id="classroom-create-appearance" className="classroom-create-appearance">
              <fieldset disabled={formLocked}><legend>Cor</legend><div className="classroom-create-palette">
                {CLASSROOM_THEME_COLORS.map(option => <label key={option.id} className="classroom-create-color" title={option.label} style={{background:option.lightValue}}><input type="radio" name="classroom-color" value={option.id} checked={themeColor === option.id} onChange={() => setThemeColor(option.id)} aria-label={option.label} /><span aria-hidden="true">{themeColor === option.id ? "✓" : ""}</span></label>)}
              </div></fieldset>
              <fieldset disabled={formLocked}><legend>Símbolo</legend><div className="classroom-create-symbols">
                {CLASSROOM_THEME_ICONS.map(option => <label key={option.id} className="classroom-create-symbol" title={option.label}><input type="radio" name="classroom-symbol" value={option.id} checked={themeIcon === option.id} onChange={() => setThemeIcon(option.id)} aria-label={option.label}/><ClassroomSymbol icon={option.id} size={24}/><small>{option.label}</small></label>)}
              </div></fieldset>
            </div>}
          </div>
          <section className="classroom-create-preview" aria-label="Prévia da turma">
            <h3>Prévia da turma</h3>
            <ClassroomSignature classroom={{id:"preview", name:name.trim() || "Nome da turma", code:code.trim(), active:true, createdAt:"", themeColor, themeIcon}} />
            <small>Ícone: {selectedIcon.label}. A aparência pode ser alterada em Gerenciar turma.</small>
          </section>
        </div>
        {failure && <p role="alert" className="classroom-create-error">{failure}</p>}
        <div className="modal-footer">
          <button type="button" className="button ghost" disabled={busy} onClick={close}>{created || uncertain ? "Voltar à lista" : "Cancelar"}</button>
          <button type="submit" className="button primary" disabled={busy || uncertain || !name.trim()}>{busy ? "Processando…" : created ? "Atualizar e abrir turma" : "Criar turma"}</button>
        </div>
      </form>
    </Modal>
  );
}
