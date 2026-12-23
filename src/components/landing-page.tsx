"use client";

import { useEffect, useState } from "react";
import { PortfolioCredit } from "@/components/portfolio-credit";
import { ButtonLink } from "@/components/ui/button";

const STEPS = [
  {
    id: "pregunta",
    number: "01",
    title: "Tú haces una pregunta",
    plain:
      "Escribes algo como “¿Cuánto cuesta el plan Pro?”. VectorChat todavía no inventa la respuesta: primero va a buscar en los documentos.",
    analogy:
      "Es como preguntarle a un bibliotecario. Él no se inventa el libro: se va a buscar la página correcta.",
    visual: "question",
    tip: "Pregunta de ejemplo: ¿Cuánto cuesta el plan Pro de Nimbus Analytics?",
  },
  {
    id: "documentos",
    number: "02",
    title: "Los documentos se cargan",
    plain:
      "Puedes subir un PDF, un Markdown o pegar texto. La app los convierte en texto limpio para poder leerlos.",
    analogy:
      "Es meter los papeles de la empresa en una carpeta grande. Si no están ahí, el chat no puede “saberlos”.",
    visual: "docs",
    tip: "En la demo ya hay 3 documentos de ejemplo listos para probar.",
  },
  {
    id: "trozos",
    number: "03",
    title: "Se parten en trocitos",
    plain:
      "Un documento largo se corta en fragmentos pequeños, con un poco de solape entre uno y el siguiente. Así no se pierde una frase a mitad.",
    analogy:
      "Es como marcar con sticky notes las partes útiles de un libro, en vez de buscar página por página cada vez.",
    visual: "chunks",
    tip: "Cada trozo se llama “chunk”. Puedes cambiar su tamaño en el chat.",
  },
  {
    id: "numeros",
    number: "04",
    title: "Cada trozo se convierte en números",
    plain:
      "El texto se transforma en una lista de números (un “vector”). Textos parecidos quedan cerca entre sí. Eso permite buscar por significado, no solo por palabras exactas.",
    analogy:
      "Imagina un mapa: “precio del plan Pro” y “cuánto cuesta Pro” quedan cerca, aunque no digan lo mismo letra por letra.",
    visual: "vectors",
    tip: "En la demo esos números se calculan en tu servidor, sin necesidad de una clave de IA.",
  },
  {
    id: "buscar",
    number: "05",
    title: "Se busca lo más parecido",
    plain:
      "Tu pregunta también se convierte en números. Luego se miden qué trozos están más cerca. Eso se llama similitud coseno: un porcentaje de parecido.",
    analogy:
      "El bibliotecario compara tu pregunta con todas las sticky notes y te trae las 3 o 4 más cercanas.",
    visual: "search",
    tip: "Ejemplo real: un fragmento puede salir con 60% de similitud. Tú decides el mínimo en el Inspector RAG.",
  },
  {
    id: "respuesta",
    number: "06",
    title: "Se escribe la respuesta con pruebas",
    plain:
      "Con esos trozos, el asistente arma la respuesta en vivo, frase a frase. Cada dato importante lleva una cita como [1] o [2]. Si haces clic, ves el fragmento exacto.",
    analogy:
      "No te da solo “confía en mí”: te muestra de qué página salió cada dato.",
    visual: "answer",
    tip: "Eso es el Inspector RAG: el panel donde abres la evidencia.",
  },
] as const;

type StepVisual = (typeof STEPS)[number]["visual"];

