import pg from "pg";
import { PGVECTOR_SCHEMA } from "./schema";
import { toPgVectorLiteral } from "./similarity";
import type {
  ChunkRecord,
  DocumentRecord,
  IndexedChunk,
  RetrievedChunk,
  SearchOptions,
  VectorStore,
} from "./types";

interface DocumentRow {
  id: string;
  title: string;
  source_name: string;
  content: string;
  is_sample: boolean;
  owner_id: string | null;
  created_at: Date | string;
  chunk_count: string | number;
}

interface ChunkRow {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  embedding: string;
  title: string;
}

interface SearchRow {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  title: string;
  similarity: number;
}

function parseVector(literal: string): number[] {
  const trimmed = literal.trim().replace(/^\[/, "").replace(/\]$/, "");
  if (!trimmed) {
    return [];
  }
  return trimmed.split(",").map((value) => Number(value));
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Adaptador de producción sobre PostgreSQL + pgvector.
 * Usa consultas parametrizadas y el operador de distancia coseno <=>.
 */
export class PgVectorStore implements VectorStore {
  readonly kind = "pgvector" as const;
  private readonly pool: pg.Pool;
  private ready: Promise<void> | null = null;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({
      connectionString,
      max: 5,
    });
  }

  async ensureReady(): Promise<void> {
    this.ready ??= this.initialize();
    await this.ready;
  }

  async upsertDocument(
    document: Omit<DocumentRecord, "chunkCount">,
    chunks: ChunkRecord[],
  ): Promise<void> {
    await this.ensureReady();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO documents (id, title, source_name, content, is_sample, owner_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           source_name = EXCLUDED.source_name,
           content = EXCLUDED.content,
           is_sample = EXCLUDED.is_sample,
           owner_id = EXCLUDED.owner_id`,
        [
          document.id,
          document.title,
          document.sourceName,
          document.content,
          document.isSample,
          document.ownerId,
          document.createdAt,
        ],
      );
      await client.query("DELETE FROM document_chunks WHERE document_id = $1", [
        document.id,
      ]);
      for (const chunk of chunks) {
        await client.query(
          `INSERT INTO document_chunks (id, document_id, chunk_index, content, embedding)
           VALUES ($1, $2, $3, $4, $5::vector)`,
          [
            chunk.id,
            chunk.documentId,
            chunk.chunkIndex,
            chunk.content,
            toPgVectorLiteral(chunk.embedding),
          ],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async replaceChunkEmbeddings(
    chunks: Array<{ id: string; embedding: number[] }>,
  ): Promise<void> {
    await this.ensureReady();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      for (const chunk of chunks) {
        await client.query(
          "UPDATE document_chunks SET embedding = $1::vector WHERE id = $2",
          [toPgVectorLiteral(chunk.embedding), chunk.id],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listDocuments(): Promise<DocumentRecord[]> {
    await this.ensureReady();
    const result = await this.pool.query<DocumentRow>(
      `SELECT d.id, d.title, d.source_name, d.content, d.is_sample, d.owner_id, d.created_at,
              COUNT(c.id) AS chunk_count
       FROM documents d
       LEFT JOIN document_chunks c ON c.document_id = d.id
       GROUP BY d.id
       ORDER BY d.created_at ASC`,
    );
    return result.rows.map((row) => this.mapDocument(row));
  }

  async getDocument(id: string): Promise<DocumentRecord | null> {
    await this.ensureReady();
    const result = await this.pool.query<DocumentRow>(
      `SELECT d.id, d.title, d.source_name, d.content, d.is_sample, d.owner_id, d.created_at,
              COUNT(c.id) AS chunk_count
       FROM documents d
       LEFT JOIN document_chunks c ON c.document_id = d.id
       WHERE d.id = $1
       GROUP BY d.id`,
      [id],
    );
    const row = result.rows[0];
    return row ? this.mapDocument(row) : null;
  }

  async listChunks(documentId: string): Promise<IndexedChunk[]> {
    await this.ensureReady();
    const result = await this.pool.query<ChunkRow>(
      `SELECT c.id, c.document_id, c.chunk_index, c.content, c.embedding::text, d.title
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE c.document_id = $1
       ORDER BY c.chunk_index ASC`,
      [documentId],
    );
    return result.rows.map((row) => this.mapChunk(row));
  }

  async listAllChunks(): Promise<IndexedChunk[]> {
    await this.ensureReady();
    const result = await this.pool.query<ChunkRow>(
      `SELECT c.id, c.document_id, c.chunk_index, c.content, c.embedding::text, d.title
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
       ORDER BY d.created_at ASC, c.chunk_index ASC`,
    );
    return result.rows.map((row) => this.mapChunk(row));
  }

  async deleteDocument(id: string): Promise<boolean> {
    await this.ensureReady();
    const result = await this.pool.query("DELETE FROM documents WHERE id = $1", [
      id,
    ]);
    return (result.rowCount ?? 0) > 0;
  }

  async search(
    queryEmbedding: number[],
    options: SearchOptions,
  ): Promise<RetrievedChunk[]> {
    await this.ensureReady();
    if (options.documentIds && options.documentIds.length === 0) {
      return [];
    }
    const scoped = Boolean(options.documentIds);
    const result = await this.pool.query<SearchRow>(
      `SELECT c.id, c.document_id, c.chunk_index, c.content, d.title,
              1 - (c.embedding <=> $1::vector) AS similarity
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE 1 - (c.embedding <=> $1::vector) >= $2
         AND ($4::text[] IS NULL OR d.id = ANY($4::text[]))
       ORDER BY c.embedding <=> $1::vector
       LIMIT $3`,
      [
        toPgVectorLiteral(queryEmbedding),
        options.threshold,
        options.topK,
        scoped ? options.documentIds : null,
      ],
    );

    return result.rows.map((row, index) => ({
      citation: index + 1,
      id: row.id,
      documentId: row.document_id,
      documentTitle: row.title,
      chunkIndex: row.chunk_index,
      content: row.content,
      similarity: Number(row.similarity),
    }));
  }

  async count(): Promise<{ documents: number; chunks: number }> {
    await this.ensureReady();
    const result = await this.pool.query<{ documents: string; chunks: string }>(
      `SELECT
         (SELECT COUNT(*) FROM documents) AS documents,
         (SELECT COUNT(*) FROM document_chunks) AS chunks`,
    );
    const row = result.rows[0];
    return {
      documents: Number(row?.documents ?? 0),
      chunks: Number(row?.chunks ?? 0),
    };
  }

  private async initialize(): Promise<void> {
    await this.pool.query(PGVECTOR_SCHEMA);
  }

  private mapDocument(row: DocumentRow): DocumentRecord {
    return {
      id: row.id,
      title: row.title,
      sourceName: row.source_name,
      content: row.content,
      isSample: row.is_sample,
      ownerId: row.owner_id,
      chunkCount: Number(row.chunk_count),
      createdAt: toIso(row.created_at),
    };
  }

  private mapChunk(row: ChunkRow): IndexedChunk {
    return {
      id: row.id,
      documentId: row.document_id,
      chunkIndex: row.chunk_index,
      content: row.content,
      embedding: parseVector(row.embedding),
      documentTitle: row.title,
    };
  }
}
