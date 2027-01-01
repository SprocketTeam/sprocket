import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { askedView, type AskedView } from "../../project/question.ts";
import { useStudio } from "../../project/store.ts";
import { DialogFocusContext, type DialogFocus } from "./dialogFocus.ts";
import { GameDialog } from "./GameDialog.tsx";
import { QUESTION_BOX } from "./questionBox.ts";
import { QuestionBody } from "./QuestionBody.tsx";
import { acceptQuestion, changeQuestion, questions, type Question } from "./questions.ts";
import { SceneView } from "./screen/SceneView.tsx";

/** The question of a `confirm` or `ask` block, over the app. */
export function QuestionDialog() {
  const [question] = questions.useValue();
  return question ? <Asking key={question.id} question={question} /> : null;
}

function Asking({ question }: { question: Question }) {
  const view = useStudio((s) =>
    s.asked?.id === question.id ? askedView(s.project, s.asked) : null,
  );
  const opened = useRef(false);
  const [focus] = useState<DialogFocus>(() => ({
    opener: document.activeElement,
    // Drawing it another way drops the focus if it was in it.
    opening: () => !opened.current || document.activeElement === document.body,
    open: () => questions.get()[0]?.id === question.id,
  }));
  // After the dialog's own effects, which take the focus the first time.
  useEffect(() => {
    opened.current = true;
    return () => void (opened.current = false);
  }, []);
  return (
    <DialogFocusContext.Provider value={focus}>
      {view?.own ? (
        <OwnQuestion question={question} view={view} />
      ) : (
        <BuiltInQuestion question={question} view={view} />
      )}
    </DialogFocusContext.Provider>
  );
}

function BuiltInQuestion({ question, view }: { question: Question; view: AskedView | null }) {
  const { answer } = question;
  const box = view?.parts.answer;
  // The game's keys listen above this, so Space on a button isn't also a jump.
  const keys = useCallback(
    (title: HTMLElement | null) => {
      const box = title?.parentElement;
      if (!box) return;
      const key = (e: KeyboardEvent) => {
        e.stopPropagation();
        // Escape while an input method is open closes that, not the question.
        if (e.key !== "Escape" || e.isComposing) return;
        e.preventDefault();
        answer();
      };
      box.addEventListener("keydown", key);
      return () => box.removeEventListener("keydown", key);
    },
    [answer],
  );
  return (
    <GameDialog
      backdrop="rgb(0 0 0 / 0.4)"
      dismissible={false}
      onDismiss={() => {}}
      className={QUESTION_BOX}
    >
      <QuestionBody
        question={question}
        title={keys}
        typed={
          view && box !== undefined
            ? { text: view.answer, change: (text) => changeQuestion(box, "value", text) }
            : undefined
        }
      />
    </GameDialog>
  );
}

const nodeIn = (box: HTMLElement | null, id: string | undefined) =>
  id === undefined ? null : box?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);

/** The project's own copy of the question prefab. */
function OwnQuestion({ question, view }: { question: Question; view: AskedView }) {
  const { answer, text } = question;
  const { root, parts } = view;
  const box = useRef<HTMLDivElement>(null);
  const input = parts.answer;

  useLayoutEffect(() => {
    const dialog = box.current?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-label", text || "Question");
    nodeIn(box.current, input)?.setAttribute("aria-label", text || "Answer");
  }, [text, input, root]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // First, before the dialog and the text box hear it.
    const first = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (e.isComposing) return;
        e.preventDefault();
        answer();
      } else if (e.key === "Enter" && !e.isComposing && e.target instanceof HTMLInputElement) {
        if (e.target.dataset.node !== input) return;
        e.stopPropagation();
        e.preventDefault();
        acceptQuestion();
      }
    };
    const keep = (e: KeyboardEvent) => e.stopPropagation();
    el.addEventListener("keydown", first, true);
    el.addEventListener("keydown", keep);
    return () => {
      el.removeEventListener("keydown", first, true);
      el.removeEventListener("keydown", keep);
    };
  }, [answer, input]);

  // The text box takes the focus, wherever it is in the dialog.
  useEffect(() => {
    const el = box.current;
    if (el?.contains(el.ownerDocument.activeElement))
      nodeIn(el, input)?.focus({ preventScroll: true });
  }, [input]);

  return (
    <div ref={box} className="contents text-[15px] text-zinc-900 scheme-light">
      <SceneView node={root} />
    </div>
  );
}
