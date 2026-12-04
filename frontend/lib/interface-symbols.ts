/** Ramuvi Interface v1 — 24×24, 1.75px rounded outline. */
export const INTERFACE_SYMBOLS = {
  people: "M16 21v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 4a4 4 0 0 1 0 7m1 3a5 5 0 0 1 3 5v2",
  entry: "M14 4h6v16h-6M3 12h12m-4-4 4 4-4 4",
  history: "M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4-1v5l3 2",
  identity: "M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h5",
  study: "M12 6v15M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2z",
  chevron: "m9 6 6 6-6 6",
  back: "M19 12H5m7-7-7 7 7 7",
  profile: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM3 21v-2a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6v2",
  appearance: "M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-1-1 0-3 2-3h3a2 2 0 0 0 2-2 9 9 0 0 0-9-9ZM7 11h.01M10 7h.01M15 7h.01M18 10h.01",
  security: "M12 3 21 7v5c0 5-4 8-9 10-5-2-9-5-9-10V7l9-4ZM8 12l3 3 5-6",
  integrations: "M8 3v5m8-5v5M6 8h12v3a6 6 0 0 1-12 0V8Zm6 9v4h5",
  data: "M4 6a8 3 0 0 1 16 0v12a8 3 0 0 1-16 0V6Zm0 0a8 3 0 0 0 16 0M4 12a8 3 0 0 0 16 0",
  system: "M3 12h4l3-7 4 14 3-7h4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  validate: "M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 14l3 3 5-6",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
  light: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-4v1m0 16v1M3 12h1m16 0h1M5.6 5.6l1 1m10.8 10.8 1 1m-12.8 0 1-1M17.4 6.6l1-1",
  dark: "M20.8 15A9 9 0 0 1 9 3.2 9 9 0 1 0 20.8 15Z",
  device: "M3 4h18v13H3zM12 17v4m-5 0h10",
  logout: "M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4",
  check: "m5 12 4 4L19 6",
  sort: "M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4",
  refresh: "M20 8a8 8 0 1 0 .1 8M20 3v5h-5"
} as const;
export type InterfaceSymbolId = keyof typeof INTERFACE_SYMBOLS;
