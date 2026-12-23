import { chunkText } from "./chunking";
import { synthesizeGroundedAnswer, streamText } from "./demo-synthesizer";
import { IngestError, assertTextLimits } from "./extract-text";
import { LocalEmbeddingProvider } from "./local-embedding";
import { LocalVectorStore } from "./local-vector-store";
import { LIMITS } from "./limits";
import { streamOpenAIAnswer } from "./openai-chat";
import {
  getOpenAIConfig,
  listProviderModels,
  openCodeChatCandidates,
  pickOpenCodeChatModel,
  type OpenAIConfig,
} from "./openai-config";
import { OpenAIEmbeddingProvider } from "./openai-embedding";
import { PgVectorStore } from "./pg-vector-store";
import { SAMPLE_DOCUMENTS } from "./sample-documents";
import type {
  ChatTurn,
  EmbeddingProvider,
  EngineStatus,
  RetrievedChunk,
  VectorStore,
} from "./types";

interface RuntimeState {
  store: VectorStore;
  embeddings: EmbeddingProvider;
  openai: OpenAIConfig | null;
  fallbackReason: string | null;
  embeddingFallback: string | null;
  modelNote: string | null;
  chatFallback: string | null;
  availableModels: string[];
  ready: Promise<void> | null;
}

const globalRuntime = globalThis as typeof globalThis & {
  vectorChatRuntime?: RuntimeState;
  vectorChatLock?: Promise<void>;
};

function createEmbeddings(openai: OpenAIConfig | null): EmbeddingProvider {
  return openai?.supportsEmbeddings
    ? new OpenAIEmbeddingProvider(openai)
    : new LocalEmbeddingProvider();
}

async function createStore(): Promise<{
  store: VectorStore;
  fallbackReason: string | null;
}> {
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (!databaseUrl) {
    return { store: new LocalVectorStore(), fallbackReason: null };
  }

  try {
    const store = new PgVectorStore(databaseUrl);
    await store.ensureReady();
    return { store, fallbackReason: null };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo abrir pgvector.";
    return {
      store: new LocalVectorStore(),
      fallbackReason: `pgvector no estuvo disponible (${message}). Se usa el VectorStore local.`,
    };
  }
}

function getState(): RuntimeState {
  if (!globalRuntime.vectorChatRuntime) {
    const openai = getOpenAIConfig();
    globalRuntime.vectorChatRuntime = {
      store: new LocalVectorStore(),
      embeddings: createEmbeddings(openai),
      openai,
      fallbackReason: null,
      embeddingFallback: null,
      modelNote: null,
      chatFallback: null,
      availableModels: [],
      ready: null,
    };
  }
  return globalRuntime.vectorChatRuntime;
}

async function withLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = globalRuntime.vectorChatLock ?? Promise.resolve();
  let release: () => void = () => undefined;
  globalRuntime.vectorChatLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

async function switchToLocalEmbeddings(
  state: RuntimeState,
  reason: string,
): Promise<void> {
  if (state.embeddings.kind === "local-tfidf") {
    return;
  }
  state.embeddings = new LocalEmbeddingProvider();
  state.embeddingFallback = reason;
  const chunks = await state.store.listAllChunks();
  if (chunks.length > 0) {
    await reindexLocalEmbeddings(state);
  }
}

async function embedDocuments(
  state: RuntimeState,
  texts: string[],
): Promise<number[][]> {
  try {
    return await state.embeddings.embedDocuments(texts);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "el endpoint de embeddings falló";
    await switchToLocalEmbeddings(
      state,
      `El proveedor no entregó embeddings (${message}). Los vectores usan TF-IDF local y el chat sigue con el LLM en vivo.`,
    );
    return state.embeddings.embedDocuments(texts);
  }
}

async function embedQuery(state: RuntimeState, text: string): Promise<number[]> {
  try {
    return await state.embeddings.embedQuery(text);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "el endpoint de embeddings falló";
    await switchToLocalEmbeddings(
      state,
      `El proveedor no entregó embeddings (${message}). Los vectores usan TF-IDF local y el chat sigue con el LLM en vivo.`,
    );
    return state.embeddings.embedQuery(text);
  }
}

