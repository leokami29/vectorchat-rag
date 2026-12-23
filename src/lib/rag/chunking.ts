export interface ChunkOptions {
  chunkSize: number;
  overlap: number;
}

function isWhitespace(char: string | undefined): boolean {
  return Boolean(char && /\s/.test(char));
}

/**
 * Ajusta el inicio de un fragmento al borde de una palabra.
 * Si el índice cae a mitad de palabra, elige el límite de espacio
 * más cercano (preferencia por avanzar) sin quedarse atrás del
 * inicio anterior ni entrar en bucle.
 */
function alignChunkStart(
  text: string,
  index: number,
  previousStart: number,
  hardEnd: number,
): number {
  let cursor = Math.min(Math.max(index, previousStart + 1), hardEnd);

  while (cursor < hardEnd && isWhitespace(text[cursor])) {
    cursor += 1;
  }

  if (cursor >= hardEnd) {
    return hardEnd;
  }

  const midWord =
    cursor > 0 &&
    !isWhitespace(text[cursor - 1]) &&
    !isWhitespace(text[cursor]);

  if (!midWord) {
    return cursor;
  }

  let forward = cursor;
  while (forward < hardEnd && !isWhitespace(text[forward])) {
    forward += 1;
  }
  while (forward < hardEnd && isWhitespace(text[forward])) {
    forward += 1;
  }

  let back = cursor;
  while (back > previousStart && !isWhitespace(text[back - 1])) {
    back -= 1;
  }

  if (forward < hardEnd && forward - cursor <= cursor - back) {
    return forward > previousStart ? forward : hardEnd;
  }

  if (back > previousStart) {
    return back;
  }

  return forward > previousStart && forward <= hardEnd ? forward : hardEnd;
}

/**
 * Parte el texto en fragmentos con solapamiento.
 * Intenta cortar en un límite de párrafo u oración cuando el corte
 * queda en la segunda mitad de la ventana, y alinea el siguiente
 * inicio al borde de una palabra.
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
    if (nextStart <= start) {
      start = end;
      continue;
    }

    const aligned = alignChunkStart(normalized, nextStart, start, end);
    start = aligned > start ? aligned : end;
  }

  return chunks;
}
