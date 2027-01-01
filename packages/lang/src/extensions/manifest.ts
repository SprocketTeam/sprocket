import {
  BLOCK_COLOR_TOKENS,
  blockIconProblem,
  COMMAND_MENUS,
  CONTRIBUTION_KINDS,
  CONTRIBUTION_PERMISSION,
  EXTENSION_PLATFORMS,
  isCorePermission,
  STUDIO_COMMANDS_FOR_EXTENSIONS,
  UI_COLOR_TOKENS,
  type AppTest,
  type BlockDefinition,
  type BlockKind,
  type CommandContribution,
  type ContributionPoint,
  type Contributions,
  type DialogOptions,
  type ExtensionDependency,
  type ExtensionManifest,
  type Keybinding,
  type KeybindingPlatform,
  type LogLevel,
  type NotificationKind,
  type PanelContribution,
  type PanelIcon,
  type PanelNode,
  type PanelTone,
  type GraphLink,
  type GraphNode,
  type LogItem,
  type PanelView,
  type Permission,
  type PermissionInfo,
  type QuickPickOptions,
  type GridCell,
  type ResultItem,
  type StepItem,
  type StatusBarIcon,
  type StatusBarItem,
  type StatusBarUpdate,
  type TestStep,
  type DevtoolsContribution,
  type ExpectValue,
  type TestValue,
  type ThemeContribution,
  type VariableKindContribution,
  type WorkspaceOptions,
  type WorkspaceViews,
  SIDE_VIEWS,
  type SideView,
} from "../extensions.ts";
import { checkValue, isObject, schemaProblem, type Json, type Schema } from "./schema.ts";
import { STORAGE_ID } from "../builtins.ts";
import { checkWorkspace, parseProjectWorkspace } from "./workspaces.ts";

// Everything here reads input from code the studio doesn't trust: nothing is assumed
// about its shape, and only known fields are copied out.

const text = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max;
const optionalText = (v: unknown, max: number): v is string | undefined =>
  v === undefined || text(v, max);
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  list.some((x) => x === v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
// Input a validator has already checked, copied so the extension can't change it afterwards.
const cloneChecked = <T>(value: unknown): T => structuredClone(value) as T;

const ID = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const LOCAL_ID = /^[A-Za-z][\w.-]{0,40}$/;
const OPCODE = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const VERSION_RANGE = /^(?:\^|~|>=)?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
export const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const BLOCK_COLOR = /^#[0-9a-f]{6}$/i;

const ICONS: StatusBarIcon[] = [
  "info",
  "success",
  "warning",
  "error",
  "time",
  "code",
  "keyboard",
  "network",
  "save",
  "flask",
  "book",
  "map",
];
const PANEL_ICONS: PanelIcon[] = [
  ...ICONS,
  "back",
  "forward",
  "expand",
  "check",
  "user",
  "star",
  "server",
];
const PANEL_TONES: PanelTone[] = ["success", "info", "warning"];
const KINDS: BlockKind[] = ["hat", "statement", "reporter", "c-block"];
// Within the extension's own part of the server: no `..`, no query.
const ACCOUNT_PATH = /^(?:\/[\w-][\w.-]{0,99}){0,8}$/;
const POINT_ID = /^[a-z][A-Za-z0-9]{1,30}$/;
const WHEN = /^!?[A-Za-z][\w.-]{0,40}(?: *&& *!?[A-Za-z][\w.-]{0,40}){0,7}$/;

export const LIMITS = {
  blocks: 50,
  commands: 20,
  statusBar: 5,
  panels: 5,
  themes: 10,
  devtools: 10,
  variables: 3,
  workspaces: 5,
  contributionPoints: 5,
  dependencies: 20,
  /** Items an extension adds to one point. */
  pointItems: 100,
  /** Everything an extension adds to points, as JSON text. */
  pointSize: 4_000_000,
  /** A point's schema, as JSON text. */
  schema: 50_000,
  testSteps: 50,
  tests: 50,
  panelNodes: 200,
  readme: 50_000,
  changelog: 50_000,
  /** A project an extension opens, as JSON text. */
  project: 2_000_000,
};

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export interface ManifestOptions {
  /** C-blocks need to run their body in the studio, so only in-studio extensions may have them. */
  cBlocks?: boolean;
  /** Points other extensions define now. Items for these are checked against their schema. */
  points?: readonly ContributionPoint[];
}

const HOST_PATTERN =
  /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:(\d{1,5}|\*))?$/i;

/** Plain words for `network` when the manifest lists its hosts. */
export function scopedNetworkInfo(hosts: readonly string[]): PermissionInfo {
  const shown = hosts.map((h) => h.replace(/:\*$/, " (any port)"));
  return {
    title: "Network",
    action: hosts.length === 1 ? `Access ${shown[0]}` : "Access only these sites",
    detail: `It can download from and send to ${shown.join(", ")}, and nowhere else. Anything your app gives its blocks could be sent there.`,
    risk: "medium",
  };
}

/** Whether `network` may reach this URL, given the manifest's `hosts`. */
export function hostAllowed(url: URL, hosts: readonly string[] | undefined): boolean {
  if (!hosts) return true;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return hosts.some((pattern) => {
    const [name = "", port] = pattern.toLowerCase().split(":");
    const portOk = port === "*" || (port === undefined ? url.port === "" : url.port === port);
    const nameOk = name.startsWith("*.") ? host.endsWith(name.slice(1)) : host === name;
    return portOk && nameOk;
  });
}

