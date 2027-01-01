import type { ReactNode } from "react";
import { FALLBACK_CSS } from "./fallbackStyles.ts";
import { Icon, type IconName } from "./icons.tsx";

// Shared by the crash page, Not found, and the server's static 500 page, so all three match exactly.

export function Styles() {
  return <style>{FALLBACK_CSS}</style>;
}

export function ErrorPageMain({
  title,
  code,
  icon = "warning",
  children,
  actions,
  aside,
}: {
  title: ReactNode;
  code?: number;
  icon?: IconName;
  children: ReactNode;
  actions: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <main className="sp-err-page">
      <div className="sp-err-page-in">
        <div className="sp-err-badge">
          <Icon name={icon} />
        </div>
        <div className="sp-err-copy">
          <h1 className="sp-err-h1">
            {title}
            {code !== undefined && <span className="sp-err-code">{code}</span>}
          </h1>
          <p className="sp-err-p">{children}</p>
        </div>
        <div className="sp-err-stack">
          <div className="sp-err-actions">{actions}</div>
          {aside}
        </div>
      </div>
    </main>
  );
}

export function ErrorPage(props: Parameters<typeof ErrorPageMain>[0]) {
  return (
    <div className="sp-err-root" style={{ display: "contents" }}>
      <Styles />
      <ErrorPageMain {...props} />
    </div>
  );
}
