import type { ReactNode } from "react";

export function Badge({ children }: { children: ReactNode }) {
  return <span className="vc-badge">{children}</span>;
}
