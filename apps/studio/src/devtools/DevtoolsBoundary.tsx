import type { TanStackDevtoolsReactPlugin } from "@tanstack/react-devtools";
import { Button } from "@sprocket/ui/chrome/button";
import { CodeBlock, CodeBlockContent } from "@sprocket/ui/chrome/code-block";
import { Component, Fragment, type ReactNode } from "react";

interface Props {
  name: string;
  /** What shows instead; nothing by default, so a broken tool never covers the app. */
  quiet?: boolean;
  children: ReactNode;
}

// Devtools render through portals into the app's own React tree, so without this one tool's
// error unmounts the whole page.
export class DevtoolsBoundary extends Component<Props, { error: unknown; attempt: number }> {
  state = { error: null as unknown, attempt: 0 };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") };
  }

  componentDidCatch(error: unknown) {
    console.error(`[devtools] ${this.props.name} crashed`, error);
  }

  render() {
    const { error, attempt } = this.state;
    if (!error) return <Fragment key={attempt}>{this.props.children}</Fragment>;
    if (this.props.quiet) return null;
    const message =
      error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";
    return (
      <div className="flex flex-col items-start gap-2 p-4 font-sans text-xs text-fg">
        <p className="font-medium">{this.props.name || "(unknown)"} DevTools crashed :(</p>
        <CodeBlock size="sm" variant="destructive">
          <CodeBlockContent wrap>{message}</CodeBlockContent>
        </CodeBlock>
        <Button
          size="sm"
          variant="outline"
          onClick={() => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }))}
        >
          Try again
        </Button>
      </div>
    );
  }
}

type Render = TanStackDevtoolsReactPlugin["render"];
export type RenderArgs = Parameters<Extract<Render, (...args: never[]) => unknown>>;

export function CallRender({ render, args }: { render: Render; args: RenderArgs }) {
  return typeof render === "function" ? render(...args) : render;
}
