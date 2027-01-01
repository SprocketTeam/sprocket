import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ServerErrorPage } from "./errors/ServerErrorPage.tsx";

function themeCookie(request: Request) {
  return request.headers
    .get("cookie")
    ?.split("; ")
    .find((c) => c.startsWith("sprocket-theme="))
    ?.slice("sprocket-theme=".length);
}

export function serverErrorResponse(request: Request) {
  const html = `<!doctype html>${renderToStaticMarkup(createElement(ServerErrorPage, { theme: themeCookie(request) }))}`;
  return new Response(html, {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