function StepScene({ visual, active }: { visual: StepVisual; active: boolean }) {
  return (
    <div
      className={`vc-scene ${active ? "vc-scene-active" : ""}`}
      aria-hidden="true"
    >
      {visual === "question" ? (
        <svg viewBox="0 0 360 220" className="h-full w-full">
          <rect
            x="36"
            y="58"
            width="220"
            height="64"
            rx="18"
            className="vc-scene-fill"
          />
          <text x="56" y="98" className="vc-scene-label">
            ¿Cuánto cuesta el plan Pro?
          </text>
          <circle cx="292" cy="90" r="28" className="vc-scene-accent" />
          <path
            d="M278 90 H306 M292 76 V104"
            className="vc-scene-stroke"
            strokeWidth="4"
          />
          <g className="vc-scene-float">
            <circle cx="78" cy="168" r="6" className="vc-scene-dot" />
            <circle cx="118" cy="176" r="4" className="vc-scene-dot" />
            <circle cx="158" cy="164" r="5" className="vc-scene-dot" />
          </g>
        </svg>
      ) : null}

      {visual === "docs" ? (
        <svg viewBox="0 0 360 220" className="h-full w-full">
          <g className="vc-scene-stack">
            <rect x="70" y="48" width="120" height="150" rx="12" className="vc-scene-fill" />
            <rect x="120" y="38" width="120" height="150" rx="12" className="vc-scene-fill-2" />
            <rect x="170" y="28" width="120" height="150" rx="12" className="vc-scene-accent-soft" />
          </g>
          <text x="188" y="78" className="vc-scene-label">
            PDF
          </text>
          <text x="188" y="108" className="vc-scene-label">
            Markdown
          </text>
          <text x="188" y="138" className="vc-scene-label">
            Texto
          </text>
        </svg>
      ) : null}

      {visual === "chunks" ? (
        <svg viewBox="0 0 360 220" className="h-full w-full">
          {[0, 1, 2].map((index) => (
            <g key={index}>
              <rect
                x={56 + index * 22}
                y={46 + index * 34}
                width="210"
                height="40"
                rx="12"
                className={index === 1 ? "vc-scene-accent-soft" : "vc-scene-fill"}
              />
              <text
                x={162 + index * 22}
                y={72 + index * 34}
                textAnchor="middle"
                className="vc-scene-label"
              >
                {`trozo ${index + 1}`}
              </text>
            </g>
          ))}
        </svg>
      ) : null}

      {visual === "vectors" ? (
        <svg viewBox="0 0 360 220" className="h-full w-full">
          <circle cx="180" cy="110" r="78" className="vc-scene-ring" />
          <g className="vc-scene-orbit">
            <circle cx="180" cy="42" r="8" className="vc-scene-dot" />
            <circle cx="248" cy="140" r="7" className="vc-scene-accent" />
            <circle cx="112" cy="148" r="6" className="vc-scene-dot" />
          </g>
          <text x="180" y="116" textAnchor="middle" className="vc-scene-label">
            [0.18, -0.04, 0.11…]
          </text>
        </svg>
      ) : null}

      {visual === "search" ? (
        <svg viewBox="0 0 360 220" className="h-full w-full">
          <circle cx="120" cy="100" r="50" className="vc-scene-ring" />
          <circle cx="240" cy="100" r="50" className="vc-scene-ring" />
          <path
            d="M160 78 C180 58, 180 58, 200 78"
            className="vc-scene-stroke vc-scene-draw"
          />
          <text x="120" y="106" textAnchor="middle" className="vc-scene-label">
            pregunta
          </text>
          <text x="240" y="106" textAnchor="middle" className="vc-scene-label">
            trozo
          </text>
          <rect
            x="118"
            y="168"
            width="124"
            height="30"
            rx="15"
            className="vc-scene-accent-soft"
          />
          <text x="180" y="188" textAnchor="middle" className="vc-scene-label">
            60.8% parecido
          </text>
        </svg>
      ) : null}

      {visual === "answer" ? (
        <svg viewBox="0 0 360 220" className="h-full w-full">
          <rect x="42" y="42" width="276" height="136" rx="18" className="vc-scene-fill" />
          <text x="64" y="84" className="vc-scene-label">
            El plan Pro cuesta 79 USD…
          </text>
          <rect x="64" y="104" width="42" height="28" rx="10" className="vc-scene-accent" />
          <text x="74" y="123" className="vc-scene-ink">
            [1]
          </text>
          <rect x="116" y="104" width="42" height="28" rx="10" className="vc-scene-fill-2" />
          <text x="126" y="123" className="vc-scene-label">
            [2]
          </text>
          <g className="vc-scene-typing">
            <circle cx="72" cy="154" r="4" className="vc-scene-dot" />
            <circle cx="88" cy="154" r="4" className="vc-scene-dot" />
            <circle cx="104" cy="154" r="4" className="vc-scene-dot" />
          </g>
        </svg>
      ) : null}
    </div>
  );
}