export function validateManifest(
  input: unknown,
  options: ManifestOptions = {},
): Checked<ExtensionManifest> {
  if (!isObject(input)) return fail("It didn't send a manifest.");
  const {
    id,
    name,
    version,
    publisher,
    description,
    repository,
    readme,
    changelog,
    color,
    module,
    granularPermissions,
    hosts,
    platforms,
  } = input;
  if (typeof id !== "string" || !ID.test(id) || id.length > 80)
    return fail("Its id needs to look like publisher.name.");
  if (!text(name, 60)) return fail("It needs a name, up to 60 characters.");
  if (typeof version !== "string" || !VERSION.test(version))
    return fail("Its version needs to look like 1.0.0.");
  if (!text(publisher, 60)) return fail("It needs a publisher, up to 60 characters.");
  if (typeof description !== "string" || description.length > 300)
    return fail("Its description needs to be text, up to 300 characters.");
  if (repository !== undefined && repository !== "" && !isHttps(repository))
    return fail("Its repository needs to be an https:// link.");
  if (readme !== undefined && (typeof readme !== "string" || readme.length > LIMITS.readme))
    return fail("Its README is too long.");
  if (
    changelog !== undefined &&
    (typeof changelog !== "string" || changelog.length > LIMITS.changelog)
  )
    return fail("Its changelog is too long.");
  if (color !== undefined && (typeof color !== "string" || !BLOCK_COLOR.test(color)))
    return fail("Its color needs to look like #4C97FF.");
  if (module !== undefined && !text(module, 120)) return fail("Its module needs to be a name.");
  if (granularPermissions !== undefined && typeof granularPermissions !== "boolean")
    return fail("Its granularPermissions needs to be true or false.");

  const permissions = input.permissions ?? [];
  if (!Array.isArray(permissions)) return fail("Its permissions need to be a list.");
  const asked: Permission[] = [];
  for (const p of permissions) {
    if (typeof p !== "string" || !(isCorePermission(p) || POINT_ID.test(p)))
      return fail(`It asks for \`${String(p)}\`, which isn't a permission.`);
    asked.push(p);
  }
  const declared = [...new Set(asked)];
  const hostList: string[] = [];
  if (hosts !== undefined) {
    if (!Array.isArray(hosts) || hosts.length === 0 || hosts.length > 20)
      return fail("Its hosts need to be a list of 1 to 20 sites.");
    for (const h of hosts) {
      if (typeof h !== "string" || h.length > 255 || !HOST_PATTERN.test(h))
        return fail(
          `Its hosts list \`${String(h)}\`, which isn't a site like example.com or localhost:3000.`,
        );
      hostList.push(h);
    }
    if (!declared.includes("network"))
      return fail("It lists hosts without asking for the `network` permission.");
  }

  if (
    platforms !== undefined &&
    (!Array.isArray(platforms) ||
      platforms.length === 0 ||
      !platforms.every((p) => isOneOf(EXTENSION_PLATFORMS, p)))
  )
    return fail("Its platforms need to be a list of `web`, `desktop` or both.");

  const dependencies = checkDependencies(input.dependencies, id);
  if (!dependencies.ok) return dependencies;

  const raw = input.contributes ?? {};
  if (!isObject(raw)) return fail("Its contributions need to be an object.");
  for (const key of Object.keys(raw))
    if (!isOneOf(CONTRIBUTION_KINDS, key) && !POINT_ID.test(key))
      return fail(`It contributes \`${key}\`, which extensions can't add.`);
  for (const kind of CONTRIBUTION_KINDS) {
    const list = raw[kind];
    if (list === undefined) continue;
    if (!Array.isArray(list)) return fail(`Its ${kind} need to be a list.`);
    if (list.length > LIMITS[kind]) return fail(`It adds more than ${LIMITS[kind]} ${kind}.`);
    if (list.length && !declared.includes(CONTRIBUTION_PERMISSION[kind]))
      return fail(
        `It adds ${kind} without asking for the \`${CONTRIBUTION_PERMISSION[kind]}\` permission.`,
      );
  }

  const contributes: Contributions = {};
  const blocks = checkList(raw.blocks, (b) => checkBlock(b, options));
  if (!blocks.ok) return blocks;
  if (blocks.value.length) {
    if (!module) return fail("It adds blocks, so it needs a module for the code to import.");
    contributes.blocks = blocks.value;
  }
  const commands = checkList(raw.commands, checkCommand);
  if (!commands.ok) return commands;
  if (commands.value.length) contributes.commands = commands.value;
  const own = new Set(commands.value.map((c) => c.id));
  const statusBar = checkList(raw.statusBar, (item) => checkStatusItem(item, own));
  if (!statusBar.ok) return statusBar;
  if (statusBar.value.length) contributes.statusBar = statusBar.value;
  const panels = checkList(raw.panels, checkPanel);
  if (!panels.ok) return panels;
  if (panels.value.length) contributes.panels = panels.value;
  const themes = checkList(raw.themes, checkTheme);
  if (!themes.ok) return themes;
  if (themes.value.length) contributes.themes = themes.value;
  const variables = checkList(raw.variables, checkVariableKind);
  if (!variables.ok) return variables;
  if (variables.value.length) contributes.variables = variables.value;
  const devtools = checkList(raw.devtools, checkDevtoolsItem);
  if (!devtools.ok) return devtools;
  if (devtools.value.length > LIMITS.devtools)
    return fail(`It adds more than ${LIMITS.devtools} internal tools.`);
  if (devtools.value.length) contributes.devtools = devtools.value;
  const workspaces = checkList(raw.workspaces, checkWorkspace);
  if (!workspaces.ok) return workspaces;
  if (workspaces.value.length) contributes.workspaces = workspaces.value;
  const points = checkPoints(input.contributionPoints);
  if (!points.ok) return points;
  const known = [...(options.points ?? []), ...points.value];
  let pointSize = 0;
  for (const [kind, list] of Object.entries(raw)) {
    if (isOneOf(CONTRIBUTION_KINDS, kind) || list === undefined) continue;
    const items = checkPointItems(kind, list, declared, known);
    if (!items.ok) return items;
    pointSize += items.size;
    if (pointSize > LIMITS.pointSize)
      return fail("What it adds to contribution points is too big.");
    if (items.value.length) contributes[kind] = items.value;
  }

  return {
    ok: true,
    value: {
      id,
      name,
      version,
      publisher,
      description,
      ...(repository ? { repository } : {}),
      ...(readme !== undefined && { readme }),
      ...(changelog !== undefined && { changelog }),
      ...(color !== undefined && { color }),
      ...(module !== undefined && { module }),
      permissions: declared,
      ...(granularPermissions && { granularPermissions }),
      ...(hosts !== undefined && {
        hosts: [...new Set(hostList.map((h) => h.toLowerCase()))],
      }),
      ...(platforms !== undefined && {
        platforms: EXTENSION_PLATFORMS.filter((p) => platforms.includes(p)),
      }),
      ...(dependencies.value.length && { dependencies: dependencies.value }),
      contributes,
      ...(points.value.length && { contributionPoints: points.value }),
    },
  };
}

/** An https:// URL, or a path from the extension's own file. */
function isDependencySource(value: unknown): value is string {
  if (!text(value, 2000) || /[\s\\]/.test(value)) return false;
  const hasHost = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(value);
  return !hasHost || isHttps(value);
}

function checkDependencies(input: unknown, own: string): Checked<ExtensionDependency[]> {
  if (input === undefined) return { ok: true, value: [] };
  if (!Array.isArray(input)) return fail("Its dependencies need to be a list.");
  if (input.length > LIMITS.dependencies)
    return fail(`It has more than ${LIMITS.dependencies} dependencies.`);
  const out: ExtensionDependency[] = [];
  for (const item of input) {
    if (!isObject(item) || typeof item.id !== "string" || !ID.test(item.id) || item.id.length > 80)
      return fail("Each of its dependencies needs an id that looks like publisher.name.");
    const { id, version, source, optional } = item;
    if (id === own) return fail("It lists itself as a dependency.");
    if (out.some((d) => d.id === id)) return fail(`It lists the dependency \`${id}\` twice.`);
    if (typeof version !== "string" || version.length > 80 || !VERSION_RANGE.test(version))
      return fail(
        `The version of its dependency \`${id}\` needs to look like 1.0.0, ^1.0.0, ~1.0.0, or >=1.0.0.`,
      );
    if (source !== undefined && !isDependencySource(source))
      return fail(
        `The source of its dependency \`${id}\` needs to be an https:// link, or a path from this extension.`,
      );
    if (optional !== undefined && typeof optional !== "boolean")
      return fail(`Its dependency \`${id}\` needs optional to be true or false.`);
    out.push({ id, version, ...(source && { source }), ...(optional && { optional }) });
  }
  return { ok: true, value: out };
}

function checkPoints(input: unknown): Checked<ContributionPoint[]> {
  if (input === undefined) return { ok: true, value: [] };
  if (!Array.isArray(input) || input.length > LIMITS.contributionPoints)
    return fail(`Its contributionPoints need to be a list of up to ${LIMITS.contributionPoints}.`);
  const out: ContributionPoint[] = [];
  for (const point of input) {
    if (!isObject(point)) return fail("A contribution point needs to be an object.");
    const { id, title, action, detail, schema, link } = point;
    if (typeof id !== "string" || !POINT_ID.test(id))
      return fail("A contribution point's id needs to be a camelCase name, like `lessons`.");
    if (isCorePermission(id) || isOneOf(CONTRIBUTION_KINDS, id))
      return fail(`\`${id}\` is one of the studio's own, so it can't be a contribution point.`);
    if (out.some((p) => p.id === id)) return fail(`It defines \`${id}\` twice.`);
    if (!text(title, 40)) return fail(`Point \`${id}\` needs a title, up to 40 characters.`);
    if (!text(action, 60)) return fail(`Point \`${id}\` needs an action, up to 60 characters.`);
    if (!text(detail, 300)) return fail(`Point \`${id}\` needs a detail, up to 300 characters.`);
    if (!optionalText(link, 200)) return fail(`Point \`${id}\` has a link that's too long.`);
    const problem = schemaProblem(schema);
    if (problem) return fail(`Point \`${id}\`'s schema ${problem}.`);
    if (JSON.stringify(schema).length > LIMITS.schema)
      return fail(`Point \`${id}\`'s schema is too big.`);
    out.push({
      id,
      title,
      action,
      detail,
      schema: cloneChecked<Schema>(schema),
      ...(link !== undefined && { link }),
    });
  }
  return { ok: true, value: out };
}

const ITEM_SCHEMA: Schema = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "string", minLength: 1, maxLength: 41 } },
};

/** An item's own words for what's wrong with it, with where in it. */
const itemProblem = (id: string, path: string, message: string) =>
  path ? `\`${id}\`: ${path} ${message}.` : `\`${id}\` ${message}.`;