async function reindexLocalEmbeddings(state: RuntimeState): Promise<void> {
  if (state.embeddings.kind !== "local-tfidf") {
    return;
  }
  const chunks = await state.store.listAllChunks();
  state.embeddings.fit(chunks.map((chunk) => chunk.content));
  const vectors = await state.embeddings.embedDocuments(
    chunks.map((chunk) => chunk.content),
  );
  await state.store.replaceChunkEmbeddings(
    chunks.map((chunk, index) => ({
      id: chunk.id,
      embedding: vectors[index] ?? [],
    })),
  );
}

async function indexDocument(
  state: RuntimeState,
  input: {
    id: string;
    title: string;
    sourceName: string;
    content: string;
    isSample: boolean;
    chunkSize: number;
    overlap: number;
  },
): Promise<void> {
  const pieces = chunkText(input.content, {
    chunkSize: input.chunkSize,
    overlap: input.overlap,
  });

  if (pieces.length === 0) {
    throw new IngestError("No se generaron fragmentos a partir del texto.");
  }
  if (pieces.length > LIMITS.maxChunksPerDocument) {
    throw new IngestError(
      `El documento genera ${pieces.length} fragmentos y el máximo es ${LIMITS.maxChunksPerDocument}.`,
    );
  }

  const counts = await state.store.count();
  if (counts.chunks + pieces.length > LIMITS.maxChunksTotal) {
    throw new IngestError("La base vectorial alcanzó el máximo de fragmentos.");
  }

  const embeddings = await embedDocuments(state, pieces);
  await state.store.upsertDocument(
    {
      id: input.id,
      title: input.title,
      sourceName: input.sourceName,
      content: input.content,
      isSample: input.isSample,
      createdAt: new Date().toISOString(),
    },
    pieces.map((content, index) => ({
      id: crypto.randomUUID(),
      documentId: input.id,
      chunkIndex: index,
      content,
      embedding: embeddings[index] ?? [],
    })),
  );
}

async function seedSamples(state: RuntimeState): Promise<void> {
  const existing = new Set(
    (await state.store.listDocuments()).map((document) => document.id),
  );

  for (const sample of SAMPLE_DOCUMENTS) {
    if (existing.has(sample.id)) {
      continue;
    }
    await indexDocument(state, {
      id: sample.id,
      title: sample.title,
      sourceName: sample.sourceName,
      content: sample.content,
      isSample: true,
      chunkSize: LIMITS.defaultChunkSize,
      overlap: LIMITS.defaultOverlap,
    });
  }

  await reindexLocalEmbeddings(state);
}

async function ensureRuntime(): Promise<RuntimeState> {
  const state = getState();
  state.ready ??= (async () => {
    const created = await createStore();
    state.store = created.store;
    state.fallbackReason = created.fallbackReason;
    await state.store.ensureReady();
    if (state.openai?.supportsEmbeddings) {
      await embedQuery(state, "sonda de embeddings");
    } else if (
      state.openai &&
      !state.openai.supportsEmbeddings &&
      state.openai.provider !== "opencode-go"
    ) {
      state.embeddingFallback =
        "El proveedor no declara embeddings. Los vectores usan TF-IDF local.";
    }
    if (state.openai?.provider === "opencode-go") {
      await resolveOpenCodeModel(state);
    }
    await seedSamples(state);
  })();

  try {
    await state.ready;
  } catch (error) {
    state.ready = null;
    throw error;
  }

  return state;
}

async function resolveOpenCodeModel(state: RuntimeState): Promise<void> {
  if (!state.openai) {
    return;
  }
  const models = await listProviderModels(state.openai);
  state.availableModels = models;
  if (models.length === 0 || state.openai.modelLocked) {
    return;
  }
  const picked = pickOpenCodeChatModel(models, state.openai.chatModel);
  if (picked && picked !== state.openai.chatModel) {
    state.modelNote = `Modelo activo de OpenCode Go: ${picked}.`;
    state.openai.chatModel = picked;
  }
}

function shortProviderError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/invalid credential|authentication|unauthorized|401/i.test(message)) {
    return "la credencial no fue aceptada";
  }
  if (/session/i.test(message)) {
    return "faltó el identificador de sesión de OpenCode Go";
  }
  const compact = message.replace(/\s+/g, " ").trim();
  return compact.slice(0, 140) || "el proveedor no respondió";
}

