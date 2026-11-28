// Typed fetch layer over the FastAPI backend. Base is the relative "/api" prefix so the
// same code works in dev (Vite proxies /api → :8001) and behind a single origin in prod.
// Logged-in requests carry the Supabase access token; /public/* customer calls never do.
import { getAccessToken } from "./supabase";

const BASE = "/api";

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`request failed with ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

type JsonBody = unknown;

async function authHeaders(path: string): Promise<Record<string, string>> {
  if (path.startsWith("/public") || path.startsWith("/config")) return {};
  const token = await getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function send(method: string, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = { ...(await authHeaders(path)), ...((init.headers as Record<string, string>) ?? {}) };
  const res = await fetch(`${BASE}${path}`, { ...init, method, headers });
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new ApiError(res.status, errBody);
  }
  return res;
}

async function request<T>(method: string, path: string, body?: JsonBody): Promise<T> {
  const res = await send(method, path, {
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body?: JsonBody) => request<T>("POST", path, body ?? null);
export const apiPut = <T>(path: string, body?: JsonBody) => request<T>("PUT", path, body ?? null);
export const apiPatch = <T>(path: string, body?: JsonBody) => request<T>("PATCH", path, body ?? null);
export const apiDelete = <T>(path: string) => request<T>("DELETE", path);

export async function apiUpload<T>(path: string, file: File): Promise<T> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await send("POST", path, { body: fd });
  return (await res.json()) as T;
}

export async function apiBlob(path: string): Promise<Blob> {
  const res = await send("GET", path);
  return res.blob();
}

// Human-readable message from any thrown error (FastAPI detail string, {code,message}, or 422 list).
export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    const d = body?.detail;
    if (typeof d === "string") return d;
    if (d && typeof d === "object" && "message" in d) return String((d as { message: string }).message);
    if (Array.isArray(d) && d[0]?.msg) return `${d[0].loc?.slice(-1)[0] ?? "Field"}: ${d[0].msg}`;
    if (err.status >= 500) return "Server error. Please try again in a moment.";
  }
  if (err instanceof TypeError) return "Network problem. Check your connection and try again.";
  return fallback;
}

export function errorCode(err: unknown): string | null {
  if (err instanceof ApiError) {
    const d = (err.body as { detail?: unknown } | null)?.detail;
    if (d && typeof d === "object" && "code" in d) return String((d as { code: string }).code);
  }
  return null;
}
