import {
  memoryStorage,
  rangeText,
  sameKey,
  sameValue,
  type AppTest,
  type RepoSnapshot,
  type TestResult,
  type TestStep,
} from "@sprocket/lang";
import { findFile, type Project, type PropValue } from "../project/model.ts";
import { AppSession } from "../project/session.ts";

export class TestFailure extends Error {
  constructor(
    message: string,
    readonly expected?: string,
    readonly actual?: string,
  ) {
    super(message);
  }
}

const FRAME = 1 / 60;

/** The app after Run, driven the way a human would, on the same engine as Game. */
export class AppUnderTest {
  readonly output: string[] = [];
  readonly errors: string[] = [];
  private readonly storage = memoryStorage();
  private session: AppSession;

  constructor(private readonly project: Project) {
    this.session = this.start();
  }

  private start(): AppSession {
    const session = new AppSession(this.project, {
      print: (_node, _script, text) => this.output.push(text),
      error: (node, _script, message) => this.errors.push(`${node.name}: ${message}`),
      info: () => {},
      storage: () => this.storage,
    });
    session.run();
    this.session = session;
    this.throwProblems();
    this.wait(FRAME);
    return session;
  }

  /** Closes the app and runs it again with the same storage, like reopening the page. */
  restart() {
    this.session.dispose();
    this.start();
  }

  wait(seconds: number) {
    // Whole frames: adding up 1/60s drifts and ran one frame too many.
    const frames = Math.round(seconds / FRAME);
    for (let i = 0; i < frames; i++) this.session.tick(FRAME);
  }

  prop(node: string, prop: string): PropValue | undefined {
    const id = this.session.idOf(node) ?? this.session.placedIdOf(node);
    return id === undefined ? undefined : this.session.prop(id, prop);
  }

  /** Presses a button, or one inside a placed prefab or subpage when no other has its name. */
  press(button: string) {
    this.session.press(button, "", this.placed(button));
    this.wait(0.1);
  }

  /** Presses a List's row, as its itemPressed signal says. */
  pressItem(list: string, index: number) {
    this.session.emit(list, "itemPressed", [index], "", this.placed(list));
    this.wait(0.1);
  }

  /** Checks or unchecks a checkable List's row, as its checkbox does. */
  toggleItem(list: string, index: number, checked: boolean) {
    this.session.toggleItem(list, index, checked, "", this.placed(list));
    this.wait(0.1);
  }

  /** What the app has saved under a key, like `$cloud:Store.tasks`. */
  saved(key: string) {
    return this.storage.get(key);
  }

  type(input: string, text: string) {
    this.session.input(input, "value", text, "changed", "", this.placed(input));
    this.wait(0.1);
  }

  /** Picks a Dropdown option, flips a Switch (`on`) or CheckBox (`checked`), or moves a Slider. */
  change(node: string, prop: string, value: PropValue, signal = "changed") {
    this.session.input(node, prop, value, signal, "", this.placed(node));
    this.wait(0.1);
  }

  /** Moves focus out of a box, which runs its blur checks. */
  leave(input: string) {
    this.session.blur(input, "", this.placed(input));
  }

  /** Types into a box and presses Enter, which also submits its Form. */
  submit(input: string, text: string) {
    this.type(input, text);
    this.session.enter(input, "", this.placed(input));
    this.wait(0.1);
  }

  /** Submits a Form; returns the required boxes that were left empty. */
  submitForm(form: string): string[] {
    const missing = this.session.submit(form, "", this.placed(form));
    this.wait(0.1);
    return missing;
  }

  get scene(): string | undefined {
    return this.session.playing?.name;
  }

  /** The subpage or subscene showing, by name: "" when the page has none. */
  get subscene(): string {
    return this.session.subsceneInfo.name;
  }

  clones(node: string): number {
    this.idOf(node);
    return this.session.cloneCount(node);
  }

  hotkey(hotkey: string) {
    for (const { key, up, fire } of this.session.keys) if (!up && sameKey(key, hotkey)) fire();
    this.wait(0.1);
  }

  /** A node inside a placed prefab or subpage, when none outside has its name; fails if neither does. */
  private placed(name: string): string | undefined {
    if (this.session.idOf(name)) return undefined;
    const id = this.session.placedIdOf(name);
    if (!id) this.idOf(name);
    return id;
  }

  private throwProblems() {
    const [first] = this.session.problems;
    if (!first) return;
    const name = findFile(this.project, first.script)?.name;
    throw new TestFailure(`${name ?? first.node.name}.ts has problems to fix first. See Problems.`);
  }

  private idOf(node: string): string {
    const id = this.session.idOf(node);
    if (id === undefined) throw new TestFailure(`There's no node called ${node} any more.`);
    return id;
  }
}

