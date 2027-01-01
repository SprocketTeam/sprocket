import { createSerializationAdapter } from "@tanstack/react-router";

/** The router answers every error with 500, so `server.ts` reads the right status from this and removes it. */
export const STATUS_HEADER = "x-page-status";

/**
 * A problem a page can explain. Anything else a server function throws reaches the page as one with
 * only an id, which matches the line in the log.
 */
export class PageError extends Error {
  readonly status: number;
  readonly id?: string;
  constructor(status: number, message: string, id?: string) {
    super(message);
    this.name = "PageError";
    this.status = status;
    this.id = id;
  }
}

export const pageErrorAdapter = createSerializationAdapter({
  key: "page-error",
  test: (value: unknown): value is PageError => value instanceof PageError,
  toSerializable: ({ status, message, id }) => ({ status, message, id: id ?? "" }),
  fromSerializable: ({ status, message, id }) => new PageError(status, message, id || undefined),
});
