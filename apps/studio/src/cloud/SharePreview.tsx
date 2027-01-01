import { Button } from "@sprocket/ui/chrome/button";
import { RiLoader4Line, RiRestartLine } from "@remixicon/react";
import { useEffect, useState } from "react";
import { readChoices } from "../project/export/platforms.ts";
import { store } from "../project/store.ts";

/** Dark around a game, like the player on its page. */
const framed = (html: string, game: boolean) =>
  game
    ? html.replace("</head>", "<style>html,body{background:#09090b!important}</style></head>")
    : html;

/** The project as visitors get it, in a page of its own that can't reach the studio. */
export function SharePreview() {
  const [html, setHtml] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    const { workspace, project } = store.state;
    import("../project/export/build.ts")
      .then(({ buildExport }) =>
        buildExport(workspace, project, { ...readChoices(undefined), platform: "html" }),
      )
      .then(
        ({ contents }) => live && setHtml(framed(String(contents), project.type === "game")),
        (error: unknown) => {
          console.error("Couldn't build the preview.", error);
          if (live) setFailed(true);
        },
      );
    return () => {
      live = false;
    };
  }, []);
  return (
    <section
      aria-label="Preview"
      className="flex min-h-0 flex-col bg-muted/40 max-sm:h-64 sm:border-r"
    >
      <div className="flex h-9 shrink-0 items-center justify-between pr-1.5 pl-4">
        <h3 className="text-xs font-medium">Preview</h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Restart Preview"
          tooltip="Restart"
          disabledWhy={!html ? "The preview is still loading" : undefined}
          onClick={() => setRound((n) => n + 1)}
        >
          <RiRestartLine />
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center px-4 pb-4">
        {html ? (
          <iframe
            key={round}
            title="Preview of the project"
            srcDoc={html}
            sandbox="allow-scripts allow-forms allow-pointer-lock"
            className="size-full rounded-lg border bg-white"
          />
        ) : failed ? (
          <p className="text-muted-fg">Couldn't show a preview.</p>
        ) : (
          <RiLoader4Line className="size-5 animate-spin text-muted-fg" aria-label="Loading" />
        )}
      </div>
    </section>
  );
}
