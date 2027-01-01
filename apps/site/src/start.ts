import { isNotFound, isRedirect } from "@tanstack/react-router";
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { logError } from "#lib/logError.ts";
import { PageError, pageErrorAdapter, STATUS_HEADER } from "#lib/pageError.ts";

// What went wrong stays in the log, because the browser gets whatever a server function throws.
const hideErrors = createMiddleware({ type: "function" }).server(async ({ next, serverFnMeta }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof PageError) setResponseHeader(STATUS_HEADER, String(error.status));
    if (isNotFound(error)) setResponseStatus(404);
    if (error instanceof PageError || isRedirect(error) || isNotFound(error)) throw error;
    const { message, id } = logError(error, serverFnMeta?.name ?? "server function");
    throw new PageError(500, message, id);
  }
});

export const startInstance = createStart(() => ({
  serializationAdapters: [pageErrorAdapter],
  requestMiddleware: [createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" })],
  functionMiddleware: [hideErrors],
}));
