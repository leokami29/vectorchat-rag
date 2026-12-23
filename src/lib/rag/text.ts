const STOPWORDS = new Set([
  "a",
  "al",
  "algo",
  "ante",
  "como",
  "con",
  "contra",
  "cual",
  "cuando",
  "de",
  "del",
  "desde",
  "donde",
  "dos",
  "el",
  "ella",
  "ellas",
  "ellos",
  "en",
  "entre",
  "era",
  "es",
  "esa",
  "ese",
  "eso",
  "esta",
  "este",
  "esto",
  "ha",
  "hay",
  "la",
  "las",
  "le",
  "les",
  "lo",
  "los",
  "mas",
  "me",
  "mi",
  "muy",
  "no",
  "nos",
  "o",
  "para",
  "pero",
  "por",
  "porque",
  "que",
  "se",
  "si",
  "sin",
  "sobre",
  "su",
  "sus",
  "tambien",
  "te",
  "tiene",
  "un",
  "una",
  "uno",
  "unos",
  "y",
  "ya",
]);

export function normalizeSpanish(text: string): string {
  return text
    .toLowerCase()
    .replace(/ñ/g, "\u0001")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\u0001/g, "ñ")
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeWords(text: string): string[] {
  const normalized = normalizeSpanish(text);
  if (!normalized) {
    return [];
  }
  return normalized
    .split(" ")
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

/** Rasgos léxicos y de subpalabra usados por el embedding local TF-IDF. */
export function extractFeatures(text: string): string[] {
  const words = tokenizeWords(text);
  const features: string[] = [];

  for (const word of words) {
    features.push(`w:${word}`);
    const padded = `^${word}$`;
    for (const size of [3, 4]) {
      if (padded.length < size) {
        continue;
      }
      for (let index = 0; index <= padded.length - size; index += 1) {
        features.push(`g${size}:${padded.slice(index, index + size)}`);
      }
    }
  }

  for (let index = 0; index < words.length - 1; index += 1) {
    features.push(`b:${words[index]}_${words[index + 1]}`);
  }

  return features;
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .flatMap((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        return [];
      }
      return trimmed.replace(/^[-*]\s*/, "").split(/(?<=[.!?])\s+/);
    })
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 28 && /^[A-ZÁÉÍÓÚÑ0-9]/.test(sentence));
}

export function hashFeature(feature: string, dimensions: number): number {
  let hash = 2166136261;
  for (let index = 0; index < feature.length; index += 1) {
    hash ^= feature.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % dimensions;
}
