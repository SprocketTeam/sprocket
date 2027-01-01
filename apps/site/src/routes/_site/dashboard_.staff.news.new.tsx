import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { checkStaff } from "#lib/news/managePosts.ts";
import { PostEditor } from "#lib/news/PostEditor.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/news/new")({
  loader: () => checkStaff(),
  head: ({ loaderData }) => (loaderData ? pageHead("New Post") : {}),
  component: () => <PostEditor />,
});