export function LandingPage() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (reducedMotion || paused) {
      return;
    }
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % STEPS.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  const step = STEPS[active] ?? STEPS[0];

  return (
    <div className="vc-shell vc-landing vc-folio">
      <div className="vc-folio-rules" aria-hidden="true" />
      <p className="vc-folio-spine" aria-hidden="true">
        Biblioteca · fichas · citas
      </p>

      <header className="vc-folio-header">
        <a href="#inicio" className="vc-folio-mark">
          <span className="vc-folio-stamp">VC</span>
          <span>
            <span className="vc-kicker">Mostrador de consulta</span>
            <span className="vc-folio-name">VectorChat</span>
          </span>
        </a>
        <nav className="vc-folio-nav" aria-label="Principal">
          <a href="#para-quien">En simple</a>
          <a href="#pasos">Paso a paso</a>
          <ButtonLink href="/chat">Probar el chat</ButtonLink>
        </nav>
      </header>

      <main className="vc-folio-main">
        <section id="inicio" className="vc-folio-hero">
          <div className="vc-folio-hero-copy vc-reveal">
            <p className="vc-folio-index">Ficha 00 · para quien llega sin saber nada</p>
            <h1>
              Un chat que
              <em> no se inventa</em>
              <span> la página.</span>
            </h1>
            <p className="vc-folio-lead">
              VectorChat lee tus documentos, busca el trozo que responde y te enseña
              exactamente de dónde salió cada dato.
            </p>
            <div className="vc-folio-actions">
              <ButtonLink href="/chat">Entrar al chat</ButtonLink>
              <a href="#pasos" className="vc-button-ghost">
                Ver cómo funciona
              </a>
            </div>
            <p className="vc-folio-aside-note">
              No hace falta saber qué es una base vectorial. Piensa en una biblioteca
              que te deja mirar el libro.
            </p>
          </div>

          <aside className="vc-ticket vc-reveal vc-reveal-delay" aria-label="Ejemplo de cita">
            <div className="vc-ticket-hole" aria-hidden="true" />
            <p className="vc-ticket-kicker">Boleta de préstamo</p>
            <p className="vc-ticket-q">¿Cuánto cuesta el plan Pro?</p>
            <div className="vc-ticket-rule" />
            <p className="vc-ticket-a">
              El plan Pro cuesta <strong>79 USD</strong> al mes.
              <span className="vc-ticket-cite">[1]</span>
            </p>
            <p className="vc-ticket-src">FAQ de Nimbus Analytics · fragmento 1</p>
            <div className="vc-ticket-stamp">Con evidencia</div>
            <ol className="vc-ticket-path">
              <li>Pregunta</li>
              <li>Busca</li>
              <li>Cita</li>
            </ol>
          </aside>
        </section>

        <section className="vc-folio-strip" aria-label="Recorrido corto">
          <span>Documento</span>
          <span>Trocito</span>
          <span>Números</span>
          <span>Parecido</span>
          <span>Cita</span>
        </section>

        <section id="para-quien" className="vc-folio-spread vc-reveal">
          <div>
            <p className="vc-folio-index">01 · el problema</p>
            <h2>Un chat normal a veces inventa.</h2>
          </div>
          <div className="vc-folio-prose">
            <p>
              VectorChat no responde de memoria. Primero abre la carpeta de documentos
              —PDFs, guías o preguntas frecuentes— y solo entonces escribe.
            </p>
            <p>
              Esa forma de trabajar se llama RAG. En cristiano:{" "}
              <strong>buscar primero y explicar después</strong>.
            </p>
            <p>
              La base de datos vectorial es el cajón donde esos trozos quedan guardados
              como números, para encontrarlos por parecido y no solo por la palabra exacta.
            </p>
          </div>
        </section>

        <section className="vc-folio-catalog vc-reveal">
          <div className="vc-folio-catalog-head">
            <p className="vc-folio-index">02 · la metáfora</p>
            <h2>Piensa en una biblioteca</h2>
          </div>
          <div className="vc-catalog-cards">
            <article>
              <span>A</span>
              <h3>Los libros</h3>
              <p>Son tus documentos. Si no están en la sala, el chat no puede citarlos.</p>
            </article>
            <article>
              <span>B</span>
              <h3>Las fichas</h3>
              <p>Son los trocitos. Cada uno guarda una idea útil, no el libro entero.</p>
            </article>
            <article>
              <span>C</span>
              <h3>El mapa</h3>
              <p>Es la base vectorial: dice qué fichas quedan cerca de tu pregunta.</p>
            </article>
            <article>
              <span>D</span>
              <h3>El bibliotecario</h3>
              <p>Es el chat. Busca, lee y te responde mostrando la página.</p>
            </article>
          </div>
        </section>

        <section id="pasos" className="vc-steps-panel vc-folio-steps">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="vc-folio-index">03 · la guía</p>
              <h2 className="mt-2 font-serif text-3xl text-[var(--vc-text)] md:text-4xl">
                Cómo funciona, paso a paso
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--vc-muted)]">
                Toca un paso o deja que avance solo. Cada pantalla usa palabras simples y
                un dibujo de lo que ocurre por dentro.
              </p>
            </div>
            <button
              type="button"
              className="vc-button-ghost"
              onClick={() => setPaused((value) => !value)}
            >
              {paused || reducedMotion ? "Reanudar" : "Pausar animación"}
            </button>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-[0.92fr_1.08fr]">
            <ol className="space-y-2">
              {STEPS.map((item, index) => {
                const selected = index === active;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPaused(true);
                        setActive(index);
                      }}
                      className={`vc-step-tab ${selected ? "vc-step-tab-active" : ""}`}
                      aria-current={selected ? "step" : undefined}
                    >
                      <span className="font-mono text-xs text-[var(--vc-accent)]">
                        {item.number}
                      </span>
                      <span className="mt-1 block text-left text-sm font-semibold text-[var(--vc-text)] md:text-base">
                        {item.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            <article className="vc-step-detail" key={step.id}>
              <StepScene visual={step.visual} active />
              <div className="mt-5">
                <p className="vc-kicker">Paso {step.number}</p>
                <h3 className="mt-2 font-serif text-3xl text-[var(--vc-text)]">
                  {step.title}
                </h3>
                <p className="mt-3 text-base leading-7 text-[var(--vc-muted)]">
                  {step.plain}
                </p>
                <p className="mt-4 rounded-[var(--vc-radius-md)] border border-[var(--vc-line)] bg-[var(--vc-inset)] p-4 text-sm leading-6 text-[var(--vc-signal-text)]">
                  <span className="font-semibold text-[var(--vc-signal)]">En simple: </span>
                  {step.analogy}
                </p>
                <p className="mt-3 font-mono text-xs leading-5 text-[var(--vc-faint)]">
                  {step.tip}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  className="vc-button-ghost"
                  onClick={() => {
                    setPaused(true);
                    setActive((current) => (current - 1 + STEPS.length) % STEPS.length);
                  }}
                >
                  Anterior
                </button>
                <div className="flex flex-wrap justify-center gap-1.5" aria-hidden="true">
                  {STEPS.map((item, index) => (
                    <span
                      key={item.id}
                      className={`h-1.5 w-4 rounded-full sm:w-5 ${
                        index === active
                          ? "bg-[var(--vc-accent)]"
                          : "bg-[var(--vc-line-strong)]"
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="vc-button-ghost"
                  onClick={() => {
                    setPaused(true);
                    setActive((current) => (current + 1) % STEPS.length);
                  }}
                >
                  Siguiente
                </button>
              </div>
            </article>
          </div>

          <div className="mt-8 hidden overflow-hidden md:block">
            <svg
              viewBox="0 0 980 120"
              className="h-auto w-full"
              role="img"
              aria-label="Flujo animado de los seis pasos"
            >
              <path className="vc-flow-line" d="M40 48 H940" />
              <path className="vc-flow-dash" d="M40 48 H940" />
              {STEPS.map((item, index) => {
                const x = 40 + index * 180;
                const selected = index === active;
                return (
                  <g
                    key={item.id}
                    className="vc-flow-node"
                    onClick={() => {
                      setPaused(true);
                      setActive(index);
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    <circle
                      cx={x}
                      cy={48}
                      r={selected ? 20 : 14}
                      fill={selected ? "var(--vc-accent)" : "var(--vc-raised)"}
                      stroke="var(--vc-line-strong)"
                    />
                    <text
                      x={x}
                      y={53}
                      textAnchor="middle"
                      fill={selected ? "var(--vc-accent-ink)" : "var(--vc-text)"}
                      fontSize="11"
                      fontFamily="var(--font-plex-mono), monospace"
                    >
                      {index + 1}
                    </text>
                    <text
                      x={x}
                      y={92}
                      textAnchor="middle"
                      fill="var(--vc-muted)"
                      fontSize="12"
                    >
                      {item.title.split(" ").slice(0, 3).join(" ")}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        <section className="vc-folio-pieces vc-reveal">
          <article>
            <p className="vc-folio-index">Sala</p>
            <h2>Base de conocimiento</h2>
            <p>
              Aquí viven los documentos. Puedes agregar texto nuevo y borrar lo que tú
              hayas subido. Los ejemplos se quedan para que siempre haya algo que preguntar.
            </p>
          </article>
          <article>
            <p className="vc-folio-index">Mostrador</p>
            <h2>Chat con citas</h2>
            <p>
              La respuesta aparece poco a poco. Cuando veas [1] o [2], haz clic: se abre el
              fragmento exacto que usó el asistente.
            </p>
          </article>
          <article>
            <p className="vc-folio-index">Lupa</p>
            <h2>Inspector RAG</h2>
            <p>
              Es el panel de transparencia. Muestra qué trozos recuperó, qué tan parecidos
              son y de qué documento salieron.
            </p>
          </article>
        </section>

        <section className="vc-glossary vc-folio-glossary vc-reveal">
          <div>
            <p className="vc-folio-index">04 · diccionario</p>
            <h2 className="mt-2 font-serif text-3xl text-[var(--vc-text)]">
              Palabras raras, en humano
            </h2>
          </div>
          <dl className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="vc-raised p-4">
              <dt className="font-semibold text-[var(--vc-text)]">RAG</dt>
              <dd className="mt-1 text-sm leading-6 text-[var(--vc-muted)]">
                Buscar primero en documentos y después escribir la respuesta.
              </dd>
            </div>
            <div className="vc-raised p-4">
              <dt className="font-semibold text-[var(--vc-text)]">Chunk / fragmento</dt>
              <dd className="mt-1 text-sm leading-6 text-[var(--vc-muted)]">
                Un pedacito de texto del documento, listo para buscarse.
              </dd>
            </div>
            <div className="vc-raised p-4">
              <dt className="font-semibold text-[var(--vc-text)]">Embedding / vector</dt>
              <dd className="mt-1 text-sm leading-6 text-[var(--vc-muted)]">
                El texto convertido en números para medir parecido.
              </dd>
            </div>
            <div className="vc-raised p-4">
              <dt className="font-semibold text-[var(--vc-text)]">Similitud coseno</dt>
              <dd className="mt-1 text-sm leading-6 text-[var(--vc-muted)]">
                La nota de parecido entre tu pregunta y un trozo. Más alto = más relevante.
              </dd>
            </div>
            <div className="vc-raised p-4">
              <dt className="font-semibold text-[var(--vc-text)]">Base vectorial</dt>
              <dd className="mt-1 text-sm leading-6 text-[var(--vc-muted)]">
                El almacén de esos números. En la demo vive en memoria; en producción puede
                ser PostgreSQL con pgvector.
              </dd>
            </div>
            <div className="vc-raised p-4">
              <dt className="font-semibold text-[var(--vc-text)]">Cita [1]</dt>
              <dd className="mt-1 text-sm leading-6 text-[var(--vc-muted)]">
                Un enlace a la evidencia. No es decoración: abre el texto fuente.
              </dd>
            </div>
          </dl>
        </section>

        <section className="vc-cta vc-folio-cta vc-reveal">
          <div>
            <p className="vc-folio-index">05 · el mostrador</p>
            <h2 className="mt-2 font-serif text-3xl text-[var(--vc-text)] md:text-4xl">
              Abre el chat y pregunta algo real
            </h2>
            <p className="mt-3 max-w-2xl text-base leading-7 text-[var(--vc-muted)]">
              Empieza con “¿Cuánto cuesta el plan Pro?”. Mira la respuesta, haz clic en
              [1] y verás el fragmento. Esa es la idea completa del proyecto.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href="/chat">Ir al espacio interactivo</ButtonLink>
            <a href="#pasos" className="vc-button-ghost">
              Repasar los pasos
            </a>
          </div>
        </section>
      </main>

      <footer className="vc-folio-footer">
        <PortfolioCredit />
      </footer>
    </div>
  );
}
