import { redirect } from "@tanstack/react-router";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";

// For server functions that load a page. `getRequest` is the page's own request on the first load,
// and the function's request when someone moves around the site.

export { getRequest };

export const originOf = (request = getRequest()) => new URL(request.url).origin;

/** Goes to any address: on the site, in the studio, or in the docs. */
export function goTo(href: string, statusCode = 303): never {
  throw redirect({ href, statusCode });
}

/** Sends someone signed out to sign in, coming back to `path` after. */
export const signInFirst = (path: string): never =>
  goTo(`/signin?next=${encodeURIComponent(path)}`);

/** For pages that change with who is signed in, or that search engines have no business with. */
export function keepPrivate() {
  setResponseHeader("Cache-Control", "no-store");
  setResponseHeader("X-Robots-Tag", "noindex");
}
