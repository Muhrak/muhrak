import type { ZodType } from "zod";

/**
 * The one place the web app talks to the Muhrak API.
 * Every response is parsed with a Zod schema from src/schemas (a copy of
 * the API's apps/api/src/schemas), so a
 * change on the API side shows up as a clear error here, not a broken page.
 */

/**
 * Same-origin path. next.config.ts proxies /api/* to the API, so the
 * browser talks only to this site: the session cookie is first-party,
 * SameSite=Strict works, and the CSP can stay at connect-src 'self'.
 */
const API_URL = "/api";

/** Fired on window when any API call answers 503 `maintenance`. */
export const MAINTENANCE_EVENT = "muhrak:maintenance";

export interface ApiFieldError {
  path: string;
  message: string;
}

/** Error returned by the API: `{ error: { code, message, details } }`. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors: ApiFieldError[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Send these bytes as the body instead of JSON (an image for the admin console's manufacturers, 11 Dec 2026). */
  rawBody?: { contentType: string; data: Blob };
  accessToken?: string;
}

function isFieldErrorList(value: unknown): value is ApiFieldError[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as ApiFieldError).path === "string" &&
        typeof (item as ApiFieldError).message === "string",
    )
  );
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.rawBody) headers["Content-Type"] = options.rawBody.contentType;
  else if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: options.rawBody ? options.rawBody.data : options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "network_error", "Could not reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const error =
      typeof payload === "object" && payload !== null && "error" in payload
        ? (payload as { error: { code?: unknown; message?: unknown; details?: unknown } }).error
        : undefined;
    // The API is in maintenance for this part of the site: tell the
    // maintenance gate (features/maintenance) to re-check the status now.
    if (response.status === 503 && error?.code === "maintenance" && typeof window !== "undefined") {
      window.dispatchEvent(new Event(MAINTENANCE_EVENT));
    }
    throw new ApiError(
      response.status,
      typeof error?.code === "string" ? error.code : "unknown_error",
      typeof error?.message === "string" ? error.message : "Something went wrong",
      isFieldErrorList(error?.details) ? error.details : [],
    );
  }

  return response;
}

/** Call an endpoint that returns JSON and parse it with `schema`. */
export async function apiRequest<T>(path: string, schema: ZodType<T>, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);
  return schema.parse(await response.json());
}

/** Call an endpoint that returns no body (204). */
export async function apiRequestNoContent(path: string, options: RequestOptions = {}): Promise<void> {
  await send(path, options);
}

/** Call an endpoint that returns a file (e.g. a quotation PDF): the bytes and the file name the API suggests. */
export async function apiRequestFile(path: string, options: RequestOptions = {}): Promise<{ blob: Blob; filename: string | null }> {
  const response = await send(path, options);
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1] ?? null };
}
