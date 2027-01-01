import type { PropValue } from "../../project/model.ts";
import { copyOf } from "../../project/spawned.ts";
import { store } from "../../project/store.ts";
import { setLivePickable, setLiveProp } from "./runner.ts";

/** Sets props on several nodes, as one undo step for those in the project. */
export function changePropsOn(changes: ReadonlyMap<string, Record<string, PropValue>>) {
  const own = new Map([...changes].filter(([id]) => !copyOf(id)));
  for (const [id, props] of changes) if (!own.has(id)) changeProps(id, props);
  if (own.size > 1) store.setPropsOn(own);
  else for (const [id, props] of own) changeProps(id, props);
}

/** Sets props on a node in the project, or for this run on a copy the game spawned. */
export function changeProps(id: string, props: Record<string, PropValue>) {
  const entries = Object.entries(props);
  if (copyOf(id)) for (const [name, value] of entries) setLiveProp(id, name, value);
  else if (entries.length === 1) store.setProp(id, entries[0]![0], entries[0]![1]);
  else store.setProps(id, props);
}

/** Lets clicks in the editor through a node, or for this run through a copy the game spawned. */
export function changePickable(id: string, on: boolean) {
  if (copyOf(id)) setLivePickable(id, on);
  else store.setPickable(id, on);
}
