# VectorChat — Asistente RAG con Base de Datos Vectorial

VectorChat es una aplicación web de portafolio, escrita en español, que demuestra un flujo RAG (Retrieval-Augmented Generation) completo: ingesta de documentos, chunking con solapamiento, embeddings, búsqueda por similitud coseno y respuesta en streaming con citas.

Está pensada para que un reclutador o un entrevistador pueda abrir la demo, preguntar sobre documentos reales y ver exactamente qué fragmentos recuperó el motor.

## Qué incluye

- Interfaz en español con base de conocimiento, chat en streaming e **Inspector RAG**.
- Tres documentos de ejemplo precargados: guía RAG con Next.js, FAQ de precios de Nimbus Analytics y manual de onboarding de ingeniería.
- Carga de archivos `.txt`, `.md` y `.pdf`, o texto pegado con título.
- Chunking configurable (tamaño y solapamiento), embeddings e indexación en vivo.
- Citas clicables `[1]`, `[2]` y panel con documento, índice de fragmento y similitud coseno.
- Controles de **Top-K** (2 a 6) y umbral de similitud.
- Indicador honesto del motor activo.
- Landing en `/` con una guía animada paso a paso, explicada en lenguaje simple, y el chat en `/chat`.
- Design System propio, documentado más abajo.

## Arquitectura

El dominio RAG vive en `src/lib/rag/` y no depende de React.

| Pieza | Responsabilidad |
| --- | --- |
| `VectorStore` | Contrato de indexación, borrado y búsqueda vectorial |
| `LocalVectorStore` | Demo sin configuración: vectores en memoria y similitud coseno real |
| `PgVectorStore` | Producción sobre PostgreSQL / Supabase con `pgvector` |
| `EmbeddingProvider` | Contrato de embeddings de documentos y de consulta |
| `LocalEmbeddingProvider` | TF-IDF determinista con palabras, bigramas y n-gramas de caracteres |
| `OpenAIEmbeddingProvider` | Embeddings remotos de 1536 dimensiones |
| Sintetizador demo | Responde solo con oraciones de los fragmentos recuperados |
| Chat OpenAI-compatible | Streaming con `OPENAI_API_KEY` y, si hace falta, `OPENAI_BASE_URL` |

### Diagrama del flujo RAG

```mermaid
flowchart TD
  A[Documento .txt .md .pdf o texto] --> B[Extracción de texto]
  B --> C[Chunking con solapamiento]
  C --> D[EmbeddingProvider]
  D --> E[(VectorStore)]
  F[Pregunta del usuario] --> G[Embedding de la consulta]
  G --> H[Búsqueda coseno Top-K]
  E --> H
  H --> I{¿Supera el umbral?}
  I -->|Sí| J[Contexto con citas]
  I -->|No| K[Aviso de falta de evidencia]
  J --> L{¿Hay OPENAI_API_KEY?}
  L -->|Sí| M[LLM en streaming]
  L -->|No| N[Sintetizador demo anclado]
  M --> O[Respuesta con citas e Inspector RAG]
  N --> O
```

### Modos de ejecución

| Condición | Indicador en la UI |
| --- | --- |
| Sin `DATABASE_URL` y sin `OPENAI_API_KEY` | `Motor: VectorStore Local (Demo)` |
| `DATABASE_URL` con pgvector y `OPENAI_API_KEY` | `Motor: pgvector + LLM en vivo` |
| Clave `oc_sk_` de OpenCode Go, sin `DATABASE_URL` | `Motor: OpenCode Go en vivo + vectores locales` |
| Clave `oc_sk_` de OpenCode Go y pgvector | `Motor: OpenCode Go en vivo + pgvector` |
| Solo una de las dos variables | La UI nombra el almacén y el generador que realmente están activos |

Si `DATABASE_URL` existe pero pgvector no se puede abrir, la aplicación vuelve al almacén local y lo explica en el detalle del motor.

## Requisitos

- Node.js 22 o superior
- npm

## Arranque local

```bash
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). No hace falta ninguna clave: la demo indexa los documentos de ejemplo al primer request y responde con el motor local.

## Variables de entorno

Copia `.env.example` a `.env.local` solo si vas a activar el modo producción.

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Cadena de PostgreSQL con la extensión `vector`. Activa `PgVectorStore`. |
| `OPENAI_API_KEY` | Activa el chat en streaming. Una clave que empieza por `oc_sk_` se trata como OpenCode Go. |
| `OPENAI_BASE_URL` | Base compatible con OpenAI. Por defecto `https://api.openai.com/v1`. Con una clave `oc_sk_` y sin esta variable, usa `https://opencode.ai/zen/go/v1`. |
| `OPENAI_MODEL` | Modelo de chat. Por defecto `gpt-4o-mini`. Con OpenCode Go y sin esta variable, prueba `kimi-k2.7-code` y, si `/models` no lo publica, elige otro modelo de chat disponible. |
| `OPENAI_EMBEDDING_MODEL` | Modelo de embeddings. Por defecto `text-embedding-3-small`. Con OpenCode Go, los embeddings remotos solo se piden si esta variable está definida. |

