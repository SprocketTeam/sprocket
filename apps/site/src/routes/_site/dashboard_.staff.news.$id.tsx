import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { loadPost } from "#lib/news/managePosts.ts";
import { PostEditor } from "#lib/news/PostEditor.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/news/$id")({
  loader: ({ params }) => loadPost({ data: params.id }),
  // The editor starts from what loads first, so it can't be an old copy.
  gcTime: 0,
  preload: false,
  head: ({ loaderData }) => (loaderData ? pageHead("Edit Post") : {}),
  component: EditPost,
});

function EditPost() {
  const post = Route.useLoaderData();
  return <PostEditor key={post.id} opened={post} />;
}
