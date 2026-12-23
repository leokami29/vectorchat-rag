import { requireIdentity } from "../../../cursor/identity";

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

const LIMITS_BY_ACTION = {
  read: 60,
  chat: 12,
  ingest: 8,
  remove: 10,
} as const;

export type GuardedAction = keyof typeof LIMITS_BY_ACTION;

function buckets(): Map<string, RateBucket> {
  globalRate.vectorChatRate ??= new Map();
  return globalRate.vectorChatRate;
}

function assertRateLimit(viewerId: string, action: GuardedAction): void {
  const now = Date.now();
  const key = `${viewerId}:${action}`;
  const current = buckets().get(key);
  if (!current || current.resetAt <= now) {
    buckets().set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  if (current.count >= LIMITS_BY_ACTION[action]) {
    throw new RateLimitError();
  }
  current.count += 1;
}

export async function requireViewer(request: Request, action: GuardedAction) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return identity;
  }
  try {
    assertRateLimit(identity.sub, action);
  } catch (error) {
    if (error instanceof RateLimitError) {
      return privateJson({ error: error.message }, 429);
    }
    throw error;
  }
  return identity;
}

export function privateJson(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
