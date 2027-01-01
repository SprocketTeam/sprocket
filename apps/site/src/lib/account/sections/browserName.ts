const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/Windows/, "Windows"],
  [/Mac OS X/, "macOS"],
  [/Android/, "Android"],
  [/iPhone|iPad/, "iOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

const first = (names: [RegExp, string][], agent: string) =>
  names.find(([pattern]) => pattern.test(agent))?.[1];

export function browserName(agent: string | null): string {
  if (!agent) return "Unknown device";
  if (/Tauri|Sprocket/i.test(agent)) return "Sprocket app";
  const browser = first(BROWSERS, agent) ?? "Browser";
  const system = first(SYSTEMS, agent);
  return system ? `${browser} on ${system}` : browser;
}
