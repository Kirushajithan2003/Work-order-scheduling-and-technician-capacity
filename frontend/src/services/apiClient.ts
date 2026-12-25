import type { ApiErrorDetail, ApiErrorPayload } from "@/types/api";

const TOKEN_STORAGE_KEY = "fieldops_token";
const API_BASE_URL = (
  import.meta.env.VITE_API_URL?.trim() ||
  (import.meta.env.DEV ? "/api" : "http://localhost:4000")
).replace(/\/+$/, "");

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];

  constructor(
    status: number,
    message: string,
    code = "API_ERROR",
    details?: ApiErrorDetail[]
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const payload = parsed as ApiErrorPayload | null;
    if (response.status >= 502 && !payload?.error?.message) {
      throw new ApiClientError(
        response.status,
        "Unable to reach backend API server on http://localhost:4000. Run 'npm run dev' from the project root.",
        "BACKEND_UNREACHABLE"
      );
    }
    const message =
      payload?.error?.message || `Request failed with status ${response.status}`;
    const code = payload?.error?.code || "API_ERROR";
    const details = Array.isArray(payload?.error?.details)
      ? (payload.error.details as ApiErrorDetail[])
      : undefined;

    throw new ApiClientError(response.status, message, code, details);
  }

  return parsed as T;
}
