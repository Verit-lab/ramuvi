export type ThemePreference = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "arena-dev-theme";
/**
 * v0.14 (I1/C4.3): "system" resolves to light unless the OS explicitly asks for dark.
 * Without a preference, without matchMedia (SSR) or with blocked storage the result is light.
 */
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export function loadThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "dark" || value === "light" || value === "system" ? value : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === "dark" || preference === "light") return preference;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
  return window.matchMedia(DARK_SCHEME_QUERY).matches ? "dark" : "light";
}

export function applyThemePreference(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

export function saveThemePreference(preference: ThemePreference): ResolvedTheme {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  }
  return applyThemePreference(preference);
}

/**
 * Inline script executed before the first paint (app/layout.tsx). Same rule as
 * resolveTheme; kept here so the boot and the runtime cannot drift apart.
 */
export const THEME_BOOT_SCRIPT = `(function(){var d=document.documentElement;var p='system';try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');if(s==='dark'||s==='light'||s==='system')p=s;}catch(e){}var r=p;if(p==='system'){r='light';try{if(window.matchMedia&&window.matchMedia('${DARK_SCHEME_QUERY}').matches)r='dark';}catch(e){}}d.dataset.theme=r;d.dataset.themePreference=p;d.style.colorScheme=r;})();`;
