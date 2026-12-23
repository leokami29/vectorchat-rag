import {
  privateJson,
  publicError,
  requireViewer,
  type ViewerSession,
} from "@/lib/rag/access";
import { IngestError } from "@/lib/rag/extract-text";
import { deleteCustomDocument, getDocumentDetail } from "@/lib/rag/runtime";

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
    const detail = await getDocumentDetail(id, viewer.sub);
    if (!detail) {
      return privateJson({ error: "El documento no existe." }, 404, viewer);
    }
    return privateJson(detail, 200, viewer);
  } catch (error) {
    return errorResponse(error, viewer);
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
    await deleteCustomDocument(id, viewer.sub);
    return privateJson({ ok: true }, 200, viewer);
  } catch (error) {
    return errorResponse(error, viewer);
  }
}
