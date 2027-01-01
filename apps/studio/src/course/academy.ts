import {
  defineExtension,
  describeTestStep,
  type ExtensionApi,
  type PanelNode,
  type PanelView,
  type ResultItem,
  type StepItem,
  type TestResult,
} from "@sprocket/lang";
import {
  courseOf,
  COURSES,
  courseUrl,
  DOMAIN,
  LESSON_KINDS,
  planWith,
  type Course,
  type Feature,
  type Lesson,
} from "@sprocket/course";
import type {
  AnswerReply,
  CheckReply,
  GradedAnswer,
  AcademyIndexReply,
  LessonListing,
  LessonReply,
} from "./api.ts";
import type { LessonSave } from "./lessonSave.ts";

const ID = "sprocket.academy";
// The site in production, and the dev servers on any port.
const HOSTS = [DOMAIN, `*.${DOMAIN}`, "localhost:*", "127.0.0.1:*"];

// Lessons come from the studio's server one at a time, and only it grades them (ADR 0036).
async function server<T>(path: string, body?: object): Promise<{ status: number; data?: T }> {
  try {
    const response = await fetch(`${location.origin}/api/academy${path}`, {
      credentials: "same-origin",
      ...(body && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    return { status: response.status, ...(response.ok && { data: (await response.json()) as T }) };
  } catch {
    return { status: 0 };
  }
}

const README = `# Academy

Learn to code, from your first event to production-shaped apps and games. Each lesson opens a fresh copy of a starter project and checks your work by using your app the way a person would.

Academy needs a Sprocket account and a connection: the studio's server sends each lesson, runs its checks, grades its questions, and keeps your progress and your project. It does everything else (the Lesson and Checks panels, Check My Work) through the same API every extension gets.

Not available on Sprocket desktop.
`;

/** A listed lesson before its content loads. */
const unloaded = (listing: LessonListing): Lesson => ({
  ...listing,
  starter: null,
  steps: [],
  checks: [],
});

export const findLesson = (list: readonly Lesson[], id: string) => list.find((l) => l.id === id);

/** The lesson to go back to: the last one opened if it isn't done, or the first that isn't. */
export function currentLesson(
  list: readonly Lesson[],
  done: readonly string[],
  last: string | null,
) {
  if (last && findLesson(list, last) && !done.includes(last)) return last;
  return (list.find((l) => !done.includes(l.id)) ?? list[0])?.id;
}

/** The next lesson in the same course. */
export function nextLesson(list: readonly Lesson[], id: string) {
  const i = list.findIndex((l) => l.id === id);
  const next = i >= 0 ? list[i + 1] : undefined;
  return next && next.course === list[i]!.course ? next : undefined;
}

type Results = (TestResult | undefined)[];
/** Each question's graded choice, by step index. */
export type Answers = Record<number, GradedAnswer>;

/** The checks a step names, as indexes into the lesson's checks. */
export function stepChecks(lesson: Lesson, step: number) {
  const names = lesson.steps[step]?.checks ?? [];
  return lesson.checks.flatMap((c, i) => (names.includes(c.name) ? [i] : []));
}

const answered = (lesson: Lesson, step: number, answers: Answers) => {
  const question = lesson.steps[step]?.question;
  return !question || (!!answers[step] && (question.predict || answers[step].correct));
};

/** A step with checks or a question is done once they pass; other steps never show as done. */
export function stepDone(lesson: Lesson, step: number, results: Results | null, answers: Answers) {
  const checks = stepChecks(lesson, step);
  if (!checks.length && !lesson.steps[step]?.question) return false;
  return answered(lesson, step, answers) && checks.every((i) => results?.[i]?.passed);
}

/** Every check passed and every question answered right. */
export function lessonDone(lesson: Lesson, results: Results | null, answers: Answers) {
  const checks =
    lesson.checks.length === 0 || (!!results && lesson.checks.every((_, i) => results[i]?.passed));
  return checks && lesson.steps.every((_, i) => answered(lesson, i, answers));
}

/** A course's map: its lessons by unit. One that needs another plan says which, and can't be opened. */
export function courseMap(
  course: Course,
  {
    list,
    done,
    current,
    features,
  }: {
    list: readonly Lesson[];
    done: readonly string[];
    current?: string;
    features: readonly Feature[];
  },
): PanelNode[] {
  const locked = !!course.requires && !features.includes(course.requires);
  const playable = new Set(list.map((l) => l.id));
  const lessons = course.units.flatMap((unit) => unit.lessons);
  const ready = lessons.filter((l) => playable.has(l.id));
  const summary =
    locked && course.requires
      ? `Part of ${planWith(course.requires).name}`
      : ready.length
        ? `${ready.filter((l) => done.includes(l.id)).length} of ${ready.length} lessons done`
        : "Coming soon";
  const status = (id: string) => {
    if (done.includes(id)) return id === current ? "current" : "done";
    if (locked || !playable.has(id)) return "soon";
    return id === current ? "current" : "open";
  };
  return [
    { type: "title", text: course.title, summary },
    {
      type: "path",
      groups: course.units
        .filter((unit) => unit.lessons.length > 0)
        .map((unit) => ({
          title: unit.title,
          items: unit.lessons.map((l) => ({
            label: l.title,
            status: status(l.id),
            ...(l.kind && { detail: LESSON_KINDS[l.kind] }),
            ...(!locked && playable.has(l.id) && { action: `open:${l.id}` }),
          })),
        })),
    },
  ];
}

/** Saving, opening, and sharing a file: a lesson is only in the account (ADR 0118). */
const NO_FILES = [
  "desktop.open",
  "file.copyJson",
  "file.export",
  "file.exportHtml",
  "file.saveAs",
  "file.saveProject",
  "file.saveToTeam",
  "file.share",
  "file.uploadCloud",
];

const SAVE_TEXT: Record<LessonSave["status"], string> = {
  saved: "Saved",
  saving: "Saving…",
  offline: "Offline",
  conflict: "Choose a version",
  failed: "Couldn't save",
};
const SAVE_TOOLTIP: Partial<Record<LessonSave["status"], string>> = {
  saved: "Saved to your account",
  offline: "Your changes are kept on this device until the connection is back. Click to try now.",
  conflict: "This lesson was also changed on another device",
};

// Loaded when it starts: these need the installed extensions, and this is one of them.
const loadSaves = async () => ({
  ...(await import("./lessonSave.ts")),
  ...(await import("../extensions/owned.ts")),
});

const place = (lesson: Lesson) => lesson.group ?? "Academy";

const UNREACHABLE = "Couldn't reach Sprocket to run this check. Check your connection.";

/** Sprocket's course. Built only on the extension API. */
function activate(api: ExtensionApi) {
  const saves = loadSaves();
  let list: Lesson[] = [];
  let listings: LessonListing[] = [];
  /** null until the server answers; "signedOut" without an account; "offline" when it can't be reached. */
  let course: "loaded" | "signedOut" | "offline" | null = null;
  const served = new Map<string, LessonReply>();
  let done: string[] = [];
  let features: Feature[] = [];
  /** Opened for the first time, so its steps show in a dialog. */
  let fresh: string | null = null;
  let last: string | null = null;
  let open: Lesson | undefined;
  let results: Results | null = null;
  let stale = false;
  let checking = false;

  const read = async <T>(key: string, fallback: T) =>
    ((await api.storage.get(key)) as T) ?? fallback;
  const markDone = (id: string) => {
    if (!done.includes(id)) done = [...done, id];
  };
  const loadLessons = () => {
    list = listings.map((l) => served.get(l.id)?.lesson ?? unloaded(l));
    api.context.set("hasLessons", list.length > 0);
    if (open) open = findLesson(list, open.id);
    render();
  };
  const fetchIndex = async () => {
    const { data: answer } = await server<AcademyIndexReply>("");
    const signedOut = !!answer && "signedOut" in answer;
    const data = signedOut ? undefined : answer;
    course = data ? "loaded" : signedOut ? "signedOut" : "offline";
    listings = data?.lessons ?? [];
    done = data?.done ?? [];
    features = data?.features ?? [];
    loadLessons();
  };
  const cantOpen = (status: number, detail?: string) =>
    void api.notify({
      title:
        status === 401
          ? "Sign in to start lessons"
          : status === 429
            ? "Too many lessons opened. Try again in a while."
            : detail
              ? "Couldn't open the lesson"
              : "The lesson couldn't load. Check your connection.",
      ...(detail && { detail }),
      kind: "warning",
    });
  /** Fetches a lesson's content; false when it can't. */
  const loadLesson = async (id: string) => {
    if (served.has(id)) return true;
    const { status, data } = await server<LessonReply>(`/lessons/${encodeURIComponent(id)}`);
    if (!data) {
      cantOpen(status);
      return false;
    }
    served.set(id, data);
    if (data.done) markDone(id);
    loadLessons();
    return true;
  };
  const ready = Promise.all([
    fetchIndex(),
    (async () => {
      last = await read<string | null>("last", null);
    })(),
  ]);

  const resume = () => {
    const target = currentLesson(list, done, last);
    if (target) api.links.open(target);
  };

  const checkButton = (): PanelNode => ({
    type: "button",
    label: checking ? "Checking…" : "Check my work",
    action: "check",
    variant: "success",
    icon: "flask",
  });

  function noLesson(): PanelView {
    const target = currentLesson(list, done, last);
    return {
      body: [
        { type: "heading", text: "No lesson open" },
        {
          type: "text",
          text: "We couldn't find details on the current lesson. Make sure you're on a course page, then try refreshing.",
          muted: true,
        },
      ],
      footer: target ? [{ type: "button", label: "Go to Academy", action: "resume" }] : [],
    };
  }

  const picks = (lesson: Lesson): Answers => served.get(lesson.id)?.answers ?? {};

  function resultItem(lesson: Lesson, i: number): ResultItem {
    const check = lesson.checks[i]!;
    const result = results?.[i];
    const failed = result && !result.passed;
    return {
      title: check.name,
      status: !result ? "pending" : result.passed ? "passed" : "failed",
      ...(failed
        ? {
            ...(result.message && { message: result.message }),
            ...(check.hint && { hint: check.hint }),
          }
        : {
            ...(check.description && { message: check.description }),
            ...(!check.hideSteps && { lines: check.steps.map(describeTestStep) }),
          }),
      ...(result?.expected !== undefined && !check.hideSteps && { expected: result.expected }),
      ...(result?.actual !== undefined && !check.hideSteps && { actual: result.actual }),
    };
  }

  function stepItems(lesson: Lesson): StepItem[] {
    const picked = picks(lesson);
    return lesson.steps.map((step, i) => {
      const checks = stepChecks(lesson, i);
      const parts: PanelNode[] = [];
      if (step.video) parts.push({ type: "video", url: step.video, title: step.title });
      if (step.question) {
        const answer = picked[i];
        parts.push({
          type: "choice",
          prompt: step.question.prompt,
          choices: step.question.choices,
          action: `answer:${i}`,
          ...(answer && { picked: answer.choice, correct: answer.correct }),
          ...(answer?.explain && { explain: answer.explain }),
          ...(step.question.predict && { once: true }),
        });
      }
      if (checks.length) {
        parts.push({ type: "results", items: checks.map((c) => resultItem(lesson, c)) });
        parts.push({
          type: "button",
          label: checks.length === 1 ? "Check this step" : `Check this step (${checks.length})`,
          action: `checkStep:${i}`,
          icon: "flask",
        });
      }
      return {
        title: step.title,
        ...(step.body && { body: step.body }),
        ...(stepDone(lesson, i, results, picked) && { done: true }),
        ...(parts.length && { parts }),
      };
    });
  }

  function lessonView(lesson: Lesson): PanelView {
    return {
      body: [
        {
          type: "title",
          text: lesson.title,
          eyebrow: place(lesson),
          eyebrowHref: courseUrl(undefined, lesson.course),
          ...(lesson.summary && { summary: lesson.summary }),
          actions: [{ icon: "expand", label: "Open in dialog", action: "dialog" }],
        },
        { type: "steps", items: stepItems(lesson) },
      ],
      footer: lesson.checks.length ? [checkButton()] : [],
    };
  }

  function checksView(lesson: Lesson): PanelView {
    const picked = picks(lesson);
    const passed = lessonDone(lesson, results, picked);
    const next = nextLesson(list, lesson.id);
    const body: PanelNode[] = lesson.checks.length
      ? [{ type: "results", items: lesson.checks.map((_, i) => resultItem(lesson, i)) }]
      : [];
    const unanswered = lesson.steps.filter((s, i) => s.question && !answered(lesson, i, picked));
    if (!lesson.checks.length && !passed)
      body.push({
        type: "text",
        text: "No checks in this lesson. Answer its questions to finish.",
        muted: true,
      });
    else if (!results && lesson.checks.length)
      body.push({
        type: "text",
        text: "Not checked yet. Checks run your project and test what it does.",
        muted: true,
      });
    else if (stale) body.push({ type: "text", text: "Changed since the last check.", muted: true });
    if (
      !passed &&
      unanswered.length &&
      results &&
      lesson.checks.every((_, i) => results?.[i]?.passed)
    )
      body.push({
        type: "callout",
        tone: "info",
        title: "Almost there",
        text: `Answer ${unanswered.length === 1 ? "the question" : `the ${unanswered.length} questions`} in the Lesson panel to finish.`,
      });
    if (passed)
      body.push({
        type: "callout",
        tone: "success",
        title: "Lesson complete!",
        ...(lesson.outcome && { text: lesson.outcome }),
      });
    const footer: PanelNode[] = lesson.checks.length ? [checkButton()] : [];
    if (passed && next)
      footer.push({
        type: "button",
        label: "Next",
        hint: next.title,
        action: "next",
        variant: "outline",
        icon: "forward",
      });
    else if (passed) footer.push({ type: "link", label: "All courses", href: courseUrl() });
    else if (results)
      footer.push({
        type: "badge",
        text: `${results.filter((r) => r?.passed).length}/${lesson.checks.length}`,
      });
    return { body, footer };
  }

  function courseView(): PanelView {
    if (course !== "loaded")
      return {
        body:
          course === "signedOut"
            ? [
                { type: "heading", text: "Sign in to start lessons" },
                {
                  type: "text",
                  text: "Lessons need a Sprocket account. Sign in from the account menu.",
                  muted: true,
                },
              ]
            : [
                {
                  type: "text",
                  text:
                    course === null
                      ? "Loading the course…"
                      : "The course couldn't load. Check your connection.",
                  muted: true,
                },
              ],
      };
    const current = open?.id ?? currentLesson(list, done, last);
    const active = courseOf(findLesson(list, current ?? "")?.course);
    const courses = COURSES.filter((c) => c.status === "open").toSorted(
      (a, b) => Number(b === active) - Number(a === active),
    );
    return {
      body: courses.flatMap((c, i): PanelNode[] => [
        ...(i ? [{ type: "separator" } as const] : []),
        ...courseMap(c, { list, done, current, features }),
      ]),
      footer: [{ type: "link", label: "All courses", href: courseUrl(), end: true }],
    };
  }

  function render() {
    api.panels.render("lesson", open ? lessonView(open) : noLesson());
    api.panels.render("checks", open ? checksView(open) : noLesson());
    api.panels.render("course", courseView());
  }

  function showIntro(lesson: Lesson) {
    void api.window.showDialog({
      eyebrow: place(lesson),
      title: lesson.title,
      ...(lesson.summary && { summary: lesson.summary }),
      size: "large",
      body: [
        { type: "heading", text: "Instructions" },
        { type: "steps", items: lesson.steps.map(({ title, body }) => ({ title, body })) },
        ...(lesson.checks.length
          ? ([
              { type: "separator" },
              { type: "heading", text: "Checks" },
              { type: "list", items: lesson.checks.map((c) => c.name) },
            ] as PanelNode[])
          : []),
      ],
      note: "Review the instructions at any time in the Lesson panel.",
      buttons: [{ label: "Start", action: "start", primary: true }],
    });
  }

  const replyError = (status: number) =>
    status === 401
      ? "Sign in to check this one."
      : status === 409 || status === 400
        ? "This lesson changed. Reopen it to keep going."
        : status === 429
          ? "Too many checks. Try again in a while."
          : UNREACHABLE;

  /** Sends the project to the server to run these checks. Only a run of all of them can finish the lesson. */
  async function runChecks(lesson: Lesson, which: number[], all: boolean) {
    const version = served.get(lesson.id)?.version;
    if (!version || checking) return;
    checking = true;
    render();
    const snapshot = await api.workspace.read().catch(() => null);
    const reply = snapshot
      ? await server<CheckReply>("/check", {
          lesson: lesson.id,
          version,
          project: snapshot.project,
          ...(snapshot.repo && { repo: snapshot.repo }),
          ...(!all && { checks: which.map((i) => lesson.checks[i]!.name) }),
        })
      : { status: 0 };
    checking = false;
    if (open?.id !== lesson.id) return;
    const next: Results = results ? [...results] : [];
    which.forEach((i, j) => {
      const check = lesson.checks[i]!;
      next[i] = reply.data
        ? (reply.data.results.find((r) => r.name === check.name) ?? reply.data.results[j])
        : { name: check.name, passed: false, message: replyError(reply.status) };
    });
    results = next;
    stale = false;
    if (reply.data?.done) markDone(lesson.id);
    render();
  }

  async function checkWork() {
    if (!open) return;
    api.panels.reveal("checks");
    await runChecks(
      open,
      open.checks.map((_, i) => i),
      true,
    );
  }

  async function checkStep(step: number) {
    if (!open) return;
    const which = stepChecks(open, step);
    if (which.length) await runChecks(open, which, false);
  }

  async function answer(step: number, choice: number) {
    const question = open?.steps[step]?.question;
    const lesson = open && served.get(open.id);
    if (!lesson || !question || choice >= question.choices.length) return;
    const id = open!.id;
    const reply = await server<AnswerReply>("/answer", {
      lesson: id,
      version: lesson.version,
      step,
      choice,
    });
    if (!reply.data) {
      void api.notify({ title: replyError(reply.status), kind: "warning" });
      return;
    }
    const { done: finished, ...graded } = reply.data;
    served.set(id, { ...lesson, answers: { ...lesson.answers, [step]: graded } });
    if (finished) markDone(id);
    if (open?.id === id) render();
  }

  api.links.onOpen(async (path) => {
    await ready;
    if (!findLesson(list, path)) return;
    // Before the lesson, which marks it as started.
    const { prepareLesson, setOwnedPlace } = await saves;
    const prepared = await prepareLesson(path);
    if ("status" in prepared) return cantOpen(prepared.status, prepared.error);
    if (!(await loadLesson(path))) return;
    const lesson = findLesson(list, path)!;
    setOwnedPlace(ID, lesson.id, prepared);
    if (prepared.first) fresh = lesson.id;
    await api.workspace.open({
      id: lesson.id,
      title: lesson.title,
      project: lesson.starter,
      views: lesson.layout ?? {},
      ...(lesson.blocks && { blocks: lesson.blocks }),
      ...(lesson.extensions && { extensions: lesson.extensions }),
      panels: ["lesson", "checks", "course"],
      link: lesson.id,
      // Each lesson has its own workspace, and the learner stays in it until they leave the lesson.
      workspace: {
        ...lesson.workspace,
        hideCommands: [...NO_FILES, ...(lesson.workspace?.hideCommands ?? [])],
        title: lesson.title,
        icon: "book",
        force: true,
      },
    });
    last = lesson.id;
    void api.storage.set("last", last);
  });

  api.workspace.onDidChange((workspace) => {
    void ready.then(async () => {
      // A lesson workspace kept from before a reload needs its content again.
      if (workspace && findLesson(list, workspace.id)) await loadLesson(workspace.id);
      open = workspace ? findLesson(list, workspace.id) : undefined;
      results = null;
      stale = false;
      checking = false;
      api.context.set("lessonOpen", !!open);
      render();
      if (open && fresh === open.id) {
        fresh = null;
        showIntro(open);
      }
    });
  });

  // Keep the last results after an edit so what went wrong stays readable.
  api.workspace.onDidEdit(() => {
    if (!results || stale) return;
    stale = true;
    render();
  });

  api.commands.register("open", async () => {
    await ready;
    const picked = await api.window.showQuickPick({
      title: "Open Lesson",
      placeholder: "Search lessons",
      items: list.map((lesson) => ({
        id: lesson.id,
        label: lesson.title,
        detail: [lesson.group, done.includes(lesson.id) && "Done"].filter(Boolean).join(" / "),
        icon: "book",
      })),
    });
    if (picked) api.links.open(picked);
  });
  api.commands.register("check", () => void checkWork());
  api.commands.register("save", () => void saves.then(({ saveLesson }) => saveLesson()));

  const askVersion = async ({ over }: { over: boolean }) => {
    const picked = await api.window.showDialog({
      title: "Which version do you want to keep?",
      body: [
        {
          type: "text",
          text: over
            ? "Someone started this lesson over in your account, and you have changes here."
            : "This lesson was also changed on another device.",
        },
        {
          type: "text",
          text: over
            ? "If you start over, Undo brings your changes back until you close the lesson."
            : "The other version stays in the Timeline until you close the lesson.",
          muted: true,
        },
      ],
      buttons: [
        { label: over ? "Start Over" : "Use the Other Version", action: "other" },
        { label: "Keep This Version", action: "this", primary: true },
      ],
    });
    return picked === "this" || picked === "other" ? picked : undefined;
  };

  const showSave = (save: LessonSave | null) =>
    api.statusBar.update("save", {
      visible: !!save,
      ...(save && {
        text: SAVE_TEXT[save.status],
        tooltip: save.status === "failed" ? save.error : (SAVE_TOOLTIP[save.status] ?? ""),
      }),
    });
  showSave(null);
  void saves.then(({ lessonSave, watchLessons }) => {
    watchLessons(askVersion);
    lessonSave.subscribe(() => showSave(lessonSave.get()));
    showSave(lessonSave.get());
  });
  // Devtools only. The server decides by the account who gets a solution.
  api.commands.register("autoSolve", async () => {
    if (!open) return;
    const { status, data: solution } = await server<unknown>(
      `/solution/${encodeURIComponent(open.id)}`,
    );
    if (!solution)
      return api.notify({
        title:
          status === 401 || status === 403
            ? "Your account can't see solutions"
            : status === 404
              ? "No solution for this lesson"
              : "Couldn't load the solution",
        kind: "warning",
      });
    await api.workspace.replace(solution, "Solved the lesson");
    // Opening its script tab settles the project once more; check after that.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await checkWork();
  });

  const onAction = (action: string) => {
    if (action.startsWith("open:")) api.links.open(action.slice("open:".length));
    else if (action === "check") void checkWork();
    else if (action.startsWith("checkStep:")) void checkStep(Number(action.split(":")[1]));
    else if (action.startsWith("answer:")) {
      const [, step, choice] = action.split(":");
      void answer(Number(step), Number(choice));
    } else if (action === "dialog" && open) showIntro(open);
    else if (action === "resume") resume();
    else if (action === "next" && open) {
      const next = nextLesson(list, open.id);
      if (next) api.links.open(next.id);
    }
  };
  // Signing in doesn't reload the page, so the Course panel asks again when it opens.
  const openCourse = () => {
    if (course === "signedOut" || course === "offline") void fetchIndex();
    else render();
  };
  api.panels.onAction("lesson", onAction);
  api.panels.onAction("checks", onAction);
  api.panels.onOpen("lesson", render);
  api.panels.onOpen("checks", render);
  api.panels.onAction("course", onAction);
  api.panels.onOpen("course", openCourse);
}

/** Sprocket's course is (meant to be) an extension like any other: it only uses what extensions get. */
// Marked pure so that an exported page, which has no lessons, leaves all of it out.
export const academy = /* @__PURE__ */ defineExtension({
  id: ID,
  name: "Academy",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "Learn to code with Sprocket.",
  readme: README,
  permissions: [
    "commands",
    "panels",
    "workspaces",
    "storage",
    "sourceControl",
    "network",
    "notifications",
    "statusBar",
  ],
  hosts: HOSTS,
  // Sprocket's hosted course; the desktop app is the creative sandbox (ADR 0036).
  platforms: ["web"],
  builtIn: true,
  required: true,
  behaviors: {},
  contributes: {
    commands: [
      { id: "open", title: "Open Lesson…", icon: "book", menu: "File", when: "hasLessons" },
      { id: "check", title: "Check My Work", icon: "flask", menu: "Run", when: "lessonOpen" },
      { id: "save", title: "Save to Account", icon: "save", when: "lessonOpen" },
    ],
    statusBar: [{ id: "save", text: "Saved", icon: "save", alignment: "right", command: "save" }],
    panels: [
      { id: "lesson", title: "Lesson", icon: "book", location: "side", when: "lessonOpen" },
      { id: "checks", title: "Checks", icon: "flask", location: "side", when: "lessonOpen" },
      {
        id: "course",
        title: "Course",
        icon: "map",
        location: "activity",
        when: "lessonOpen",
      },
    ],
    devtools: [
      {
        id: "autoSolve",
        title: "Auto-solve this lesson",
        detail:
          "Replaces the project with the lesson's solution (Undo brings yours back), then checks it.",
        when: "lessonOpen",
      },
    ],
  },
  activate,
});
