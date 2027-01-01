import { createAgent } from "@sprocket/ui/lib/agent";
import { allCommands, whyNot } from "../editor/shell/commands.ts";

/**
 * Lets a coding agent that works on Sprocket use the studio without pointing at pixels: ui-sdk's
 * `snapshot`, `act`, and `query` for what's on screen, and every command by its id. Only the dev
 * server loads it: studio.tsx asks for it, and vite.config.ts stops a build that has it.
 */
function bridge() {
  const { snapshot, act, query, subscribe } = createAgent({ allow: () => true });
  return {
    snapshot,
    act,
    query,
    subscribe,
    commands: () =>
      allCommands()
        .filter((c) => c.when?.() ?? true)
        .map((c) => ({ id: c.id, title: `${c.group}: ${c.title}`, off: whyNot(c) })),
    run: (id: string) => {
      const command = allCommands().find((c) => c.id === id);
      if (!command) throw new Error(`No command "${id}". commands() lists them.`);
      const off = whyNot(command);
      if (off) throw new Error(off);
      command.run();
    },
  };
}

declare global {
  interface Window {
    __SPROCKET_AGENT__?: ReturnType<typeof bridge>;
  }
}

// An extension that runs without the sandbox leaves it here with no value.
if (!("__SPROCKET_AGENT__" in window)) window.__SPROCKET_AGENT__ = bridge();
