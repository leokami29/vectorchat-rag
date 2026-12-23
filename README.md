# VectorChat — Chatbot RAG con base de datos vectorial

> Asistente RAG en español con **citas verificables** e **Inspector RAG** en vivo: cada respuesta muestra exactamente de qué fragmento salió cada dato.

**Demo en vivo:** [https://vectorchat.apps.grok.bot](https://vectorchat.apps.grok.bot)

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)

VectorChat es un proyecto de portafolio que implementa un flujo **RAG (Retrieval-Augmented Generation)** completo: ingesta de documentos, chunking con solapamiento, embeddings, búsqueda por similitud coseno y generación de respuestas en streaming con citas.

La idea es que un reclutador o entrevistador pueda abrir la demo, preguntar sobre documentos reales y **ver exactamente qué fragmentos recuperó el motor**, con su documento de origen y su puntaje de similitud.

---

## Funcionalidades

### Página de inicio (`/`)
- Landing con concepto de **mostrador de biblioteca**: fichas de catálogo, una *boleta de préstamo* con la pregunta de ejemplo y sus citas, y un diccionario en lenguaje simple (documento, chunk, embedding, similitud coseno, base vectorial, cita).
- Guía animada **paso a paso** del pipeline RAG, que se puede pausar y que respeta `prefers-reduced-motion`.
- Diseño adaptable a escritorio, tablet y móvil.

### Chat (`/chat`)
- **Adaptable a escritorio, tablet y móvil:**
  - Desde 1280 px: tres columnas (documentos, conversación e Inspector RAG). El inspector se puede ocultar.
  - Entre 1024 y 1279 px: documentos y conversación en columnas; el inspector se abre a pantalla completa.
  - Por debajo de 1024 px: la conversación ocupa la pantalla y los paneles de **Documentos** e **Inspector** se abren a pantalla completa.
- **Base de conocimiento** con tres documentos de ejemplo precargados (guía de arquitectura RAG con Next.js, FAQ de precios de Nimbus Analytics y manual de onboarding de ingeniería).
- Carga de archivos `.txt`, `.md` y `.pdf` (hasta 2 MB) o texto pegado con título.
- **Chunking configurable** (tamaño y solapamiento) con indexación en vivo. El inicio del solapamiento se ajusta al **límite de palabra** más cercano, para que ningún fragmento empiece a mitad de palabra.
- **Recorrido interactivo guiado con Driver.js:** la primera visita a `/chat` abre un tour paso a paso por la biblioteca, la carga de documentos, las preguntas de ejemplo y el Inspector RAG. Se puede repetir desde la interfaz y recuerda en `localStorage` si ya se vio.
- Respuestas en **streaming** (Server-Sent Events) con citas clicables `[1]`, `[2]` que abren el fragmento exacto usado.
- Los documentos de ejemplo no se pueden eliminar, para que la demo siempre tenga contenido.

### Inspector RAG
- Muestra los fragmentos recuperados para cada pregunta con su documento, índice de fragmento y **similitud coseno** (porcentaje y barra).
- Control de **Top-K** (de 2 a 6 fragmentos) y de **umbral de similitud**.
- Si ningún fragmento supera el umbral, la app avisa que no hay evidencia suficiente en lugar de inventar una respuesta.

### Motor y proveedores
- **Doble almacén vectorial:** `LocalVectorStore` (vectores en memoria, similitud coseno real, sin configuración) y `PgVectorStore` (PostgreSQL con **pgvector**, esquema en [`sql/schema.sql`](sql/schema.sql)).
- **OpenCode Go automático:** una clave que empieza por `oc_sk_` usa `https://opencode.ai/zen/go/v1` sin configurar `OPENAI_BASE_URL`.
- **OpenRouter Free automático:** una clave que empieza por `sk-or-v1-` usa `https://openrouter.ai/api/v1` y el modelo `openrouter/free`; si ese modelo falla o hay límite de uso, prueba el respaldo `meta-llama/llama-3.3-70b-instruct:free`. Con OpenRouter los embeddings siempre son **TF-IDF locales**, para mantener la demo gratuita.
- **Proveedores compatibles con OpenAI** (OpenAI, Groq, etc.) mediante `OPENAI_BASE_URL` y `OPENAI_MODEL`.
- **Modo demo sin clave:** sin `OPENAI_API_KEY`, usa embeddings TF-IDF locales y un sintetizador anclado que responde solo con oraciones de los fragmentos recuperados.
- Indicador honesto del motor activo en la interfaz.

