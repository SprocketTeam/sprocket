import { getUpdates, subscribeUpdates } from "@sprocket/devtools/updates";
import { useSyncExternalStore } from "react";

export { setUpdatesPaused } from "@sprocket/devtools/updates";

export const useUpdates = () => useSyncExternalStore(subscribeUpdates, getUpdates, getUpdates);
