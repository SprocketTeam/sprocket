import { env } from "cloudflare:workers";
import { db } from "void/db";
import { MAX_TOKENS, MODEL, type Checker } from "./textCheck.ts";

interface Model {
  run: (model: string, input: object) => Promise<unknown>;
}

// Void reads the source for its AI module or the binding's name on `env`, and then its dev server
// needs a Cloudflare sign-in to start. `void.config.ts` asks for the binding instead (ADR 0086).
const BINDING = "AI";
const model = () => (env as unknown as Record<string, Model | undefined>)[BINDING];

/** Development without the binding: these words try the other two paths. */
async function standIn(text: string) {
  if (text.includes("testsilent")) throw new Error("The stand-in was asked not to answer.");
  return { response: text.includes("testunsafe") ? "\n\nunsafe\nS10" : "\n\nsafe" };
}

async function ask(text: string) {
  const ai = model();
  if (!ai) {
    if (import.meta.env.DEV) return standIn(text);
    throw new Error("There is no AI binding.");
  }
  return ai.run(MODEL, {
    messages: [{ role: "user", content: text }],
    max_tokens: MAX_TOKENS,
    temperature: 0,
  });
}

export const checker: Checker = { db, ask };