### Acceso y seguridad
- **Aislamiento por visitante sin login:** si no hay una identidad verificada por la plataforma, las rutas de API (`/api/*`) asignan una cookie anónima `vectorchat_sid` (`HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS o en producción, 30 días). Cada documento personalizado guarda su `owner_id`, así que cada visitante solo ve, consulta y borra los suyos; los documentos de ejemplo son visibles para todos y no se pueden borrar.
- **Límites de solicitudes por visitante** (lectura, chat, carga y borrado) y límites globales por minuto y por día para chat y carga.
- Las claves de IA se leen solo en el servidor; nunca llegan al navegador.
- Crédito discreto en la landing y en el chat con enlaces al LinkedIn del autor y a este repositorio.

---

## Arquitectura

```mermaid
flowchart TD
  A[Documento .txt .md .pdf o texto pegado] --> B[Extracción de texto]
  B --> C[Chunking con solapamiento]
  C --> D[Embeddings]
  D --> E[(Vector Store: LocalVectorStore o pgvector)]
  F[Pregunta del usuario] --> G[Embedding de la consulta]
  G --> H[Recuperación Top-K por similitud coseno]
  E --> H
  H --> I{¿Supera el umbral?}
  I -->|Sí| J[Contexto con citas]
  I -->|No| K[Aviso de falta de evidencia]
  J --> L{¿Hay proveedor LLM?}
  L -->|Sí| M[LLM en streaming]
  L -->|No| N[Sintetizador demo anclado]
  M --> O[Respuesta fundamentada en streaming + citas + Inspector RAG]
  N --> O
```

El dominio RAG vive en `src/lib/rag/` y no depende de React.

| Pieza | Responsabilidad |
| --- | --- |
| `VectorStore` | Contrato de indexación, borrado y búsqueda vectorial |
| `LocalVectorStore` | Demo sin configuración: vectores en memoria y similitud coseno |
| `PgVectorStore` | Producción sobre PostgreSQL / Supabase con `pgvector` |
| `EmbeddingProvider` | Contrato de embeddings de documentos y de consulta |
| `LocalEmbeddingProvider` | TF-IDF determinista con palabras, bigramas y n-gramas de caracteres |
| `OpenAIEmbeddingProvider` | Embeddings remotos de 1536 dimensiones |
| Sintetizador demo | Responde solo con oraciones de los fragmentos recuperados |
| Chat compatible con OpenAI | Streaming con `OPENAI_API_KEY` y, si aplica, `OPENAI_BASE_URL` |
| `access.ts` | Sesión del visitante (identidad verificada o cookie anónima `vectorchat_sid`) y límites de solicitudes por acción |

### Modos de ejecución

| Condición | Indicador en la UI |
| --- | --- |
| Sin `DATABASE_URL` y sin `OPENAI_API_KEY` | `Motor: VectorStore Local (Demo)` |
| Sin `DATABASE_URL`, con `OPENAI_API_KEY` | `Motor: VectorStore Local + LLM en vivo` |
| Clave `oc_sk_` de OpenCode Go | `Motor: OpenCode Go en vivo + vectores locales` (o `+ pgvector`) |
| Clave `sk-or-v1-` de OpenRouter | `Motor: OpenRouter (Free) + vectores locales` (o `+ pgvector`) |
| `DATABASE_URL` con pgvector y `OPENAI_API_KEY` | `Motor: pgvector + LLM en vivo` |
| Solo `DATABASE_URL` | `Motor: pgvector (sin LLM)` |

Si `DATABASE_URL` existe pero pgvector no se puede abrir, la aplicación vuelve al almacén local y lo explica en el detalle del motor.

---

## Stack técnico

| Área | Tecnología |
| --- | --- |
| Framework | Next.js 16 (App Router, Route Handlers, streaming SSE) |
| UI | React 19, TypeScript, Tailwind CSS 4, sistema de diseño propio, Driver.js (recorrido guiado) |
| Base vectorial | PostgreSQL + pgvector (índice HNSW, `vector_cosine_ops`) o almacén local en memoria |
| Documentos | `unpdf` para extraer texto de PDFs |
| LLM / embeddings | API compatible con OpenAI, OpenCode Go, OpenRouter Free o modo demo local |

---

## Puesta en marcha local

Requisitos: Node.js 22 o superior y npm.

```bash
git clone https://github.com/leokami29/vectorchat-rag.git
cd vectorchat-rag
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). No hace falta ninguna clave: la demo indexa los documentos de ejemplo y responde con el motor local.

### Variables de entorno

Copia `.env.example` a `.env.local` solo si quieres activar el modo en vivo o pgvector. Usa siempre valores propios; nunca subas claves reales al repositorio.

