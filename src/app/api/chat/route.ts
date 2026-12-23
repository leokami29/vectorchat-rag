import { requireViewer, withViewerHeaders } from "@/lib/rag/access";
import { IngestError } from "@/lib/rag/extract-text";
import { LIMITS } from "@/lib/rag/limits";
import {
  parseRetrievalOptions,
  retrieveChunks,
  streamAnswer,
} from "@/lib/rag/runtime";
import type { ChatTurn } from "@/lib/rag/types";

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request, "chat");
  if (viewer instanceof Response) {
    return viewer;
  }

  try {
    const body = (await request.json()) as {
      message?: string;
      topK?: number;
      threshold?: number;
      history?: ChatTurn[];
    };

    const message = body.message?.trim() ?? "";
    if (!message) {
      throw new IngestError("Escribe una pregunta.");
    }
    if (message.length > LIMITS.maxMessageChars) {
      throw new IngestError(
        `La pregunta no puede superar ${LIMITS.maxMessageChars} caracteres.`,
      );
    }

    const options = parseRetrievalOptions(body.topK, body.threshold);
    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (turn) =>
              (turn.role === "user" || turn.role === "assistant") &&
              typeof turn.content === "string",
          )
          .slice(-6)
          .map((turn) => ({
            role: turn.role,
            content: turn.content.slice(0, LIMITS.maxMessageChars),
          }))
      : [];

    const chunks = await retrieveChunks(
      message,
      options.topK,
      options.threshold,
      viewer.sub,
    );

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        const send = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(sse(event, data)));
        };

        try {
          send("retrieval", {
            chunks,
            topK: options.topK,
            threshold: options.threshold,
          });
          for await (const token of streamAnswer({
            question: message,
            history,
            chunks,
          })) {
            send("token", { text: token });
          }
          send("done", { ok: true });
        } catch {
          send("error", { error: "No se pudo generar la respuesta." });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: withViewerHeaders(
        {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "private, no-store",
        },
        viewer,
      ),
    });
  } catch (error) {
    if (error instanceof IngestError) {
      return Response.json(
        { error: error.message },
        {
          status: error.status,
          headers: withViewerHeaders(undefined, viewer),
        },
      );
    }
    return Response.json(
      { error: "No se pudo iniciar el chat." },
      {
        status: 500,
        headers: withViewerHeaders(undefined, viewer),
      },
    );
  }
}
