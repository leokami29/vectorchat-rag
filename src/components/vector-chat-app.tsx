"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CitationText } from "@/components/citation-text";
import { LIMITS } from "@/lib/rag/limits";
import type { DocumentRecord, EngineStatus, RetrievedChunk } from "@/lib/rag/types";

interface StatusPayload extends EngineStatus {
  starterQuestions: string[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  chunks?: RetrievedChunk[];
}

function apiError(payload: { error?: string }, fallback: string): string {
  if (payload.error === "unauthorized") {
    return "Hay que iniciar sesión para usar VectorChat.";
  }
  return payload.error || fallback;
}

interface DocumentDetail {
  document: DocumentRecord;
  chunks: Array<{ id: string; chunkIndex: number; content: string }>;
}

const emptyStatus: StatusPayload | null = null;

export function VectorChatApp() {
  const [status, setStatus] = useState<StatusPayload | null>(emptyStatus);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topK, setTopK] = useState<number>(LIMITS.defaultTopK);
  const [threshold, setThreshold] = useState<number>(LIMITS.defaultThreshold);
  const [chunkSize, setChunkSize] = useState<number>(LIMITS.defaultChunkSize);
  const [overlap, setOverlap] = useState<number>(LIMITS.defaultOverlap);
  const [inspectorMode, setInspectorMode] = useState<"auto" | "open" | "closed">("auto");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeChunks, setActiveChunks] = useState<RetrievedChunk[]>([]);
  const [highlightCitation, setHighlightCitation] = useState<number | null>(null);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const [fileLabel, setFileLabel] = useState("Ningún archivo seleccionado");

  async function refreshLibrary() {
    const [statusResponse, documentsResponse] = await Promise.all([
      fetch("/api/status"),
      fetch("/api/documents"),
    ]);
    const statusJson = (await statusResponse.json()) as StatusPayload & { error?: string };
    const documentsJson = (await documentsResponse.json()) as {
      documents?: DocumentRecord[];
      error?: string;
    };
    if (!statusResponse.ok) {
      throw new Error(apiError(statusJson, "No se pudo leer el motor."));
    }
    if (!documentsResponse.ok) {
      throw new Error(apiError(documentsJson, "No se pudieron leer los documentos."));
    }
    setStatus(statusJson);
    setDocuments(documentsJson.documents ?? []);
  }

  useEffect(() => {
    let cancelled = false;

    Promise.all([fetch("/api/status"), fetch("/api/documents")])
      .then(async ([statusResponse, documentsResponse]) => {
        const statusJson = (await statusResponse.json()) as StatusPayload & {
          error?: string;
        };
        const documentsJson = (await documentsResponse.json()) as {
          documents?: DocumentRecord[];
          error?: string;
        };
        if (!statusResponse.ok) {
          throw new Error(apiError(statusJson, "No se pudo leer el motor."));
        }
        if (!documentsResponse.ok) {
          throw new Error(apiError(documentsJson, "No se pudieron leer los documentos."));
        }
        if (!cancelled) {
          setStatus(statusJson);
          setDocuments(documentsJson.documents ?? []);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error ? cause.message : "Error al cargar VectorChat.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const node = messagesRef.current;
    if (!node) {
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [messages, busy]);

  const starters = status?.starterQuestions ?? [];
  const inspectorClass =
    inspectorMode === "open"
      ? "flex"
      : inspectorMode === "closed"
        ? "hidden"
        : "hidden xl:flex";

  async function ask(question: string) {
    const message = question.trim();
    if (!message || busy) {
      return;
    }

    setBusy(true);
    setError(null);
    setDraft("");
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: message,
    };
    const assistantId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: "assistant", content: "" },
    ]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          topK,
          threshold,
          history: messages.map((item) => ({ role: item.role, content: item.content })),
        }),
      });

      if (!response.ok || !response.body) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(apiError(payload, "No se pudo consultar el asistente."));
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";
      const retrieved = { chunks: [] as RetrievedChunk[] };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          const eventName = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
          const dataLine = lines.find((line) => line.startsWith("data:"))?.slice(5).trim();
          if (!eventName || !dataLine) {
            continue;
          }
          const payload = JSON.parse(dataLine) as {
            chunks?: RetrievedChunk[];
            text?: string;
            error?: string;
          };
          if (eventName === "retrieval" && payload.chunks) {
            retrieved.chunks = payload.chunks;
            setActiveChunks(payload.chunks);
            setHighlightCitation(null);
            setInspectorMode((mode) => (mode === "closed" ? "closed" : "auto"));
          }
          if (eventName === "token" && payload.text) {
            answer += payload.text;
            const snapshot = answer;
            const snapshotChunks = retrieved.chunks;
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? { ...item, content: snapshot, chunks: snapshotChunks }
                  : item,
              ),
            );
          }
          if (eventName === "error") {
            throw new Error(apiError(payload, "La generación se interrumpió."));
          }
        }
      }

      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId
            ? { ...item, content: answer, chunks: retrieved.chunks }
            : item,
        ),
      );
      const refreshed = await fetch("/api/status");
      if (refreshed.ok) {
        setStatus((await refreshed.json()) as StatusPayload);
      }
    } catch (cause) {
      const messageText =
        cause instanceof Error ? cause.message : "No se pudo completar la consulta.";
      setError(messageText);
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId && !item.content
            ? { ...item, content: messageText }
            : item,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function ingestJson() {
    setIngesting(true);
    setError(null);
    try {
      const response = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: pasteTitle,
          text: pasteText,
          chunkSize,
          overlap,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(apiError(payload, "No se pudo indexar el texto."));
      }
      setPasteTitle("");
      setPasteText("");
      await refreshLibrary();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error al indexar.");
    } finally {
      setIngesting(false);
    }
  }

  async function ingestFile(file: File) {
    setIngesting(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("chunkSize", String(chunkSize));
      form.set("overlap", String(overlap));
      const response = await fetch("/api/documents", { method: "POST", body: form });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(apiError(payload, "No se pudo indexar el archivo."));
      }
      await refreshLibrary();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error al indexar.");
    } finally {
      setIngesting(false);
      if (fileRef.current) {
        fileRef.current.value = "";
      }
      setFileLabel("Ningún archivo seleccionado");
    }
  }

  async function removeDocument(id: string) {
    setError(null);
    const response = await fetch(`/api/documents/${id}`, { method: "DELETE" });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(apiError(payload, "No se pudo eliminar el documento."));
      return;
    }
    if (selectedDoc?.document.id === id) {
      setSelectedDoc(null);
    }
    await refreshLibrary();
  }

  async function openDocument(id: string) {
    const response = await fetch(`/api/documents/${id}`);
    const payload = (await response.json()) as DocumentDetail & { error?: string };
    if (!response.ok) {
      setError(apiError(payload, "No se pudo abrir el documento."));
      return;
    }
    setSelectedDoc(payload);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }

  const thresholdLabel = useMemo(() => `${Math.round(threshold * 100)}%`, [threshold]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--vc-canvas)] text-[var(--vc-text)]">
      <header className="shrink-0 border-b border-[var(--vc-line)] bg-[var(--vc-surface)]/90 px-4 py-3 backdrop-blur md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--vc-signal)]">
              Portafolio RAG
            </p>
            <h1 className="font-serif text-2xl tracking-tight text-[var(--vc-text)] md:text-3xl">
              VectorChat
            </h1>
            <p className="text-sm text-[var(--vc-muted)]">
              Asistente RAG con Base de Datos Vectorial
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-full border border-[var(--vc-signal)]/30 bg-[var(--vc-signal)]/10 px-3 py-1.5 text-xs text-[var(--vc-signal-text)]">
              {status?.label ?? "Preparando el motor vectorial…"}
            </div>
            <Link
              href="/"
              className="rounded-full border border-[var(--vc-line)] px-3 py-1.5 text-xs text-[var(--vc-text)]"
            >
              Volver a la presentación
            </Link>
            <button
              type="button"
              className="rounded-full border border-[var(--vc-line)] px-3 py-1.5 text-xs text-[var(--vc-text)] lg:hidden"
              onClick={() => {
                setSidebarOpen((open) => !open);
                setInspectorMode("closed");
              }}
            >
              Base de conocimiento
            </button>
            <button
              type="button"
              className="rounded-full border border-[var(--vc-line)] px-3 py-1.5 text-xs text-[var(--vc-text)]"
              onClick={() =>
                setInspectorMode((mode) => {
                  if (mode === "open") {
                    return "closed";
                  }
                  if (mode === "closed") {
                    return "open";
                  }
                  return window.innerWidth >= 1280 ? "closed" : "open";
                })
              }
            >
              <span className="xl:hidden">
                {inspectorMode === "open" ? "Cerrar inspector" : "Inspector RAG"}
              </span>
              <span className="hidden xl:inline">
                {inspectorMode === "closed" ? "Inspector RAG" : "Ocultar inspector"}
              </span>
            </button>
          </div>
        </div>
        {status ? (
          <p className="mt-2 max-w-4xl text-xs leading-5 text-[var(--vc-muted)]">
            {status.detail}
          </p>
        ) : null}
      </header>

      {error ? (
        <div className="shrink-0 border-b border-[var(--vc-danger-line)] bg-[var(--vc-danger-bg)] px-4 py-2 text-sm text-[var(--vc-danger-text)]">
          {error}
        </div>
      ) : null}

      <div className="relative grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_340px]">
        <aside
          className={`${sidebarOpen ? "flex" : "hidden"} absolute inset-0 z-20 min-h-0 flex-col overflow-y-auto border-b border-[var(--vc-line)] bg-[var(--vc-surface)] p-4 lg:static lg:flex lg:border-b-0 lg:border-r`}
        >
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="font-serif text-lg text-[var(--vc-text)]">Base de conocimiento</h2>
              <p className="text-xs text-[var(--vc-muted)]">
                {status
                  ? `${status.documentCount} documentos · ${status.chunkCount} fragmentos`
                  : "Cargando índice…"}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {documents.map((document) => (
              <article
                key={document.id}
                className="rounded-xl border border-[var(--vc-line)] bg-[var(--vc-raised)] p-3"
              >
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => void openDocument(document.id)}
                >
                  <h3 className="text-sm font-medium text-[var(--vc-text)]">{document.title}</h3>
                  <p className="mt-1 font-mono text-[11px] text-[var(--vc-muted)]">
                    {document.chunkCount}{" "}
                    {document.chunkCount === 1 ? "fragmento" : "fragmentos"} ·{" "}
                    {document.sourceName}
                  </p>
                </button>
                <div className="mt-2 flex items-center justify-between">
                  <span className="rounded-full bg-[var(--vc-signal-soft)] px-2 py-0.5 text-[10px] uppercase tracking-wide text-[var(--vc-signal-text)]">
                    {document.isSample ? "Ejemplo" : "Personalizado"}
                  </span>
                  {document.isSample ? null : (
                    <button
                      type="button"
                      className="text-xs text-[var(--vc-danger)] hover:text-[var(--vc-text)]"
                      onClick={() => void removeDocument(document.id)}
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          {selectedDoc ? (
            <div className="mt-4 rounded-xl border border-[var(--vc-line)] bg-[var(--vc-raised)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm text-[var(--vc-text)]">{selectedDoc.document.title}</h3>
                <button
                  type="button"
                  className="text-xs text-[var(--vc-muted)]"
                  onClick={() => setSelectedDoc(null)}
                >
                  Cerrar
                </button>
              </div>
              <div className="max-h-48 space-y-2 overflow-auto">
                {selectedDoc.chunks.map((chunk) => (
                  <p key={chunk.id} className="text-xs leading-5 text-[var(--vc-muted)]">
                    <span className="font-mono text-[var(--vc-signal)]">#{chunk.chunkIndex + 1}</span>{" "}
                    {chunk.content}
                  </p>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 space-y-3 rounded-xl border border-[var(--vc-line)] bg-[var(--vc-raised)] p-3">
            <h3 className="text-sm font-medium text-[var(--vc-text)]">Indexar documento</h3>
            <label className="block text-xs text-[var(--vc-muted)]">
              Tamaño de chunk: {chunkSize}
              <input
                type="range"
                min={LIMITS.minChunkSize}
                max={LIMITS.maxChunkSize}
                step={20}
                value={chunkSize}
                onChange={(event) => setChunkSize(Number(event.target.value))}
                className="mt-1 w-full accent-[var(--vc-signal)]"
              />
            </label>
            <label className="block text-xs text-[var(--vc-muted)]">
              Solapamiento: {overlap}
              <input
                type="range"
                min={LIMITS.minOverlap}
                max={LIMITS.maxOverlap}
                step={10}
                value={overlap}
                onChange={(event) => setOverlap(Number(event.target.value))}
                className="mt-1 w-full accent-[var(--vc-signal)]"
              />
            </label>
            <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--vc-signal)]/40 bg-[var(--vc-canvas)] px-3 py-2 text-xs text-[var(--vc-signal-text)]">
              Elegir archivo .txt, .md o .pdf
              <input
                ref={fileRef}
                type="file"
                accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    setFileLabel(file.name);
                    void ingestFile(file);
                  }
                }}
              />
              <span className="mt-1 block text-[var(--vc-muted)]">{fileLabel}</span>
            </label>
            <input
              value={pasteTitle}
              onChange={(event) => setPasteTitle(event.target.value)}
              placeholder="Título del texto"
              className="w-full rounded-lg border border-[var(--vc-line)] bg-[var(--vc-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--vc-signal)]"
            />
            <textarea
              value={pasteText}
              onChange={(event) => setPasteText(event.target.value)}
              placeholder="Pega aquí un texto para indexarlo"
              rows={4}
              className="w-full rounded-lg border border-[var(--vc-line)] bg-[var(--vc-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--vc-signal)]"
            />
            <button
              type="button"
              disabled={ingesting || !pasteTitle.trim() || !pasteText.trim()}
              onClick={() => void ingestJson()}
              className="w-full rounded-lg bg-[var(--vc-signal)] px-3 py-2 text-sm font-medium text-[var(--vc-signal-ink)] disabled:opacity-40"
            >
              {ingesting ? "Indexando…" : "Calcular embeddings e indexar"}
            </button>
          </div>
        </aside>

        <main className="flex min-h-0 flex-col">
          <div ref={messagesRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5 md:px-6">
            {messages.length === 0 ? (
              <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--vc-line)] bg-[var(--vc-raised)] p-5">
                <h2 className="font-serif text-2xl text-[var(--vc-text)]">Pregunta a la base vectorial</h2>
                <p className="mt-2 text-sm leading-6 text-[var(--vc-muted)]">
                  Hay tres documentos de ejemplo ya indexados. Cada respuesta recupera
                  fragmentos por similitud coseno y muestra las citas en el inspector RAG.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  {starters.map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => void ask(question)}
                      className="rounded-xl border border-[var(--vc-line)] bg-[var(--vc-raised)] px-3 py-2 text-left text-sm text-[var(--vc-text)] transition hover:border-[var(--vc-signal)]/50"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {messages.map((message) => (
              <article
                key={message.id}
                className={`mx-auto max-w-3xl rounded-2xl px-4 py-3 ${
                  message.role === "user"
                    ? "bg-[var(--vc-signal-soft)] text-[var(--vc-text)]"
                    : "border border-[var(--vc-line)] bg-[var(--vc-raised)]"
                }`}
              >
                <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--vc-muted)]">
                  {message.role === "user" ? "Tú" : "VectorChat"}
                </p>
                {message.role === "assistant" ? (
                  <CitationText
                    text={message.content || (busy ? "Recuperando fragmentos…" : "")}
                    onCitationClick={(citation) => {
                      setHighlightCitation(citation);
                      setInspectorMode("open");
                      setSidebarOpen(false);
                      if (message.chunks) {
                        setActiveChunks(message.chunks);
                      }
                    }}
                  />
                ) : (
                  <p className="text-[15px] leading-7">{message.content}</p>
                )}
              </article>
            ))}
          </div>

          <form
            onSubmit={onSubmit}
            className="shrink-0 border-t border-[var(--vc-line)] bg-[var(--vc-surface)] px-4 py-3 md:px-6"
          >
            <div className="mx-auto flex max-w-3xl gap-2">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Escribe una pregunta sobre los documentos indexados"
                className="flex-1 rounded-xl border border-[var(--vc-line)] bg-[var(--vc-canvas)] px-4 py-3 text-sm outline-none focus:border-[var(--vc-signal)]"
              />
              <button
                type="submit"
                disabled={busy || !draft.trim()}
                className="rounded-xl bg-[var(--vc-accent)] px-4 py-3 text-sm font-medium text-[var(--vc-accent-ink)] disabled:opacity-40"
              >
                {busy ? "…" : "Enviar"}
              </button>
            </div>
          </form>
        </main>

        <aside
          className={`${inspectorClass} absolute inset-x-0 bottom-0 z-20 max-h-[72%] min-h-0 flex-col overflow-y-auto border-t border-[var(--vc-line)] bg-[var(--vc-surface)] p-4 xl:static xl:max-h-none xl:border-l xl:border-t-0`}
        >
          <h2 className="font-serif text-lg text-[var(--vc-text)]">Inspector RAG</h2>
          <p className="mt-1 text-xs leading-5 text-[var(--vc-muted)]">
            Fragmentos exactos usados en la última recuperación, con similitud coseno.
          </p>

          <label className="mt-4 block text-xs text-[var(--vc-muted)]">
            Top-K: {topK}
            <input
              type="range"
              min={LIMITS.minTopK}
              max={LIMITS.maxTopK}
              step={1}
              value={topK}
              onChange={(event) => setTopK(Number(event.target.value))}
              className="mt-1 w-full accent-[var(--vc-accent)]"
            />
          </label>
          <label className="mt-3 block text-xs text-[var(--vc-muted)]">
            Umbral de similitud: {thresholdLabel}
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.01}
              value={threshold}
              onChange={(event) => setThreshold(Number(event.target.value))}
              className="mt-1 w-full accent-[var(--vc-accent)]"
            />
          </label>

          <div className="mt-4 space-y-3">
            {activeChunks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--vc-line)] p-3 text-sm text-[var(--vc-muted)]">
                Haz una pregunta para ver los fragmentos recuperados.
              </p>
            ) : (
              activeChunks.map((chunk) => {
                const percent = Math.max(0, Math.min(100, chunk.similarity * 100));
                const active = highlightCitation === chunk.citation;
                return (
                  <article
                    key={chunk.id}
                    className={`rounded-xl border p-3 ${
                      active
                        ? "border-[var(--vc-signal)] bg-[var(--vc-signal-soft)]"
                        : "border-[var(--vc-line)] bg-[var(--vc-raised)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-xs text-[var(--vc-signal-text)]">[{chunk.citation}]</p>
                      <p className="font-mono text-xs text-[var(--vc-accent)]">
                        {percent.toFixed(1)}%
                      </p>
                    </div>
                    <h3 className="mt-1 text-sm text-[var(--vc-text)]">{chunk.documentTitle}</h3>
                    <p className="font-mono text-[11px] text-[var(--vc-muted)]">
                      Fragmento {chunk.chunkIndex + 1}
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--vc-line)]">
                      <div
                        className="h-full rounded-full bg-[var(--vc-signal)]"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[var(--vc-muted)]">{chunk.content}</p>
                  </article>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
