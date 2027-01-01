import type { TanStackDevtoolsReactPlugin } from "@tanstack/react-devtools";
import { CallRender, DevtoolsBoundary, type RenderArgs } from "./DevtoolsBoundary.tsx";

const nameOf = (plugin: TanStackDevtoolsReactPlugin) =>
  typeof plugin.name === "string" ? plugin.name : (plugin.id ?? "Devtools");

/** Gives each plugin its own boundary; the render is called inside it, so a throw there is caught too. */
export function guardPlugins(
  plugins: TanStackDevtoolsReactPlugin[],
): TanStackDevtoolsReactPlugin[] {
  return plugins.map((plugin) => ({
    ...plugin,
    render: (...args: RenderArgs) => (
      <DevtoolsBoundary name={nameOf(plugin)}>
        <CallRender render={plugin.render} args={args} />
      </DevtoolsBoundary>
    ),
  }));
}
