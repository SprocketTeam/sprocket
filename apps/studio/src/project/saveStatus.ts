import { createRequest } from "../extensions/requests.ts";
import { kept } from "../hot.ts";

/** Saving on this device: to the project's file, or to browser storage without one. */
export type DeviceSave =
  | { status: "idle" }
  | { status: "saving"; workspace: string }
  | { status: "failed"; workspace: string; error: string };

export const deviceSave = kept(import.meta.hot, "deviceSave", () =>
  createRequest<DeviceSave>({ status: "idle" }),
);

export function deviceSaveFor(state: DeviceSave, workspace: string): DeviceSave {
  return state.status !== "idle" && state.workspace === workspace ? state : { status: "idle" };
}
