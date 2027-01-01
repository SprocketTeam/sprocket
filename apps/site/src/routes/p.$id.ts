import { createFileRoute, redirect } from "@tanstack/react-router";

// The address that shared projects had first.
export const Route = createFileRoute("/p/$id")({
  beforeLoad: ({ params, location }) => {
    throw redirect({
      href: `/projects/id/${encodeURIComponent(params.id)}${location.searchStr}`,
      statusCode: 308,
    });
  },
});
