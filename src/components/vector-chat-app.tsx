"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { hasSeenChatTour, startChatTour } from "@/components/chat-tour";
import { CitationText } from "@/components/citation-text";
import { PortfolioCredit } from "@/components/portfolio-credit";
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
  failed?: boolean;
}

function apiError(payload: { error?: string }, fallback: string): string {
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
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorHidden, setInspectorHidden] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [activeChunks, setActiveChunks] = useState<RetrievedChunk[]>([]);
  const [highlightCitation, setHighlightCitation] = useState<number | null>(null);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);
  const [fileLabel, setFileLabel] = useState("Ningún archivo seleccionado");
  const tourStarted = useRef(false);
  const askRef = useRef<(question: string) => Promise<void>>(async () => undefined);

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
    if (!node || !stickToBottom.current) {
      return;
    }
    node.scrollTop = node.scrollHeight;
    setShowJump(false);
  }, [messages, busy]);

  useEffect(() => {
    if (!highlightCitation) {
      return;
    }
    const target = document.getElementById(`cita-${highlightCitation}`);
    target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [highlightCitation, inspectorOpen]);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setInspectorOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onMessagesScroll() {
    const node = messagesRef.current;
    if (!node) {
      return;
    }
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
    const nearBottom = distance < 80;
    stickToBottom.current = nearBottom;
    setShowJump(!nearBottom && messages.length > 0);
  }

  function jumpToLatest() {
    const node = messagesRef.current;
    if (!node) {
      return;
    }
    stickToBottom.current = true;
    node.scrollTop = node.scrollHeight;
    setShowJump(false);
  }

  function resizeComposer() {
    const node = composerRef.current;
    if (!node) {
      return;
    }
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 140)}px`;
  }

  const starters = status?.starterQuestions ?? [];
  const exampleQuestion =
    starters.find((question) => question.includes("plan Pro")) ?? starters[0] ?? "";

  function launchTour() {
    startChatTour({
      openLibrary: () => {
        setSidebarOpen(true);
        setInspectorOpen(false);
      },
      openInspector: () => {
        setInspectorOpen(true);
        setSidebarOpen(false);
      },
      closePanels: () => {
        setSidebarOpen(false);
        setInspectorOpen(false);
      },
      askExample: () => {
        if (exampleQuestion) {
          void askRef.current(exampleQuestion);
        }
      },
    });
  }

  useEffect(() => {
    if (!status || documents.length === 0 || tourStarted.current) {
      return;
    }
    if (hasSeenChatTour()) {
      return;
    }
    const timer = window.setTimeout(() => {
      tourStarted.current = true;
      launchTour();
    }, 450);
    return () => window.clearTimeout(timer);
    // El recorrido solo debe arrancar una vez, cuando la sala ya cargó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, documents.length]);

  async function ask(question: string) {
    const message = question.trim();
    if (!message || busy) {
      return;
    }

    setBusy(true);
    setError(null);
    setDraft("");
    stickToBottom.current = true;
    requestAnimationFrame(resizeComposer);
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
            ? { ...item, content: messageText, failed: true }
            : item,
        ),
      );
    } finally {
      setBusy(false);
      composerRef.current?.focus();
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

  function onComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(draft);
    }
  }

  function openCitation(citation: number, chunks?: RetrievedChunk[]) {
    setHighlightCitation(citation);
    setInspectorOpen(true);
    setSidebarOpen(false);
    if (chunks) {
      setActiveChunks(chunks);
    }
  }

  const thresholdLabel = useMemo(() => `${Math.round(threshold * 100)}%`, [threshold]);
  const overlayOpen = sidebarOpen || inspectorOpen;

  useEffect(() => {
    askRef.current = ask;
  });

  return (
    <div className="vc-chat vc-folio">
      <header className="vc-chat-header">
        <div className="vc-chat-brand">
          <Link href="/" className="vc-folio-mark">
            <span className="vc-folio-stamp">VC</span>
            <span>
              <span className="vc-kicker">Sala de consulta</span>
              <span className="vc-folio-name">VectorChat</span>
            </span>
          </Link>
          <div className="vc-chat-brand-meta">
            <Link href="/" className="vc-chat-link">
              Volver al mostrador
            </Link>
            <PortfolioCredit className="vc-credit-compact" />
          </div>
        </div>

        <div className="vc-chat-tools">
          <button
            type="button"
            className="vc-chat-chip"
            onClick={() => setStatusOpen((open) => !open)}
            aria-expanded={statusOpen}
          >
            {status?.label ?? "Preparando el motor…"}
          </button>
          <div className="vc-chat-actions">
            <button
              type="button"
              className="vc-button-primary vc-chat-help"
              onClick={() => launchTour()}
            >
              Cómo se usa
            </button>
            <button
              type="button"
              className="vc-chat-chip vc-show-below-lg"
              onClick={() => {
                setSidebarOpen(true);
                setInspectorOpen(false);
              }}
            >
              Los libros
            </button>
            <button
              type="button"
              className="vc-chat-chip vc-show-below-xl"
              onClick={() => {
                setInspectorOpen(true);
                setSidebarOpen(false);
              }}
            >
              La página
              {activeChunks.length > 0 ? ` · ${activeChunks.length}` : ""}
            </button>
            <button
              type="button"
              className="vc-chat-chip vc-show-xl"
              onClick={() => setInspectorHidden((hidden) => !hidden)}
            >
              {inspectorHidden ? "Mostrar inspector" : "Ocultar inspector"}
            </button>
            {messages.length > 0 ? (
              <button
                type="button"
                className="vc-chat-chip"
                onClick={() => {
                  setMessages([]);
                  setActiveChunks([]);
                  setHighlightCitation(null);
                  setError(null);
                }}
              >
                Nueva conversación
              </button>
            ) : null}
          </div>
        </div>
        {statusOpen && status ? (
          <p className="vc-chat-detail">{status.detail}</p>
        ) : null}
      </header>

      {error ? (
        <div className="vc-chat-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            Cerrar
          </button>
        </div>
      ) : null}

      <div
        className={`vc-chat-grid ${overlayOpen ? "vc-chat-grid-overlay" : ""} ${
          inspectorOpen ? "vc-chat-grid-inspector" : ""
        } ${inspectorHidden ? "vc-chat-grid-wide" : ""}`}
      >
        {overlayOpen ? (
          <button
            type="button"
            className="vc-chat-backdrop"
            aria-label="Cerrar panel"
            onClick={() => {
              setSidebarOpen(false);
              setInspectorOpen(false);
            }}
          />
        ) : null}

        <aside
          id="tour-libros"
          className={`vc-chat-side ${sidebarOpen ? "vc-chat-side-open" : ""}`}
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="vc-folio-index">Los libros</p>
              <h2 className="font-serif text-lg text-[var(--vc-text)]">Documentos de la sala</h2>
              <p className="text-xs text-[var(--vc-muted)]">
                {status
                  ? `${status.documentCount} documentos listos para preguntar`
                  : "Cargando los libros…"}
              </p>
            </div>
            <button
              type="button"
              className="vc-chat-chip vc-chat-close vc-show-below-lg"
              onClick={() => setSidebarOpen(false)}
            >
              Cerrar
            </button>
          </div>

          <div className="space-y-2">
            {documents.map((document) => (
              <article
                key={document.id}
                className="vc-chat-book"
              >
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => void openDocument(document.id)}
                >
                  <h3 className="text-sm font-medium text-[var(--vc-text)]">{document.title}</h3>
                  <p className="mt-1 break-all font-mono text-[11px] text-[var(--vc-muted)]">
                    {document.chunkCount}{" "}
                    {document.chunkCount === 1 ? "fragmento" : "fragmentos"} ·{" "}
                    {document.sourceName}
                  </p>
                </button>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[var(--vc-signal-soft)] px-2 py-0.5 text-[10px] uppercase tracking-wide text-[var(--vc-signal-text)]">
                    {document.isSample ? "Ejemplo" : "Personalizado"}
                  </span>
                  {document.canDelete ? (
                    <button
                      type="button"
                      className="min-h-10 px-2 text-xs text-[var(--vc-danger)]"
                      onClick={() => void removeDocument(document.id)}
                    >
                      Eliminar
                    </button>
                  ) : null}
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

          <div id="tour-subir" className="vc-chat-add">
            <p className="vc-folio-index">Opcional</p>
            <h3 className="text-sm font-medium text-[var(--vc-text)]">Agregar tu propio texto</h3>
            <p className="text-xs leading-5 text-[var(--vc-muted)]">
              Si no subes nada, igual puedes preguntar: los ejemplos ya están listos.
            </p>
            <details className="vc-chat-advanced">
              <summary>Ajustes avanzados</summary>
              <label className="mt-2 block text-xs text-[var(--vc-muted)]">
                Tamaño de cada fragmento: {chunkSize}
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
              <label className="mt-2 block text-xs text-[var(--vc-muted)]">
                Cuánto se solapan: {overlap}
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
            </details>
            <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--vc-signal)]/40 bg-[var(--vc-canvas)] px-3 py-3 text-xs text-[var(--vc-signal-text)]">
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
              <span className="mt-1 block break-all text-[var(--vc-muted)]">
                {ingesting ? "Indexando…" : fileLabel}
              </span>
            </label>
            <input
              value={pasteTitle}
              onChange={(event) => setPasteTitle(event.target.value)}
              placeholder="Título del texto"
              className="vc-field"
            />
            <textarea
              value={pasteText}
              onChange={(event) => setPasteText(event.target.value)}
              placeholder="Pega aquí un texto para indexarlo"
              rows={4}
              className="vc-field"
            />
            <button
              type="button"
              disabled={ingesting || !pasteTitle.trim() || !pasteText.trim()}
              onClick={() => void ingestJson()}
              className="w-full rounded-lg bg-[var(--vc-signal)] px-3 py-3 text-sm font-medium text-[var(--vc-signal-ink)] disabled:opacity-40"
            >
              {ingesting ? "Guardando…" : "Guardar este texto"}
            </button>
          </div>
        </aside>

        <main id="tour-mostrador" className="vc-chat-main">
          <div
            ref={messagesRef}
            className="vc-chat-messages"
            onScroll={onMessagesScroll}
          >
            {messages.length === 0 ? (
              <section id="tour-preguntas" className="vc-chat-empty">
                <p className="vc-folio-index">Empieza aquí · no hace falta saber nada</p>
                <h2 className="mt-2 font-serif text-2xl text-[var(--vc-text)]">
                  Elige una pregunta y mira de dónde sale la respuesta
                </h2>
                <ol className="vc-chat-recipe">
                  <li>Toca una pregunta de la lista.</li>
                  <li>Lee la respuesta.</li>
                  <li>Toca el número [1] para ver la página exacta.</li>
                </ol>
                <div className="mt-4 flex flex-col gap-2">
                  {starters.length === 0 ? (
                    <p className="text-sm text-[var(--vc-faint)]">Preparando preguntas fáciles…</p>
                  ) : (
                    starters.map((question, index) => (
                      <button
                        key={question}
                        id={index === 0 ? "tour-pregunta-pro" : undefined}
                        type="button"
                        disabled={busy}
                        onClick={() => void ask(question)}
                        className={`vc-starter ${index === 0 ? "vc-starter-first" : ""}`}
                      >
                        {index === 0 ? "Empieza por esta: " : ""}
                        {question}
                      </button>
                    ))
                  )}
                </div>
              </section>
            ) : null}

            {messages.map((message) => (
              <article
                key={message.id}
                className={`vc-bubble ${
                  message.role === "user" ? "vc-bubble-user" : "vc-bubble-assistant"
                } ${message.failed ? "vc-bubble-failed" : ""}`}
              >
                <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--vc-muted)]">
                  {message.role === "user" ? "Tú" : "VectorChat"}
                </p>
                {message.role === "assistant" ? (
                  message.content ? (
                    <CitationText
                      text={message.content}
                      onCitationClick={(citation) =>
                        openCitation(citation, message.chunks)
                      }
                    />
                  ) : (
                    <p className="vc-typing" aria-live="polite">
                      Buscando en los documentos
                      <span />
                      <span />
                      <span />
                    </p>
                  )
                ) : (
                  <p className="text-[15px] leading-7">{message.content}</p>
                )}
                {message.role === "assistant" && message.chunks && message.chunks.length > 0 ? (
                  <p className="mt-2 text-xs text-[var(--vc-faint)]">
                    Toca el número, por ejemplo [1], para ver la página de donde salió.
                  </p>
                ) : null}
              </article>
            ))}
          </div>

          {showJump ? (
            <button type="button" className="vc-jump" onClick={jumpToLatest}>
              Ir al final
            </button>
          ) : null}

          <form id="tour-composer" onSubmit={onSubmit} className="vc-composer">
            <label className="sr-only" htmlFor="pregunta">
              Pregunta
            </label>
            <textarea
              id="pregunta"
              ref={composerRef}
              rows={1}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                resizeComposer();
              }}
              onKeyDown={onComposerKey}
              placeholder="Escribe tu pregunta, por ejemplo: ¿Cuánto cuesta el plan Pro?"
              className="vc-composer-input"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              className="vc-composer-send"
            >
              {busy ? "…" : "Enviar"}
            </button>
            <p className="vc-composer-hint">Enter envía · Shift + Enter hace un salto de línea</p>
          </form>
        </main>

        <aside
          id="tour-inspector"
          className={`vc-chat-inspector ${inspectorOpen ? "vc-chat-inspector-open" : ""}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="vc-folio-index">La página citada</p>
              <h2 className="font-serif text-lg text-[var(--vc-text)]">Prueba de la respuesta</h2>
              <p className="mt-1 text-xs leading-5 text-[var(--vc-muted)]">
                Aquí aparece el trozo exacto que usó el chat. Si el dato no está aquí,
                no deberías creerlo.
              </p>
            </div>
            <button
              type="button"
              className="vc-chat-chip vc-chat-close vc-show-below-xl"
              onClick={() => setInspectorOpen(false)}
            >
              Cerrar
            </button>
          </div>

          <details className="vc-chat-advanced mt-4">
            <summary>Ajustes avanzados</summary>
            <label className="mt-2 block text-xs text-[var(--vc-muted)]">
              Cuántos fragmentos buscar: {topK}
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
              Parecido mínimo: {thresholdLabel}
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
            <p className="mt-2 text-[11px] leading-4 text-[var(--vc-faint)]">
              Estos controles se aplican en la siguiente pregunta.
            </p>
          </details>

          <div className="mt-4 space-y-3">
            {activeChunks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--vc-line)] p-3 text-sm text-[var(--vc-muted)]">
                Haz una pregunta. Aquí verás la página exacta que usó la respuesta.
              </p>
            ) : (
              activeChunks.map((chunk) => {
                const percent = Math.max(0, Math.min(100, chunk.similarity * 100));
                const active = highlightCitation === chunk.citation;
                return (
                  <article
                    key={chunk.id}
                    id={`cita-${chunk.citation}`}
                    className={`rounded-xl border p-3 ${
                      active
                        ? "border-[var(--vc-signal)] bg-[var(--vc-signal-soft)]"
                        : "border-[var(--vc-line)] bg-[var(--vc-raised)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-xs text-[var(--vc-signal-text)]">
                        [{chunk.citation}]
                      </p>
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
                    <p className="mt-2 break-words text-xs leading-5 text-[var(--vc-muted)]">
                      {chunk.content}
                    </p>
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