Si la clave es de OpenCode Go y no hay `OPENAI_EMBEDDING_MODEL`, VectorChat usa `LocalEmbeddingProvider` de entrada y deja el chat en vivo. Si otro proveedor no soporta `/embeddings`, o ese endpoint falla, los vectores también pasan a TF-IDF local y el chat sigue con el LLM. Si el modelo de chat falla, se consulta `/models` y se prueba otro modelo disponible; si ninguno responde, la pregunta se contesta con el sintetizador de demo. La interfaz muestra ese estado real.

La clave nunca se expone al navegador. Las rutas del App Router leen estas variables solo en el servidor.

## Configurar pgvector y Supabase

1. Crea un proyecto en Supabase o una base PostgreSQL con pgvector disponible.
2. En el editor SQL, ejecuta [`sql/schema.sql`](sql/schema.sql). El script:
   - crea la extensión `vector`;
   - crea las tablas `documents` y `document_chunks`;
   - guarda cada embedding como `vector(1536)`;
   - crea un índice HNSW con `vector_cosine_ops`;
   - deja documentada la consulta de similitud coseno.
3. Define `DATABASE_URL` con la cadena de conexión.
4. Si también defines `OPENAI_API_KEY`, los embeddings remotos quedan alineados con `vector(1536)`.
5. Reinicia la aplicación. Al arrancar, `PgVectorStore` aplica el mismo esquema de forma idempotente y precarga los documentos de ejemplo si la base está vacía.

La búsqueda de producción usa el operador de distancia coseno `<=>`:

```sql
SELECT
  c.id,
  d.title,
  c.chunk_index,
  c.content,
  1 - (c.embedding <=> $1::vector) AS similarity
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
WHERE 1 - (c.embedding <=> $1::vector) >= $2
ORDER BY c.embedding <=> $1::vector
LIMIT $3;
```

La similitud coseno es `1 - distancia`. El inspector muestra ese valor como porcentaje y como barra.

## API

| Ruta | Método | Función |
| --- | --- | --- |
| `/api/status` | `GET` | Motor activo, conteos y preguntas iniciales |
| `/api/documents` | `GET` | Lista documentos y cantidad de fragmentos |
| `/api/documents` | `POST` | Indexa texto JSON o un archivo `multipart` |
| `/api/documents/[id]` | `GET` | Devuelve un documento y sus fragmentos |
| `/api/documents/[id]` | `DELETE` | Elimina un documento personalizado |
| `/api/chat` | `POST` | Recupera Top-K y transmite la respuesta por SSE |

Los documentos de ejemplo no se pueden borrar, para que la demo siga siendo usable.

## Scripts

```bash
npm run dev        # desarrollo
npm run typecheck  # TypeScript
npm run build      # build de producción
npm run start      # servir el build
npm run lint       # ESLint
```

## Design System

Los tokens viven en `src/app/globals.css` y los componentes base en `src/components/ui/`.

| Token | Uso |
| --- | --- |
| `--vc-canvas`, `--vc-surface`, `--vc-raised`, `--vc-inset` | Jerarquía de fondos, de la página a los controles |
| `--vc-text`, `--vc-muted`, `--vc-faint` | Texto principal, secundario y de apoyo |
| `--vc-accent`, `--vc-signal` | Acción principal y señales de similitud o estado |
| `--vc-text-xs` a `--vc-text-3xl` | Escala tipográfica |
| `--vc-space-1` a `--vc-space-7` | Espaciado |
| `--vc-radius-sm` a `--vc-radius-pill` | Radios |
| `--vc-shadow-1`, `--vc-shadow-2` | Elevación |
| `--vc-motion-fast`, `--vc-motion-base`, `--vc-motion-slow` | Duración de microinteracciones |

Principios: contraste alto sobre superficies cálidas, un solo acento de acción, el cobre, y el verde salvia reservado a similitud y citas. La landing y el chat usan los mismos botones, paneles y badges. Las animaciones del pipeline se detienen cuando el sistema pide `prefers-reduced-motion`.

## Cómo explicarlo en una entrevista

1. El documento se parte en fragmentos solapados para no perder contexto en los bordes.
2. Cada fragmento se convierte en un vector. En demo el vector es TF-IDF local; en producción es un embedding del proveedor.
3. La pregunta se proyecta al mismo espacio y se recuperan los vecinos por similitud coseno.
4. El generador solo ve esos fragmentos y debe citarlos.
5. El inspector hace auditable la recuperación: se ve el fragmento, la fuente y el score, no solo la prosa del modelo.

## Límites de la demo

- Sin `DATABASE_URL`, el índice vive en memoria del proceso. Al reiniciar el servidor se vuelven a cargar los documentos de ejemplo.
- Los archivos se limitan a 2 MB y el texto a 80.000 caracteres.
- El modo local prioriza que la aplicación funcione sin claves. La calidad semántica del modo en vivo depende del modelo de embeddings y del LLM configurados.