/** Checks one extension's items for a point. Without the point's schema, only their shape. */
export function checkPointItems(
  kind: string,
  list: unknown,
  declared: readonly Permission[],
  points: readonly ContributionPoint[],
): Checked<Record<string, unknown>[]> & { size: number } {
  const failed = (error: string) => ({ ...fail(error), size: 0 });
  if (!Array.isArray(list)) return failed(`Its ${kind} need to be a list.`);
  if (list.length > LIMITS.pointItems)
    return failed(`It adds more than ${LIMITS.pointItems} ${kind}.`);
  if (list.length && !declared.includes(kind))
    return failed(`It adds ${kind} without asking for the \`${kind}\` permission.`);
  let size: number;
  try {
    size = JSON.stringify(list).length;
  } catch {
    return failed(`Its ${kind} can't be saved as JSON.`);
  }
  if (size > LIMITS.pointSize) return failed(`Its ${kind} are too big.`);
  const point = points.find((p) => p.id === kind);
  const ids = new Set<string>();
  const out: Record<string, unknown>[] = [];
  for (const [i, item] of list.entries()) {
    const shape = checkValue(item, ITEM_SCHEMA);
    const id = isObject(item) && typeof item.id === "string" ? item.id : undefined;
    if (!isObject(item) || !shape.ok || !id || !LOCAL_ID.test(id))
      return failed(`Its ${kind} need an id each (item ${i + 1} doesn't have one).`);
    if (ids.has(id)) return failed(`It uses \`${id}\` twice.`);
    ids.add(id);
    if (!point) {
      out.push(structuredClone(item));
      continue;
    }
    const checked = checkValue(item, point.schema);
    if (!checked.ok)
      return failed(`${point.title}: ${itemProblem(id, checked.path, checked.message)}`);
    out.push({ ...checkedItem(checked.value), id });
  }
  return { ok: true, value: out, size };
}

/** One extension's items for a point, checked again against its schema now; bad ones are left out. */
export function itemsForPoint(
  point: ContributionPoint,
  list: readonly unknown[],
): { items: (Record<string, unknown> & { id: string })[]; problems: string[] } {
  const items: (Record<string, unknown> & { id: string })[] = [];
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const item of list) {
    const id = isObject(item) && typeof item.id === "string" ? item.id : undefined;
    if (!id || !LOCAL_ID.test(id) || ids.has(id)) {
      problems.push("An item without its own id was left out.");
      continue;
    }
    ids.add(id);
    const checked = checkValue(item, point.schema);
    if (checked.ok) items.push({ ...checkedItem(checked.value), id });
    else problems.push(itemProblem(id, checked.path, checked.message));
  }
  return { items, problems };
}

// A schema-checked item is an object when its schema says so; otherwise nothing is copied.
const checkedItem = (value: unknown): Json => (isObject(value) ? value : {});

