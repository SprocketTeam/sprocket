import type { Permission } from "@sprocket/lang";
import { useSyncExternalStore } from "react";
import type { PendingInstall } from "./installed.ts";
import { emit } from "../listeners.ts";

export function createRequest<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      emit(listeners);
    },
    subscribe,
    useValue: () => useSyncExternalStore(subscribe, () => value),
  };
}

export interface AddRequest {
  id: string;
  onAdded?: () => void;
}

export const addRequest = createRequest<AddRequest | null>(null);

export const installRequest = createRequest<PendingInstall | null>(null);

export interface ReviewRequest {
  id: string;
  proposed?: Permission[];
  enable?: boolean;
}

export const reviewQueue = createRequest<ReviewRequest[]>([]);

export type ImportTab = "url" | "file";

export const importRequest = createRequest<ImportTab | null>(null);
