/**
 * Keeps other sites from showing a page in a frame, where someone could be tricked into pressing its
 * buttons. Every page, because the ones inside the site open without asking the server again.
 */
export function withoutFraming(response: Response): Response {
  if (!response.headers.get("content-type")?.includes("text/html")) return response;
  const copy = new Response(response.body, response);
  copy.headers.set("content-security-policy", "frame-ancestors 'none'");
  copy.headers.set("x-frame-options", "DENY");
  return copy;
}