function isHttps(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

const idOf = (v: object): string | undefined =>
  "id" in v && typeof v.id === "string"
    ? v.id
    : "opcode" in v && typeof v.opcode === "string"
      ? v.opcode
      : undefined;

function checkList<T extends object>(
  list: unknown,
  check: (item: unknown) => Checked<T>,
): Checked<T[]> {
  if (list === undefined) return { ok: true, value: [] };
  if (!Array.isArray(list)) return fail("It needs to be a list.");
  const out: T[] = [];
  const ids = new Set<string>();
  for (const item of list) {
    const checked = check(item);
    if (!checked.ok) return checked;
    const id = idOf(checked.value);
    if (id !== undefined) {
      if (ids.has(id)) return fail(`It uses \`${id}\` twice.`);
      ids.add(id);
    }
    out.push(checked.value);
  }
  return { ok: true, value: out };
}

function checkBlock(input: unknown, options: ManifestOptions): Checked<BlockDefinition> {
  if (!isObject(input)) return fail("A block needs to be an object.");
  const { opcode, kind, text: words, doc, icon, print, group, catch: caught } = input;
  if (typeof opcode !== "string" || !OPCODE.test(opcode))
    return fail("A block's opcode needs to be a name.");
  if (!isOneOf(KINDS, kind)) return fail(`\`${opcode}\` needs a kind.`);
  const iconProblem = blockIconProblem(opcode, icon);
  if (iconProblem) return fail(iconProblem);
  if (kind === "c-block" && !options.cBlocks)
    return fail("C-blocks are only available to built-in extensions for now.");
  if (!text(words, 120)) return fail(`\`${opcode}\` needs its words.`);
  if (typeof doc !== "string" || doc.length > 500)
    return fail(`\`${opcode}\` needs a doc, up to 500 characters.`);
  if (group !== undefined && !text(group, 40))
    return fail(`\`${opcode}\` has a group longer than 40 characters.`);
  if (!isObject(print)) return fail(`\`${opcode}\` needs its code.`);
  if (caught !== undefined && (kind !== "c-block" || !text(caught, 60)))
    return fail(`Only a C-block can have a catch section, with words up to 60 characters.`);
  for (const key of ["setup", "code", "open", "close", "middle"])
    if (!optionalText(print[key], 400)) return fail(`\`${opcode}\` has code that isn't text.`);
  if (
    print.imports !== undefined &&
    !(Array.isArray(print.imports) && print.imports.every((n) => text(n, 60)))
  )
    return fail(`\`${opcode}\` imports need to be names.`);
  for (const [name, arg] of Object.entries(isObject(input.args) ? input.args : {})) {
    const choices = isObject(arg) ? arg.options : undefined;
    if (choices === undefined) continue;
    if (
      !Array.isArray(choices) ||
      !choices.every((o) => isObject(o) && text(o.label, 80) && typeof o.value === "string")
    )
      return fail(`\`${opcode}\` has options for ${name} that aren't a list of labels and values.`);
  }
  // The rest (fields, args, types) is checked by the type checker when the block is used.
  return { ok: true, value: cloneChecked<BlockDefinition>(input) };
}

const isWhen = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 200 && WHEN.test(v);

/** A shortcut like `Mod+Shift+K`: modifiers, then one key. */
const KEYBINDING =
  /^(?:(?:Mod|Control|Ctrl|Alt|Shift|Meta)\+){0,3}(?:[A-Za-z0-9]|F[1-9]|F1[0-2]|Enter|Space|Escape|Tab|Backspace|Delete|Arrow(?:Up|Down|Left|Right)|[,./;'[\]\\`=-])$/;
const KEYBINDING_PLATFORMS: readonly KeybindingPlatform[] = ["mac", "win", "linux"];

export function isKeybinding(value: unknown): value is Keybinding {
  const one = (v: unknown) => typeof v === "string" && KEYBINDING.test(v);
  if (typeof value === "string") return one(value);
  if (!isObject(value) || !one(value.default)) return false;
  return Object.entries(value).every(
    ([key, v]) => key === "default" || (isOneOf(KEYBINDING_PLATFORMS, key) && one(v)),
  );
}

/** The platform a keybinding resolves for, from the browser's user agent. */
export function keybindingPlatform(): KeybindingPlatform {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Mac|iPhone|iPad/i.test(agent)) return "mac";
  return /Windows/i.test(agent) ? "win" : "linux";
}

/** The one shortcut a keybinding means on a platform. */
export function resolveKeybinding<K extends string>(
  binding: K | ({ default: K } & Partial<Record<KeybindingPlatform, K>>),
  platform: KeybindingPlatform = keybindingPlatform(),
): K {
  return typeof binding === "string" ? binding : (binding[platform] ?? binding.default);
}

function checkDevtoolsItem(input: unknown): Checked<DevtoolsContribution> {
  if (!isObject(input)) return fail("A devtools button needs to be an object.");
  const { id, title, detail, when, disabledWhy } = input;
  if (typeof id !== "string" || !LOCAL_ID.test(id)) return fail("A devtools button needs an id.");
  if (!text(title, 60))
    return fail(`Devtools button \`${id}\` needs a title, up to 60 characters.`);
  if (detail !== undefined && !text(detail, 200))
    return fail(`Devtools button \`${id}\` has a detail longer than 200 characters.`);
  if (when !== undefined && !isWhen(when))
    return fail(`Devtools button \`${id}\` has a when clause it can't read.`);
  if (disabledWhy !== undefined && !text(disabledWhy, 120))
    return fail(`Devtools button \`${id}\` has a disabledWhy longer than 120 characters.`);
  return {
    ok: true,
    value: {
      id,
      title,
      ...(detail !== undefined && { detail }),
      ...(when !== undefined && { when }),
      ...(disabledWhy !== undefined && { disabledWhy }),
    },
  };
}

function checkCommand(input: unknown): Checked<CommandContribution> {
  if (!isObject(input)) return fail("A command needs to be an object.");
  const { id, title, icon, menu, when, disabledWhy, keybinding } = input;
  if (typeof id !== "string" || !LOCAL_ID.test(id)) return fail("A command needs an id.");
  if (!text(title, 60)) return fail(`Command \`${id}\` needs a title, up to 60 characters.`);
  if (icon !== undefined && !isOneOf(ICONS, icon))
    return fail(`Command \`${id}\` has an unknown icon.`);
  if (menu !== undefined && !isOneOf(COMMAND_MENUS, menu))
    return fail(`Command \`${id}\` names a menu that isn't one of ${COMMAND_MENUS.join(", ")}.`);
  if (when !== undefined && !isWhen(when))
    return fail(`Command \`${id}\` has a when clause it can't read.`);
  if (disabledWhy !== undefined && !text(disabledWhy, 120))
    return fail(`Command \`${id}\` has a disabledWhy longer than 120 characters.`);
  if (keybinding !== undefined && !isKeybinding(keybinding))
    return fail(
      `Command \`${id}\` has a keybinding it can't read, like "Mod+Shift+K" or { default: "Ctrl+K", mac: "Mod+K" }.`,
    );
  return {
    ok: true,
    value: {
      id,
      title,
      ...(icon !== undefined && { icon }),
      ...(menu !== undefined && { menu }),
      ...(when !== undefined && { when }),
      ...(disabledWhy !== undefined && { disabledWhy }),
      ...(keybinding !== undefined && {
        keybinding: typeof keybinding === "string" ? keybinding : { ...keybinding },
      }),
    },
  };
}

function checkStatusItem(input: unknown, own: Set<string>): Checked<StatusBarItem> {
  if (!isObject(input)) return fail("A status bar item needs to be an object.");
  const { id, text: label, icon, tooltip, alignment, priority, command } = input;
  if (typeof id !== "string" || !LOCAL_ID.test(id)) return fail("A status bar item needs an id.");
  if (!text(label, 80)) return fail(`Status bar item \`${id}\` needs text, up to 80 characters.`);
  if (icon !== undefined && !isOneOf(ICONS, icon))
    return fail(`Status bar item \`${id}\` has an unknown icon.`);
  if (!optionalText(tooltip, 200))
    return fail(`Status bar item \`${id}\` has a tooltip that's too long.`);
  if (alignment !== undefined && alignment !== "left" && alignment !== "right")
    return fail(`Status bar item \`${id}\` needs to sit left or right.`);
  if (priority !== undefined && !(typeof priority === "number" && Number.isFinite(priority)))
    return fail(`Status bar item \`${id}\` has a priority that isn't a number.`);
  if (
    command !== undefined &&
    !(
      typeof command === "string" &&
      (own.has(command) || STUDIO_COMMANDS_FOR_EXTENSIONS.includes(command))
    )
  )
    return fail(`Status bar item \`${id}\` runs a command that isn't one of its own.`);
  return {
    ok: true,
    value: {
      id,
      text: label,
      ...(icon !== undefined && { icon }),
      ...(tooltip !== undefined && { tooltip }),
      ...(alignment !== undefined && { alignment }),
      ...(priority !== undefined && { priority }),
      ...(command !== undefined && { command }),
    },
  };
}

function checkPanel(input: unknown): Checked<PanelContribution> {
  if (!isObject(input)) return fail("A panel needs to be an object.");
  const { id, title, icon, location, when } = input;
  if (typeof id !== "string" || !LOCAL_ID.test(id)) return fail("A panel needs an id.");
  if (!text(title, 40)) return fail(`Panel \`${id}\` needs a title, up to 40 characters.`);
  if (icon !== undefined && !isOneOf(ICONS, icon))
    return fail(`Panel \`${id}\` has an unknown icon.`);
  if (
    location !== undefined &&
    location !== "editor" &&
    location !== "side" &&
    location !== "bottom" &&
    location !== "activity" &&
    location !== "devtools"
  )
    return fail(
      `Panel \`${id}\` needs to open in the editor, the side, the bottom, the activity bar, or Devtools.`,
    );
  if (when !== undefined && !isWhen(when))
    return fail(`Panel \`${id}\` has a when clause it can't read.`);
  return {
    ok: true,
    value: {
      id,
      title,
      ...(icon !== undefined && { icon }),
      ...(location !== undefined && { location }),
      ...(when !== undefined && { when }),
    },
  };
}

function checkVariableKind(input: unknown): Checked<VariableKindContribution> {
  if (!isObject(input)) return fail("A kind of variable needs to be an object.");
  const { id, title, description } = input;
  if (typeof id !== "string" || !STORAGE_ID.test(id) || id === "saved")
    return fail("A kind of variable needs an id of lowercase letters and digits, like `cloud`.");
  if (!text(title, 40)) return fail(`Kind \`${id}\` needs a title, up to 40 characters.`);
  if (!text(description, 200))
    return fail(`Kind \`${id}\` needs a description, up to 200 characters.`);
  return { ok: true, value: { id, title, description } };
}

function checkTheme(input: unknown): Checked<ThemeContribution> {
  if (!isObject(input)) return fail("A theme needs to be an object.");
  const { id, label, base, blocks, ui } = input;
  if (typeof id !== "string" || !LOCAL_ID.test(id)) return fail("A theme needs an id.");
  if (!text(label, 40)) return fail(`Theme \`${id}\` needs a label, up to 40 characters.`);
  if (base !== "light" && base !== "dark")
    return fail(`Theme \`${id}\` needs a light or dark base.`);
  const tokens = <T extends string>(
    map: unknown,
    allowed: readonly T[],
    color: RegExp,
    what: string,
  ) => {
    if (map === undefined) return { ok: true as const, value: undefined };
    if (!isObject(map)) return fail(`Theme \`${id}\`'s ${what} need to be an object.`);
    const out: Partial<Record<T, string>> = {};
    for (const [token, value] of Object.entries(map)) {
      const known = allowed.find((t) => t === token);
      if (!known) return fail(`Theme \`${id}\` sets \`${token}\`, which isn't a theme color.`);
      if (typeof value !== "string" || !color.test(value))
        return fail(`Theme \`${id}\` sets \`${token}\` to something that isn't a hex color.`);
      out[known] = value;
    }
    return { ok: true as const, value: out };
  };
  const blockColors = tokens(blocks, BLOCK_COLOR_TOKENS, BLOCK_COLOR, "block colors");
  if (!blockColors.ok) return blockColors;
  const uiColors = tokens(ui, UI_COLOR_TOKENS, HEX_COLOR, "colors");
  if (!uiColors.ok) return uiColors;
  return {
    ok: true,
    value: {
      id,
      label,
      base,
      ...(blockColors.value && { blocks: blockColors.value }),
      ...(uiColors.value && { ui: uiColors.value }),
    },
  };
}

const isTestValue = (v: unknown): v is TestValue =>
  typeof v === "string" ? v.length <= 2000 : typeof v === "number" || typeof v === "boolean";

const isExpectValue = (v: unknown): v is ExpectValue =>
  isTestValue(v) ||
  (Array.isArray(v) &&
    v.length <= 200 &&
    v.every((item) => typeof item === "string" && item.length <= 2000));

/** One test step, as data from an extension. Undefined when it isn't one the studio runs. */
export function parseTestStep(input: unknown): TestStep | undefined {
  if (!isObject(input)) return undefined;
  const node = text(input.node, 80) ? input.node : undefined;
  const typed =
    typeof input.text === "string" && input.text.length <= 2000 ? input.text : undefined;
  const message = optionalText(input.message, 500)
    ? { ...(input.message !== undefined && { message: input.message }) }
    : undefined;
  switch (input.do) {
    case "wait": {
      const { seconds } = input;
      return typeof seconds === "number" && seconds >= 0 && seconds <= 60
        ? { do: "wait", seconds }
        : undefined;
    }
    case "press":
    case "leave":
    case "submitForm":
      return node ? { do: input.do, node } : undefined;
    case "pressItem": {
      const { index } = input;
      return node && isInt(index, 0, 9_999) ? { do: "pressItem", node, index } : undefined;
    }
    case "type":
    case "submit":
      return node && typed !== undefined ? { do: input.do, node, text: typed } : undefined;
    case "key":
      return text(input.key, 40) ? { do: "key", key: input.key } : undefined;
    case "restart":
      return { do: "restart" };
    case "expect": {
      const { toBe, notToBe, atLeast, atMost } = input;
      if (!node || !text(input.prop, 80) || !message) return undefined;
      const range = atLeast !== undefined || atMost !== undefined;
      if ([toBe !== undefined, notToBe !== undefined, range].filter(Boolean).length !== 1)
        return undefined;
      if (toBe !== undefined && !isExpectValue(toBe)) return undefined;
      if (notToBe !== undefined && !isExpectValue(notToBe)) return undefined;
      const finite = (n: unknown): n is number | undefined =>
        n === undefined || (typeof n === "number" && Number.isFinite(n));
      if (!finite(atLeast) || !finite(atMost)) return undefined;
      return {
        do: "expect",
        node,
        prop: input.prop,
        ...(toBe !== undefined && { toBe }),
        ...(notToBe !== undefined && { notToBe }),
        ...(atLeast !== undefined && { atLeast }),
        ...(atMost !== undefined && { atMost }),
        ...message,
      };
    }
    case "expectOutput":
      return text(input.toInclude, 500) && message
        ? { do: "expectOutput", toInclude: input.toInclude, ...message }
        : undefined;
    case "expectScene":
      return text(input.name, 80) && message
        ? { do: "expectScene", name: input.name, ...message }
        : undefined;
    case "expectClones": {
      const { toBe, atLeast, atMost } = input;
      const count = (n: unknown): n is number | undefined => n === undefined || isInt(n, 0, 10_000);
      if (!node || !message || !count(toBe) || !count(atLeast) || !count(atMost)) return undefined;
      const range = atLeast !== undefined || atMost !== undefined;
      if ((toBe !== undefined) === range) return undefined;
      return {
        do: "expectClones",
        node,
        ...(toBe !== undefined && { toBe }),
        ...(atLeast !== undefined && { atLeast }),
        ...(atMost !== undefined && { atMost }),
        ...message,
      };
    }
    case "expectCommits": {
      const { atLeast } = input;
      return typeof atLeast === "number" && Number.isInteger(atLeast) && atLeast >= 0 && message
        ? { do: "expectCommits", atLeast, ...message }
        : undefined;
    }
    case "expectBranch":
      if (!text(input.name, 100) || !message) return undefined;
      if (input.current !== undefined && typeof input.current !== "boolean") return undefined;
      return {
        do: "expectBranch",
        name: input.name,
        ...(input.current === true && { current: true }),
        ...message,
      };
    case "expectClean":
      return message ? { do: "expectClean", ...message } : undefined;
    case "expectMerged":
      return text(input.branch, 100) && message
        ? { do: "expectMerged", branch: input.branch, ...message }
        : undefined;
    default:
      return undefined;
  }
}

/** Tests from an extension. Undefined when any step isn't one the studio runs. */
export function parseTests(input: unknown): AppTest[] | undefined {
  if (!Array.isArray(input) || input.length > LIMITS.tests) return undefined;
  const out: AppTest[] = [];
  for (const test of input) {
    if (!isObject(test) || !text(test.name, 120)) return undefined;
    if (!Array.isArray(test.steps) || test.steps.length > LIMITS.testSteps) return undefined;
    const steps: TestStep[] = [];
    for (const raw of test.steps) {
      const step = parseTestStep(raw);
      if (!step) return undefined;
      steps.push(step);
    }
    out.push({ name: test.name, steps });
  }
  return out;
}

const WORKSPACE_ID = /^[A-Za-z0-9][\w.:-]{0,120}$/;
const VIEW_KEYS: Exclude<keyof WorkspaceViews, "sideViews">[] = [
  "explorer",
  "inspector",
  "output",
  "typescript",
  "html",
  "pageEditing",
  "menubar",
];

export function parseWorkspaceOptions(input: unknown): WorkspaceOptions | undefined {
  if (!isObject(input)) return undefined;
  const { id, title, project, views, panels, link, blocks, extensions, workspace } = input;
  if (typeof id !== "string" || !WORKSPACE_ID.test(id) || !text(title, 80)) return undefined;
  const profile =
    typeof workspace === "string"
      ? LOCAL_ID.test(workspace)
        ? workspace
        : undefined
      : parseProjectWorkspace(workspace);
  if (!isObject(project)) return undefined;
  let size: number;
  try {
    size = JSON.stringify(project).length;
  } catch {
    return undefined;
  }
  if (size > LIMITS.project) return undefined;
  if (link !== undefined && !(typeof link === "string" && link.length <= 300)) return undefined;
  const shown: WorkspaceViews = {};
  if (isObject(views)) {
    for (const key of VIEW_KEYS) if (typeof views[key] === "boolean") shown[key] = views[key];
    if (Array.isArray(views.sideViews))
      shown.sideViews = [
        ...new Set(
          views.sideViews.filter((v): v is SideView => SIDE_VIEWS.includes(v as SideView)),
        ),
      ];
  }
  const own = Array.isArray(panels)
    ? panels
        .filter((p): p is string => typeof p === "string" && LOCAL_ID.test(p))
        .slice(0, LIMITS.panels)
    : [];
  return {
    id,
    title,
    project: structuredClone(project),
    views: shown,
    panels: own,
    ...(link !== undefined && { link }),
    ...(Array.isArray(blocks) && {
      blocks: blocks
        .filter((b): b is string => typeof b === "string" && b.length > 0 && b.length <= 120)
        .slice(0, 200),
    }),
    ...(Array.isArray(extensions) && {
      extensions: extensions
        .filter((e): e is string => typeof e === "string" && ID.test(e))
        .slice(0, 50),
    }),
    ...(profile !== undefined && { workspace: profile }),
  };
}

/** An https:// page, or http:// on this computer while developing. */
function httpsHref(value: unknown) {
  if (typeof value !== "string" || value.length > 2000) return undefined;
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (url.protocol === "http:" && local) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Every item mapped, or undefined when any can't be. */
function mapAll<A, B>(items: readonly A[], map: (item: A) => B | undefined): B[] | undefined {
  const out: B[] = [];
  for (const item of items) {
    const mapped = map(item);
    if (mapped === undefined) return undefined;
    out.push(mapped);
  }
  return out;
}

function parseResultItem(input: unknown): ResultItem | undefined {
  if (!isObject(input)) return undefined;
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const title = s(input.title, 200);
  const { status } = input;
  if (!title || (status !== "pending" && status !== "passed" && status !== "failed"))
    return undefined;
  const lines = Array.isArray(input.lines)
    ? input.lines
        .slice(0, 60)
        .map((l) => s(l, 300))
        .filter((l): l is string => l !== undefined)
    : undefined;
  const message = s(input.message, 500);
  const hint = s(input.hint, 1000);
  const expected = s(input.expected, 2000);
  const actual = s(input.actual, 2000);
  return {
    title,
    status,
    ...(message !== undefined && { message }),
    ...(hint && { hint }),
    ...(lines && { lines }),
    ...(expected !== undefined && { expected }),
    ...(actual !== undefined && { actual }),
  };
}

/** A panel's view: its parts, or its parts and a footer. */
export function parsePanelView(input: unknown): PanelView | undefined {
  if (Array.isArray(input)) return parsePanelNodes(input);
  if (!isObject(input)) return undefined;
  const body = parsePanelNodes(input.body);
  const footer = input.footer === undefined ? [] : parsePanelNodes(input.footer);
  return body && footer ? { body, footer } : undefined;
}

export function parsePanelNodes(input: unknown, nested = false): PanelNode[] | undefined {
  if (!Array.isArray(input) || input.length > LIMITS.panelNodes) return undefined;
  const out: PanelNode[] = [];
  for (const node of input) {
    if (!isObject(node)) return undefined;
    const s = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : undefined);
    const icon = (v: unknown) => PANEL_ICONS.find((i) => i === v);
    const tone = (v: unknown) => PANEL_TONES.find((t) => t === v);
    switch (node.type) {
      case "title": {
        const value = s(node.text, 120);
        if (value === undefined) return undefined;
        const eyebrow = s(node.eyebrow, 120);
        const eyebrowHref = httpsHref(node.eyebrowHref);
        const summary = s(node.summary, 300);
        const actions = Array.isArray(node.actions)
          ? node.actions.slice(0, 3).flatMap((a) => {
              if (!isObject(a)) return [];
              const label = s(a.label, 60);
              const action = s(a.action, 60);
              const shown = icon(a.icon);
              return label && action && shown ? [{ icon: shown, label, action }] : [];
            })
          : [];
        out.push({
          type: "title",
          text: value,
          ...(eyebrow !== undefined && { eyebrow }),
          ...(eyebrowHref !== undefined && { eyebrowHref }),
          ...(summary !== undefined && { summary }),
          ...(actions.length && { actions }),
        });
        break;
      }
      case "markdown": {
        const value = s(node.text, 8000);
        if (value === undefined) return undefined;
        out.push({ type: "markdown", text: value });
        break;
      }
      case "steps": {
        if (nested || !Array.isArray(node.items) || node.items.length > 50) return undefined;
        const items: StepItem[] = [];
        for (const item of node.items) {
          const title = isObject(item) ? s(item.title, 120) : undefined;
          if (!isObject(item) || title === undefined) return undefined;
          const body = s(item.body, 8000);
          const parts = item.parts === undefined ? undefined : parsePanelNodes(item.parts, true);
          if (item.parts !== undefined && !parts) return undefined;
          items.push({
            title,
            ...(body !== undefined && { body }),
            ...(item.done === true && { done: true }),
            ...(parts?.length && { parts }),
          });
        }
        out.push({ type: "steps", items });
        break;
      }
      case "video": {
        const url = httpsHref(node.url);
        if (!url) return undefined;
        const title = s(node.title, 120);
        out.push({ type: "video", url, ...(title !== undefined && { title }) });
        break;
      }
      case "choice": {
        const prompt = s(node.prompt, 500);
        const action = s(node.action, 60);
        if (!prompt || !action || !Array.isArray(node.choices) || node.choices.length > 10)
          return undefined;
        const choices = mapAll(node.choices, (c) => s(c, 200));
        if (!choices || choices.length < 2) return undefined;
        const picked =
          typeof node.picked === "number" &&
          Number.isInteger(node.picked) &&
          node.picked < choices.length
            ? node.picked
            : undefined;
        const explain = s(node.explain, 1000);
        out.push({
          type: "choice",
          prompt,
          action,
          choices,
          ...(picked !== undefined && { picked }),
          ...(picked !== undefined &&
            typeof node.correct === "boolean" && { correct: node.correct }),
          ...(explain !== undefined && { explain }),
          ...(node.once === true && { once: true }),
        });
        break;
      }
      case "results": {
        if (!Array.isArray(node.items) || node.items.length > 60) return undefined;
        const items = mapAll(node.items, parseResultItem);
        if (!items) return undefined;
        out.push({ type: "results", items });
        break;
      }
      case "callout": {
        const title = s(node.title, 120);
        const tone = node.tone;
        if (!title || (tone !== "success" && tone !== "info" && tone !== "warning"))
          return undefined;
        const value = s(node.text, 500);
        out.push({ type: "callout", tone, title, ...(value !== undefined && { text: value }) });
        break;
      }
      case "badge": {
        const value = s(node.text, 20);
        if (!value) return undefined;
        out.push({ type: "badge", text: value });
        break;
      }
      case "link": {
        const label = s(node.label, 80);
        const href = httpsHref(node.href);
        if (!label || !href) return undefined;
        out.push({ type: "link", label, href, ...(node.end === true && { end: true }) });
        break;
      }
      case "heading":
      case "text": {
        const value = s(node.text, node.type === "heading" ? 120 : 2000);
        if (value === undefined) return undefined;
        out.push(
          node.type === "heading"
            ? { type: "heading", text: value }
            : { type: "text", text: value, ...(node.muted === true && { muted: true }) },
        );
        break;
      }
      case "list": {
        if (!Array.isArray(node.items) || node.items.length > 100) return undefined;
        const items = mapAll(node.items, (i) => s(i, 300));
        if (!items) return undefined;
        out.push({ type: "list", items });
        break;
      }
      case "table": {
        if (!Array.isArray(node.rows) || node.rows.length > 100) return undefined;
        const rows = mapAll(node.rows, (r): [string, string] | undefined => {
          if (!Array.isArray(r) || r.length !== 2) return undefined;
          const key = s(r[0], 120);
          const value = s(r[1], 300);
          return key !== undefined && value !== undefined ? [key, value] : undefined;
        });
        if (!rows) return undefined;
        out.push({ type: "table", rows });
        break;
      }
      case "grid": {
        if (!Array.isArray(node.columns) || node.columns.length > 40) return undefined;
        if (!Array.isArray(node.rows) || node.rows.length > 500) return undefined;
        const columns = mapAll(node.columns, (c) => s(c, 120));
        if (!columns?.length) return undefined;
        const rows: GridCell[][] = [];
        for (const row of node.rows) {
          if (!Array.isArray(row) || row.length > columns.length) return undefined;
          const cells = mapAll(row, (cell): GridCell | undefined => {
            if (typeof cell === "string") return cell.slice(0, 300);
            if (!isObject(cell)) return undefined;
            const label = s(cell.label, 300);
            const { status } = cell;
            return label !== undefined &&
              (status === "passed" || status === "failed" || status === "pending")
              ? { status, label }
              : undefined;
          });
          if (!cells) return undefined;
          rows.push(cells);
        }
        const csv = s(node.csv, 60)?.trim();
        out.push({ type: "grid", columns, rows, ...(csv && { csv }) });
        break;
      }
      case "progress": {
        if (typeof node.value !== "number" || !Number.isFinite(node.value)) return undefined;
        const label = s(node.label, 120);
        out.push({
          type: "progress",
          value: Math.min(1, Math.max(0, node.value)),
          ...(label !== undefined && { label }),
        });
        break;
      }
      case "graph": {
        const label = s(node.label, 120);
        if (!label || !Array.isArray(node.nodes) || !Array.isArray(node.links)) return undefined;
        if (node.nodes.length > 100 || node.links.length > 200) return undefined;
        const nodes = mapAll(node.nodes, (n): GraphNode | undefined => {
          if (!isObject(n) || !isInt(n.column, 0, 20)) return undefined;
          const id = s(n.id, 200);
          const name = s(n.label, 80);
          if (!id || name === undefined) return undefined;
          const detail = s(n.detail, 80);
          const shown = icon(n.icon);
          const mood = tone(n.tone);
          return {
            id,
            label: name,
            column: n.column,
            ...(detail !== undefined && { detail }),
            ...(shown && { icon: shown }),
            ...(mood && { tone: mood }),
          };
        });
        const links = mapAll(node.links, (l): GraphLink | undefined => {
          if (!isObject(l)) return undefined;
          const from = s(l.from, 200);
          const to = s(l.to, 200);
          if (!from || !to) return undefined;
          const name = s(l.label, 40);
          const mood = tone(l.tone);
          return {
            from,
            to,
            ...(name && { label: name }),
            ...(mood && { tone: mood }),
            ...(l.active === true && { active: true }),
            ...(l.dashed === true && { dashed: true }),
          };
        });
        if (!nodes || !links) return undefined;
        out.push({ type: "graph", label, nodes, links });
        break;
      }
      case "log": {
        if (!Array.isArray(node.items) || node.items.length > 500) return undefined;
        const items = mapAll(node.items, (item): LogItem | undefined => {
          if (!isObject(item)) return undefined;
          const value = s(item.text, 300);
          if (value === undefined) return undefined;
          const label = s(item.label, 40);
          const detail = s(item.detail, 500);
          const mood = tone(item.tone);
          return {
            text: value,
            // A time a Date can't hold would throw while the studio draws it.
            ...(isInt(item.time, 0, 8.64e15) && { time: item.time }),
            ...(label && { label }),
            ...((item.way === "in" || item.way === "out") && { way: item.way }),
            ...(detail && { detail }),
            ...(mood && { tone: mood }),
            ...(isInt(item.count, 1, 1e9) && { count: item.count }),
          };
        });
        if (!items) return undefined;
        out.push({ type: "log", items });
        break;
      }
      case "row": {
        const parts = nested ? undefined : parsePanelNodes(node.parts, true);
        if (!parts) return undefined;
        out.push({ type: "row", parts });
        break;
      }
      case "select": {
        const label = s(node.label, 60);
        const action = s(node.action, 60);
        const value = s(node.value, 60);
        if (!label || !action || value === undefined) return undefined;
        if (!Array.isArray(node.options) || node.options.length > 100) return undefined;
        const options = mapAll(node.options, (o) => {
          if (!isObject(o)) return undefined;
          const id = s(o.value, 60);
          const name = s(o.label, 80);
          return id !== undefined && name ? { value: id, label: name } : undefined;
        });
        if (!options?.length) return undefined;
        out.push({ type: "select", label, action, value, options });
        break;
      }
      case "button": {
        const label = s(node.label, 60);
        const action = s(node.action, 60);
        if (!label || !action) return undefined;
        const variant =
          node.variant === "outline" || node.variant === "success" || node.variant === "default"
            ? node.variant
            : undefined;
        const shown = icon(node.icon);
        const hint = s(node.hint, 120);
        out.push({
          type: "button",
          label,
          action,
          ...(variant && { variant }),
          ...(shown && { icon: shown }),
          ...(hint && { hint }),
          ...(node.end === true && { end: true }),
        });
        break;
      }
      case "path": {
        if (!Array.isArray(node.groups) || node.groups.length > 40) return undefined;
        const groups: Extract<PanelNode, { type: "path" }>["groups"] = [];
        for (const g of node.groups) {
          if (!isObject(g) || !Array.isArray(g.items) || g.items.length > 60) return undefined;
          const title = s(g.title, 120);
          if (!title) return undefined;
          const items: (typeof groups)[number]["items"] = [];
          for (const item of g.items) {
            if (!isObject(item)) return undefined;
            const label = s(item.label, 120);
            const status = item.status;
            if (
              !label ||
              (status !== "done" && status !== "current" && status !== "open" && status !== "soon")
            )
              return undefined;
            const detail = s(item.detail, 60);
            const action = s(item.action, 60);
            items.push({
              label,
              status,
              ...(detail !== undefined && { detail }),
              ...(action !== undefined && { action }),
            });
          }
          groups.push({ title, items });
        }
        out.push({ type: "path", groups });
        break;
      }
      case "separator":
        out.push({ type: "separator" });
        break;
      default:
        return undefined;
    }
  }
  return out;
}

export type SandboxMessage =
  | { type: "result"; call: number; value?: unknown; error?: string }
  | { type: "fire"; listener: number }
  | { type: "status-update"; id: string; update: StatusBarUpdate }
  | { type: "notify"; notification: { title: string; detail?: string; kind: NotificationKind } }
  | { type: "storage-get" | "storage-remove"; call: number; key: string }
  | { type: "storage-set"; call: number; key: string; value: string }
  | {
      type: "fetch";
      call: number;
      url: string;
      method: "GET" | "POST";
      body?: string;
      contentType?: string;
    }
  | { type: "panel-render"; panel: string; view: PanelView }
  | { type: "panel-reveal"; panel: string }
  | { type: "context-set"; key: string; value: TestValue | null }
  | { type: "log"; text: string; level: LogLevel }
  | { type: "dialog"; call: number; dialog: DialogOptions }
  | { type: "quick-pick"; call: number; pick: QuickPickOptions }
  | { type: "workspace-open"; call: number; options: WorkspaceOptions }
  | { type: "workspace-close"; call: number }
  | { type: "workspace-replace"; call: number; project: unknown; label: string }
  | { type: "workspace-read"; call: number }
  | { type: "app-test"; call: number; tests: AppTest[] }
  | { type: "app-test-files"; call: number; tests: AppTest[] }
  | { type: "contributions-get"; call: number; point: string }
  | { type: "link-open"; path: string }
  | { type: "scm-state"; call: number }
  | { type: "scm-run"; call: number; action: ScmAction; arg?: string }
  | { type: "variables-read"; call: number; kind: string }
  | { type: "variables-write"; call: number; kind: string; values: Record<string, string | null> }
  | { type: "account-fetch"; call: number; path: string; method: "GET" | "POST"; body?: string };

export type ScmAction = "commit" | "createBranch" | "checkout" | "merge" | "stash" | "unstash";
const SCM_ACTIONS: ScmAction[] = [
  "commit",
  "createBranch",
  "checkout",
  "merge",
  "stash",
  "unstash",
];

/** The permission each kind of message uses. Messages for anything else are dropped. */
export const MESSAGE_PERMISSION: Record<SandboxMessage["type"], Permission | undefined> = {
  result: undefined,
  fire: undefined,
  "status-update": "statusBar",
  notify: "notifications",
  "storage-get": "storage",
  "storage-set": "storage",
  "storage-remove": "storage",
  fetch: "network",
  "panel-render": "panels",
  "panel-reveal": "panels",
  "context-set": undefined,
  log: undefined,
  dialog: "panels",
  "quick-pick": "commands",
  "workspace-open": "workspaces",
  "workspace-close": "workspaces",
  "workspace-replace": "workspaces",
  "workspace-read": "workspaces",
  "app-test": "testing",
  "app-test-files": "testing",
  "contributions-get": undefined,
  "link-open": "workspaces",
  "scm-state": "sourceControl",
  "scm-run": "sourceControl",
  "variables-read": "variables",
  "variables-write": "variables",
  "account-fetch": "account",
};

export function parseDialog(input: unknown): DialogOptions | undefined {
  if (!isObject(input) || !text(input.title, 120)) return undefined;
  const body = parsePanelNodes(input.body ?? []);
  if (!body || !Array.isArray(input.buttons) || !input.buttons.length || input.buttons.length > 3)
    return undefined;
  const buttons: DialogOptions["buttons"] = [];
  for (const b of input.buttons) {
    if (!isObject(b) || !text(b.label, 40) || !text(b.action, 60)) return undefined;
    buttons.push({
      label: b.label,
      action: b.action,
      ...(b.primary === true && { primary: true }),
    });
  }
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const eyebrow = s(input.eyebrow, 120);
  const summary = s(input.summary, 300);
  const note = s(input.note, 200);
  return {
    title: input.title,
    body,
    buttons,
    ...(eyebrow !== undefined && { eyebrow }),
    ...(summary !== undefined && { summary }),
    ...(note !== undefined && { note }),
    ...(input.size === "large" && { size: "large" as const }),
  };
}

export function parseQuickPick(input: unknown): QuickPickOptions | undefined {
  if (!isObject(input) || !text(input.title, 80)) return undefined;
  if (!Array.isArray(input.items) || input.items.length > 500) return undefined;
  const items: QuickPickOptions["items"] = [];
  for (const item of input.items) {
    if (!isObject(item) || !text(item.id, 120) || !text(item.label, 120)) return undefined;
    const detail = typeof item.detail === "string" ? item.detail.slice(0, 200) : undefined;
    const icon = PANEL_ICONS.find((i) => i === item.icon);
    items.push({
      id: item.id,
      label: item.label,
      ...(detail !== undefined && { detail }),
      ...(icon && { icon }),
    });
  }
  const placeholder =
    typeof input.placeholder === "string" ? input.placeholder.slice(0, 80) : undefined;
  return { title: input.title, items, ...(placeholder !== undefined && { placeholder }) };
}

const CONTEXT_KEY = /^[A-Za-z][\w.-]{0,40}$/;

const LOG_LEVELS: LogLevel[] = ["info", "warning", "error"];
const KINDS_OF_NOTIFICATION: NotificationKind[] = ["info", "success", "warning", "error"];
const call = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) ? v : undefined);

