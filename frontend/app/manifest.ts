import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: "Jornadas de aprendizagem, atividades interativas e participação em sessões da Arena.",
    start_url: "/join",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#171a1c",
    theme_color: "#171a1c",
    lang: "pt-BR",
    icons: [
      { src: "/icons/ramuvi.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/ramuvi-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/ramuvi-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/ramuvi-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
