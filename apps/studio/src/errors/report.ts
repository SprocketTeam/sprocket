export const REPORT_REPO = "SprocketTeam/sprocket";

export const MAX_REPORT_URL = 7000;

declare const __APP_VERSION__: string | undefined;
declare const __APP_COMMIT__: string | undefined;

export function appVersion() {
  const version = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
  const commit = typeof __APP_COMMIT__ === "string" && __APP_COMMIT__ ? __APP_COMMIT__ : undefined;
  return commit ? `${version} (${commit})` : version;
}

export interface ReportInput {
  error: unknown;
  componentStack?: string;
  where?: string;
  route: string;
  userAgent: string;
  time: Date;
  version: string;
  redact?: readonly string[];
}

export interface Report {
  title: string;
  body: string;
  url: string;
  full: string;
}

export interface ErrorParts {
  name: string;
  message: string;
  stack: string;
}

export function errorParts(error: unknown): ErrorParts {
  if (error instanceof Error) {
    const stack = error.stack ?? "";
    // V8 starts the stack with "Name: message"; the message is shown on its own.
    const frames = stack.startsWith(`${error.name}: `)
      ? stack.split("\n").slice(error.message.split("\n").length).join("\n")
      : stack;
    return { name: error.name, message: error.message || "(no message)", stack: frames };
  }
  if (typeof error === "string") return { name: "Error", message: error, stack: "" };
  try {
    return { name: "Error", message: JSON.stringify(error) ?? String(error), stack: "" };
  } catch {
    return { name: "Error", message: String(error), stack: "" };
  }
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redact(text: string, names: readonly string[] = []) {
  const words = [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 2))].sort(
    (a, b) => b.length - a.length,
  );
  let out = text;
  for (const word of words)
    out = out.replace(new RegExp(`(?<![\\w$])${escapeRegExp(word)}(?![\\w$])`, "g"), "<name>");
  return out;
}

const isFrame = (line: string) => /^at\s/.test(line) || /@.*:\d+(:\d+)?\)?$/.test(line);

export function cleanStack(stack: string) {
  return stack
    .split("\n")
    .map((line) => line.trim())
    .filter(isFrame)
    .map((line) =>
      line
        .replace(/(?:https?|blob|chrome-extension|moz-extension):\/\/[^/\s)]*/g, "")
        .replace(/\?[^:\s)]*(?=:\d)/g, ""),
    )
    .filter(Boolean);
}

const fence = (text: string) => `\`\`\`\n${text.replaceAll("```", "ˋˋˋ")}\n\`\`\``;

function body(input: ReportInput, parts: ErrorParts, stack: string[], components: string[]) {
  const sections = [
    "### What were you doing?\n\n<!-- A sentence or two helps. Please don't paste your project. -->",
    `### Error\n\n${fence(`${parts.name}: ${parts.message}`)}`,
  ];
  if (stack.length) sections.push(`### Stack\n\n${fence(stack.join("\n"))}`);
  if (components.length) sections.push(`### Component stack\n\n${fence(components.join("\n"))}`);
  sections.push(
    [
      "### Environment",
      "",
      `- Version: ${input.version}`,
      `- Route: ${input.route}`,
      ...(input.where ? [`- Where: ${input.where}`] : []),
      `- Browser: ${input.userAgent}`,
      `- Time: ${input.time.toISOString()}`,
    ].join("\n"),
  );
  return sections.join("\n\n");
}

export function issueUrl(title: string, text: string, repo = REPORT_REPO) {
  const params = new URLSearchParams({ title, body: text, labels: "bug" });
  return `https://github.com/${repo}/issues/new?${params}`;
}

export function buildReport(input: ReportInput, maxLength = MAX_REPORT_URL): Report {
  const raw = errorParts(input.error);
  const parts: ErrorParts = {
    name: redact(raw.name, input.redact),
    message: redact(raw.message, input.redact),
    stack: raw.stack,
  };
  // Only the path: a query or hash could carry anything.
  const route = input.route.replace(/[?#].*$/, "") || "/";
  const safe = { ...input, route, where: input.where && redact(input.where, input.redact) };
  const firstLine = parts.message.split("\n")[0]!;
  const title = `Crash: ${firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine}`;
  let stack = cleanStack(parts.stack);
  let components = cleanStack(input.componentStack ?? "");

  const make = () => {
    const text = body(safe, parts, stack, components);
    return { title, body: text, url: issueUrl(title, text) };
  };
  // The preview and Copy keep everything; only the URL is trimmed.
  const full = make().body;
  parts.message = parts.message.slice(0, 600);
  stack = stack.slice(0, 40);
  components = components.slice(0, 30);
  let report = make();
  while (report.url.length > maxLength && (components.length || stack.length)) {
    if (components.length) components = components.slice(0, -1);
    else stack = stack.slice(0, -1);
    report = make();
  }
  if (report.url.length > maxLength) {
    parts.message = `${parts.message.slice(0, 200)}…`;
    report = make();
  }
  return { ...report, full };
}
