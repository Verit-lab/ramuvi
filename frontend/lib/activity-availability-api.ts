import { apiRequest } from "./http/client";

export type AvailabilityState = "DRAFT" | "SCHEDULED" | "AVAILABLE" | "CLOSED" | "REVOKED";
export type ActivityAvailability = {
  state: AvailabilityState;
  publishedAt: string | null;
  opensAt: string | null;
  closesAt: string | null;
  revokedAt: string | null;
  version: number | null;
  canPublish: boolean;
  serverNow: string;
};
const path = (id: string) => `/api/activities/${encodeURIComponent(id)}/availability`;

export function fetchAvailability(id: string, signal?: AbortSignal) {
  return apiRequest<ActivityAvailability>(path(id), {cache:"no-store",signal});
}
export function publishAvailability(id: string, opensAt: string | null, closesAt: string | null, signal?: AbortSignal) {
  return apiRequest<ActivityAvailability>(path(id)+"/publish",{method:"POST",body:JSON.stringify({opensAt,closesAt}),signal});
}
export function revokeAvailability(id: string, version: number, signal?: AbortSignal) {
  return apiRequest<ActivityAvailability>(path(id)+"/revoke",{method:"POST",body:JSON.stringify({version}),signal});
}

/** Browser-local datetime to an explicit UTC instant; reject nonexistent local times. */
export function availabilityInstant(value: string): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Informe uma data e hora válidas.");
  const d = new Date(value);
  const local = (n: number) => String(n).padStart(2,"0");
  const normalized = `${d.getFullYear()}-${local(d.getMonth()+1)}-${local(d.getDate())}T${local(d.getHours())}:${local(d.getMinutes())}`;
  if (!Number.isFinite(d.getTime()) || normalized !== value) throw new Error("Informe uma data e hora válidas no fuso local.");
  // An overlap at a daylight-saving transition can represent two instants.
  // Require an unambiguous minute rather than silently selecting one.
  for (let minutes = 1; minutes <= 180; minutes++) {
    const other = new Date(d.getTime()+minutes*60000);
    if(other.getTimezoneOffset() !== d.getTimezoneOffset()
        && other.getFullYear() === d.getFullYear() && other.getMonth() === d.getMonth()
        && other.getDate() === d.getDate() && other.getHours() === d.getHours()
        && other.getMinutes() === d.getMinutes()) throw new Error("Horário ambíguo no fuso local. Escolha outro horário.");
  }
  return d.toISOString();
}
