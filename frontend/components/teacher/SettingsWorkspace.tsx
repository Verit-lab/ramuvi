import type { ReactNode } from "react";

export function SettingsWorkspace<T extends string>({ sections, active, onSelect, label, children, contentId }: {
  sections: readonly { id: T; label: string; group: string }[];
  active: T;
  onSelect: (id: T) => void;
  label: string;
  children: ReactNode;
  contentId: string;
}) {
  return (
    <div className="classroom-settings-grid">
      <nav className="classroom-settings-navigation" aria-label={label}>
        {[...new Set(sections.map(section => section.group))].map(group => (
          <div className="classroom-settings-navigation-group" key={group}>
            <span className="classroom-settings-navigation-label">{group}</span>
            {sections.filter(section => section.group === group).map(section => (
              <button key={section.id} type="button" aria-controls={contentId}
                className={active === section.id ? "classroom-settings-navigation-link active" : "classroom-settings-navigation-link"}
                aria-current={active === section.id ? "page" : undefined}
                onClick={() => onSelect(section.id)}>{section.label}</button>
            ))}
          </div>
        ))}
      </nav>
      <div className="classroom-settings-main" id={contentId}>{children}</div>
    </div>
  );
}
