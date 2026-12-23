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
    const status = await getEngineStatus(viewer.sub);
    return privateJson(
      { ...status, starterQuestions: STARTER_QUESTIONS },
      200,
      viewer,
    );
  } catch (error) {
    if (error instanceof IngestError) {
      return privateJson({ error: error.message }, error.status, viewer);
    }
    return privateJson(
      { error: "No se pudo leer el estado del motor." },
      500,
      viewer,
    );
  }
}
