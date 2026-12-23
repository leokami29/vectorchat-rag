interface PortfolioCreditProps {
  className?: string;
}

export function PortfolioCredit({ className = "" }: PortfolioCreditProps) {
  return (
    <p className={`vc-credit ${className}`.trim()}>
      Hecho por{" "}
      <a
        href="https://www.linkedin.com/in/leonel-polanco-fernandez-98a764212/"
        target="_blank"
        rel="noopener noreferrer"
      >
        Leonel Polanco
      </a>
      {" · "}
      <a
        href="https://github.com/leokami29/vectorchat-rag"
        target="_blank"
        rel="noopener noreferrer"
      >
        GitHub
      </a>
    </p>
  );
}
