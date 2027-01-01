import { createContext } from "react";
import { createRequest } from "../../../extensions/requests.ts";
import { isInsideInstance } from "../../../project/instances.ts";
import type { NodeType, PropValue } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";

/** The node whose text is being typed in place on the page. */
export const editingText = createRequest<string | null>(null);

/** Set by the Page Editor, which draws hover and selection itself, over the page. */
export const DrawsOutlines = createContext(false);

const TEXT: Partial<Record<NodeType, string>> = {
  Label: "text",
  Heading: "text",
  Link: "text",
  Button: "text",
  SubmitButton: "text",
  CheckBox: "text",
  Switch: "text",
  Option: "text",
  Field: "label",
};

/** The prop a double-click types into in place: what the node shows. */
export function inlineProp(type: NodeType, p: Record<string, PropValue>): string | null {
  if (type === "TextInput" || type === "TextArea") return p.value === "" ? "placeholder" : "value";
  return TEXT[type] ?? null;
}

export function startTyping(id: string, type: NodeType, p: Record<string, PropValue>) {
  if (isInsideInstance(id) || !inlineProp(type, p)) return false;
  editingText.set(id);
  return true;
}

export function finishTyping(id: string, prop: string, before: string, text: string | null) {
  if (editingText.get() === id) editingText.set(null);
  if (text !== null && text !== before) store.setProp(id, prop, text);
}

// Enter keeps it, Escape puts it back; Shift-Enter starts a new line where the text can have one.
export function typingKeys(multiline: boolean, done: (keep: boolean) => void) {
  return (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      done(false);
    } else if (e.key === "Enter" && !(multiline && e.shiftKey)) {
      e.preventDefault();
      done(true);
    }
  };
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();
// preventDefault: a click in a Field's or CheckBox's label would move focus to its box and end typing.
export const typingGuards = {
  onClick: (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  },
  onPointerDown: stop,
  onDoubleClick: stop,
};

/** Props that let a text box or text area on the page be typed in, for its value or placeholder. */
export function fieldTyping(
  id: string,
  prop: string,
  text: string,
  multiline: boolean,
  typing: boolean,
) {
  if (!typing) return {};
  let ended = false;
  const done = (el: HTMLInputElement | HTMLTextAreaElement, keep: boolean) => {
    if (ended) return;
    ended = true;
    finishTyping(id, prop, text, keep ? el.value : null);
  };
  return {
    readOnly: false,
    value: undefined,
    defaultValue: text,
    ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (!el || el.dataset.ready !== undefined) return;
      el.dataset.ready = "";
      el.focus();
      el.select();
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      done(e.currentTarget, true),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      typingKeys(multiline, (keep) => done(e.currentTarget, keep))(e),
    ...typingGuards,
  };
}
