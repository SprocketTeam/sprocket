import { createRequest } from "../extensions/requests.ts";

const target = createRequest<string | null>(null);

export const crashPanel = (id: string) => target.set(id);

export const clearCrash = () => target.get() !== null && target.set(null);

export function DevCrash({ id }: { id: string }) {
  if (target.useValue() === id) throw new Error(`Crash Panel: ${id}`);
  return null;
}
