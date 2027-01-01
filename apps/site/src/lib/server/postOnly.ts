/** An address with nothing to see: anything but a POST would show an empty page. */
export const postOnly = (answer: (request: Request) => Promise<Response>) => ({
  POST: ({ request }: { request: Request }) => answer(request),
  ANY: () => new Response(null, { status: 405, headers: { allow: "POST" } }),
});
