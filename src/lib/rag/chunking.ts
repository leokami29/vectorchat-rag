export interface ChunkOptions {
  chunkSize: number;
  overlap: number;
}

/**
 * Parte el texto en fragmentos con solapamiento.
 * Intenta cortar en un límite de párrafo u oración cuando el corte
 * queda en la segunda mitad de la ventana.
 */
export function chunkText(text: string, options: ChunkOptions): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\t/g, " ").trim();
  if (!normalized) {
    return [];
  }

  const chunkSize = Math.max(1, Math.floor(options.chunkSize));
  const overlap = Math.max(0, Math.min(Math.floor(options.overlap), chunkSize - 1));
  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);

    if (end < normalized.length) {
      const window = normalized.slice(start, end);
      const breakAt = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("\n"),
      );
      if (breakAt >= Math.floor(chunkSize * 0.5)) {
        end = start + breakAt + 1;
      } else {
        const spaceAt = window.lastIndexOf(" ");
        if (spaceAt >= Math.floor(chunkSize * 0.5)) {
          end = start + spaceAt;
        }
      }
    }

    const piece = normalized.slice(start, end).trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }

    if (end >= normalized.length) {
      break;
    }

    const nextStart = end - overlap;
    start = nextStart <= start ? end : nextStart;
  }

  return chunks;
}
