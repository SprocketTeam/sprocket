import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_site/dashboard/trash")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/cloud", search: { query: "type:trash" }, statusCode: 308 });
  },
});
