import { CLASSROOM_THEME_ICONS } from "@/lib/classroom-theme";
import type { ClassroomThemeIcon } from "@/lib/types";

/** Decorative brand symbol. Accessible names belong to the surrounding control. */
export function ClassroomSymbol({ icon, size = "1em" }: { icon: ClassroomThemeIcon; size?: string | number }) {
  const asset = CLASSROOM_THEME_ICONS.find(entry => entry.id === icon) ?? CLASSROOM_THEME_ICONS[0];
  return <svg data-classroom-symbol={asset.id} aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={asset.path} /></svg>;
}
