"use client";

import { useCallback, useState } from "react";
import type { ArenaDynamic, ArenaTool } from "./arena-types";

export function useArenaToolState() {
  const [activeDynamic, setActiveDynamic] = useState<ArenaDynamic>("draw");
  const [activeTool, setActiveTool] = useState<ArenaTool>(null);
  const [drawSettingsOpen, setDrawSettingsOpen] = useState(false);
  const [sessionQrOpen, setSessionQrOpen] = useState(false);

  function selectDynamic(dynamic: ArenaDynamic) {
    setActiveDynamic(dynamic);
    setActiveTool(null);
    setDrawSettingsOpen(false);
  }

  function selectTool(tool: ArenaTool) {
    setDrawSettingsOpen(false);
    setActiveTool(tool);
  }

  function closeTool() {
    setActiveTool(null);
  }

  function resetNavigation(dynamic: ArenaDynamic = "draw") {
    setActiveDynamic(dynamic);
    setActiveTool(null);
    setDrawSettingsOpen(false);
    setSessionQrOpen(false);
  }

  const closeSessionQr = useCallback(() => setSessionQrOpen(false), []);
  return {
    activeDynamic,
    activeTool,
    drawSettingsOpen,
    sessionQrOpen,
    selectDynamic,
    selectTool,
    closeTool,
    resetNavigation,
    openDrawSettings: () => { setActiveTool(null); setDrawSettingsOpen(value => !value); },
    closeDrawSettings: () => setDrawSettingsOpen(false),
    openSessionQr: () => setSessionQrOpen(true),
    closeSessionQr,
  };
}
