import type { EmbeddingProvider } from "./types";
import { providerHeaders, type OpenAIConfig } from "./openai-config";
import { l2Normalize } from "./similarity";

interface EmbeddingResponse {
  data?: Array<{ embedding?: number[]; index?: number }>;
  error?: { message?: string };
}

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly kind = "openai" as const;
  readonly dimensions = 1536;
  readonly label: string;

  private includeDimensions = true;

  constructor(private readonly config: OpenAIConfig) {
    this.label = config.embeddingModel;
  }

  fit(): void {
    // Los modelos remotos no dependen de estadísticas del corpus local.
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    return this.request(texts);
  }

  async embedQuery(text: string): Promise<number[]> {
    const [embedding] = await this.request([text]);
    if (!embedding) {
      throw new Error("El proveedor de embeddings no devolvió un vector.");
    }
    return embedding;
  }

  private async request(input: string[]): Promise<number[][]> {
    const response = await fetch(`${this.config.baseUrl}/embeddings`, {
      method: "POST",
      headers: providerHeaders(this.config),
      body: JSON.stringify({
        model: this.config.embeddingModel,
        input,
        ...(this.includeDimensions ? { dimensions: this.dimensions } : {}),
      }),
    });

    let payload: EmbeddingResponse;
    try {
      payload = (await response.json()) as EmbeddingResponse;
    } catch {
      throw new Error(
        `El proveedor de embeddings respondió ${response.status} sin un JSON válido.`,
      );
    }
    if (!response.ok) {
      const message =
        payload.error?.message ||
        `El proveedor de embeddings respondió ${response.status}.`;
      if (response.status === 400 && /dimension/i.test(message) && this.includeDimensions) {
        this.includeDimensions = false;
        return this.request(input);
      }
      throw new Error(message);
    }

    const rows = [...(payload.data ?? [])].sort(
      (left, right) => (left.index ?? 0) - (right.index ?? 0),
    );

    if (rows.length !== input.length) {
      throw new Error("La cantidad de embeddings no coincide con los textos.");
    }

    return rows.map((row) => {
      const embedding = row.embedding ?? [];
      if (embedding.length !== this.dimensions) {
        throw new Error(
          `Se esperaban embeddings de ${this.dimensions} dimensiones y llegaron ${embedding.length}.`,
        );
      }
      return l2Normalize(embedding);
    });
  }
}
