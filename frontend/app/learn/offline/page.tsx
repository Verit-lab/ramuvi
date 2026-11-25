import type { Metadata } from "next";
import OfflineJourneys from "@/components/offline/OfflineJourneys";

export const metadata: Metadata = {
  title: "Jornadas offline",
  robots: { index: false, follow: false },
};

/**
 * Offline Journeys reader (v0.13.0 I8, ADR-0083). Fully client-side and prerendered, so the
 * Service Worker can serve it without a network; it reads only encrypted local packages.
 */
export default function OfflineJourneysPage() {
  return <OfflineJourneys />;
}
