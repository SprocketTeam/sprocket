import { describe, expect, test } from "vite-plus/test";
import {
  b,
  registerExtension,
  Runtime,
  types,
  unregisterExtension,
  type Extension,
} from "../src/index.ts";

/** A question whose answer is given later. */
function asker<T extends boolean | string>() {
  const seen = { asked: [] as string[], cancelled: 0, given: undefined as T | undefined };
  const show = (question: string) => {
    seen.asked.push(question);
    return { answer: () => seen.given, cancel: () => void seen.cancelled++ };
  };
  return { seen, show };
}

describe("a reporter that waits", () => {
  const sure = () => b.not(b.call("confirm", b.text("Sure?")));

  test("asks where it's told to, and gives the answer", async () => {
    const { seen, show } = asker<boolean>();
    let waits = 0;
    const report = new Runtime(b.program({})).report(sure(), {
      questions: { confirm: show },
      onWait: () => waits++,
    });
    expect(seen.asked).toEqual(["Sure?"]);
    expect(waits).toBe(1);
    seen.given = false;
    expect(await report).toEqual({ ok: true, value: true });
    expect(waits).toBe(1);
  });

  test("doesn't wait for a plain value", async () => {
    let waits = 0;
    await new Runtime(b.program({})).report(b.num(1), { onWait: () => waits++ });
    expect(waits).toBe(0);
  });

  test("cancelling takes the question away, and a late answer changes nothing", async () => {
    const { seen, show } = asker<boolean>();
    const stop = new AbortController();
    const report = new Runtime(b.program({})).report(sure(), {
      questions: { confirm: show },
      signal: stop.signal,
    });
    stop.abort();
    expect(seen.cancelled).toBe(1);
    seen.given = true;
    expect(await report).toMatchObject({ ok: false, cancelled: true });
  });

  test("stopping the runtime cancels it", async () => {
    const { seen, show } = asker<boolean>();
    const runtime = new Runtime(b.program({}));
    const report = runtime.report(sure(), { questions: { confirm: show } });
    runtime.stop();
    expect(seen.cancelled).toBeGreaterThan(0);
    expect(await report).toMatchObject({ cancelled: true });
  });

  test("an extension's promise: its value, its error, and giving up on it", async () => {
    let settle: { resolve(value: string): void; reject(error: Error): void };
    let signal: AbortSignal | undefined;
    const extension = {
      id: "test.slow",
      name: "Slow",
      module: "@test/slow",
      blocks: [
        {
          opcode: "slow",
          kind: "reporter",
          text: "slow",
          doc: "Slow.",
          args: {},
          returns: types.text,
          async: true,
          print: { code: "slow()" },
        },
      ],
      behaviors: {
        slow: {
          run: (context: { signal?: AbortSignal }) => {
            signal = context.signal;
            return new Promise((resolve, reject) => (settle = { resolve, reject }));
          },
        },
      },
    } as unknown as Extension;
    registerExtension(extension);
    try {
      const runtime = new Runtime(b.program({}));
      const slow = () => b.extValue("test.slow", "slow", {}, []);
      const first = runtime.report(slow());
      settle!.resolve("done");
      expect(await first).toEqual({ ok: true, value: "done" });
      expect(signal!.aborted).toBe(false);

      const second = runtime.report(slow());
      settle!.reject(new Error("No answer."));
      expect(await second).toMatchObject({ ok: false, message: "No answer." });

      const stop = new AbortController();
      const third = runtime.report(slow(), { signal: stop.signal });
      stop.abort();
      expect(signal!.aborted).toBe(true);
      settle!.resolve("late");
      expect(await third).toMatchObject({ cancelled: true });
    } finally {
      unregisterExtension("test.slow");
    }
  });
});

describe("Runtime.report", () => {
  test("works out a value without running any script", async () => {
    const runtime = new Runtime(b.program({}));
    expect(await runtime.report(b.op(b.num(2), "*", b.num(21)))).toEqual({ ok: true, value: 42 });
    expect(runtime.state).toBe("idle");
  });

  test("reads globals, set up on first use", async () => {
    const runtime = new Runtime(b.program({ globals: [b.let("score", b.num(7))] }));
    expect(await runtime.report(b.v("score"))).toEqual({ ok: true, value: 7 });
  });

  test("calls functions", async () => {
    const double = b.fn("double", { n: types.number }, types.number, [
      b.return(b.op(b.v("n"), "*", b.num(2))),
    ]);
    const runtime = new Runtime(b.program({ functions: [double] }));
    expect(await runtime.report(b.call("double", b.num(4)))).toEqual({ ok: true, value: 8 });
  });

  test("a script's own variable has no value outside it", async () => {
    const runtime = new Runtime(b.program({}));
    const local = b.v("count");
    expect(await runtime.report(local)).toEqual({
      ok: false,
      nodeId: local.id,
      message: "count only has a value while its script is running.",
      notice: true,
    });
  });

  test("reports errors from the block that failed", async () => {
    const runtime = new Runtime(b.program({}));
    const index = b.num(5);
    const result = await runtime.report(b.at(b.list(types.number, b.num(1)), index));
    expect(result).toMatchObject({ ok: false, nodeId: index.id });
  });
});
