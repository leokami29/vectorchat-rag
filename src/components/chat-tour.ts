import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";

const TOUR_KEY = "vectorchat-tour-v1";

export function hasSeenChatTour(): boolean {
  try {
    return window.localStorage.getItem(TOUR_KEY) === "1";
  } catch {
    return false;
  }
}

export function markChatTourSeen(): void {
  try {
    window.localStorage.setItem(TOUR_KEY, "1");
  } catch {
    // El recorrido puede repetirse si el navegador bloquea el almacenamiento.
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function startChatTour(options: {
  openLibrary: () => void;
  openInspector: () => void;
  closePanels: () => void;
  askExample: () => void;
}): Driver {
  const steps: DriveStep[] = [
    {
      popover: {
        title: "Esto es lo único que tienes que hacer",
        description:
          "No hace falta saber qué es una base vectorial. Elige una pregunta, lee la respuesta y toca el número [1] para ver de qué página salió.",
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "#tour-libros",
      popover: {
        title: "1. Los libros ya están puestos",
        description:
          "A la izquierda están los documentos. Los de ejemplo ya vienen listos. Si quieres, más abajo puedes pegar un texto tuyo.",
        side: "right",
        align: "start",
      },
      waitForElement: 800,
      onHighlightStarted: (_element, _step, { driver: tour }) => {
        options.openLibrary();
        window.setTimeout(() => tour.refresh(), 60);
      },
    },
    {
      element: "#tour-preguntas",
      popover: {
        title: "2. Empieza por una pregunta lista",
        description:
          "No inventes nada todavía. Toca la primera: “¿Cuánto cuesta el plan Pro…?”. VectorChat busca en los documentos antes de escribir.",
        side: "top",
        align: "start",
      },
      onHighlightStarted: () => {
        options.closePanels();
      },
    },
    {
      element: "#tour-pregunta-pro",
      popover: {
        title: "3. Un clic y listo",
        description:
          "Pulsa Siguiente y yo haré esa pregunta por ti. Luego solo tienes que mirar la respuesta.",
        side: "bottom",
        align: "start",
        nextBtnText: "Preguntar por mí",
        onNextClick: (_element, _step, { driver: tour }) => {
          options.askExample();
          window.setTimeout(() => tour.moveNext(), 700);
        },
      },
    },
    {
      element: "#tour-mostrador",
      popover: {
        title: "4. Aquí aparece la respuesta",
        description:
          "Espera un momento. Cuando veas un número como [1], ese número es la prueba: no es un adorno.",
        side: "left",
        align: "start",
      },
    },
    {
      element: "#tour-inspector",
      popover: {
        title: "5. Toca [1] para ver la página",
        description:
          "El panel de la derecha, o el botón “La página”, muestra el trozo exacto del documento. Así compruebas que el chat no se lo inventó.",
        side: "left",
        align: "start",
      },
      waitForElement: 800,
      onHighlightStarted: (_element, _step, { driver: tour }) => {
        options.openInspector();
        window.setTimeout(() => tour.refresh(), 60);
      },
    },
    {
      element: "#tour-composer",
      popover: {
        title: "6. Después escribe la tuya",
        description:
          "Cuando quieras, escribe aquí cualquier pregunta sobre los documentos y pulsa Enviar. Si te pierdes, el botón “Cómo se usa” repite este recorrido.",
        side: "top",
        align: "start",
      },
      onHighlightStarted: () => {
        options.closePanels();
      },
    },
  ];

  const tour = driver({
    animate: true,
    showProgress: true,
    allowClose: true,
    overlayColor: "#0e0d0b",
    overlayOpacity: 0.72,
    stagePadding: 8,
    stageRadius: 14,
    popoverClass: "vc-driver",
    nextBtnText: "Siguiente",
    prevBtnText: "Atrás",
    doneBtnText: "Ya puedo usarlo",
    progressText: "{{current}} de {{total}}",
    steps,
    onDestroyed: () => {
      markChatTourSeen();
      options.closePanels();
    },
  });

  void wait(80).then(() => tour.drive());
  return tour;
}
