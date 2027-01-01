import { useRef } from "react";
import { finishTyping, typingGuards, typingKeys } from "./inlineEdit.ts";

/** Text typed in place, standing in for the node's text until it's kept or put back. */
export function InlineText({
  id,
  prop,
  text,
  multiline = false,
}: {
  id: string;
  prop: string;
  text: string;
  multiline?: boolean;
}) {
  const ended = useRef(false);
  const done = (el: HTMLElement, keep: boolean) => {
    if (ended.current) return;
    ended.current = true;
    finishTyping(id, prop, text, keep ? el.innerText.replace(/\n$/, "") : null);
  };
  return (
    <span
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      ref={(el) => {
        if (!el || el.dataset.ready !== undefined) return;
        el.dataset.ready = "";
        el.textContent = text;
        el.focus();
        getSelection()?.selectAllChildren(el);
      }}
      onBlur={(e) => done(e.currentTarget, true)}
      onKeyDown={(e) => typingKeys(multiline, (keep) => done(e.currentTarget, keep))(e)}
      {...typingGuards}
      className="cursor-text caret-current outline-none select-text"
    />
  );
}
