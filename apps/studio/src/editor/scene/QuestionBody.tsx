import { useState } from "react";
import type { Question } from "./questions.ts";

const BUTTON =
  "min-w-20 cursor-pointer rounded-[6px] px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2";
const QUIET = `${BUTTON} bg-zinc-100 hover:bg-zinc-200`;
const MAIN = `${BUTTON} bg-zinc-900 text-white hover:bg-zinc-700`;

interface Typed {
  text: string;
  change: (text: string) => void;
}

export function QuestionBody({
  question,
  title,
  typed,
}: {
  question: Question;
  title?: React.Ref<HTMLHeadingElement>;
  /** The text in the box, when something else keeps it. */
  typed?: Typed;
}) {
  return (
    <>
      <h2 ref={title} className="text-base font-medium wrap-anywhere whitespace-pre-wrap">
        {question.text}
      </h2>
      {question.kind === "ask" ? (
        <TextAnswer label={question.text} answer={question.answer} typed={typed} />
      ) : (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            data-focusable=""
            className={QUIET}
            onClick={() => question.answer(false)}
          >
            No
          </button>
          <button
            type="button"
            data-focusable=""
            className={MAIN}
            onClick={() => question.answer(true)}
          >
            Yes
          </button>
        </div>
      )}
    </>
  );
}

function TextAnswer({
  label,
  answer,
  typed,
}: {
  label: string;
  answer: (value?: string) => void;
  typed?: Typed;
}) {
  const [own, setOwn] = useState("");
  const { text, change } = typed ?? { text: own, change: setOwn };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        answer(text);
      }}
    >
      <input
        data-focusable=""
        aria-label={label || "Answer"}
        autoComplete="off"
        value={text}
        onChange={(e) => change(e.target.value)}
        className="w-full rounded-[6px] border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      />
      <div className="flex justify-end gap-2">
        <button type="button" data-focusable="" className={QUIET} onClick={() => answer()}>
          Cancel
        </button>
        <button type="submit" data-focusable="" className={MAIN}>
          OK
        </button>
      </div>
    </form>
  );
}
