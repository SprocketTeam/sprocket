import type { ExtensionApi, GraphLink, GraphNode, PanelNode } from "@sprocket/lang";
import type { RoomClient } from "@sprocket/multiplayer";
import type { Monitor } from "./monitor.ts";
import type { WebClient } from "./web.ts";

// Networking's panels in Devtools: who's connected to what, and everything sent and received.

export const CONNECTIONS = "connections";
export const TRAFFIC = "traffic";
export const SIMULATED = "simulated";

const REDRAW = 250;
/** A line lights up while something crossed it this recently. */
const RECENT = 600;
const SHOWN_PLAYERS = 24;
const SHOWN_SITES = 6;

const LAGS: [string, string][] = [
  ["0", "None"],
  ["100", "100 ms"],
  ["300", "300 ms"],
  ["1000", "1 second"],
];

export interface Watched {
  room: RoomClient;
  web: WebClient;
  monitor: Monitor;
}

const size = (bytes: number) =>
  bytes < 1000
    ? `${bytes} B`
    : bytes < 1e6
      ? `${(bytes / 1000).toFixed(1)} KB`
      : `${(bytes / 1e6).toFixed(1)} MB`;

const hostName = (address: string) => {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
};

export function graphOf({ room, web, monitor }: Watched, now = Date.now()): PanelNode {
  const recent = (at?: number) => at !== undefined && now - at < RECENT;
  const busy = (source: string) =>
    monitor.traffic.slice(-20).some((t) => t.source === source && recent(t.at));
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const me = room.me ? room.nameOf(room.me) || `Player ${room.me}` : "This app";
  nodes.push({
    id: "me",
    column: 1,
    label: me,
    detail: room.me ? `Player ${room.me}, you${room.isHost ? ", host" : ""}` : "You",
    tone: "info",
    icon: room.isHost ? "star" : "user",
  });

  for (const [host, site] of [...monitor.sites].slice(-SHOWN_SITES)) {
    nodes.push({
      id: `site:${host}`,
      column: 0,
      label: host,
      detail: site.requests === 1 ? "1 request" : `${site.requests} requests`,
      icon: "network",
      ...(site.problem && { tone: "warning" }),
    });
    links.push({
      from: `site:${host}`,
      to: "me",
      label: `${site.took} ms`,
      ...(recent(site.at) && { active: true }),
      ...(site.problem && { tone: "warning" }),
    });
  }
  if (web.address) {
    nodes.push({
      id: "socket",
      column: 0,
      label: hostName(web.address),
      detail: "Connection",
      icon: "network",
    });
    links.push({
      from: "socket",
      to: "me",
      ...(busy("connection") && { active: true }),
      ...(web.connected ? { tone: "success" } : { dashed: true }),
    });
  }

  if (room.status !== "out") {
    const up = room.status === "in";
    nodes.push({
      id: "server",
      column: 2,
      label: room.inMatch ? "Match server" : room.server ? hostName(room.server) : "Sprocket rooms",
      detail: room.inMatch ? `Match ${room.code}, in charge` : `Room ${room.code}`,
      icon: room.inMatch ? "star" : "server",
      ...(!up && { tone: "warning" }),
    });
    links.push({
      from: "me",
      to: "server",
      ...(up && busy("room") && { active: true }),
      ...(up
        ? monitor.delay !== undefined && { label: `${monitor.delay} ms` }
        : { label: room.status === "joining" ? "Joining" : "Reconnecting" }),
      ...(up ? { tone: "success" } : { tone: "warning", dashed: true }),
    });
    const others = room.numbers.filter((n) => n !== room.me);
    for (const n of others.slice(0, SHOWN_PLAYERS)) {
      const here = room.isConnected(n);
      nodes.push({
        id: `player:${n}`,
        column: 3,
        label: room.nameOf(n) || `Player ${n}`,
        detail: `Player ${n}${n === room.host ? ", host" : ""}${here ? "" : ", dropped"}`,
        icon: n === room.host ? "star" : "user",
        ...(!here && { tone: "warning" }),
      });
      links.push({
        from: "server",
        to: `player:${n}`,
        ...(up && here && recent(monitor.heard.get(n)) && { active: true }),
        ...(!here && { tone: "warning", dashed: true }),
      });
    }
    if (others.length > SHOWN_PLAYERS)
      nodes.push({ id: "more", column: 3, label: `${others.length - SHOWN_PLAYERS} more players` });
  }
  return { type: "graph", label: "Connections", nodes, links };
}

