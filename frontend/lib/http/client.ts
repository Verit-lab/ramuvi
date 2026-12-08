import { apiFetch } from "../auth-api";
import { HttpApiError, type ApiErrorBody } from "./errors";

export type ApiErrorFactory = (
  message: string,
  status: number,
  fields?: Record<string, string>,
) => Error;

export type ApiRequestOptions = {
  credentials?: RequestCredentials;
  errorMessage?: string | ((status: number) => string);
  errorFactory?: ApiErrorFactory;
};

function fallbackMessage(value: ApiRequestOptions["errorMessage"], status: number) {
  if (typeof value === "function") return value(status);
  return value ?? `Falha na API (${status}).`;
}

function nonBlankString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

async function readErrorBody(response: Response): Promise<ApiErrorBody | undefined> {
  try {
    const raw: unknown = await response.json();
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
    const body = raw as Record<string, unknown>;
    const fieldValues = body.fields;
    const fields =
      typeof fieldValues === "object" && fieldValues !== null && !Array.isArray(fieldValues)
        ? Object.fromEntries(
            Object.entries(fieldValues).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string" &&
                !["__proto__", "constructor", "prototype"].includes(entry[0]),
            ),
          )
        : undefined;
    return { message: nonBlankString(body.message), detail: nonBlankString(body.detail), fields };
  } catch {
    return undefined;
  }
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  options: ApiRequestOptions = {},
): Promise<T> {
  const response = await apiFetch(path, init, options.credentials ?? "include");

  if (!response.ok) {
    const body = await readErrorBody(response);
    const message =
      body?.message ?? body?.detail ?? fallbackMessage(options.errorMessage, response.status);
    if (options.errorFactory) {
      throw options.errorFactory(message, response.status, body?.fields);
    }
    throw new HttpApiError(message, response.status, body?.fields);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
