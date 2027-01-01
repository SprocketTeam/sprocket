import type { ReactNode } from "react";
import { Content, SkipLink } from "./Content.tsx";
import { Footer } from "./Footer.tsx";
import { Header } from "./Header.tsx";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <Header />
      <Content>{children}</Content>
      <Footer />
    </div>
  );
}
