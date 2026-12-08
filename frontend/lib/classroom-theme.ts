import type { CSSProperties } from "react";
import type { Classroom, ClassroomThemeColor, ClassroomThemeIcon } from "./types";

// `value` is tuned for dark surfaces; `lightValue` keeps >= 4.5:1 on light
// surfaces, because the accent is also used as text (session kicker).
export const CLASSROOM_THEME_COLORS: { id: ClassroomThemeColor; label: string; value: string; lightValue: string }[] = [
  { id: "emerald", label: "Esmeralda", value: "#49d49d", lightValue: "#047857" },
  { id: "teal", label: "Turquesa", value: "#2dd4bf", lightValue: "#0f766e" },
  { id: "blue", label: "Azul", value: "#60a5fa", lightValue: "#1d4ed8" },
  { id: "indigo", label: "Índigo", value: "#818cf8", lightValue: "#4338ca" },
  { id: "violet", label: "Violeta", value: "#a78bfa", lightValue: "#6d28d9" },
  { id: "amber", label: "Âmbar", value: "#fbbf24", lightValue: "#92400e" },
  { id: "orange", label: "Laranja", value: "#fb923c", lightValue: "#9a3412" },
  { id: "rose", label: "Rosa", value: "#fb7185", lightValue: "#be123c" },
];

/** Ramuvi Symbols: original 24px outline assets, stable semantic IDs. */
export const CLASSROOM_THEME_ICONS: { id: ClassroomThemeIcon; label: string; category: string; path: string }[] = [
  { id: "code", label: "Código", category: "Desenvolvimento de software", path: "M8 6 2 12l6 6m8-12 6 6-6 6M14 4l-4 16" },
  { id: "terminal", label: "Terminal", category: "Programação e automação", path: "M3 5h18v14H3zM6 9l4 3-4 3m7 0h5" },
  { id: "database", label: "Dados", category: "Banco de dados e análise", path: "M3 6c0-2 4-3 9-3s9 1 9 3-4 3-9 3-9-1-9-3v12c0 2 4 3 9 3s9-1 9-3V6M3 12c0 2 4 3 9 3s9-1 9-3" },
  { id: "network", label: "Redes", category: "Redes e infraestrutura", path: "M9 3h6v6H9zM3 15h6v6H3zm12 0h6v6h-6zM12 9v3H6v3m6-3h6v3" },
  { id: "computer", label: "Computador", category: "Informática e tecnologia", path: "M3 4h18v13H3zM12 17v4m-5 0h10" },
  { id: "project", label: "Projetos", category: "Geral e outras áreas", path: "M12 2 22 8v8l-10 6-10-6V8zm0 0v10m-10-4 10 4 10-4m-10 4v10" },
  { id: "business", label: "Gestão", category: "Administração e negócios", path: "M3 7h18v14H3zM8 7V3h8v4M3 12h18m-11 0v2h4v-2" },
  { id: "math", label: "Matemática", category: "Matemática e raciocínio lógico", path: "M5 4h14l-8 8 8 8H5M5 4v3m0 13v-3" },
  { id: "security", label: "Segurança", category: "Segurança e vigilância", path: "M12 2 21 6v6c0 5-5 8-9 10-4-2-9-5-9-10V6zM7.5 12l3 3 6-6" },
  { id: "food", label: "Gastronomia", category: "Gastronomia e alimentação", path: "M7 15c-5 0-6-7-1-8 1-5 10-5 11 0 5 1 4 8-1 8v6H7zm0 3h9" },
  { id: "health", label: "Saúde", category: "Saúde e bem-estar", path: "M12 21 4 13C-2 6 6 1 12 8c6-7 14-2 8 5zM4 12h4l2-3 3 6 2-3h5" },
  { id: "education", label: "Educação", category: "Educação e formação", path: "M2 8 12 3l10 5-10 5zM6 10v7c3 3 9 3 12 0v-7m4-2v9" },
  { id: "design", label: "Design", category: "Comunicação e design", path: "M12 3a9 9 0 1 0 0 18c3 0 1-4 4-4h2a3 3 0 0 0 3-3c0-6-4-11-9-11zM7 10h.1M10 6h.1M15 7h.1M18 11h.1" },
  { id: "languages", label: "Idiomas", category: "Idiomas e comunicação", path: "M3 4h12v10H8l-5 4zm13 6h5v10l-4-3h-5v-1M6 7h6m-3 0v4" },
  { id: "environment", label: "Meio ambiente", category: "Meio ambiente e sustentabilidade", path: "M3 20C3 8 8 3 21 3c0 13-5 18-17 16M3 21 15 9" },
  { id: "industry", label: "Indústria", category: "Indústria e manutenção", path: "M3 21V10l6 4V8l6 4V3h6v18zM6 17h2m4 0h2m4 0h2" },
];

/** Visual presets, not persisted academic classifications. */
export const CLASSROOM_VISUAL_CATEGORIES = [
  CLASSROOM_THEME_ICONS.find(icon => icon.id === "project")!,
  ...CLASSROOM_THEME_ICONS.filter(icon => icon.id !== "project"),
].map(icon => ({ label: icon.category, icon: icon.id }));

export const CLASSROOM_ACCENT_SCOPE_CLASS = "classroom-accent-scope";

export function classroomThemePresentation(classroom: Classroom): {
  color: string;
  icon: ClassroomThemeIcon;
  style: CSSProperties;
} {
  const color = CLASSROOM_THEME_COLORS.find((option) => option.id === (classroom.themeColor ?? "emerald")) ?? CLASSROOM_THEME_COLORS[0];
  const icon = CLASSROOM_THEME_ICONS.find((option) => option.id === (classroom.themeIcon ?? "code")) ?? CLASSROOM_THEME_ICONS[0];
  return {
    color: color.value,
    icon: icon.id,
    // Inline custom properties outrank selectors, so the theme switch lives in
    // CSS (.classroom-accent-scope) and resolves --classroom-accent per theme.
    style: {
      "--classroom-accent-dark": color.value,
      "--classroom-accent-light": color.lightValue,
    } as CSSProperties,
  };
}
