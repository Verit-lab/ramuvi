export type ClassroomArenaCtaTone = "start" | "resume" | "disabled";

export type ClassroomArenaCta = {
  eyebrow: string;
  title: string;
  description: string;
  buttonLabel: string;
  disabled: boolean;
  live: boolean;
  tone: ClassroomArenaCtaTone;
  icon: string;
};

export function classroomArenaCtaState(
  classroomActive: boolean,
  sessionTitle?: string | null,
): ClassroomArenaCta {
  if (!classroomActive) {
    return {
      eyebrow: "TURMA INATIVA",
      title: "Arena indisponível",
      description: "O histórico continua disponível, mas novas sessões ficam bloqueadas enquanto a turma estiver inativa.",
      buttonLabel: "Arena indisponível",
      disabled: true,
      live: false,
      tone: "disabled",
      icon: "•",
    };
  }

  if (sessionTitle) {
    return {
      eyebrow: "SESSÃO EM ANDAMENTO",
      title: sessionTitle,
      description: "",
      buttonLabel: "Retomar sessão",
      disabled: false,
      live: true,
      tone: "resume",
      icon: "↗",
    };
  }

  return {
    eyebrow: "ARENA",
    title: "Nenhuma sessão ativa",
    description: "",
    buttonLabel: "Abrir Arena",
    disabled: false,
    live: false,
    tone: "start",
    icon: "▶",
  };
}
