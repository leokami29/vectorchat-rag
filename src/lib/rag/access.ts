import { getIdentity } from "../../../cursor/identity";
import { IngestError } from "./extract-text";

class RateLimitError extends Error {
  constructor() {
    super("Hay demasiadas solicitudes seguidas. Espera un minuto e inténtalo de nuevo.");
  }
}

type RateBucket = {
  count: number;
  resetAt: number;
};

const globalRate = globalThis as typeof globalThis & {
  vectorChatRate?: Map<string, RateBucket>;
};

const WINDOW_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_COOKIE = "vectorchat_sid";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LIMITS_BY_ACTION = {
  read: 60,
  chat: 12,
  ingest: 8,
  remove: 10,
} as const;

const GLOBAL_LIMITS = {
  chat: 40,
  ingest: 16,
} as const;

const GLOBAL_DAILY_LIMITS = {
  chat: 400,
  ingest: 80,
} as const;

export type GuardedAction = keyof typeof LIMITS_BY_ACTION;

export type ViewerSession = {
  sub: string;
  setCookie?: string;
};

function buckets(): Map<string, RateBucket> {
  globalRate.vectorChatRate ??= new Map();
  return globalRate.vectorChatRate;
}

function bump(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const current = buckets().get(key);
  if (!current || current.resetAt <= now) {
    buckets().set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (current.count >= limit) {
    throw new RateLimitError();
  }
  current.count += 1;
}

function assertRateLimit(viewerId: string, action: GuardedAction): void {
  bump(`${viewerId}:${action}`, LIMITS_BY_ACTION[action], WINDOW_MS);
  if (action === "chat" || action === "ingest") {
    bump(`global:${action}`, GLOBAL_LIMITS[action], WINDOW_MS);
    bump(`global-day:${action}`, GLOBAL_DAILY_LIMITS[action], DAY_MS);
  }
}

function parseCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name) {
      cookies.set(name, value);
    }
  }
  return cookies;
}

function isSessionId(value: string): boolean {
  return SESSION_ID_PATTERN.test(value);
}

function isSecureRequest(request: Request): boolean {
  if (process.env.NODE_ENV === "production") {
    return true;
  }
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded === "https") {
    return true;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function buildSessionCookie(id: string, request: Request): string {
  const parts = [
    `${SESSION_COOKIE}=${id}`,
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isSecureRequest(request)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

function resolveAnonymousViewer(request: Request): ViewerSession {
  const existing = parseCookies(request.headers.get("cookie")).get(SESSION_COOKIE);
  if (existing && isSessionId(existing)) {
    return { sub: `anon:${existing}` };
  }
  const id = crypto.randomUUID();
  return {
    sub: `anon:${id}`,
    setCookie: buildSessionCookie(id, request),
  };
}

export async function requireViewer(
  request: Request,
  action: GuardedAction,
): Promise<ViewerSession | Response> {
  const identity = await getIdentity(request);
  const viewer =
    identity.verified && !identity.simulated
      ? { sub: identity.sub }
      : resolveAnonymousViewer(request);

  try {
    assertRateLimit(viewer.sub, action);
  } catch (error) {
    if (error instanceof RateLimitError) {
      return privateJson({ error: error.message }, 429, viewer);
    }
    throw error;
  }

  return viewer;
}

export function publicError(error: unknown, fallback: string): string {
  if (error instanceof IngestError) {
    return error.message;
  }
  return fallback;
}

export function withViewerHeaders(
  init: HeadersInit | undefined,
  viewer?: ViewerSession,
): Headers {
  const headers = new Headers(init);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "private, no-store");
  }
  if (viewer?.setCookie) {
    headers.append("Set-Cookie", viewer.setCookie);
  }
  return headers;
}

export function privateJson(
  data: unknown,
  status = 200,
  viewer?: ViewerSession,
): Response {
  return Response.json(data, {
    status,
    headers: withViewerHeaders(undefined, viewer),
  });
}
