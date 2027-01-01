import { useEffect, useRef } from "react";
import { LEAVE_DETAIL, LEAVE_TITLE, REFUSED_DETAILS, REFUSED_TITLES } from "../links/notice.ts";
import { linkNotice } from "../links/press.ts";
import { PlayerButton } from "./PlayerButton.tsx";

const close = () => linkNotice.set(null);

/** The studio's `LinkDialog`, on the browser's own dialog. */
export function LinkNotice() {
  const notice = linkNotice.useValue();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (notice) box.current?.showModal();
  }, [notice]);
  if (!notice) return null;
  const detail = notice.kind === "ask" ? LEAVE_DETAIL : REFUSED_DETAILS[notice.kind];
  return (
    <dialog
      ref={box}
      aria-labelledby="link-notice"
      onClose={close}
      className="dark m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border bg-popover p-4 text-sm text-popover-fg backdrop:bg-black/50"
    >
      <h2 id="link-notice" className="font-medium">
        {notice.kind === "ask" ? LEAVE_TITLE : REFUSED_TITLES[notice.kind]}
      </h2>
      {detail && <p className="mt-1 text-xs text-muted-fg">{detail}</p>}
      {notice.kind === "ask" && (
        // Left to right even in a right-to-left address, so its site can't look like another one.
        <div dir="ltr" className="mt-3 rounded-md border bg-muted/50 p-2 text-left">
          <p className="font-semibold wrap-anywhere">{new URL(notice.url).host}</p>
          <p className="max-h-24 overflow-auto font-mono text-xs wrap-anywhere text-muted-fg">
            {notice.url}
          </p>
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <PlayerButton autoFocus className="border px-3" onClick={close}>
          {notice.kind === "ask" ? "Cancel" : "OK"}
        </PlayerButton>
        {notice.kind === "ask" && (
          <a
            href={notice.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={close}
            className="inline-flex h-7 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-fg outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {LEAVE_TITLE.replace("?", "")}
          </a>
        )}
      </div>
    </dialog>
  );
}
