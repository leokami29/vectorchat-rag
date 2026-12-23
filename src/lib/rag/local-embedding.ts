import type { EmbeddingProvider } from "./types";
import { l2Normalize } from "./similarity";
import { extractFeatures, hashFeature } from "./text";

const DIMENSIONS = 1536;

/**
 * Embedding local determinista: TF-IDF sobre palabras, bigramas y
 * n-gramas de caracteres, proyectado con hashing a 1536 dimensiones.
 * No requiere claves de API y permite que la demo funcione sola.
 */
export class LocalEmbeddingProvider implements EmbeddingProvider {
  readonly kind = "local-tfidf" as const;
  readonly dimensions = DIMENSIONS;
  readonly label = "TF-IDF local (n-gramas)";

  private documentFrequency = new Map<string, number>();
  private documentCount = 0;

  fit(corpus: string[]): void {
    this.documentFrequency = new Map();
    this.documentCount = corpus.length;

    for (const text of corpus) {
      const unique = new Set(extractFeatures(text));
      for (const feature of unique) {
        this.documentFrequency.set(
          feature,
          (this.documentFrequency.get(feature) ?? 0) + 1,
        );
      }
    }
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map((text) => this.embedSync(text));
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.embedSync(text);
  }

  private embedSync(text: string): number[] {
    const counts = new Map<string, number>();
    for (const feature of extractFeatures(text)) {
      counts.set(feature, (counts.get(feature) ?? 0) + 1);
    }

    const vector = new Array<number>(DIMENSIONS).fill(0);
    const totalDocs = Math.max(this.documentCount, 1);

    for (const [feature, count] of counts) {
      const tf = 1 + Math.log(count);
      const df = this.documentFrequency.get(feature) ?? 0;
      const idf = Math.log((totalDocs + 1) / (df + 1)) + 1;
      const index = hashFeature(feature, DIMENSIONS);
      vector[index] = (vector[index] ?? 0) + tf * idf;
    }

    return l2Normalize(vector);
  }
}
