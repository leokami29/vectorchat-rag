import { cosineSimilarity } from "./similarity";
import type {
  ChunkRecord,
  DocumentRecord,
  IndexedChunk,
  RetrievedChunk,
  SearchOptions,
  VectorStore,
} from "./types";

interface StoredDocument extends Omit<DocumentRecord, "chunkCount"> {
  chunks: ChunkRecord[];
}

/**
 * Almacén vectorial en memoria con búsqueda por similitud coseno real.
 * Es el motor de la demo cuando no hay DATABASE_URL.
 */
export class LocalVectorStore implements VectorStore {
  readonly kind = "local" as const;
  private readonly documents = new Map<string, StoredDocument>();

  async ensureReady(): Promise<void> {
    // El almacén local no necesita conexión.
  }

  async upsertDocument(
    document: Omit<DocumentRecord, "chunkCount">,
    chunks: ChunkRecord[],
  ): Promise<void> {
    this.documents.set(document.id, {
      ...document,
      chunks: chunks.map((chunk) => ({
        ...chunk,
        embedding: [...chunk.embedding],
      })),
    });
  }

  async replaceChunkEmbeddings(
    updates: Array<{ id: string; embedding: number[] }>,
  ): Promise<void> {
    const byId = new Map(updates.map((item) => [item.id, item.embedding]));
    for (const document of this.documents.values()) {
      for (const chunk of document.chunks) {
        const embedding = byId.get(chunk.id);
        if (embedding) {
          chunk.embedding = [...embedding];
        }
      }
    }
  }

  async listDocuments(): Promise<DocumentRecord[]> {
    return [...this.documents.values()]
      .map((document) => this.toRecord(document))
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async getDocument(id: string): Promise<DocumentRecord | null> {
    const document = this.documents.get(id);
    return document ? this.toRecord(document) : null;
  }

  async listChunks(documentId: string): Promise<IndexedChunk[]> {
    const document = this.documents.get(documentId);
    if (!document) {
      return [];
    }
    return document.chunks.map((chunk) => ({
      ...chunk,
      embedding: [...chunk.embedding],
      documentTitle: document.title,
    }));
  }

  async listAllChunks(): Promise<IndexedChunk[]> {
    const chunks: IndexedChunk[] = [];
    for (const document of this.documents.values()) {
      for (const chunk of document.chunks) {
        chunks.push({
          ...chunk,
          embedding: [...chunk.embedding],
          documentTitle: document.title,
        });
      }
    }
    return chunks;
  }

  async deleteDocument(id: string): Promise<boolean> {
    return this.documents.delete(id);
  }

  async search(
    queryEmbedding: number[],
    options: SearchOptions,
  ): Promise<RetrievedChunk[]> {
    const scored: RetrievedChunk[] = [];

    const allowed = options.documentIds ? new Set(options.documentIds) : null;

    for (const document of this.documents.values()) {
      if (allowed && !allowed.has(document.id)) {
        continue;
      }
      for (const chunk of document.chunks) {
        const similarity = cosineSimilarity(queryEmbedding, chunk.embedding);
        if (similarity < options.threshold) {
          continue;
        }
        scored.push({
          citation: 0,
          id: chunk.id,
          documentId: document.id,
          documentTitle: document.title,
          chunkIndex: chunk.chunkIndex,
          content: chunk.content,
          similarity,
        });
      }
    }

    return scored
      .sort((left, right) => right.similarity - left.similarity)
      .slice(0, options.topK)
      .map((chunk, index) => ({ ...chunk, citation: index + 1 }));
  }

  async count(): Promise<{ documents: number; chunks: number }> {
    let chunks = 0;
    for (const document of this.documents.values()) {
      chunks += document.chunks.length;
    }
    return { documents: this.documents.size, chunks };
  }

  private toRecord(document: StoredDocument): DocumentRecord {
    return {
      id: document.id,
      title: document.title,
      sourceName: document.sourceName,
      content: document.content,
      isSample: document.isSample,
      ownerId: document.ownerId ?? null,
      chunkCount: document.chunks.length,
      createdAt: document.createdAt,
    };
  }
}
