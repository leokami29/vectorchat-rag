import {
  privateJson,
  publicError,
  requireViewer,
  type ViewerSession,
} from "@/lib/rag/access";
import {
  extractUploadedText,
  IngestError,
  titleFromFilename,
} from "@/lib/rag/extract-text";
import { LIMITS } from "@/lib/rag/limits";
import {
  ingestDocument,
  listDocuments,
  parseChunkOptions,
} from "@/lib/rag/runtime";

function errorResponse(error: unknown, viewer?: ViewerSession) {
  if (error instanceof IngestError) {
    return privateJson({ error: error.message }, error.status, viewer);
  }
  return privateJson(
    { error: publicError(error, "No se pudo completar la operación.") },
    500,
    viewer,
  );
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request, "read");
  if (viewer instanceof Response) {
    return viewer;
  }

  try {
    const documents = await listDocuments(viewer.sub);
    return privateJson({ documents }, 200, viewer);
  } catch (error) {
    return errorResponse(error, viewer);
  }
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request, "ingest");
  if (viewer instanceof Response) {
    return viewer;
  }

  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        throw new IngestError("Adjunta un archivo .txt, .md o .pdf.");
      }
      if (file.size > LIMITS.maxUploadBytes) {
        throw new IngestError("El archivo supera el límite de 2 MB.");
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const text = await extractUploadedText(file.name, bytes);
      const titleField = String(form.get("title") ?? "").trim();
      const options = parseChunkOptions(form.get("chunkSize"), form.get("overlap"));
      const document = await ingestDocument(
        {
          title: titleField || titleFromFilename(file.name),
          sourceName: file.name.split(/[/\\]/).pop() ?? "archivo",
          content: text,
          ...options,
        },
        viewer.sub,
      );
      return privateJson({ document }, 201, viewer);
    }

    const body = (await request.json()) as {
      title?: string;
      text?: string;
      chunkSize?: number;
      overlap?: number;
    };
    const options = parseChunkOptions(body.chunkSize, body.overlap);
    const document = await ingestDocument(
      {
        title: body.title ?? "",
        sourceName: "texto-pegado",
        content: body.text ?? "",
        ...options,
      },
      viewer.sub,
    );
    return privateJson({ document }, 201, viewer);
  } catch (error) {
    return errorResponse(error, viewer);
  }
}