```bash
# PostgreSQL con pgvector. Vacío = VectorStore local.
DATABASE_URL=

# Clave de un proveedor compatible con OpenAI (OpenCode Go, Groq, OpenRouter...).
# sk-or-v1- = OpenRouter Free (openrouter/free con respaldo, embeddings TF-IDF locales).
# Vacío = modo demo (TF-IDF local + sintetizador anclado).
OPENAI_API_KEY=
OPENAI_BASE_URL=
OPENAI_MODEL=
OPENAI_EMBEDDING_MODEL=
```

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Cadena de PostgreSQL con la extensión `vector`. Activa `PgVectorStore`. |
| `OPENAI_API_KEY` | Activa el chat en streaming. Una clave que empieza por `oc_sk_` se trata como OpenCode Go; una que empieza por `sk-or-v1-`, como OpenRouter Free. |
| `OPENAI_BASE_URL` | Base compatible con OpenAI. Por defecto `https://api.openai.com/v1`; sin esta variable, con clave `oc_sk_` usa `https://opencode.ai/zen/go/v1` y con clave `sk-or-v1-` usa `https://openrouter.ai/api/v1`. |
| `OPENAI_CHAT_MODEL` / `OPENAI_MODEL` | Modelo de chat. Por defecto `gpt-4o-mini`. Con OpenCode Go, la app elige un modelo de chat disponible si no se define. Con OpenRouter Free usa `openrouter/free` y, si falla, `meta-llama/llama-3.3-70b-instruct:free`. |
| `OPENAI_EMBEDDING_MODEL` | Modelo de embeddings. Por defecto `text-embedding-3-small`. Con OpenCode Go, los embeddings remotos solo se piden si esta variable está definida. Con OpenRouter Free los embeddings siempre son TF-IDF locales. |

Si el proveedor no soporta `/embeddings` o ese endpoint falla, los vectores pasan a TF-IDF local y el chat sigue en vivo. Si el modelo de chat falla, se consulta `/models` y se prueba otro disponible.

### Configurar pgvector (PostgreSQL / Supabase)

1. Crea una base PostgreSQL o un proyecto de Supabase con pgvector disponible.
2. Ejecuta [`sql/schema.sql`](sql/schema.sql): crea la extensión `vector`, las tablas `documents` (con la columna `owner_id` para el aislamiento por visitante) y `document_chunks`, guarda cada embedding como `vector(1536)` y crea un índice HNSW con `vector_cosine_ops`.
3. Define `DATABASE_URL` y reinicia la app. `PgVectorStore` aplica el esquema de forma idempotente y precarga los documentos de ejemplo si la base está vacía.

La búsqueda usa el operador de distancia coseno `<=>` (similitud = `1 - distancia`).

---

## API

| Ruta | Método | Función |
| --- | --- | --- |
| `/api/status` | `GET` | Motor activo, conteos y preguntas iniciales |
| `/api/documents` | `GET` | Lista documentos y cantidad de fragmentos |
| `/api/documents` | `POST` | Indexa texto JSON o un archivo `multipart` |
| `/api/documents/[id]` | `GET` | Devuelve un documento y sus fragmentos |
| `/api/documents/[id]` | `DELETE` | Elimina un documento personalizado |
| `/api/chat` | `POST` | Recupera Top-K y transmite la respuesta por SSE |

## Scripts

```bash
npm run dev        # desarrollo
npm run typecheck  # verificación de tipos (ejecuta antes `npx next typegen` en un clon limpio)
npm run build      # build de producción
npm run start      # servir el build
npm run lint       # ESLint
```

---

## Cómo explicarlo en una entrevista

1. El documento se parte en fragmentos solapados para no perder contexto en los bordes, ajustando el solapamiento a límites de palabra.
2. Cada fragmento se convierte en un vector: TF-IDF local en modo demo, embedding del proveedor en modo en vivo.
3. La pregunta se proyecta al mismo espacio y se recuperan los vecinos por similitud coseno.
4. El generador solo ve esos fragmentos y debe citarlos.
5. El inspector hace auditable la recuperación: se ve el fragmento, la fuente y el score, no solo la prosa del modelo.

## Límites actuales

- Sin `DATABASE_URL`, el índice vive en memoria del proceso; al reiniciar el servidor se vuelven a cargar los documentos de ejemplo.
- Sin `DATABASE_URL`, los documentos personalizados de cada visitante viven en memoria y se pierden al reiniciar el servidor; con pgvector quedan persistidos y separados por `owner_id`.
- Archivos de hasta 2 MB y texto de hasta 80.000 caracteres.
- El modo local prioriza que la app funcione sin claves; la calidad semántica en vivo depende del modelo de embeddings y del LLM configurados.

---

## Autor

**Leonel Polanco** — Ingeniero de Sistemas | Full Stack Developer

- GitHub: [github.com/leokami29](https://github.com/leokami29)
- LinkedIn: [linkedin.com/in/leonel-polanco-fernandez-98a764212](https://www.linkedin.com/in/leonel-polanco-fernandez-98a764212/)
