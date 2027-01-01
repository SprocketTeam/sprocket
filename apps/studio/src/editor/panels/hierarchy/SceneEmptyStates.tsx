import { RiAddLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { projectSceneWord } from "../../../project/appProject.ts";
import { store, useStudio } from "../../../project/store.ts";
import { createNodeRequest } from "../../scene/createNodeDialog.ts";

export function MakeProject() {
  const word = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  return (
    <div className="mx-auto max-w-xs flex flex-col items-center gap-2 p-4">
      <Button
        variant="outline"
        size="lg"
        className="h-16 w-full text-base"
        onClick={() => store.makeProject()}
      >
        <RiAddLine /> New {word}
      </Button>
      <p className="text-center text-xs text-muted-fg">
        A {word.toLowerCase()} is a collection of nodes and scripts. Add one to start building your
        project.
      </p>
    </div>
  );
}

export function CreateRoot() {
  const word = useStudio((s) => projectSceneWord(s.project));
  return (
    <div className="mx-auto max-w-xs flex flex-col items-center gap-2 p-4">
      <Button
        variant="outline"
        size="lg"
        className="h-16 w-full text-base"
        onClick={() => createNodeRequest.set({ kind: "add", parentId: null })}
      >
        <RiAddLine /> Add Root Node
      </Button>
      <p className="text-center text-xs text-muted-fg">
        Add a root node to start building your {word}
      </p>
    </div>
  );
}
