import { RiCodeLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { EditOnGitHub } from "fumadocs-ui/layouts/docs/page";
import { EDIT_ON_GITHUB, githubEditUrl, openInEditor } from "../lib/edit.ts";

/** How to change this page: on GitHub, and in development also in the editor. */
export function EditPage({ path }: { path: string }) {
  return (
    <>
      {EDIT_ON_GITHUB && <EditOnGitHub href={githubEditUrl(path)} />}
      {import.meta.env.DEV && (
        <button
          type="button"
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "not-prose gap-1.5")}
          onClick={() => void openInEditor(path)}
        >
          <RiCodeLine className="size-3.5" />
          Open in Editor
        </button>
      )}
    </>
  );
}
