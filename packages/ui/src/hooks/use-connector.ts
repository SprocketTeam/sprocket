import * as React from "react";
import { createConnector, type Connector, type ConnectorOptions } from "../lib/canvas-connect.ts";

/** A connector that reads this render's options, and lets go when the canvas closes. */
export function useConnector(options: ConnectorOptions): Connector {
  const latest = React.useRef(options);
  React.useLayoutEffect(() => {
    latest.current = options;
  });
  const [connector] = React.useState(() => createConnector(() => latest.current));
  React.useEffect(() => () => connector.release(), [connector]);
  return connector;
}

/** The line being drawn, for the part that shows it. */
export const useConnectorLine = (connector: Connector) =>
  React.useSyncExternalStore(connector.subscribe, connector.get, () => null);

export const usePortRole = (connector: Connector, key: string) =>
  React.useSyncExternalStore(
    connector.subscribe,
    () => connector.role(key),
    () => undefined,
  );
