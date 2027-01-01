import { createInlineEdit, definePrimitive, live, type InlineEditReason } from "@ui-sdk/core";

export interface InlineEditOptions {
  value: string;
  onCommit?: (next: string) => void;
  /** The text stays as it was: Escape, no change, or a name that can't be used. */
  onCancel?: () => void;
  /** Why the text can't be used, or nothing. */
  problem?: (next: string) => string | undefined;
}

interface InlineEditState {
  editing: string | null;
  problem: string | undefined;
}

/** One field that starts out being edited: Enter, Tab, or leaving saves, and Escape doesn't. */
export const inlineEdit = definePrimitive({
  name: "inline-edit",
  options: { value: "string", onCommit: "callback", onCancel: "callback", problem: "value" },
  state: (_options: InlineEditOptions): InlineEditState => ({ editing: null, problem: undefined }),
  api: (context) => {
    const { store, options } = context;
    let saved: string | undefined;
    const edit = createInlineEdit<InlineEditState>(context, {
      key: "editing",
      value: () => options().value,
      commit: (_id, text) => {
        const next = text.trim();
        const { value, problem } = options();
        if (next && next !== value) {
          const wrong = problem?.(next);
          if (wrong) {
            store.set({ problem: wrong });
            return false;
          }
          saved = next;
        }
        return true;
      },
    });
    const origin = typeof document === "undefined" ? null : document.activeElement;
    let field: HTMLElement | undefined;
    edit.start("text");
    // createInlineEdit gives focus back while the field is still in the page, so it stays there.
    const giveBack = () => {
      const row = field?.parentElement?.closest<HTMLElement>("[tabindex], button");
      requestAnimationFrame(() => {
        const back = [origin, row].find((el) => el?.isConnected && el !== document.body);
        if (document.activeElement === document.body && back instanceof HTMLElement) back.focus();
      });
    };
    const done = (byKey = false) => {
      if (store.get().editing !== null) return;
      if (byKey) giveBack();
      const { onCommit, onCancel } = options();
      if (saved === undefined) onCancel?.();
      else onCommit?.(saved);
    };
    return {
      bindField(el: HTMLInputElement) {
        field = el;
        return edit.bindInput(el);
      },
      check: (text: string) =>
        store.set({ problem: text.trim() ? options().problem?.(text) : undefined }),
      keydown(event: KeyboardEvent) {
        event.stopPropagation();
        if (edit.inputKeydown(event)) done(true);
      },
      leave(event: Event) {
        const reason: InlineEditReason = "focus-out";
        if (!edit.end(reason, event)) edit.cancel();
        done();
      },
    };
  },
  slots: (slot) => ({
    root: slot<object, { problem: string | undefined }>({
      state: (state) => ({ problem: state.problem }),
    }),
    input: slot({
      attrs: () => ({ spellcheck: "false", autocomplete: "off" }),
      live: live((state) => ({
        "aria-invalid": state.problem ? "true" : undefined,
        "aria-description": state.problem,
      })),
      on: {
        input: (event, { api }) => api.check((event.target as HTMLInputElement).value),
        keydown: (event, { api }) => api.keydown(event),
        focusout: (event, { api }) => api.leave(event),
      },
      bind: (el, { api }) => api.bindField(el as HTMLInputElement),
    }),
  }),
});