function engineLabel(state: RuntimeState): { label: string; detail: string } {
  const liveLlm = state.openai !== null;
  const localVectors = state.embeddings.kind === "local-tfidf";
  const storeName =
    state.store.kind === "pgvector" ? "pgvector" : "vectores locales";

  if (state.openai?.provider === "opencode-go" && liveLlm) {
    const vectorNote = localVectors
      ? "Los vectores usan TF-IDF local"
      : "Los embeddings los calcula el proveedor";
    return {
      label: `Motor: OpenCode Go en vivo + ${storeName}`,
      detail: `El chat corre en vivo contra OpenCode Go con ${state.openai.chatModel}. ${vectorNote}${
        state.store.kind === "pgvector"
          ? " y la búsqueda usa PostgreSQL con pgvector."
          : " y la búsqueda coseno corre en el VectorStore local."
      }`,
    };
  }

  if (state.store.kind === "local" && !liveLlm) {
    return {
      label: "Motor: VectorStore Local (Demo)",
      detail:
        "Búsqueda coseno en memoria con embeddings TF-IDF locales y un sintetizador anclado a los fragmentos recuperados.",
    };
  }
  if (state.store.kind === "pgvector" && liveLlm) {
    const embeddingNote = localVectors
      ? " Los embeddings son TF-IDF locales porque el proveedor no ofreció un endpoint de embeddings usable."
      : "";
    return {
      label: "Motor: pgvector + LLM en vivo",
      detail: `PostgreSQL con pgvector y generación en streaming mediante ${state.openai?.chatModel}.${embeddingNote}`,
    };
  }
  if (state.store.kind === "pgvector") {
    return {
      label: "Motor: pgvector (sin LLM)",
      detail:
        "La recuperación usa pgvector. La respuesta la arma el sintetizador de demo porque no hay OPENAI_API_KEY.",
    };
  }
  return {
    label: "Motor: VectorStore Local + LLM en vivo",
    detail: localVectors
      ? "La generación usa el LLM configurado. Los vectores usan TF-IDF local porque no hay DATABASE_URL o el proveedor no entregó embeddings."
      : "La generación usa el LLM configurado. Los vectores siguen en el almacén local porque no hay DATABASE_URL.",
  };
}

export async function getEngineStatus(): Promise<EngineStatus> {
  const state = await ensureRuntime();
  const counts = await state.store.count();
  const engine = engineLabel(state);
  return {
    store: state.store.kind,
    embeddings: state.embeddings.kind,
    generator: state.openai ? "openai" : "demo",
    provider: state.openai?.provider ?? "demo",
    chatModel: state.openai?.chatModel ?? null,
    label: engine.label,
    detail: [
      engine.detail,
      state.fallbackReason,
      state.embeddingFallback,
      state.modelNote,
      state.chatFallback,
    ]
      .filter(Boolean)
      .join(" "),
    dimensions: state.embeddings.dimensions,
    documentCount: counts.documents,
    chunkCount: counts.chunks,
    fallbackReason: state.fallbackReason,
  };
}

export async function listDocuments() {
  const state = await ensureRuntime();
  return state.store.listDocuments();
}

export async function getDocumentDetail(id: string) {
  const state = await ensureRuntime();
  const document = await state.store.getDocument(id);
  if (!document) {
    return null;
  }
  const chunks = await state.store.listChunks(id);
  return {
    document,
    chunks: chunks.map((chunk) => ({
      id: chunk.id,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
    })),
  };
}

export function parseChunkOptions(chunkSize: unknown, overlap: unknown) {
  const size = Number(chunkSize ?? LIMITS.defaultChunkSize);
  const gap = Number(overlap ?? LIMITS.defaultOverlap);
  if (
    !Number.isFinite(size) ||
    size < LIMITS.minChunkSize ||
    size > LIMITS.maxChunkSize
  ) {
    throw new IngestError(
      `El tamaño de chunk debe estar entre ${LIMITS.minChunkSize} y ${LIMITS.maxChunkSize}.`,
    );
  }
  if (
    !Number.isFinite(gap) ||
    gap < LIMITS.minOverlap ||
    gap > LIMITS.maxOverlap ||
    gap >= size
  ) {
    throw new IngestError(
      `El solapamiento debe estar entre ${LIMITS.minOverlap} y ${LIMITS.maxOverlap}, y ser menor que el tamaño de chunk.`,
    );
  }
  return { chunkSize: Math.floor(size), overlap: Math.floor(gap) };
}

