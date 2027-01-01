import type { Plugin } from "vite";

const CLASS = "class VoidWebSocketDurableObject {";

/**
 * Void's rooms can set an alarm but have nothing that hears it (void 1.3), so this gives their class
 * an `alarm` that calls `onAlarm` in the room's definition.
 */
export const roomAlarms = (): Plugin => ({
  name: "sprocket:room-alarms",
  transform: {
    filter: { id: /[/\\]void[/\\]dist[/\\]runtime[/\\]ws-server\.mjs/ },
    handler(code) {
      if (!code.includes(CLASS) || /\balarm\(/.test(code))
        throw new Error("Void's rooms changed. See whether they have alarms now (alarm.ts).");
      const alarm = `alarm() {
  return withRuntimeEnv(this.env, () => definition.onAlarm?.(this.state));
}`;
      return { code: code.replace(CLASS, `${CLASS}\n${alarm}`), map: null };
    },
  },
});
