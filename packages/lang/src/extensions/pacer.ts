import { defineExtension, type RunContext } from "../extensions.ts";

const WAIT = { type: "number", default: 300, min: 0 } as const;
const COUNT = { type: "number", default: 5, min: 1 } as const;
// A Throttler doesn't say when it skips; a rate limit of one says it, and runs at the same times.
const THROTTLE_CATCH =
  'const {$rateLimiter} = new RateLimiter((run: () => void) => run(), { limit: 1, window: {WAIT}, windowType: "sliding" });';
const TIMED = ["debounce", "throttle", "queue", "batch"];
const others = (opcode: string) => TIMED.filter((o) => o !== opcode);
const RATE_LIMITER =
  'const {$rateLimiter} = new RateLimiter((run: () => void) => run(), { limit: {LIMIT}, window: {WINDOW}, windowType: "sliding" });';

type State = RunContext["state"];

const numberAt = (state: State, key: string) => {
  const value = state[key];
  return typeof value === "number" ? value : undefined;
};

const cancelPending = (state: State) => {
  const { pending } = state;
  if (typeof pending === "object" && pending !== null && "cancel" in pending)
    if (typeof pending.cancel === "function") pending.cancel();
};

function rateLimit({ fields, state, time }: RunContext): boolean {
  const window = Number(fields.WINDOW) / 1000;
  const runs: unknown = state.runs;
  const recent = (Array.isArray(runs) ? runs : []).filter((at) => time - at < window - 1e-9);
  state.runs = recent;
  if (recent.length >= Number(fields.LIMIT)) return false;
  recent.push(time);
  return true;
}

function throttle({ fields, state, time }: RunContext): boolean {
  const last = numberAt(state, "last");
  if (last !== undefined && time - last < Number(fields.WAIT) / 1000 - 1e-9) return false;
  state.last = time;
  return true;
}

