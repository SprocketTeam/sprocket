import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_site/dashboard/likes")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/activity", search: { show: "liked" }, statusCode: 308 });
  },
});
