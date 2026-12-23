import type { RetrievedChunk } from "./types";
import { splitSentences, tokenizeWords } from "./text";

interface ScoredSentence {
  text: string;
  citation: number;
  score: number;
  order: number;
}

function sentenceScore(
  questionTokens: string[],
  sentence: string,
  similarity: number,
  tokenWeight: Map<string, number>,
): number {
  const sentenceTokens = new Set(tokenizeWords(sentence));
  if (questionTokens.length === 0 || sentenceTokens.size === 0) {
    return similarity * 0.2;
  }

  let weighted = 0;
  let matched = 0;
  for (const token of questionTokens) {
    if (sentenceTokens.has(token)) {
      matched += 1;
      weighted += tokenWeight.get(token) ?? 0;
    }
  }

  const maxWeight = questionTokens.reduce(
    (sum, token) => sum + (tokenWeight.get(token) ?? 0),
    0,
  );
  const coverage = maxWeight === 0 ? 0 : weighted / maxWeight;
  const numericBoost = /\d/.test(sentence) && matched > 0 ? 0.04 : 0;

  return coverage * 0.8 + similarity * 0.16 + numericBoost;
}

/**
 * Sintetizador de demo: responde solo con oraciones de los fragmentos
 * recuperados y añade citas [n] verificables en el inspector.
 */
export function synthesizeGroundedAnswer(
  question: string,
  chunks: RetrievedChunk[],
): string {
  if (chunks.length === 0) {
    return [
      "No encontré fragmentos con similitud suficiente en la base de conocimiento.",
      "Prueba a bajar el umbral, subir Top-K o reformular la pregunta con términos que aparezcan en los documentos indexados.",
    ].join(" ");
  }

  const questionTokens = tokenizeWords(question);
  const candidates: ScoredSentence[] = [];
  let order = 0;

  for (const chunk of chunks) {
    const sentences = splitSentences(chunk.content);
    const source = sentences.length > 0 ? sentences : [chunk.content.trim()];
    for (const sentence of source) {
      candidates.push({
        text: sentence,
        citation: chunk.citation,
        score: 0,
        order,
      });
      order += 1;
    }
  }

  const tokenWeight = new Map<string, number>();
  for (const token of questionTokens) {
    const hits = candidates.filter((candidate) =>
      tokenizeWords(candidate.text).includes(token),
    ).length;
    tokenWeight.set(token, hits === 0 ? 0 : Math.log((candidates.length + 1) / (hits + 1)));
  }

  for (const candidate of candidates) {
    const chunk = chunks.find((item) => item.citation === candidate.citation);
    candidate.score = sentenceScore(
      questionTokens,
      candidate.text,
      chunk?.similarity ?? 0,
      tokenWeight,
    );
  }

  const ranked = [...candidates].sort((left, right) => right.score - left.score);
  const best = ranked[0];
  const bestScore = best?.score ?? 0;
  const anchorTokens = best
    ? questionTokens.filter(
        (token) => token.length <= 4 && tokenizeWords(best.text).includes(token),
      )
    : [];
  const selected = ranked
    .filter((item, index) => {
      if (index === 0) {
        return true;
      }
      if (index >= 3 || item.score < Math.max(0.22, bestScore * 0.68)) {
        return false;
      }
      if (anchorTokens.length === 0) {
        return true;
      }
      const tokens = tokenizeWords(item.text);
      return anchorTokens.every((token) => tokens.includes(token));
    })
    .sort((left, right) => left.citation - right.citation || left.order - right.order);

  const chosen = selected.length > 0 ? selected : ranked.slice(0, 2);
  const unique: ScoredSentence[] = [];
  const seen = new Set<string>();
  for (const item of chosen) {
    const key = item.text.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(item);
  }

  const lines = unique.map((item) => `${item.text} [${item.citation}]`);
  const sources = chunks
    .map(
      (chunk) =>
        `[${chunk.citation}] ${chunk.documentTitle}, fragmento ${chunk.chunkIndex + 1}`,
    )
    .join("; ");

  return [
    "Según los fragmentos recuperados de la base vectorial:",
    "",
    ...lines,
    "",
    `Fuentes: ${sources}.`,
  ].join("\n");
}

export async function* streamText(text: string): AsyncGenerator<string> {
  const parts = text.split(/(\s+)/);
  for (const part of parts) {
    if (!part) {
      continue;
    }
    yield part;
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
}
