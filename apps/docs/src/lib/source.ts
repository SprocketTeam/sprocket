import type { Node } from "fumadocs-core/page-tree";
import { loader } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { createElement } from "react";
import { z } from "zod";
import { AreaIconImage, isAreaIcon } from "../components/area-icon.tsx";

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema.extend({
      // Planned pages are only served in dev; the build strips their bodies (plannedPages in vite.config.ts).
      status: z.enum(["planned"]).optional(),
    }),
  },
});

export const docsClient = docs.client();

const all = docs.toFumadocsSource();
const planned = (data: unknown) => (data as { status?: string }).status === "planned";

const ready: typeof all = import.meta.env.DEV
  ? all
  : { ...all, files: all.files.filter((file) => file.type !== "page" || !planned(file.data)) };

// The build drops planned pages, which can leave a folder with nothing in it.
const withoutEmpty = (nodes: Node[]): Node[] =>
  nodes.flatMap((node): Node[] => {
    if (node.type !== "folder") return [node];
    const children = withoutEmpty(node.children);
    return children.length || node.index ? [{ ...node, children }] : [];
  });

export const source = loader(ready, {
  baseUrl: "/",
  icon: (name) =>
    name && isAreaIcon(name) ? createElement(AreaIconImage, { icon: name }) : undefined,
  plugins: [
    {
      name: "planned-badge",
      transformPageTree: {
        root: (node) => ({ ...node, children: withoutEmpty(node.children) }),
        file(node, path) {
          const file = path ? this.storage.read(path) : undefined;
          if (file?.format !== "page" || !planned(file.data)) return node;
          return {
            ...node,
            name: createElement(
              "span",
              { className: "flex w-full items-center justify-between gap-2" },
              node.name,
              createElement(
                "span",
                {
                  className:
                    "shrink-0 rounded-sm border border-dashed px-1 text-[0.625rem] font-medium uppercase tracking-wide text-fd-muted-foreground",
                },
                "Indev",
              ),
            ),
          };
        },
      },
    },
  ],
});
