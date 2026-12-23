-- VectorChat: esquema pgvector para PostgreSQL / Supabase.
-- Ejecutar en el SQL editor o con: psql "$DATABASE_URL" -f sql/schema.sql

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source_name TEXT NOT NULL,
  content TEXT NOT NULL,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  owner_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE TABLE IF NOT EXISTS document_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding vector(1536) NOT NULL,
  UNIQUE (document_id, chunk_index)
);

-- Índice HNSW con distancia coseno (pgvector >= 0.5).
CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw
  ON document_chunks
  USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx
  ON document_chunks (document_id);

-- Búsqueda por similitud coseno.
-- $1 = embedding de la consulta como literal vector, por ejemplo '[0.01,0.02,...]'
-- $2 = umbral mínimo de similitud (0 a 1)
-- $3 = Top-K
--
-- SELECT
--   c.id,
--   c.document_id,
--   c.chunk_index,
--   c.content,
--   d.title,
--   1 - (c.embedding <=> $1::vector) AS similarity
-- FROM document_chunks c
-- JOIN documents d ON d.id = c.document_id
-- WHERE 1 - (c.embedding <=> $1::vector) >= $2
-- ORDER BY c.embedding <=> $1::vector
-- LIMIT $3;
