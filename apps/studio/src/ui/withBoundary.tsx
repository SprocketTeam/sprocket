import type { ComponentType } from "react";
import { Boundary } from "./Boundary.tsx";

function paramsKey(props: object) {
  const params = (props as { params?: unknown }).params;
  try {
    return JSON.stringify(params ?? null);
  } catch {
    return params;
  }
}

export function withBoundary<P extends object>(
  name: string,
  Panel: ComponentType<P>,
  noun?: string,
) {
  return function Bounded(props: P) {
    const id = (props as { api?: { id?: string } }).api?.id ?? name;
    return (
      <Boundary
        name={noun === "view" ? `${name} view` : `${name} panel`}
        noun={noun}
        crashId={id}
        resetKeys={[paramsKey(props)]}
      >
        <Panel {...props} />
      </Boundary>
    );
  };
}
