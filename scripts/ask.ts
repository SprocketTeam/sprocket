import { closeSync, openSync, readSync, writeSync } from "node:fs";
import { styleText } from "node:util";

/** Asks in the terminal itself, which works however a task's own input and output are set up. Undefined without one, as in CI. */
export function ask(question: string): string | undefined {
  let terminal: number;
  try {
    terminal = openSync("/dev/tty", "r+");
  } catch {
    return undefined;
  }
  try {
    writeSync(terminal, `${styleText("bold", question)} `);
    const typed = Buffer.alloc(4096);
    return typed.toString("utf8", 0, readSync(terminal, typed)).trim();
  } finally {
    closeSync(terminal);
  }
}

/** Asks until the answer is one of the letters. */
export function choose<Letter extends string>(
  question: string,
  options: Partial<Record<Letter, string>>,
): Letter | undefined {
  const list = Object.entries<string | undefined>(options).map(
    ([letter, does]) => `  ${letter}  ${does}`,
  );
  for (;;) {
    const answer = ask(`\n${question}\n${list.join("\n")}\n>`)?.toLowerCase();
    if (answer === undefined) return undefined;
    if (Object.hasOwn(options, answer)) return answer as Letter;
  }
}

/**
 * Runs something until it works or someone says to stop. With `skip`, which says what going on
 * without it means, they can also continue. Without a terminal it stops at the first failure.
 */
export async function attempt(
  name: string,
  work: () => boolean | Promise<boolean>,
  { skip, stop = "Stop" }: { skip?: string; stop?: string } = {},
): Promise<boolean> {
  while (!(await work())) {
    console.error(`\n${styleText("red", `${name} failed.`)}`);
    const answer = choose<"r" | "c" | "s">("What now?", {
      r: "Try again",
      ...(skip && { c: `Continue anyway. ${skip}` }),
      s: stop,
    });
    if (answer === "c") return true;
    if (answer !== "r") return false;
  }
  return true;
}
