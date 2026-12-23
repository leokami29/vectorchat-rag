import { connection } from "next/server";
import { privateJson, requireViewer } from "@/lib/rag/access";
import { IngestError } from "@/lib/rag/extract-text";
import { getEngineStatus } from "@/lib/rag/runtime";
import { STARTER_QUESTIONS } from "@/lib/rag/starters";

export async function GET(request: Request) {
  await connection();
  const viewer = await requireViewer(request, "read");
  if (viewer instanceof Response) {
    return viewer;
  }

  try {
    const status = await getEngineStatus();
    return privateJson({ ...status, starterQuestions: STARTER_QUESTIONS });
  } catch (error) {
    if (error instanceof IngestError) {
      return privateJson({ error: error.message }, error.status);
    }
    const message =
      error instanceof Error ? error.message : "No se pudo leer el estado del motor.";
    return privateJson({ error: message }, 500);
  }
}
