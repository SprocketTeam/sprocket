import type { Asked, Questions } from "@sprocket/lang";
import { createRequest } from "../../extensions/requests.ts";
import { kept } from "../../hot.ts";
import type { PropValue } from "../../project/model.ts";
import { askedId, askedView, type Asked as Waiting } from "../../project/question.ts";
import { store } from "../../project/store.ts";
import { currentSurfaces } from "../shell/surfaces.ts";

interface Shown {
  id: number;
  text: string;
}

/** `answer` without a value is No, or empty text. */
export type Question =
  | (Shown & { kind: "confirm"; answer: (value?: boolean) => void })
  | (Shown & { kind: "ask"; answer: (value?: string) => void });

/** Where a clicked block's question shows while the app isn't on screen. */
export interface QuestionPlace {
  /** The body of the block's own window. */
  container: HTMLElement;
  /** The block, which has to stay in view and clickable. */
  block: DOMRect;
}

type List<T> = ReturnType<typeof createRequest<readonly T[]>>;

/** What scripts ask, and what a clicked reporter asks while the app is on screen; the first one shows. */
export const questions: List<Question> = kept(import.meta.hot, "questions", () =>
  createRequest<readonly Question[]>([]),
);

/** What a clicked reporter asks while the app is behind another tab. */
export const blockQuestions: List<Question & QuestionPlace> = kept(
  import.meta.hot,
  "blockQuestions",
  () => createRequest<readonly (Question & QuestionPlace)[]>([]),
);

const ids = kept(import.meta.hot, "ids", () => ({ last: 0 }));

// The scene tree and the Inspector show the first one's dialog from the store.
function publish() {
  const [first] = questions.get();
  const asked = store.state.asked?.id;
  if (!first) store.setAsked(null);
  else if (first.id !== asked) store.setAsked({ id: first.id, kind: first.kind, text: first.text });
}

function show<T extends boolean | string, Q extends Question>(
  list: List<Q>,
  empty: T,
  make: (id: number, answer: (value?: T) => void) => Q,
): Asked<T> {
  let given: T | undefined;
  const answer = (value: T = empty) => {
    if (given !== undefined) return;
    given = value;
    list.set(list.get().filter((q) => q !== question));
    publish();
  };
  const question = make(++ids.last, answer);
  list.set([...list.get(), question]);
  publish();
  return { answer: () => given, cancel: () => answer() };
}

export const gameQuestions: Required<Questions> = {
  confirm: (text) =>
    show(questions, false, (id, answer: (value?: boolean) => void) => ({
      id,
      text,
      kind: "confirm",
      answer,
    })),
  ask: (text) =>
    show(questions, "", (id, answer: (value?: string) => void) => ({
      id,
      text,
      kind: "ask",
      answer,
    })),
};

const waiting = (): { question: Question; asked: Waiting } | undefined => {
  const [question] = questions.get();
  const { asked } = store.state;
  return question && asked?.id === question.id ? { question, asked } : undefined;
};

/** Answers with the text in the box, or Yes. */
export function acceptQuestion() {
  const at = waiting();
  if (at?.question.kind === "ask")
    at.question.answer(askedView(store.state.project, at.asked).answer);
  else at?.question.answer(true);
}

/** A press on a button in the project's own question dialog. */
export function pressQuestion(nodeId: string) {
  const at = waiting();
  if (!at) return;
  const { parts } = askedView(store.state.project, at.asked);
  if (nodeId === parts.ok || nodeId === parts.yes) acceptQuestion();
  else if (nodeId === parts.cancel || nodeId === parts.no) at.question.answer();
}

/** Text typed in the waiting question's dialog, or a prop the Inspector sets on it. */
export function changeQuestion(nodeId: string, prop: string, value: PropValue) {
  const at = waiting();
  if (!at) return;
  if (nodeId === askedId(at.asked) && prop === "visible" && value === false)
    return at.question.answer();
  const { changes } = at.asked;
  store.setAsked({
    ...at.asked,
    changes: { ...changes, [nodeId]: { ...changes?.[nodeId], [prop]: value } },
  });
}

const appOnScreen = () =>
  currentSurfaces().some((el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && el.checkVisibility?.({ visibilityProperty: true }) !== false;
  });

/** For a reporter clicked on the canvas: in the app like any question, or beside the block without it. */
export const questionsAt = (place: QuestionPlace): Required<Questions> =>
  appOnScreen() ? gameQuestions : besideBlock(place);

const besideBlock = (place: QuestionPlace): Required<Questions> => ({
  confirm: (text) =>
    show(blockQuestions, false, (id, answer: (value?: boolean) => void) => ({
      id,
      text,
      kind: "confirm",
      answer,
      ...place,
    })),
  ask: (text) =>
    show(blockQuestions, "", (id, answer: (value?: string) => void) => ({
      id,
      text,
      kind: "ask",
      answer,
      ...place,
    })),
});

export function dropQuestions() {
  for (const question of questions.get()) question.answer();
}

export function dropBlockQuestions() {
  for (const question of blockQuestions.get()) question.answer();
}
