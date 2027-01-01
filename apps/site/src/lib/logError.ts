// For unexpected errors: the log keeps the details, and the page gets only an id to match them.
export function logError(error: unknown, path: string) {
  // Not randomUUID, which throws outside a secure context.
  const id = Math.random().toString(36).slice(2, 10);
  console.error(`[${id}] ${path}`, error);
  return { message: "Something went wrong", id };
}