const controls = (monitor: Monitor): PanelNode => ({
  type: "row",
  parts: [
    {
      type: "button",
      label: monitor.offline ? "Go Online" : "Go Offline",
      action: "offline",
      hint: monitor.offline ? undefined : "Drops this app's connections, to test what happens",
    },
    {
      type: "select",
      label: "Room delay",
      action: "lag",
      value: String(monitor.lag),
      options: LAGS.map(([value, label]) => ({ value, label })),
    },
  ],
});

const valueRows = (values: Record<string, unknown>): [string, string][] =>
  Object.entries(values)
    .slice(0, 100)
    .map(([key, value]) => [key, String(value) || "(empty)"]);

export function connectionsView(watched: Watched): PanelNode[] {
  const { room, web, monitor } = watched;
  const problem = room.problem || web.connectionProblem;
  const players = room.numbers;
  const values = room.roomValues();
  return [
    controls(monitor),
    ...(problem ? [{ type: "callout", tone: "warning", title: problem } as const] : []),
    graphOf(watched),
    ...(players.length
      ? ([
          { type: "heading", text: `Players (${players.length})` },
          {
            type: "grid",
            columns: ["Player", "Name", "ID", "Shared", "Data"],
            rows: players
              .slice(0, 100)
              .map((n) => [
                String(n),
                room.nameOf(n),
                room.idOf(n),
                list(room.sharedBy(n)),
                list(room.givenTo(n)),
              ]),
          },
          { type: "heading", text: "Room values" },
          Object.keys(values).length
            ? { type: "table", rows: valueRows(values) }
            : { type: "text", text: "None set", muted: true },
        ] satisfies PanelNode[])
      : []),
  ];
}

const list = (values: Record<string, unknown>) =>
  Object.entries(values)
    .map(
      ([key, value]) =>
        `${key}: ${typeof value === "number" ? Math.round(value * 100) / 100 : String(value)}`,
    )
    .join(", ");

const SOURCES = { room: "Room", web: "Web", connection: "Connection" };

export function trafficView({ monitor }: Watched): PanelNode[] {
  return [
    {
      type: "row",
      parts: [
        { type: "button", label: "Clear", action: "clear" },
        {
          type: "text",
          text: `${size(monitor.sent)} sent, ${size(monitor.received)} received`,
          muted: true,
        },
      ],
    },
    {
      type: "log",
      items: monitor.traffic.toReversed().map((t) => ({
        time: t.since,
        label: SOURCES[t.source],
        text: t.text,
        ...(t.way && { way: t.way }),
        ...(t.detail && { detail: t.detail }),
        ...(t.problem && { tone: "warning" as const }),
        ...(t.count > 1 && { count: t.count }),
      })),
    },
  ];
}

/** Draws the panels while they're open, and does what their buttons ask. Returns how to stop, which
 * also ends the bad connection. */
export function inspect(api: ExtensionApi, watched: Watched, setOnline: (online: boolean) => void) {
  const { monitor } = watched;
  const views = { [CONNECTIONS]: connectionsView, [TRAFFIC]: trafficView };
  const open = new Set<keyof typeof views>();
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let settled: ReturnType<typeof setTimeout> | undefined;

  const draw = () => {
    waiting = undefined;
    for (const id of open) api.panels.render(id, views[id](watched));
  };
  const soon = () => {
    if (!open.size) return;
    waiting ??= setTimeout(draw, REDRAW);
    // Once more after it goes quiet, so lit lines go out.
    clearTimeout(settled);
    settled = setTimeout(draw, RECENT + REDRAW);
  };
  monitor.on = true;
  monitor.changed = soon;

  const status = () => {
    const parts = [
      ...(monitor.offline ? ["Offline"] : []),
      ...(monitor.lag ? [`${monitor.lag} ms delay`] : []),
    ];
    api.statusBar.update(SIMULATED, {
      visible: parts.length > 0,
      text: parts.join(", ") || "Online",
    });
  };
  status();
  api.commands.register("showConnections", () => api.panels.reveal(CONNECTIONS));

  for (const id of [CONNECTIONS, TRAFFIC] as const) {
    api.panels.onOpen(id, () => {
      open.add(id);
      api.panels.render(id, views[id](watched));
    });
    api.panels.onClose(id, () => void open.delete(id));
    api.panels.onAction(id, (action) => {
      const [name, value] = action.split(":");
      if (name === "clear") monitor.clear();
      else if (name === "offline") {
        monitor.setOffline(!monitor.offline);
        setOnline(!monitor.offline);
      } else if (name === "lag" && LAGS.some(([lag]) => lag === value)) monitor.lag = Number(value);
      status();
      draw();
    });
  }

  return () => {
    open.clear();
    clearTimeout(waiting);
    clearTimeout(settled);
    const { offline } = monitor;
    monitor.stop();
    if (offline) setOnline(true);
  };
}
