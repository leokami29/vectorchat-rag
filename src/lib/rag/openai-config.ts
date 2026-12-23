export type LlmProvider = "openai" | "opencode-go" | "openrouter" | "compatible";

export interface OpenAIConfig {
  apiKey: string;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
  provider: LlmProvider;
  supportsEmbeddings: boolean;
  modelLocked: boolean;
  sessionId: string;
}

export const OPENCODE_GO_BASE_URL = "https://opencode.ai/zen/go/v1";
export const OPENCODE_GO_DEFAULT_MODEL = "kimi-k2.7-code";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const OPENROUTER_DEFAULT_MODEL = "openrouter/free";
export const OPENROUTER_FALLBACK_MODEL =
  "meta-llama/llama-3.3-70b-instruct:free";
export const OPENROUTER_HTTP_REFERER = "https://vectorchat.apps.grok.bot";
export const OPENROUTER_APP_TITLE = "VectorChat";

const OPENCODE_GO_CHAT_PREFERENCE = [
  "kimi-k2.7-code",
  "glm-5.1",
  "kimi-k3",
  "glm-5.3",
  "deepseek-v4.1-flash",
  "deepseek-v4-pro",
  "glm-5.3-flash",
  "mimo-v2.6-pro",
  "mimo-v2.6-flash",
  "kimi-k3.1-pro",
  "gpt-5.6-luna",
];

function readEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function normalizeBaseUrl(raw: string): string {
  const fallback = "https://api.openai.com/v1";
  const value = raw || fallback;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return fallback;
  }

  const local =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && local)) {
    return fallback;
  }

  return value.replace(/\/$/, "");
}

export function isOpenCodeGoKey(apiKey: string): boolean {
  return apiKey.startsWith("oc_sk_");
}

export function isOpenRouterKey(apiKey: string): boolean {
  return apiKey.startsWith("sk-or-v1-");
}

export function isChatModelId(id: string): boolean {
  return !/embedding|decision|whisper|tts|moderation|dall-e/i.test(id);
}

export function pickOpenCodeChatModel(
  available: string[],
  preferred: string,
): string | null {
  const chatModels = available.filter(isChatModelId);
  if (chatModels.includes(preferred)) {
    return preferred;
  }
  for (const candidate of OPENCODE_GO_CHAT_PREFERENCE) {
    if (chatModels.includes(candidate)) {
      return candidate;
    }
  }
  return chatModels[0] ?? null;
}

export function openCodeChatCandidates(
  available: string[],
  current: string,
): string[] {
  const chatModels = available.filter(isChatModelId);
  const ordered = [
    current,
    ...OPENCODE_GO_CHAT_PREFERENCE,
    ...chatModels,
  ];
  return [...new Set(ordered)].filter(
    (id) => id === current || chatModels.includes(id),
  );
}

export function openRouterChatCandidates(current: string): string[] {
  return [...new Set([current, OPENROUTER_FALLBACK_MODEL])];
}

export function getOpenAIConfig(): OpenAIConfig | null {
  const apiKey = readEnv("OPENAI_API_KEY");
  if (!apiKey) {
    return null;
  }

  const opencodeGo = isOpenCodeGoKey(apiKey);
  const openRouter = isOpenRouterKey(apiKey);
  const baseUrlEnv = readEnv("OPENAI_BASE_URL");
  const modelEnv = readEnv("OPENAI_CHAT_MODEL") || readEnv("OPENAI_MODEL");
  const embeddingEnv = readEnv("OPENAI_EMBEDDING_MODEL");
  const baseUrl = normalizeBaseUrl(
    baseUrlEnv ||
      (opencodeGo
        ? OPENCODE_GO_BASE_URL
        : openRouter
          ? OPENROUTER_BASE_URL
          : ""),
  );

  const provider: LlmProvider = opencodeGo
    ? "opencode-go"
    : openRouter
      ? "openrouter"
      : baseUrl.includes("api.openai.com")
        ? "openai"
        : "compatible";

  return {
    apiKey,
    baseUrl,
    chatModel:
      modelEnv ||
      (opencodeGo
        ? OPENCODE_GO_DEFAULT_MODEL
        : openRouter
          ? OPENROUTER_DEFAULT_MODEL
          : "gpt-4o-mini"),
    embeddingModel: embeddingEnv || "text-embedding-3-small",
    provider,
    supportsEmbeddings: opencodeGo
      ? Boolean(embeddingEnv)
      : openRouter
        ? false
        : true,
    modelLocked: Boolean(modelEnv),
    sessionId: crypto.randomUUID(),
  };
}

export function providerHeaders(config: OpenAIConfig): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
    "User-Agent": "VectorChat/0.1",
  };
  if (config.provider === "opencode-go") {
    headers["x-opencode-session"] = config.sessionId;
  }
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = OPENROUTER_HTTP_REFERER;
    headers["X-Title"] = OPENROUTER_APP_TITLE;
  }
  return headers;
}

async function readModelIds(response: Response): Promise<string[]> {
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json()) as {
    data?: Array<{ id?: string }>;
  };
  return (payload.data ?? [])
    .map((item) => item.id?.trim() ?? "")
    .filter(Boolean);
}

export async function listProviderModels(
  config: OpenAIConfig,
): Promise<string[]> {
  try {
    const authorized = await fetch(`${config.baseUrl}/models`, {
      headers: providerHeaders(config),
      signal: AbortSignal.timeout(8000),
    });
    const ids = await readModelIds(authorized);
    if (ids.length > 0 || config.provider !== "opencode-go") {
      return ids;
    }
    const catalog = await fetch(`${config.baseUrl}/models`, {
      headers: {
        "User-Agent": "VectorChat/0.1",
        "x-opencode-session": config.sessionId,
      },
      signal: AbortSignal.timeout(8000),
    });
    return readModelIds(catalog);
  } catch {
    return [];
  }
}
