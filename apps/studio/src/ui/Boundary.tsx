import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { clearCrash, DevCrash } from "../errors/devCrash.ts";
import { ErrorFallback, type Caught, type FallbackScope } from "../errors/ErrorFallback.tsx";
import { protectWork } from "../errors/protect.ts";

interface BoundaryProps {
  name: string;
  noun?: string;
  scope?: Exclude<FallbackScope, "page">;
  resetKeys?: readonly unknown[];
  onDismiss?: () => void;
  /** Lets the devtools Errors tab crash it. */
  crashId?: string;
  children: ReactNode;
}

interface State {
  caught: Caught | null;
  attempt: number;
}

const changed = (a: readonly unknown[] = [], b: readonly unknown[] = []) =>
  a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

export class Boundary extends Component<BoundaryProps, State> {
  state: State = { caught: null, attempt: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { caught: { error, time: Date.now() } };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (import.meta.env.DEV) clearCrash();
    protectWork(`${this.props.name} crashed`);
    this.setState({
      caught: {
        error,
        componentStack: info.componentStack ?? undefined,
        where: this.props.name,
        time: Date.now(),
      },
    });
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (this.state.caught && changed(prev.resetKeys, this.props.resetKeys)) this.reset();
  }

  reset = () => this.setState((s) => ({ caught: null, attempt: s.attempt + 1 }));

  dismiss = () => {
    this.props.onDismiss?.();
    this.reset();
  };

  render() {
    const { caught, attempt } = this.state;
    const { scope = "panel", noun, crashId, children } = this.props;
    if (caught)
      return (
        <ErrorFallback
          scope={scope}
          noun={noun ?? (scope === "dialog" ? "dialog" : "panel")}
          caught={caught}
          onReload={this.reset}
          onClose={this.dismiss}
        />
      );
    // A new key remounts everything inside, so "Reload" starts the panel fresh.
    return (
      <Fragment key={attempt}>
        {import.meta.env.DEV && crashId && <DevCrash id={crashId} />}
        {children}
      </Fragment>
    );
  }
}
