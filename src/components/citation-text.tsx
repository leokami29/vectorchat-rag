"use client";

interface CitationTextProps {
  text: string;
  onCitationClick: (citation: number) => void;
}

export function CitationText({ text, onCitationClick }: CitationTextProps) {
  const parts = text.split(/(\[\d+\])/g);

  return (
    <p className="whitespace-pre-wrap text-[15px] leading-7 text-[var(--vc-text)]">
      {parts.map((part, index) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (!match) {
          return <span key={`${part}-${index}`}>{part}</span>;
        }
        const citation = Number(match[1]);
        return (
          <button
            key={`${part}-${index}`}
            type="button"
            onClick={() => onCitationClick(citation)}
            className="mx-0.5 inline-flex translate-y-[-1px] items-center rounded-md border border-[var(--vc-signal)]/40 bg-[var(--vc-signal)]/10 px-1.5 py-0.5 font-mono text-[12px] font-medium text-[var(--vc-signal-text)] transition hover:bg-[var(--vc-signal)]/20"
            aria-label={`Ver cita ${citation} en el inspector RAG`}
          >
            [{citation}]
          </button>
        );
      })}
    </p>
  );
}
