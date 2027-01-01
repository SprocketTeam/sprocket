import { createRouter } from "@tanstack/react-router";
import { NotFound } from "./NotFound.tsx";
import { Loading } from "./Loading.tsx";
import { Error } from "./Error.tsx";
import { routeTree } from "./routeTree.gen";
import { installErrorHandlers } from "./errors/handlers.ts";

export function getRouter() {
  if (typeof window !== "undefined") installErrorHandlers();
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFound,
    defaultPendingComponent: Loading,
    defaultErrorComponent: Error,
    defaultPendingMs: 0,
    defaultViewTransition: true,
  });
  // The router's fades start in hidden tabs too, and reject unhandled with "Document hidden".
  router.startViewTransition = (fn) => {
    const wanted = router.shouldViewTransition ?? router.options.defaultViewTransition;
    router.shouldViewTransition = undefined;
    if (
      !wanted ||
      typeof document === "undefined" ||
      !document.startViewTransition ||
      document.hidden
    )
      return fn();
    const transition = document.startViewTransition(fn);
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
    return transition.updateCallbackDone;
  };
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

// Error handling imports most of the project model; taking its updates here keeps them from reloading the page.
if (import.meta.hot)
  import.meta.hot.accept("./errors/handlers.ts", (next) => next?.installErrorHandlers());
