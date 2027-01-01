import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
} from "fumadocs-ui/layouts/docs/page";
import { Suspense, use } from "react";
import { EditPage } from "../../components/edit-page.tsx";
import { useMDXComponents } from "../../components/mdx.tsx";
import { PlannedPage } from "../../components/planned.tsx";
import { pageSource } from "../../lib/edit.ts";
import { markdown } from "../../lib/llms.ts";
import { movedTo } from "../../lib/moved.ts";
import { docsClient, source } from "../../lib/source.ts";

export const Route = createFileRoute("/_docs/$")({
  component: Page,
  server: {
    handlers: {
      GET: async ({ request, next }) =>
        (await markdown.serve(new URL(request.url).pathname)) ?? next(),
    },
  },
  beforeLoad: ({ params }) => {
    const to = movedTo(`/${params._splat ?? ""}`);
    if (to) throw redirect({ href: to, statusCode: 301 });
  },
  loader: async ({ params }) => {
    const slugs = params._splat?.split("/").filter(Boolean) ?? [];
    const data = await pageData({ data: slugs });
    await docsClient.getPage(data.path)?.preload();
    return data;
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.title} - Sprocket Docs` },
          ...(loaderData.description
            ? [{ name: "description", content: loaderData.description }]
            : []),
        ]
      : [],
  }),
});

const pageData = createServerFn({ method: "GET" })
  .validator((slugs: string[]) => slugs)
  .handler(async ({ data: slugs }) => {
    const page = source.getPage(slugs);
    if (!page) throw notFound();
    return {
      path: page.path,
      url: page.url,
      title: page.data.title,
      description: page.data.description,
      planned: page.data.status === "planned",
    };
  });

function Content({
  path,
  url,
  title,
  description,
  planned,
}: {
  path: string;
  url: string;
  title: string;
  description?: string;
  planned: boolean;
}) {
  const page = docsClient.getPage(path);
  if (!page) throw new Error(`Unknown page: ${path}`);
  const { toc } = use(page.load());
  const MDX = page.body;
  return (
    <DocsPage
      toc={toc}
      // A lone previous or next link keeps to its half.
      footer={{ className: "grid-cols-2 @lg:[&>.text-end:only-child]:col-start-2" }}
    >
      <DocsTitle data-tsd-source={pageSource(path)}>{title}</DocsTitle>
      <DocsDescription className="mb-0" data-tsd-source={pageSource(path)}>
        {description}
      </DocsDescription>
      <div className="mb-4 flex flex-wrap gap-2">
        <MarkdownCopyButton markdownUrl={`${url}.md`}>Copy page</MarkdownCopyButton>
        <EditPage path={path} />
      </div>
      <DocsBody>
        {planned && <PlannedPage />}
        <MDX components={useMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

function Page() {
  const data = Route.useLoaderData();
  return (
    <Suspense>
      <Content {...data} />
    </Suspense>
  );
}
