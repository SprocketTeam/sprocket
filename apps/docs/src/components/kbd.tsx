import { Kbd as Key, KbdGroup } from "@sprocket/ui/chrome/kbd";
import { useSyncExternalStore } from "react";

const SYMBOLS: Record<string, string> = { Shift: "⇧", Alt: "⌥", Enter: "↵" };
const subscribe = () => () => {};
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** A shortcut like `Mod+Shift+P`: Mod is ⌘ on a Mac and Ctrl elsewhere, as in the studio's menus. */
export function Kbd({ keys }: { keys: string }) {
  const mac = useSyncExternalStore(subscribe, onMac, () => true);
  const label = (key: string) => {
    if (key === "Mod") return mac ? "⌘" : "Ctrl";
    if (key === "Alt" && !mac) return "Alt";
    if (key === "Shift" && !mac) return "Shift";
    return (mac && SYMBOLS[key]) || key;
  };
  return (
    <KbdGroup className="not-prose align-middle">
      {keys.split("+").map((key) => (
        <Key key={key}>{label(key)}</Key>
      ))}
    </KbdGroup>
  );
}
