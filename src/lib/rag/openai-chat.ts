import { providerHeaders, type OpenAIConfig } from "./openai-config";
import type { ChatTurn, RetrievedChunk } from "./types";

function buildContext(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) {
    return "No hay fragmentos recuperados.";
  }

  return chunks
    .map(
      (chunk) =>
        `[${chunk.citation}] Documento: ${chunk.documentTitle} | Fragmento: ${chunk.chunkIndex + 1} | Similitud: ${(chunk.similarity * 100).toFixed(1)}%\n${chunk.content}`,
    )
    .join("\n\n");
}

const SYSTEM_PROMPT = `Eres VectorChat, un asistente RAG en español.
Responde únicamente con información presente en los fragmentos recuperados.
Cita cada afirmación con el marcador del fragmento, por ejemplo [1] o [2].
Si los fragmentos no alcanzan para responder, dilo con claridad y no inventes datos.
Sé concreto, profesional y breve.`;

export async function* streamOpenAIAnswer(options: {
  config: OpenAIConfig;
  question: string;
  history: ChatTurn[];
  chunks: RetrievedChunk[];
}): AsyncGenerator<string> {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "system",
      content: `Fragmentos recuperados:\n\n${buildContext(options.chunks)}`,
    },
    ...options.history.slice(-6).map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
    { role: "user", content: options.question },
  ];

  const response = await fetch(`${options.config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: providerHeaders(options.config),
    body: JSON.stringify({
      model: options.config.chatModel,
      stream: true,
      temperature: 0.2,
      messages,
    }),
  });

  if (!response.ok || !response.body) {
    const detail = await response.text();
    const hint =
      response.status === 429
        ? " rate limit"
        : response.status === 401 || response.status === 403
          ? " unauthorized"
          : "";
    throw new Error(
      detail.slice(0, 280) ||
        `El proveedor de chat respondió ${response.status}.${hint}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) {
        continue;
      }
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") {
        return;
      }
      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const token = parsed.choices?.[0]?.delta?.content;
        if (token) {
          yield token;
        }
      } catch {
        // Ignora líneas SSE incompletas o de keep-alive.
      }
    }
  }
}
