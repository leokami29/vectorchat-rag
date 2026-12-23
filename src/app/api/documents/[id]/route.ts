import { privateJson, requireViewer } from "@/lib/rag/access";
import { IngestError } from "@/lib/rag/extract-text";
import { deleteCustomDocument, getDocumentDetail } from "@/lib/rag/runtime";

function errorResponse(error: unknown) {
  if (error instanceof IngestError) {
    return privateJson({ error: error.message }, error.status);
  }
  const message =
    error instanceof Error ? error.message : "No se pudo completar la operación.";
  return privateJson({ error: message }, 500);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request, "read");
  if (viewer instanceof Response) {
    return viewer;
  }

  try {
    const { id } = await params;
    const detail = await getDocumentDetail(id);
    if (!detail) {
      return privateJson({ error: "El documento no existe." }, 404);
    }
    return privateJson(detail);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request, "remove");
  if (viewer instanceof Response) {
    return viewer;
  }

  try {
    const { id } = await params;
    await deleteCustomDocument(id);
    return privateJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
