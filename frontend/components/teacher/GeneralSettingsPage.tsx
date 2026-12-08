import { type Dispatch, type SetStateAction } from "react";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { SystemReadiness } from "./SystemReadiness";
import type { Notify } from "@/components/ui";
import type { ArenaData } from "@/lib/types";
import type { TeacherSession } from "@/lib/auth-api";
import type { ThemePreference } from "@/lib/theme-preference";
import TeacherSessionSettings from "@/components/TeacherSessionSettings";
import IntegrationSettingsSummary from "@/components/IntegrationSettingsSummary";
import { BackupView } from "./BackupView";
import { SettingsWorkspace } from "./SettingsWorkspace";

const SECTIONS = [
  { id: "profile", icon: "profile", label: "Meu perfil", group: "Conta" },
  { id: "appearance", icon: "appearance", label: "Aparência", group: "Conta" },
  { id: "access", icon: "security", label: "Acesso e segurança", group: "Conta" },
  { id: "integrations", icon: "integrations", label: "Integrações", group: "Conta" },
  { id: "data", icon: "data", label: "Dados e exportação", group: "Sistema" },
  { id: "system", icon: "system", label: "Estado do sistema", group: "Sistema" },
] as const;

export function GeneralSettingsPage({ teacherSession, apiError, themePreference, setThemePreference, data, setData, notify, refreshClassroomDomain, onBack, onManageIntegrations }: {
  teacherSession: TeacherSession;
  apiError: string;
  themePreference: ThemePreference;
  setThemePreference: (value: ThemePreference) => void;
  data: ArenaData;
  setData: Dispatch<SetStateAction<ArenaData>>;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
  onBack: () => void;
  onManageIntegrations: () => void;
}) {
  return (
    <div className="settings-page general-settings-page stack-lg">
      <div className="settings-heading">
        <div>
          <span className="eyebrow accent">CONFIGURAÇÕES</span>
          <h2>Professor e sistema</h2>
          <p>Gerencie sua conta, preferências, integrações e dados.</p>
        </div>
        <button className="button ghost" onClick={onBack}>
          <InterfaceSymbol icon="back" /> Turmas
        </button>
      </div>

      <SettingsWorkspace sections={SECTIONS} initialSection="profile" sectionPrefix="general-settings-"
        label="Seções das configurações gerais" contentId="general-settings-content">
      <section id="general-settings-profile" className="settings-profile-section">
        <div className="settings-section-heading"><h3>Meu perfil</h3><p>Identidade usada para acessar o Teach.</p></div>
        <div className="panel settings-content-panel">
          <div className="teacher-profile-card">
            <span className="teacher-profile-avatar">
              {teacherSession.username.trim().charAt(0).toUpperCase() || "P"}
            </span>
            <div>
              <strong>{teacherSession.username}</strong>
              <small>Conta de professor · Ramuvi Teach</small>
            </div>
          </div>
        </div>
      </section>

      <section id="general-settings-appearance" className="settings-appearance-section">
        <div className="settings-section-heading">
          <h3>Aparência</h3>
          <p>Escolha como a Ramuvi deve aparecer neste navegador.</p>
        </div>

        <div className="panel settings-content-panel">
          <div className="theme-choice-grid" role="radiogroup" aria-label="Tema da interface">
            {([
              { id: "light", label: "Claro", description: "Superfícies claras." },
              { id: "dark", label: "Escuro", description: "Superfícies escuras." },
              { id: "system", label: "Sistema", description: "Segue o dispositivo (padrão)." },
            ] as const).map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={themePreference === option.id}
                tabIndex={themePreference === option.id ? 0 : -1}
                onKeyDown={(event) => {
                  const options = ["light", "dark", "system"] as const;
                  const delta = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
                  if (!delta && event.key !== "Home" && event.key !== "End") return;
                  event.preventDefault();
                  const index = event.key === "Home" ? 0 : event.key === "End" ? 2 : (options.indexOf(option.id) + delta + 3) % 3;
                  setThemePreference(options[index]);
                  (event.currentTarget.parentElement?.children[index] as HTMLElement | undefined)?.focus();
                }}
                className={themePreference === option.id ? "theme-choice active" : "theme-choice"}
                onClick={() => setThemePreference(option.id)}
              >
                <span className={`theme-choice-preview theme-choice-preview-${option.id}`} aria-hidden>
                  <i />
                  <b />
                </span>
                <span className="theme-choice-copy">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
                <span className="theme-choice-check" aria-hidden>{themePreference === option.id && <InterfaceSymbol icon="check" size={18} />}</span>
              </button>
            ))}
          </div>
          <div className="settings-theme-note">
            A preferência é salva localmente. “Sistema” acompanha automaticamente mudanças entre claro e escuro.
          </div>
        </div>
      </section>

      <section id="general-settings-access" className="settings-session-section">
        <div className="settings-section-heading">
          <h3>Acesso e segurança</h3>
          <p>Defina quando o acesso será encerrado por inatividade. Não altera a duração de uma sessão da Arena.</p>
        </div>
        <div className="panel settings-content-panel">
          <TeacherSessionSettings />
        </div>
      </section>

      <section id="general-settings-integrations" className="settings-integrations-section">
        <div className="settings-section-heading">
          <h3>Integrações</h3>
          <p>
            Consulte e gerencie as conexões com plataformas educacionais.
          </p>
        </div>
        <IntegrationSettingsSummary onManage={onManageIntegrations} />
      </section>

      <section id="general-settings-data" className="settings-backup-section">
        <div className="settings-section-heading">
          <h3>Dados e exportação</h3>
          <p>Exporte os dados carregados ou valide um arquivo. A restauração não está disponível.</p>
        </div>
        <BackupView
          data={data}
          setData={setData}
          notify={notify}
          refreshClassroomDomain={refreshClassroomDomain}
        />
      </section>
      <section id="general-settings-system" className="settings-system-section">
        <div className="settings-section-heading"><h3>Estado do sistema</h3><p>Consulte a disponibilidade dos serviços nesta instalação.</p></div>
        <SystemReadiness apiError={apiError} refreshClassroomDomain={refreshClassroomDomain} />
      </section>
      </SettingsWorkspace>
    </div>
  );
}