export const pacer = defineExtension({
  id: "sprocket.pacer",
  name: "TanStack Pacer",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "Debounce, throttle, rate limit, queue, and batch: control how often blocks run.",
  module: "@tanstack/pacer",
  permissions: ["blocks", "timers"],
  builtIn: true,
  core: true,
  contributes: {
    blocks: [
      {
        opcode: "debounce",
        kind: "c-block",
        text: "debounce [WAIT] ms",
        icon: "hourglass",
        aliases: ["wait until quiet", "delay", "pacer"],
        doc: "Runs the blocks inside once things go quiet for this long. Reaching it again starts the wait over.",
        fields: { WAIT },
        switches: others("debounce"),
        print: {
          imports: ["Debouncer"],
          setup:
            "const {$debouncer} = new Debouncer((run: () => void) => run(), { wait: {WAIT} });",
          open: "{$debouncer}.maybeExecute({ASYNC}() => {",
          close: "});",
        },
      },
      {
        opcode: "throttle",
        kind: "c-block",
        text: "throttle [WAIT] ms",
        icon: "speed",
        aliases: ["at most once every", "rate limit", "pacer"],
        doc: "Runs the blocks inside at most once in this many milliseconds. Times in between are skipped.",
        fields: { WAIT: { ...WAIT, default: 1000 } },
        switches: [...others("throttle"), "throttleCatch"],
        print: {
          imports: ["Throttler"],
          setup:
            "const {$throttler} = new Throttler((run: () => void) => run(), { wait: {WAIT}, trailing: false });",
          open: "{$throttler}.maybeExecute({ASYNC}() => {",
          close: "});",
        },
      },
      {
        opcode: "throttleCatch",
        kind: "c-block",
        text: "throttle [WAIT] ms",
        icon: "speed",
        catch: "if too soon",
        aliases: ["throttle else", "throttle catch", "when skipped", "cooldown", "pacer"],
        doc: "Runs the blocks inside at most once in this many milliseconds. Each time it skips, the second section runs instead.",
        fields: { WAIT: { ...WAIT, default: 1000 } },
        switches: ["throttle"],
        print: {
          imports: ["RateLimiter"],
          setup: THROTTLE_CATCH,
          open: "if (!{$rateLimiter}.maybeExecute({ASYNC}() => {",
          middle: "})) {",
          close: "}",
        },
      },
      {
        opcode: "rateLimit",
        kind: "c-block",
        text: "rate limit [LIMIT] per [WINDOW] ms",
        icon: "filter",
        aliases: ["at most times", "limit", "pacer"],
        doc: "Runs the blocks inside up to this many times in any stretch this long. The rest are skipped.",
        fields: { LIMIT: COUNT, WINDOW: { ...WAIT, default: 1000 } },
        switches: ["rateLimitCatch"],
        print: {
          imports: ["RateLimiter"],
          setup: RATE_LIMITER,
          open: "{$rateLimiter}.maybeExecute({ASYNC}() => {",
          close: "});",
        },
      },
      {
        opcode: "rateLimitCatch",
        kind: "c-block",
        text: "rate limit [LIMIT] per [WINDOW] ms",
        icon: "filter",
        catch: "if over the limit",
        aliases: ["rate limit else", "rate limit catch", "when skipped", "on reject", "pacer"],
        doc: "Runs the blocks inside up to this many times in any stretch this long. Each time it skips, the second section runs instead.",
        fields: { LIMIT: COUNT, WINDOW: { ...WAIT, default: 1000 } },
        switches: ["rateLimit"],
        print: {
          imports: ["RateLimiter"],
          setup: RATE_LIMITER,
          open: "if (!{$rateLimiter}.maybeExecute({ASYNC}() => {",
          middle: "})) {",
          close: "}",
        },
      },
      {
        opcode: "queue",
        kind: "c-block",
        text: "queue [WAIT] ms apart",
        icon: "list",
        aliases: ["one at a time", "in order", "pacer"],
        doc: "Runs the blocks inside every time, in order, with this long between each. Nothing is skipped.",
        fields: { WAIT: { ...WAIT, default: 100 } },
        switches: others("queue"),
        print: {
          imports: ["Queuer"],
          setup: "const {$queuer} = new Queuer((run: () => void) => run(), { wait: {WAIT} });",
          open: "{$queuer}.addItem({ASYNC}() => {",
          close: "});",
        },
      },
      {
        opcode: "batch",
        kind: "c-block",
        text: "batch every [SIZE] times or [WAIT] ms",
        icon: "clipboard",
        aliases: ["group", "every few times", "pacer"],
        doc: "Runs the blocks inside once for every this many times it's reached, or once the first of them has waited this long.",
        fields: { SIZE: COUNT, WAIT: { ...WAIT, default: 1000 } },
        switches: others("batch"),
        print: {
          imports: ["Batcher"],
          setup:
            "const {$batcher} = new Batcher((runs: (() => void)[]) => runs.at(-1)?.(), { maxSize: {SIZE}, wait: {WAIT} });",
          open: "{$batcher}.addItem({ASYNC}() => {",
          close: "});",
        },
      },
    ],
  },
  behaviors: {
    debounce: {
      run: ({ fields, state, body }) => {
        cancelPending(state);
        state.pending = body.run(Number(fields.WAIT) / 1000);
      },
    },
    throttle: {
      run: (context) => {
        if (throttle(context)) context.body.run();
      },
    },
    throttleCatch: {
      run: (context) => {
        if (throttle(context)) context.body.run();
        else context.catchBody.run();
      },
    },
    rateLimit: {
      run: (context) => {
        if (rateLimit(context)) context.body.run();
      },
    },
    rateLimitCatch: {
      run: (context) => {
        if (rateLimit(context)) context.body.run();
        else context.catchBody.run();
      },
    },
    queue: {
      run: ({ fields, state, body, time }) => {
        const at = Math.max(time, numberAt(state, "next") ?? time);
        state.next = at + Number(fields.WAIT) / 1000;
        body.run(at - time);
      },
    },
    batch: {
      run: ({ fields, state, body, time }) => {
        const due = numberAt(state, "due");
        if (due !== undefined && time >= due) {
          state.count = 0;
          state.due = undefined;
        }
        const count = (numberAt(state, "count") ?? 0) + 1;
        state.count = count;
        if (count === 1) {
          state.due = time + Number(fields.WAIT) / 1000;
          state.pending = body.run(Number(fields.WAIT) / 1000);
        }
        if (count >= Number(fields.SIZE)) {
          cancelPending(state);
          body.run();
          state.count = 0;
          state.due = undefined;
        }
      },
    },
  },
});
