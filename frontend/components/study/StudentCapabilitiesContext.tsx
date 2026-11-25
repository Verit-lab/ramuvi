"use client";

import { createContext, useContext } from "react";
import type { StudentCapabilities } from "@/lib/student-capabilities-api";

/**
 * v0.12.7 (I7): StudyShell already loads the student switches once per mount;
 * children read them here instead of asking the server again.
 * `undefined` = no StudyShell above (caller fetches itself) · `null` = loading.
 * The value lives only as long as the shell, so it is never shared across accounts.
 */
export const StudentCapabilitiesContext = createContext<StudentCapabilities | null | undefined>(undefined);

export function useShellStudentCapabilities() {
  return useContext(StudentCapabilitiesContext);
}
