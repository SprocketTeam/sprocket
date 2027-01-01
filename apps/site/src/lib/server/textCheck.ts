import { sql, type db } from "void/db";
import { aiDay } from "../../../db/schema.ts";

// Asks a model whether strangers may see some text, and never spends money (ADR 0086).

export type Database = Pick<typeof db, "delete" | "insert" | "select" | "update">;

export interface Checker {
  db: Database;
  /** Sends the text to the model and returns its raw answer. */
  ask: (text: string) => Promise<unknown>;
  now?: number;
}

/** `reason` is the model's categories ("S1,S10"), or why there is no answer. */
export type Answer = { safe: true } | { safe: false; reason: string };

export const MODEL = "@cf/meta/llama-guard-3-8b";
export const MAX_TOKENS = 32;
export const TIMEOUT = 4000;
/** Half of what Cloudflare gives the whole account each day. */
export const NEURONS_A_DAY = 5000;
export const CHECKS_EACH = 10;
const MAX_BYTES = 4000;

/** The most one check can cost: a token is at least a byte, and the model's own instructions are about 200. */
export const neuronsFor = (bytes: number) =>
  Math.ceil(((400 + bytes) * 44_003 + MAX_TOKENS * 2_730) / 1_000_000);

const CATEGORY = "S(?:[1-9]|1[0-4])";
const UNSAFE = new RegExp(`^unsafe\\n(${CATEGORY}(?:,${CATEGORY})*)$`);

/** Only the model's two exact answers count, because the text can tell it to say something else. */
export function readAnswer(raw: unknown): Answer | null {
  const response = raw && typeof raw === "object" && "response" in raw ? raw.response : null;
  if (typeof response !== "string") return null;
  const said = response.trim();
  if (said === "safe") return { safe: true };
  const reason = UNSAFE.exec(said)?.[1];
  return reason ? { safe: false, reason } : null;
}

// What separates the text from the instructions around it in the model's prompt.
const PROMPT_MARKS = /<\||\|>|<\s*\/?\s*(?:begin|end)\b/i;

/** Adds to a count unless that would pass the limit, in one statement, so checks at once can't pass it either. */
async function spend({ db }: Checker, key: string, cost: number, limit: number) {
  if (cost > limit) return false;
  const rows = await db
    .insert(aiDay)
    .values({ day: key, used: cost })
    .onConflictDoUpdate({
      target: aiDay.day,
      set: { used: sql`${aiDay.used} + ${cost}` },
      setWhere: sql`${aiDay.used} + ${cost} <= ${limit}`,
    })
    .returning({ used: aiDay.used });
  return rows.length > 0;
}

export async function checkText(text: string, userId: string, checker: Checker): Promise<Answer> {
  const no = (reason: string): Answer => ({ safe: false, reason });
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_BYTES) return no("long");
  if (PROMPT_MARKS.test(text)) return no("marks");
  const day = new Date(checker.now ?? Date.now()).toISOString().slice(0, 10);
  if (!(await spend(checker, `${day}:${userId}`, 1, CHECKS_EACH))) return no("account");
  if (!(await spend(checker, day, neuronsFor(bytes), NEURONS_A_DAY))) return no("day");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("It took too long.")), TIMEOUT);
    });
    return readAnswer(await Promise.race([checker.ask(text), late])) ?? no("unanswered");
  } catch (error) {
    console.error("The text check didn't answer.", error instanceof Error ? error.message : "");
    return no("unanswered");
  } finally {
    clearTimeout(timer);
  }
}
