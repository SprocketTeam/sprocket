import { hintFor } from "@sprocket/ui/lib/hint-for";
import { RiExternalLinkLine, RiPlayFill, RiStopFill } from "@remixicon/react";
import { useEffect, useState } from "react";
import { urlParamsMessage } from "@sprocket/course";
import { pageBackground, useShownScene } from "../editor/scene/gameScene.ts";
import { stop } from "../editor/scene/runner.ts";
import { runIssue } from "../editor/shell/notifications.ts";
import { setIconSource, wantIconsIn, type IconPaths } from "../project/icons.ts";
import { isOutsideLinks, setLinkRule } from "../links/rule.ts";
import { setRoomsOff } from "../networking/roomsOff.ts";
import { appDetails } from "../project/appDetails.ts";
import { SCENE_SETTINGS, sceneKind, settingsOf } from "../project/model.ts";
import { store, useStudio } from "../project/store.ts";
import { embedSource } from "./embedSource.ts";
import { embedLink, later, setProjectLink } from "./link.ts";
import { Fullscreen } from "./Fullscreen.tsx";
import { Screen } from "./Player.tsx";
import { LinkNotice } from "./LinkNotice.tsx";
import { PlayerButton } from "./PlayerButton.tsx";
import { useFullscreen } from "./useFullscreen.ts";
import { runReady } from "./runReady.ts";

const source = embedSource(location.search, location.origin);
setIconSource(async (names) => {
  const response = await fetch(`/api/icons?names=${names.join(",")}`, { credentials: "omit" });
  if (!response.ok) throw new Error("No icons.");
  return (await response.json()) as IconPaths;
});
// Sprocket's page says so for a child's account, which the embed can't see.
if (new URLSearchParams(location.search).get("rooms") === "off") setRoomsOff(() => true);
// The server writes who's looking in the page (ADR 0117), so its address can't say something else.
const links = document.getElementById("root")?.dataset.outsideLinks;
setLinkRule({ get: () => (isOutsideLinks(links) ? links : "unknown") });
const page = source?.page;
// The shared project's page shows them; the browser drops the message in any other site's page.
const write =
  page && window.parent !== window
    ? later((query) => window.parent.postMessage(urlParamsMessage(query), new URL(page).origin))
    : undefined;
setProjectLink(embedLink(location.href, page, { write }));

type Loaded = "loading" | "ready" | { error: string };

const start = () => {
  runIssue.set(null);
  void runReady();
};

/** The color around the game. It carries on from the game's own, and is only black in fullscreen. */
function useSurround() {
  const full = useFullscreen();
  const scene = useShownScene();
  const project = useStudio((s) => s.project);
  const own = appDetails(project).background;
  if (own || full || !scene) return own || "black";
  return sceneKind(scene) === "2d"
    ? String(settingsOf(SCENE_SETTINGS["2d"], scene.settings).background)
    : pageBackground(scene);
}

/** A project in another site's page: its screen, and a bar to run it. */
export function Embed() {
  const [loaded, setLoaded] = useState<Loaded>(
    source ? "loading" : { error: "This embed doesn't say which project to show." },
  );
  useEffect(() => {
    source?.load().then(
      () => {
        wantIconsIn(store.state.project);
        setLoaded("ready");
        if (source.autoplay) start();
      },
      (error: unknown) =>
        setLoaded({ error: error instanceof Error ? error.message : "Couldn't open the project." }),
    );
  }, []);
  const surround = useSurround();
  const running = useStudio((s) => s.running);
  const name = useStudio((s) => s.project.name);
  const issue = runIssue.useValue();
  const ready = loaded === "ready";
  return (
    <div className="flex h-svh flex-col">
      {/* A transform makes this the page for a game, whose screen is fixed. */}
      <main
        className="relative min-h-0 flex-1 transform-gpu overflow-auto"
        style={{ background: surround }}
      >
        {ready && <Screen />}
        {!running && (
          <div className="dark absolute inset-0 grid place-items-center bg-black/40 p-4 text-center text-sm text-white">
            {!ready ? (
              <p>{loaded === "loading" ? "Loading…" : loaded.error}</p>
            ) : (
              <div className="grid justify-items-center gap-3">
                <button
                  type="button"
                  aria-label="Run"
                  {...hintFor("Run")}
                  onClick={start}
                  className="grid size-16 cursor-pointer place-items-center rounded-full bg-success text-success-fg shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/60"
                >
                  <RiPlayFill className="size-9" />
                </button>
                {issue && <p>This project has a problem: {issue.message}</p>}
              </div>
            )}
          </div>
        )}
      </main>
      <footer className="dark flex h-10 shrink-0 items-center gap-1 border-t bg-background px-2 text-xs text-fg">
        <PlayerButton
          aria-label={running ? "Stop" : "Run"}
          title={running ? "Stop" : "Run"}
          disabled={!ready}
          onClick={() => (running ? stop("discard") : start())}
        >
          {running ? <RiStopFill className="text-destructive" /> : <RiPlayFill />}
        </PlayerButton>
        <span className="min-w-0 truncate px-1 font-medium">{ready ? name : ""}</span>
        {source?.host && <span className="min-w-0 truncate text-muted-fg">{source.host}</span>}
        <span className="flex-1" />
        {source?.link && (
          <a
            href={source.link}
            target="_blank"
            rel="noopener"
            className="flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-1 text-muted-fg outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open in Sprocket
            <RiExternalLinkLine className="size-3.5" />
          </a>
        )}
        <Fullscreen />
      </footer>
      <LinkNotice />
    </div>
  );
}
