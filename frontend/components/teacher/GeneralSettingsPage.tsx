import { useState, type Dispatch, type SetStateAction } from "react";
import type { Notify } from "@/components/ui";
import type { ArenaData } from "@/lib/types";
import type { TeacherSession } from "@/lib/auth-api";
import type { ThemePreference } from "@/lib/theme-preference";
import TeacherSessionSettings from "@/components/TeacherSessionSettings";
import IntegrationSettingsSummary from "@/components/IntegrationSettingsSummary";
import { Panel } from "./ui";
import { BackupView } from "./BackupView";
import { SettingsWorkspace } from "./SettingsWorkspace";

const SECTIONS = [
  { id: "profile", label: "Meu perfil", group: "Preferências" },
  { id: "appearance", label: "Aparência", group: "Preferências" },
  { id: "access", label: "Acesso e segurança", group: "Preferências" },
  { id: "integrations", label: "Integrações", group: "Preferências" },
  { id: "data", label: "Exportação de dados", group: "Sistema" },
  { id: "system", label: "Estado do sistema", group: "Sistema" },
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
  const [active, setActive] = useState<typeof SECTIONS[number]["id"]>("profile");
  return (
    <div className="settings-page stack-lg">
      <div className="settings-heading">
        <div>
          <span className="eyebrow accent">CONFIGURAÇÕES</span>
          <h2>Professor e sistema</h2>
          <p>Gerencie sua conta, preferências, integrações e dados.</p>
        </div>
        <button className="button ghost" onClick={onBack}>
          ← Turmas
        </button>
      </div>

      <SettingsWorkspace sections={SECTIONS} active={active} onSelect={setActive}
        label="Seções das configurações gerais" contentId="general-settings-content">
      {active === "profile" && (
      <section className="settings-profile-section">
        <Panel title="Perfil do professor" subtitle="Sessão administrativa atual">
          <div className="teacher-profile-card">
            <span className="teacher-profile-avatar">
              {teacherSession.username.trim().charAt(0).toUpperCase() || "P"}
            </span>
            <div>
              <strong>{teacherSession.username}</strong>
              <span>Professor</span>
              <small>Acesso autenticado ao painel administrativo.</small>
            </div>
          </div>
        </Panel>

      </section>
      )}

      {active === "integrations" && (
      <section className="settings-integrations-section">
        <div className="settings-section-heading">
          <span className="eyebrow accent">INTEGRAÇÕES</span>
          <h3>Plataformas educacionais</h3>
          <p>
            Conecte a Ramuvi às plataformas usadas pela instituição. As turmas continuam únicas no Arena e recebem apenas um indicador quando existe vínculo externo.
          </p>
        </div>
        <IntegrationSettingsSummary onManage={onManageIntegrations} />
      </section>
      )}

      {active === "appearance" && (
      <section className="settings-appearance-section">
        <div className="settings-section-heading">
          <span className="eyebrow accent">APARÊNCIA</span>
          <h3>Tema da interface</h3>
          <p>Escolha como a Ramuvi deve aparecer neste navegador.</p>
        </div>

        <Panel title="Tema" subtitle="Preferência local deste dispositivo">
          <div className="theme-choice-grid" role="radiogroup" aria-label="Tema da interface">
            {([
              { id: "dark", label: "Escuro", description: "Tema padrão da Ramuvi." },
              { id: "light", label: "Claro", description: "Superfícies claras e contraste suave." },
              { id: "system", label: "Sistema", description: "Segue a preferência do sistema operacional." },
            ] as const).map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={themePreference === option.id}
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
                <span className="theme-choice-check" aria-hidden>{themePreference === option.id ? "✓" : ""}</span>
              </button>
            ))}
          </div>
          <div className="settings-theme-note">
            A preferência é salva localmente. “Sistema” acompanha automaticamente mudanças entre claro e escuro.
          </div>
        </Panel>
      </section>
      )}

      {active === "access" && (
      <section className="settings-session-section">
        <div className="settings-section-heading">
          <span className="eyebrow accent">ACESSO</span>
          <h3>Duração do acesso</h3>
          <p>Por quanto tempo o login do professor continua válido sem uso.</p>
        </div>
        <Panel title="Sessão do professor" subtitle="Vale em qualquer dispositivo">
          <TeacherSessionSettings />
        </Panel>
      </section>
      )}

      {active === "data" && (
      <section className="settings-backup-section">
        <div className="settings-section-heading">
          <span className="eyebrow accent">SEGURANÇA E DADOS</span>
          <h3>Exportação e validação de dados</h3>
          <p>Exporte os dados carregados ou valide um arquivo. A restauração não está disponível.</p>
        </div>
        <BackupView
          data={data}
          setData={setData}
          notify={notify}
          refreshClassroomDomain={refreshClassroomDomain}
        />
      </section>
      )}
      {active === "system" && (
      <section className="settings-system-section">
        <Panel title="Sistema" subtitle="Estado da persistência">
          <div className="settings-system-status">
            <span className={apiError ? "status-dot error" : "status-dot"} />
            <div>
              <strong>{apiError ? "Backend indisponível" : "Persistência operacional"}</strong>
              <small>
                {apiError
                  ? "Verifique Spring Boot e PostgreSQL."
                  : "Turmas, sessões, XP, atividades e mecânicas persistidas no backend."}
              </small>
            </div>
          </div>
          {apiError && (
            <button
              className="button ghost small settings-retry"
              onClick={() => { void refreshClassroomDomain(); }}
            >
              Tentar novamente
            </button>
          )}
        </Panel>
      </section>
      )}
      </SettingsWorkspace>
    </div>
  );
}