const show = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(show).join(", ")}]`
    : typeof value === "string"
      ? JSON.stringify(value)
      : String(value);

function checkRepo(repo: RepoSnapshot | undefined, step: TestStep): boolean {
  const fail = (fallback: string, expected: string, actual: string): never => {
    throw new TestFailure(
      "message" in step && step.message ? step.message.replaceAll("{actual}", actual) : fallback,
      expected,
      actual,
    );
  };
  if (
    !step.do.startsWith("expect") ||
    step.do === "expect" ||
    step.do === "expectOutput" ||
    step.do === "expectScene" ||
    step.do === "expectClones"
  )
    return false;
  if (!repo) return fail("Source Control isn't ready yet. Try again.", "A repo", "None");
  switch (step.do) {
    case "expectCommits": {
      const count = repo.commits.length;
      if (count < step.atLeast)
        fail(
          `There ${count === 1 ? "is 1 commit" : `are ${count} commits`}; commit your work.`,
          `At least ${step.atLeast}`,
          String(count),
        );
      break;
    }
    case "expectBranch": {
      if (!repo.branches.includes(step.name))
        fail(`There's no branch called ${step.name}.`, step.name, repo.branches.join(", "));
      if (step.current && repo.branch !== step.name)
        fail(`Switch to ${step.name}.`, step.name, repo.branch ?? "a detached commit");
      break;
    }
    case "expectClean":
      if (!repo.clean) fail("Commit your changes first.", "Nothing to commit", "Changes");
      break;
    case "expectMerged": {
      const tip = repo.tips[step.branch];
      if (!tip) fail(`There's no branch called ${step.branch}.`, step.branch, "None");
      if (!repo.commits.includes(tip!))
        fail(`Merge ${step.branch} into ${repo.branch ?? "this branch"}.`, "Merged", "Not merged");
      break;
    }
  }
  return true;
}

function runStep(app: AppUnderTest, step: TestStep) {
  switch (step.do) {
    case "wait":
      return app.wait(step.seconds);
    case "press":
      return app.press(step.node);
    case "pressItem":
      return app.pressItem(step.node, step.index);
    case "type":
      return app.type(step.node, step.text);
    case "submit":
      return app.submit(step.node, step.text);
    case "leave":
      return app.leave(step.node);
    case "submitForm":
      return void app.submitForm(step.node);
    case "key":
      return app.hotkey(step.key);
    case "restart":
      return app.restart();
    case "expect": {
      const actual = app.prop(step.node, step.prop);
      const range = step.toBe === undefined && step.notToBe === undefined;
      const wrong = range
        ? typeof actual !== "number" ||
          actual < (step.atLeast ?? -Infinity) ||
          actual > (step.atMost ?? Infinity)
        : step.toBe !== undefined
          ? !sameValue(actual, step.toBe)
          : sameValue(actual, step.notToBe!);
      if (!wrong) return;
      const shown =
        actual === undefined
          ? "nothing"
          : Array.isArray(actual)
            ? actual.length
              ? actual.map((item) => `“${String(item)}”`).join(", ")
              : "nothing"
            : typeof actual === "number"
              ? String(Math.round(actual * 10) / 10)
              : String(actual);
      if (range) {
        const expected = rangeText(step.atLeast, step.atMost);
        throw new TestFailure(
          app.errors[0] ??
            step.message?.replaceAll("{actual}", shown) ??
            `${step.node}'s ${step.prop} is ${shown}, not ${expected}.`,
          expected,
          shown,
        );
      }
      const message =
        step.message?.replaceAll("{actual}", shown) ??
        (step.toBe !== undefined
          ? `${step.node}'s ${step.prop} is ${show(actual)}, not ${show(step.toBe)}.`
          : `${step.node}'s ${step.prop} is still ${show(actual)}.`);
      // An error while it ran is why the value is wrong, so it's what to read first.
      throw new TestFailure(
        app.errors[0] ?? message,
        step.toBe !== undefined ? show(step.toBe) : `Anything but ${show(step.notToBe)}`,
        show(actual),
      );
    }
    case "expectScene": {
      const actual = app.scene ?? "nothing";
      if (actual === step.name) return;
      throw new TestFailure(
        app.errors[0] ??
          step.message?.replaceAll("{actual}", actual) ??
          `${actual} is showing, not ${step.name}.`,
        step.name,
        actual,
      );
    }
    case "expectClones": {
      const actual = app.clones(step.node);
      const { toBe, atLeast, atMost } = step;
      const right =
        toBe !== undefined
          ? actual === toBe
          : actual >= (atLeast ?? -Infinity) && actual <= (atMost ?? Infinity);
      if (right) return;
      const expected = toBe !== undefined ? String(toBe) : rangeText(atLeast, atMost);
      throw new TestFailure(
        app.errors[0] ??
          step.message?.replaceAll("{actual}", String(actual)) ??
          `There ${actual === 1 ? "is 1 clone" : `are ${actual} clones`} of ${step.node}, not ${expected}.`,
        expected,
        String(actual),
      );
    }
    case "expectOutput": {
      if (app.output.some((line) => line.includes(step.toInclude))) return;
      throw new TestFailure(
        step.message ?? `Output doesn't include ${show(step.toInclude)}.`,
        `A line with ${show(step.toInclude)}`,
        app.output.length ? app.output.join("\n") : "Nothing printed",
      );
    }
  }
}

/** Runs each test on its own fresh run of the project, the way `Sprocket.app.test` does. */
export function runTests(project: Project, tests: AppTest[], repo?: RepoSnapshot): TestResult[] {
  return tests.map((check) => {
    try {
      // Git checks don't need the app, so a lesson about commits runs on any project.
      let app: AppUnderTest | undefined;
      for (const step of check.steps)
        if (!checkRepo(repo, step)) runStep((app ??= new AppUnderTest(project)), step);
      if (app?.errors.length) throw new TestFailure(app.errors[0]!);
      return { name: check.name, passed: true };
    } catch (error) {
      if (!(error instanceof TestFailure)) throw error;
      return {
        name: check.name,
        passed: false,
        message: error.message,
        expected: error.expected,
        actual: error.actual,
      };
    }
  });
}
