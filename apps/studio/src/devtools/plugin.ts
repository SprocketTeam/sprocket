import { createReactPlugin, type DevtoolsPanelProps } from "@tanstack/devtools-utils/react";
import { createElement, lazy, Suspense } from "react";

// The panel pulls in the editor (store, Blockly), so it loads only when the tab is opened.
const Panel = lazy(() =>
  import("./SprocketDevtools.tsx").then((m) => ({ default: m.SprocketDevtoolsPanel })),
);

// Puts the wrench on the button, also on pages without the editor.
if (import.meta.env.DEV && typeof document !== "undefined") void import("./updates.ts");

function SprocketDevtools(props: DevtoolsPanelProps) {
  return createElement(Suspense, { fallback: null }, createElement(Panel, props));
}

const [plugin, noOpPlugin] = createReactPlugin({
  name: "Sprocket",
  id: "sprocket",
  Component: SprocketDevtools,
});

export const sprocketDevtoolsPlugin = import.meta.env.DEV ? plugin : noOpPlugin;
