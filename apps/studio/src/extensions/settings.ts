import { plural, type Permission } from "@sprocket/lang";
import { registerSettingsSection } from "../settings/sections.ts";
import {
  catalogEntries,
  grantsOf,
  isDisabled,
  isListed,
  setDisabled,
  setGrants,
} from "./installed.ts";
import { reviewQueue, type ReviewRequest } from "./requests.ts";

interface ExtensionSetting {
  id: string;
  enabled: boolean;
  granted: Permission[];
}

const ID = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// Only ids, on/off, and permission names: never code, so importing can't bring in an extension.
function check(raw: unknown): ExtensionSetting[] | null {
  if (!Array.isArray(raw) || raw.length > 200) return null;
  const out: ExtensionSetting[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || !item) continue;
    const { id, enabled, granted } = item as Record<string, unknown>;
    if (typeof id !== "string" || !ID.test(id) || typeof enabled !== "boolean") continue;
    if (!Array.isArray(granted)) continue;
    out.push({
      id,
      enabled,
      // Core permissions or contribution points; the extension's manifest decides which apply.
      granted: granted.filter(
        (p): p is Permission => typeof p === "string" && /^[a-z][A-Za-z0-9]{1,30}$/.test(p),
      ),
    });
  }
  return out;
}

registerSettingsSection<ExtensionSetting[]>({
  id: "extensions",
  label: "Extensions",
  description: "Which extensions are on and what they're allowed. Never their code.",
  read: () => {
    const list = catalogEntries()
      .filter(isListed)
      .map(({ extension }) => ({
        id: extension.id,
        enabled: !isDisabled(extension.id),
        granted: grantsOf(extension.id),
      }));
    return list.length ? list : null;
  },
  check,
  describe: (value) => plural(value.length, "extension"),
  apply: (value) => {
    const installed = new Map(catalogEntries().map((e) => [e.extension.id, e]));
    const reviews: ReviewRequest[] = [];
    let missing = 0;
    for (const setting of value) {
      const entry = installed.get(setting.id);
      if (!entry) {
        missing++;
        continue;
      }
      if (!isListed(entry)) continue;
      if (!setting.enabled) {
        setDisabled(setting.id, true);
        continue;
      }
      const { extension } = entry;
      const wanted = extension.granularPermissions ? setting.granted : extension.permissions;
      // Taking permissions away is safe to apply; anything more goes through the review dialog.
      const current = grantsOf(setting.id);
      const fewer = current.filter((p) => wanted.includes(p));
      if (fewer.length < current.length) setGrants(setting.id, fewer);
      if (isDisabled(setting.id) || wanted.some((p) => !current.includes(p)))
        reviews.push({ id: setting.id, proposed: wanted, enable: true });
    }
    if (reviews.length) reviewQueue.set([...reviewQueue.get(), ...reviews]);
    return {
      summary:
        [
          reviews.length > 0 && `${plural(reviews.length, "extension")} to review`,
          missing > 0 && `${plural(missing, "extension")} not installed here`,
        ]
          .filter(Boolean)
          .join(", ") || "Extensions up to date",
    };
  },
});
