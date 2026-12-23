export type VectorStoreKind = "local" | "pgvector";
export type EmbeddingKind = "local-tfidf" | "openai";
export type GeneratorKind = "demo" | "openai";
export type LlmProviderKind =
  | "demo"
  | "openai"
  | "opencode-go"
  | "openrouter"
  | "compatible";

export interface DocumentRecord {
  id: string;
  title: string;
  sourceName: string;
  content: string;
  isSample: boolean;
  ownerId: string | null;
  canDelete?: boolean;
  chunkCount: number;
  createdAt: string;
}

export interface ChunkRecord {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
}

export interface IndexedChunk extends ChunkRecord {
  documentTitle: string;
}

export interface RetrievedChunk {
  citation: number;
  id: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  similarity: number;
}

export interface SearchOptions {
  topK: number;
  threshold: number;
  documentIds?: string[];
}

export interface VectorStore {
  readonly kind: VectorStoreKind;
  ensureReady(): Promise<void>;
  upsertDocument(
    document: Omit<DocumentRecord, "chunkCount">,
    chunks: ChunkRecord[],
  ): Promise<void>;
  replaceChunkEmbeddings(
    chunks: Array<{ id: string; embedding: number[] }>,
  ): Promise<void>;
  listDocuments(): Promise<DocumentRecord[]>;
  getDocument(id: string): Promise<DocumentRecord | null>;
  listChunks(documentId: string): Promise<IndexedChunk[]>;
  listAllChunks(): Promise<IndexedChunk[]>;
  deleteDocument(id: string): Promise<boolean>;
  search(
    queryEmbedding: number[],
    options: SearchOptions,
  ): Promise<RetrievedChunk[]>;
  count(): Promise<{ documents: number; chunks: number }>;
}

export interface EmbeddingProvider {
  readonly kind: EmbeddingKind;
  readonly dimensions: number;
  readonly label: string;
  fit(corpus: string[]): void;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

export interface EngineStatus {
  store: VectorStoreKind;
  embeddings: EmbeddingKind;
  generator: GeneratorKind;
  provider: LlmProviderKind;
  chatModel: string | null;
  label: string;
  detail: string;
  dimensions: number;
  documentCount: number;
  chunkCount: number;
  fallbackReason: string | null;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