export function parseSandboxMessage(data: unknown): SandboxMessage | undefined {
  if (!isObject(data) || typeof data.type !== "string") return undefined;
  switch (data.type) {
    case "result": {
      const c = call(data.call);
      if (c === undefined) return undefined;
      return typeof data.error === "string"
        ? { type: "result", call: c, error: data.error.slice(0, 500) }
        : { type: "result", call: c, value: data.value };
    }
    case "fire": {
      const listener = call(data.listener);
      return listener === undefined ? undefined : { type: "fire", listener };
    }
    case "status-update": {
      if (typeof data.id !== "string" || !isObject(data.update)) return undefined;
      const { text: label, tooltip, visible } = data.update;
      return {
        type: "status-update",
        id: data.id,
        update: {
          ...(typeof label === "string" && { text: label.slice(0, 80) }),
          ...(typeof tooltip === "string" && { tooltip: tooltip.slice(0, 200) }),
          ...(typeof visible === "boolean" && { visible }),
        },
      };
    }
    case "notify": {
      const n = data.notification;
      if (!isObject(n) || !text(n.title, 10_000)) return undefined;
      return {
        type: "notify",
        notification: {
          title: n.title.slice(0, 120),
          ...(typeof n.detail === "string" && { detail: n.detail.slice(0, 300) }),
          kind: KINDS_OF_NOTIFICATION.find((k) => k === n.kind) ?? "info",
        },
      };
    }
    case "variables-read":
    case "variables-write": {
      const c = call(data.call);
      if (c === undefined || typeof data.kind !== "string" || !STORAGE_ID.test(data.kind))
        return undefined;
      if (data.type === "variables-read") return { type: data.type, call: c, kind: data.kind };
      if (!isObject(data.values)) return undefined;
      const values: Record<string, string | null> = {};
      let size = 0;
      for (const [key, value] of Object.entries(data.values)) {
        if (!key.startsWith(`$${data.kind}:`) || key.length > 300) return undefined;
        if (value !== null && typeof value !== "string") return undefined;
        size += key.length + (value?.length ?? 0);
        values[key] = value;
      }
      if (size > 4_000_000) return undefined;
      return { type: data.type, call: c, kind: data.kind, values };
    }
    case "account-fetch": {
      const c = call(data.call);
      if (c === undefined || typeof data.path !== "string" || !ACCOUNT_PATH.test(data.path))
        return undefined;
      const method = data.method === "POST" ? "POST" : data.method === "GET" ? "GET" : undefined;
      if (!method) return undefined;
      if (
        data.body !== undefined &&
        (typeof data.body !== "string" || data.body.length > 1_000_000)
      )
        return undefined;
      return {
        type: "account-fetch",
        call: c,
        path: data.path,
        method,
        ...(data.body !== undefined && { body: data.body }),
      };
    }
    case "storage-get":
    case "storage-remove":
    case "storage-set": {
      const c = call(data.call);
      if (c === undefined || !text(data.key, 200)) return undefined;
      if (data.type !== "storage-set") return { type: data.type, call: c, key: data.key };
      if (typeof data.value !== "string" || data.value.length > 100_000) return undefined;
      return { type: "storage-set", call: c, key: data.key, value: data.value };
    }
    case "fetch": {
      const c = call(data.call);
      if (c === undefined || typeof data.url !== "string" || data.url.length > 2000)
        return undefined;
      let url: URL;
      try {
        url = new URL(data.url);
      } catch {
        return undefined;
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
      const method =
        data.method === "POST"
          ? "POST"
          : data.method === undefined || data.method === "GET"
            ? "GET"
            : undefined;
      if (!method) return undefined;
      if (data.body !== undefined && (typeof data.body !== "string" || data.body.length > 100_000))
        return undefined;
      return {
        type: "fetch",
        call: c,
        url: url.href,
        method,
        ...(typeof data.body === "string" && { body: data.body }),
        ...(typeof data.contentType === "string" && {
          contentType: data.contentType.slice(0, 100),
        }),
      };
    }
    case "panel-render": {
      const view = parsePanelView(data.view);
      if (typeof data.panel !== "string" || !view) return undefined;
      return { type: "panel-render", panel: data.panel, view };
    }
    case "panel-reveal":
      return typeof data.panel === "string"
        ? { type: "panel-reveal", panel: data.panel }
        : undefined;
    case "context-set": {
      if (typeof data.key !== "string" || !CONTEXT_KEY.test(data.key)) return undefined;
      const value = data.value === null || isTestValue(data.value) ? data.value : undefined;
      return value === undefined ? undefined : { type: "context-set", key: data.key, value };
    }
    case "log":
      return typeof data.text === "string"
        ? {
            type: "log",
            text: data.text.slice(0, 500),
            level: LOG_LEVELS.find((l) => l === data.level) ?? "info",
          }
        : undefined;
    case "dialog": {
      const c = call(data.call);
      const dialog = parseDialog(data.dialog);
      return c === undefined || !dialog ? undefined : { type: "dialog", call: c, dialog };
    }
    case "quick-pick": {
      const c = call(data.call);
      const pick = parseQuickPick(data.pick);
      return c === undefined || !pick ? undefined : { type: "quick-pick", call: c, pick };
    }
    case "workspace-open": {
      const c = call(data.call);
      const options = parseWorkspaceOptions(data.options);
      return c === undefined || !options ? undefined : { type: "workspace-open", call: c, options };
    }
    case "workspace-replace": {
      const c = call(data.call);
      const label = typeof data.label === "string" ? data.label.slice(0, 80) : "";
      return c === undefined || typeof data.project !== "object" || data.project === null || !label
        ? undefined
        : { type: "workspace-replace", call: c, project: data.project, label };
    }
    case "workspace-close": {
      const c = call(data.call);
      return c === undefined ? undefined : { type: "workspace-close", call: c };
    }
    case "workspace-read": {
      const c = call(data.call);
      return c === undefined ? undefined : { type: "workspace-read", call: c };
    }
    case "app-test":
    case "app-test-files": {
      const c = call(data.call);
      const tests = parseTests(data.tests);
      return c === undefined || !tests ? undefined : { type: data.type, call: c, tests };
    }
    case "contributions-get": {
      const c = call(data.call);
      return c === undefined || typeof data.point !== "string" || !POINT_ID.test(data.point)
        ? undefined
        : { type: "contributions-get", call: c, point: data.point };
    }
    case "scm-state": {
      const c = call(data.call);
      return c === undefined ? undefined : { type: "scm-state", call: c };
    }
    case "scm-run": {
      const c = call(data.call);
      const action = SCM_ACTIONS.find((a) => a === data.action);
      if (c === undefined || !action) return undefined;
      if (data.arg !== undefined && !text(data.arg, 500)) return undefined;
      return {
        type: "scm-run",
        call: c,
        action,
        ...(typeof data.arg === "string" && { arg: data.arg }),
      };
    }
    case "link-open":
      return typeof data.path === "string" && data.path.length <= 300
        ? { type: "link-open", path: data.path }
        : undefined;
    default:
      return undefined;
  }
}

export function manifestFingerprint(
  manifest: Pick<
    ExtensionManifest,
    | "permissions"
    | "granularPermissions"
    | "contributes"
    | "contributionPoints"
    | "hosts"
    | "dependencies"
  >,
) {
  return stableJson({
    permissions: [...manifest.permissions].sort(),
    hosts: manifest.hosts && [...manifest.hosts].sort(),
    granularPermissions: manifest.granularPermissions || undefined,
    contributes: manifest.contributes,
    contributionPoints: manifest.contributionPoints,
    // Left out when there are none, so extensions from before this keep their fingerprint.
    dependencies: manifest.dependencies,
  });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (isObject(value))
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
