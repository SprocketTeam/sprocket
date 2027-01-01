import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_site/dashboard/projects")({
  beforeLoad: ({ location }) => {
    throw redirect({ href: `/dashboard/cloud${location.searchStr}`, statusCode: 308 });
  },
});
