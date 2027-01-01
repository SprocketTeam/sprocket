import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { openAccountPage, useAccount } from "../../../account/client.ts";
import { CLOUD_KIND } from "../../../cloud/blocks.ts";
import { keptKinds } from "../../../extensions/variables.ts";
import { appIdOf, isAppId } from "../../../project/appId.ts";
import type { Project } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { copyText } from "../../../ui/copy.ts";
import { DocsLink } from "../../../ui/DocsLink.tsx";
import { Field } from "./Field.tsx";
import { Section } from "./Section.tsx";

/** The app ID that lets people sign in to an exported page (ADR 0065), for projects with Cloud variables. */
export function AppIdSection({ project }: { project: Project }) {
  const open = !!useAccount()?.apps;
  const saved = appIdOf(project) ?? "";
  const [wrong, setWrong] = useState(false);
  if (!saved && (!open || !keptKinds(project).has(CLOUD_KIND))) return null;

  const commit = (text: string) => {
    const app = text.trim();
    const bad = app !== "" && !isAppId(app);
    setWrong(bad);
    if (!bad) store.setAppId(app);
  };
  const makeApp = () =>
    void openAccountPage(
      "/dashboard/apps",
      { project: store.projectId(), name: project.name },
      { newTab: true },
    );

  return (
    <Section title="Sign in with Sprocket">
      <Field
        label="appId"
        doc="Lets people sign in to the exported page. Without one, Cloud variables stay on their device."
      >
        {(id) => (
          <Input
            key={saved}
            id={id}
            defaultValue={saved}
            aria-invalid={wrong}
            spellCheck={false}
            className="w-full font-mono"
            onBlur={(e) => commit(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        )}
      </Field>
      {wrong && (
        <p role="alert" className="text-xs text-destructive">
          Copy the app ID from Apps in your account.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {open && !saved && (
          <Button size="sm" variant="outline" onClick={makeApp}>
            Make an App…
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => copyText(store.projectId())}>
          Copy Project ID
        </Button>
        <DocsLink page="apps/sign-in-with-sprocket">Docs</DocsLink>
      </div>
    </Section>
  );
}
