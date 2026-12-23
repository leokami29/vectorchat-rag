export const LIMITS = {
  maxUploadBytes: 2 * 1024 * 1024,
  maxTextChars: 80_000,
  maxTitleChars: 120,
  maxDocuments: 24,
  maxDocumentsPerViewer: 4,
  maxChunksTotal: 900,
  maxChunksPerDocument: 180,
  maxMessageChars: 2_000,
  minChunkSize: 200,
  maxChunkSize: 1_200,
  defaultChunkSize: 520,
  minOverlap: 0,
  maxOverlap: 240,
  defaultOverlap: 90,
  minTopK: 2,
  maxTopK: 6,
  defaultTopK: 4,
  defaultThreshold: 0.12,
} as const;

export const ALLOWED_EXTENSIONS = [".txt", ".md", ".pdf"] as const;
