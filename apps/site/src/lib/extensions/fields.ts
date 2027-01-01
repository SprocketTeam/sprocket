export const SUBMISSION_LIMITS = { name: 60, url: 500, notes: 2000, answer: 500 } as const;

export interface SubmissionFields {
  name: string;
  url: string;
  repository: string;
  notes: string;
}

function webAddress(text: string): URL | null {
  try {
    const url = new URL(text);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Tidied fields, or the first problem with them. */
export function readSubmission(given: unknown): { problem: string } | { fields: SubmissionFields } {
  const data = (given ?? {}) as Record<string, unknown>;
  const text = (key: string) => {
    const value = data[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const fields = {
    name: text("name"),
    url: text("url"),
    repository: text("repository"),
    notes: text("notes"),
  };
  const problem = (() => {
    if (!fields.name) return "Enter the extension's name.";
    if (fields.name.length > SUBMISSION_LIMITS.name) return "The name is too long.";
    if (fields.url.length > SUBMISSION_LIMITS.url) return "The file's address is too long.";
    const file = webAddress(fields.url);
    if (!file) return "Enter the file's address, starting with https://.";
    if (!/\.[jt]s$/.test(file.pathname)) return "The file's address has to end in .ts or .js.";
    if (fields.repository.length > SUBMISSION_LIMITS.url)
      return "The source code's address is too long.";
    if (!webAddress(fields.repository))
      return "Enter where its source code is, starting with https://.";
    if (!fields.notes) return "Say what it does and why it needs its permissions.";
    if (fields.notes.length > SUBMISSION_LIMITS.notes) return "The description is too long.";
    return undefined;
  })();
  return problem ? { problem } : { fields };
}
