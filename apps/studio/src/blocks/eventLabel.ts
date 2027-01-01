import { fromCopies, keyLabel, type Script } from "@sprocket/lang";
import { appWords } from "./descriptions.ts";
import { blockLabel } from "../extensions/label.ts";

/** An event handler's hat as it reads on the canvas. */
export function eventLabel(event: Script["event"], app?: boolean): string {
  switch (event.kind) {
    case "started":
      return "when Run clicked";
    case "frame":
      return "every frame";
    case "cloned":
      return "when I start as a clone";
    case "key":
      return `when ${keyLabel(event.key)} ${event.up ? "released" : "pressed"}`;
    case "extension":
      return blockLabel(event.extension, event.block, event.fields);
    case "subsceneStarted":
      return appWords("when subscene starts", app);
    default:
      return `when ${fromCopies(event) ? "any " : ""}${event.node} ${event.signal}${event.filter === undefined ? "" : ` ${event.filter}`}`;
  }
}
