import { createFileRoute, redirect } from "@tanstack/react-router";

// The form is on the public Organizations page.
export const Route = createFileRoute("/_site/dashboard/organizations/new")({
  beforeLoad: () => {
    throw redirect({ to: "/organizations", hash: "set-up", statusCode: 308 });
  },
});