export async function ingestDocument(input: {
  title: string;
  sourceName: string;
  content: string;
  chunkSize: number;
  overlap: number;
}) {
  assertTextLimits(input.title, input.content);

  return withLock(async () => {
    const state = await ensureRuntime();
    const counts = await state.store.count();
    if (counts.documents >= LIMITS.maxDocuments) {
      throw new IngestError(
        `Ya hay ${LIMITS.maxDocuments} documentos. Elimina uno personalizado para indexar otro.`,
      );
    }

    const id = crypto.randomUUID();
    await indexDocument(state, {
      id,
      title: input.title.trim(),
      sourceName: input.sourceName,
      content: input.content.trim(),
      isSample: false,
      chunkSize: input.chunkSize,
      overlap: input.overlap,
    });
    await reindexLocalEmbeddings(state);
    const document = await state.store.getDocument(id);
    return document;
  });
}

export async function deleteCustomDocument(id: string) {
  return withLock(async () => {
    const state = await ensureRuntime();
    const document = await state.store.getDocument(id);
    if (!document) {
      throw new IngestError("El documento no existe.", 404);
    }
    if (document.isSample) {
      throw new IngestError(
        "Los documentos de ejemplo no se pueden eliminar.",
        403,
      );
    }
    await state.store.deleteDocument(id);
    await reindexLocalEmbeddings(state);
    return true;
  });
}

export function parseRetrievalOptions(topK: unknown, threshold: unknown) {
  const k = Number(topK ?? LIMITS.defaultTopK);
  const minScore = Number(threshold ?? LIMITS.defaultThreshold);
  if (!Number.isInteger(k) || k < LIMITS.minTopK || k > LIMITS.maxTopK) {
    throw new IngestError(
      `Top-K debe ser un entero entre ${LIMITS.minTopK} y ${LIMITS.maxTopK}.`,
    );
  }
  if (!Number.isFinite(minScore) || minScore < 0 || minScore > 0.95) {
    throw new IngestError("El umbral de similitud debe estar entre 0 y 0.95.");
  }
  return { topK: k, threshold: minScore };
}

export async function retrieveChunks(
  question: string,
  topK: number,
  threshold: number,
): Promise<RetrievedChunk[]> {
  const state = await ensureRuntime();
  const queryEmbedding = await embedQuery(state, question);
  return state.store.search(queryEmbedding, { topK, threshold });
}

export async function* streamAnswer(input: {
  question: string;
  history: ChatTurn[];
  chunks: RetrievedChunk[];
}): AsyncGenerator<string> {
  const state = await ensureRuntime();
  if (state.openai) {
    const originalModel = state.openai.chatModel;
    const queue = [originalModel];
    const tried = new Set<string>();
    let lastError: unknown = null;

    while (queue.length > 0 && tried.size < 4) {
      const model = queue.shift();
      if (!model || tried.has(model)) {
        continue;
      }
      tried.add(model);
      let emitted = false;
      try {
        state.openai.chatModel = model;
        for await (const token of streamOpenAIAnswer({
          config: state.openai,
          question: input.question,
          history: input.history,
          chunks: input.chunks,
        })) {
          emitted = true;
          yield token;
        }
        state.chatFallback = null;
        if (tried.size > 1 && state.openai.provider === "opencode-go") {
          state.modelNote = `Modelo activo de OpenCode Go: ${model}.`;
        }
        return;
      } catch (error) {
        lastError = error;
        if (emitted) {
          throw error;
        }
        if (state.openai.provider === "opencode-go") {
          if (state.availableModels.length === 0) {
            state.availableModels = await listProviderModels(state.openai);
          }
          for (const next of openCodeChatCandidates(
            state.availableModels,
            state.openai.chatModel,
          )) {
            if (!tried.has(next)) {
              queue.push(next);
            }
          }
        }
      }
    }

    state.openai.chatModel = originalModel;
    state.chatFallback = `La última generación en vivo no respondió (${shortProviderError(lastError)}). VectorChat contestó con el sintetizador de demo.`;
  }

  const answer = synthesizeGroundedAnswer(input.question, input.chunks);
  yield* streamText(answer);
}
