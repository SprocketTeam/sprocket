import { defineExtension } from "@sprocket/lang";
import { NETWORKING_DEVTOOLS } from "./ids.ts";
import { CONNECTIONS, inspect, SIMULATED, TRAFFIC, type Watched } from "./inspect.ts";

const README = `# Networking (Studio Helper)

Two tabs in Devtools for projects that use Networking. Open them with **View › Open View › Devtools**.

- **Connections** draws who's connected to what, with the players and the values they share.
- **Traffic** lists each web request and message, newest first.

**Go Offline** and **Room delay** give your app a bad connection, to test what happens. The status bar says so while either is on, and turning this extension off ends both.
`;

/** Networking's tools (ADR 0062). An extension of its own, so a game doesn't need its permissions. */
export function createNetworkingDevtools(watched: Watched, setOnline: (online: boolean) => void) {
  let stop: (() => void) | undefined;
  return defineExtension({
    id: NETWORKING_DEVTOOLS,
    name: "Networking (Studio Helper)",
    version: "1.0.0",
    publisher: "Sprocket Team",
    description: "See connections and traffic in Devtools, and test a bad connection.",
    readme: README,
    color: "#0CA678",
    permissions: ["panels", "statusBar", "commands"],
    builtIn: true,
    unlisted: true,
    behaviors: {},
    contributes: {
      commands: [{ id: "showConnections", title: "Show Connections in Devtools", icon: "network" }],
      panels: [
        { id: CONNECTIONS, title: "Connections", icon: "network", location: "devtools" },
        { id: TRAFFIC, title: "Traffic", icon: "time", location: "devtools" },
      ],
      statusBar: [
        {
          id: SIMULATED,
          text: "Online",
          icon: "network",
          tooltip: "Devtools gives this app a bad connection",
          command: "showConnections",
        },
      ],
    },
    activate: (api) => void (stop = inspect(api, watched, setOnline)),
    deactivate: () => stop?.(),
  });
}
