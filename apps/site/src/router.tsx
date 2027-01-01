import { createRouter } from "@tanstack/react-router";
import { ErrorPage, NotFoundPage } from "#lib/ErrorPage.tsx";
import { parseSearch, stringifySearch } from "#lib/search.ts";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    parseSearch,
    stringifySearch,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
