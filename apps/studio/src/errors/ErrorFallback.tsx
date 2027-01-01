import { Component, useEffect, useId, useState, type ReactNode } from "react";
import { btnClass, type Size, type Variant } from "./buttons.ts";
import { ErrorPageMain, Styles } from "./ErrorPage.tsx";
import { reportRequest } from "./handlers.ts";
import { Icon, type IconName } from "./icons.tsx";
import { isLoadFailure } from "./loadFailure.ts";
import { downloadProject, projectInAccount, useProtection, type Protection } from "./protect.ts";
import { makeReport } from "./errorFallback.ts";
import { REPORT_REPO } from "./report.ts";

// Invoker commands open and close the dialogs without any script.
declare module "react" {
  interface ButtonHTMLAttributes<T> {
    command?: "show-modal" | "close";
    commandfor?: string;
  }
}

export interface Caught {
  error: unknown;
  componentStack?: string;
  where?: string;
  time: number;
}

export type FallbackScope = "page" | "panel" | "inline" | "rail" | "dialog";

// Nothing in here may throw: this is what shows when everything else has failed.
const safe = (fn: () => unknown) => () => {
  try {
    const out = fn();
    if (out instanceof Promise) out.catch(() => {});
  } catch {}
};

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Btn({
  variant = "outline",
  size = "default",
  icon,
  className,
  onClick,
  children,
  ...rest
}: {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  className?: string;
  onClick?: () => unknown;
  children?: ReactNode;
  "aria-label"?: string;
  command?: "show-modal" | "close";
  commandfor?: string;
}) {
  return (
    <button
      type="button"
      className={btnClass(variant, size, !!icon, className)}
      onClick={onClick && safe(onClick)}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

function useCopy() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (text: string) => {
    try {
      navigator.clipboard.writeText(text).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    } catch {
      setCopied(false);
    }
  };
  return { copied, copy };
}

function tryReport(caught: Caught | null) {
  if (!caught) return null;
  try {
    return makeReport(caught);
  } catch {
    return null;
  }
}

const showOnMount = (el: HTMLDialogElement | null) => {
  try {
    if (el && !el.open) el.showModal();
  } catch {}
};

function Modal({
  id,
  label,
  show,
  onClose,
  children,
}: {
  id?: string;
  label: string;
  show?: boolean;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      id={id}
      ref={show ? showOnMount : undefined}
      aria-label={label}
      closedby="any"
      className="sp-err-root sp-err-dialog"
      onClose={onClose && safe(onClose)}
    >
      <Styles />
      {children}
    </dialog>
  );
}

function ReportDialog({
  id,
  caught,
  show,
  onClose,
}: {
  id: string;
  caught: Caught;
  show?: boolean;
  onClose?: () => void;
}) {
  const { copied, copy } = useCopy();
  const report = tryReport(caught);
  return (
    <Modal id={id} label="Report a problem" show={show} onClose={onClose}>
      <div className="sp-err-copy">
        <div className="sp-err-title">Report a problem</div>
        <p className="sp-err-desc">
          Help make Sprocket better by filing a new issue on GitHub. Details about your project—like
          its art, name, and code—aren't included in this auto-generated report (but you're welcome
          to share them).
        </p>
      </div>
      {report ? (
        <div className="sp-err-copy" style={{ minWidth: 0 }}>
          <p className="sp-err-rtitle">{report.title}</p>
          <pre className="sp-err-pre">{report.full}</pre>
        </div>
      ) : (
        <p className="sp-err-desc">Couldn't build the details. You can still open GitHub.</p>
      )}
      <div className="sp-err-foot">
        <Btn variant="ghost" command="close" commandfor={id}>
          Cancel
        </Btn>
        <Btn
          icon={copied ? "check" : "copy"}
          onClick={() => report && copy(`${report.title}\n\n${report.full}`)}
        >
          {copied ? "Copied" : "Copy details"}
        </Btn>
        <a
          className={btnClass("primary", "default", true)}
          href={report?.url ?? `https://github.com/${REPORT_REPO}/issues/new?labels=bug`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="external" />
          Report on GitHub
        </a>
      </div>
    </Modal>
  );
}

export function ReportHost() {
  const caught = reportRequest.useValue();
  const id = useId();
  if (!caught) return null;
  return (
    <Guard key={caught.time}>
      <ReportDialog id={id} caught={caught} show onClose={() => reportRequest.set(null)} />
    </Guard>
  );
}

function ReportButton({
  caught,
  size,
  iconOnly,
}: {
  caught: Caught;
  size?: Size;
  iconOnly?: boolean;
}) {
  const id = useId();
  return (
    <Guard>
      {iconOnly ? (
        <Btn
          variant="ghost"
          size={size}
          icon="warning"
          className="sp-err-icon sp-err-dest"
          aria-label="Report a problem"
          command="show-modal"
          commandfor={id}
        />
      ) : (
        <Btn size={size} command="show-modal" commandfor={id}>
          Report a problem
        </Btn>
      )}
      <Guard>
        <ReportDialog id={id} caught={caught} />
      </Guard>
    </Guard>
  );
}

function saveText(p: Protection) {
  switch (p.state) {
    case "idle":
    case "none":
      return null;
    case "saved":
      return "Your work is saved.";
    case "backing-up":
      return "Saving didn't work. Keeping a backup copy…";
    case "backed-up":
      return p.place === "memory"
        ? "Your work isn't saved. Download your project before you reload."
        : "Saving didn't work, so a backup copy was kept in this browser.";
  }
}

function useSafeProtection(): Protection {
  try {
    return useProtection();
  } catch {
    return { state: "idle" };
  }
}

function safeLoadFailure(error: unknown) {
  try {
    return isLoadFailure(error);
  } catch {
    return false;
  }
}

export function ErrorFallback(props: {
  scope: FallbackScope;
  caught: Caught;
  noun?: string;
  onReload: () => void;
  onClose?: () => void;
}) {
  return (
    <div className="sp-err-root" style={{ display: "contents" }}>
      <Styles />
      <Body {...props} />
    </div>
  );
}

function Body({
  scope,
  caught,
  noun = "panel",
  onReload,
  onClose,
}: {
  scope: FallbackScope;
  caught: Caught;
  noun?: string;
  onReload: () => void;
  onClose?: () => void;
}) {
  const protection = useSafeProtection();
  const saved = saveText(protection);
  const unsafe = protection.state === "backed-up" && protection.place === "memory";
  // A file that didn't download stays failed until the page reloads, so there's nothing to report.
  const loadFailed = safeLoadFailure(caught.error);
  const reload = loadFailed ? () => location.reload() : onReload;
  // A lesson is in the account, so it's only offered when nothing else kept the changes.
  const download = (size?: Size) =>
    projectInAccount() && !unsafe ? null : (
      <Btn
        variant="link"
        size={size}
        icon="download"
        className={unsafe ? "sp-err-bold" : ""}
        onClick={() => downloadProject()}
      >
        Download project
      </Btn>
    );

  if (scope === "page")
    return (
      <ErrorPageMain
        title={loadFailed ? "Couldn't load Sprocket" : "Something went wrong"}
        actions={
          <>
            <Btn variant="primary" size="lg" icon="refresh" onClick={reload}>
              Retry
            </Btn>
            {!loadFailed && <ReportButton caught={caught} size="lg" />}
          </>
        }
        aside={download("lg")}
      >
        {loadFailed
          ? "Part of Sprocket didn't download. Check your connection, then reload."
          : "Sprocket ran into a problem and had to stop. Try reloading the page."}{" "}
        <span className="sp-err-bold">{saved}</span>
      </ErrorPageMain>
    );

  if (scope === "inline")
    return (
      <div role="alert" className="sp-err-inline">
        <Icon name="warning" />
        <span className="sp-err-inline-t">
          {loadFailed ? `${noun} couldn't load` : `${noun} crashed`}
        </span>
        <Btn size="xs" onClick={reload}>
          {loadFailed ? "Reload page" : "Reload"}
        </Btn>
        {!loadFailed && <ReportButton caught={caught} size="xs" />}
      </div>
    );

  if (scope === "rail")
    return (
      <div role="alert" className="sp-err-rail">
        <span className="sp-err-sr">
          {loadFailed ? `${noun} couldn't load` : `${noun} crashed`}
        </span>
        {loadFailed ? (
          <span className="sp-err-dest">
            <Icon name="warning" />
          </span>
        ) : (
          <ReportButton caught={caught} iconOnly />
        )}
        <Btn
          variant="ghost"
          icon="refresh"
          className="sp-err-icon"
          aria-label={loadFailed ? "Reload page" : "Reload"}
          onClick={reload}
        />
      </div>
    );

  const title = loadFailed ? `${noun} couldn't load` : `${noun} crashed`;

  const body = (
    <div className={`sp-err-empty${scope === "panel" ? " sp-err-panel" : ""}`}>
      <div className="sp-err-head">
        <div className="sp-err-media">
          <Icon name="warning" />
        </div>
        <div role="alert" className="sp-err-title">
          {title}
        </div>
        <div className="sp-err-desc">
          {loadFailed
            ? "Part of Sprocket didn't download. Check your connection, then reload the page."
            : scope === "dialog"
              ? "The editor is unaffected by this issue."
              : "The rest of the page is unaffected by this issue."}{" "}
          <span className="sp-err-bold">{saved}</span>
        </div>
      </div>
      <div className="sp-err-content">
        <div className="sp-err-actions sp-err-center">
          <Btn variant="primary" icon="refresh" onClick={reload}>
            {loadFailed ? "Reload page" : `Reload ${noun}`}
          </Btn>
          {!loadFailed && <ReportButton caught={caught} />}
        </div>
        {unsafe && download()}
      </div>
    </div>
  );

  if (scope === "dialog")
    return (
      <Modal label={title} show onClose={onClose}>
        {body}
      </Modal>
    );

  return body;
}
