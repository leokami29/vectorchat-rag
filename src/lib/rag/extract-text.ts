import { extractText } from "unpdf";
import { ALLOWED_EXTENSIONS, LIMITS } from "./limits";

export class IngestError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "IngestError";
  }
}

function extensionOf(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index >= 0 ? filename.slice(index).toLowerCase() : "";
}

export function titleFromFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "documento";
  return base.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Documento";
}

export async function extractUploadedText(
  filename: string,
  bytes: Uint8Array,
): Promise<string> {
  if (bytes.byteLength === 0) {
    throw new IngestError("El archivo está vacío.");
  }
  if (bytes.byteLength > LIMITS.maxUploadBytes) {
    throw new IngestError("El archivo supera el límite de 2 MB.");
  }

  const extension = extensionOf(filename);
  if (!ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number])) {
    throw new IngestError("Solo se aceptan archivos .txt, .md o .pdf.");
  }

  if (extension === ".pdf") {
    try {
      const result = await extractText(bytes, { mergePages: true });
      const text = result.text.trim();
      if (!text) {
        throw new IngestError("No se pudo extraer texto del PDF.");
      }
      return text;
    } catch (error) {
      if (error instanceof IngestError) {
        throw error;
      }
      throw new IngestError("No se pudo leer el PDF. Prueba con un archivo de texto.");
    }
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes).trim();
  if (!text) {
    throw new IngestError("El archivo no contiene texto legible.");
  }
  return text;
}

export function assertTextLimits(title: string, text: string): void {
  if (!title.trim()) {
    throw new IngestError("El documento necesita un título.");
  }
  if (title.trim().length > LIMITS.maxTitleChars) {
    throw new IngestError(`El título no puede superar ${LIMITS.maxTitleChars} caracteres.`);
  }
  if (!text.trim()) {
    throw new IngestError("El documento no tiene contenido.");
  }
  if (text.length > LIMITS.maxTextChars) {
    throw new IngestError(
      `El texto supera el límite de ${LIMITS.maxTextChars.toLocaleString("es")} caracteres.`,
    );
  }
}
