import { b, types, type Expr, type FunctionDecl, type Stmt, type Type } from "@sprocket/lang";
import {
  addModifier,
  modifierPropName,
  defaultsFor,
  PROJECT_SETTINGS,
  SCHEMA,
  type ModifierName,
  type StyleFile,
  type Project,
  type PropValue,
  type Scene,
  type SceneNode,
} from "../model.ts";
import { fonts } from "../templateAssets.ts";
import {
  addStyles,
  node,
  organize,
  place,
  scene,
  withCode,
  withScript,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";

const Task = types.record("Task");
const ListInfo = types.record("ListInfo");
// The lists it starts with. People add, rename, and delete them in the app.
const LISTS = [
  ["Personal", "#2f6650"],
  ["School", "#2b5c9e"],
  ["Work", "#9a4a1c"],
] as const;
const COLORS = [
  ["Green", "#2f6650"],
  ["Blue", "#2b5c9e"],
  ["Orange", "#9a4a1c"],
  ["Purple", "#6d4aa3"],
  ["Pink", "#a83c6b"],
  ["Gray", "#5d6066"],
] as const;
const startingLists = () =>
  b.list(
    ListInfo,
    ...LISTS.map(([name, color]) => b.rec("ListInfo", { name: text(name), color: text(color) })),
  );
const PRIORITIES = ["Low", "Normal", "High"];
const TABS = [
  ["TasksTab", "Tasks", "Tasks"],
  ["StatsTab", "Stats", "Stats"],
  ["SettingsTab", "Settings", "Settings"],
] as const;
const FILTERS = [
  ["AllFilter", "all", "All"],
  ["TodoFilter", "todo", "To do"],
  ["DoneFilter", "done", "Done"],
] as const;

const INK = "#292723";
const MUTED = "#6b675f";
const ACCENT = "#2f6650";
const ACCENT_SOFT = "#e2ece6";
const DANGER = "#b3392b";
const LINE = "#dedad2";
const PAGE = "#f5f3ee";

// One spacing scale on every page: the page's edges, the space between sections, inside cards.
const EDGE = 16;
const GAP = 12;
const CARD = 16;

const v = b.v;
const num = b.num;
const text = b.text;
const join = (...parts: (Expr | string)[]) =>
  parts.map((p) => (typeof p === "string" ? text(p) : p)).reduce((a, c) => b.op(a, "+", c));
const asText = (e: Expr) => b.call("toText", e);
const is = (a: Expr, value: string | number) =>
  b.op(a, "==", typeof value === "string" ? text(value) : num(value));
const run = (name: string, ...args: Expr[]) => b.do(b.call(name, ...args));
const add = (name: string, by: Expr = num(1)) => b.set(name, b.op(v(name), "+", by));
const local = (name: string, value: Expr, type: Type = types.number) => b.let(name, value, type);
const field = (record: Expr, name: string) => b.field(record, name);
const pressed = (name: string, body: Stmt[]) => b.on(name, "pressed", {}, body);
const focus = (name: string) => b.nodeCall(name, "grabFocus");
const show = (name: string, on: Expr | boolean) =>
  b.setProp(name, "visible", typeof on === "boolean" ? b.bool(on) : on);
const go = (page: string) => b.changeScene(page);
const length = (list: Expr) => b.call("length", list);
const store = (name: string) => b.prop("Store", name);
const setStore = (name: string, value: Expr) => b.setProp("Store", name, value);
const task = (name: string) => field(v("task"), name);
const plural = () =>
  b.fn("plural", { count: types.number, word: types.text }, types.text, [
    b.return(
      join(
        asText(v("count")),
        " ",
        v("word"),
        b.conditional(is(v("count"), 1), text(""), text("s")),
      ),
    ),
  ]);

// --- Look ----------------------------------------------------------------------------------------

type Tone = "primary" | "secondary" | "ghost" | "danger";

// Each tone is one of a Button's variants, with the app's colors as a style on top.
const TONES: Record<Tone, { variant: string; style?: string }> = {
  primary: { variant: "primary", style: "Primary" },
  secondary: { variant: "outline" },
  ghost: { variant: "ghost", style: "Ghost" },
  danger: { variant: "outline", style: "Danger" },
};

const LOOKS: Omit<StyleFile, "id">[] = [
  {
    name: "Buttons",
    types: ["Button"],
    props: { fontWeight: "semibold", borderRadius: 10, color: INK, borderColor: LINE },
  },
  {
    name: "Primary",
    types: ["SubmitButton"],
    props: {
      background: ACCENT,
      color: "#ffffff",
      fontWeight: "semibold",
      borderRadius: 10,
    },
  },
  { name: "Ghost", props: { color: MUTED } },
  { name: "Danger", props: { color: DANGER, borderColor: "#ecc9c3" } },
  {
    name: "Card",
    props: {
      paddingX: CARD,
      paddingY: CARD,
      background: "#ffffff",
      borderRadius: 14,
    },
  },
  {
    name: "Row",
    props: {
      background: "#ffffff",
      borderRadius: 12,
      borderWidth: 1,
      borderColor: LINE,
      paddingX: 0,
    },
  },
  { name: "Bar", props: { paddingX: EDGE, paddingY: GAP, background: PAGE } },
  { name: "Text", types: ["Label", "Heading", "Field", "List", "Switch"], props: { color: INK } },
  { name: "Note", props: { color: MUTED, fontSize: 14 } },
];

function button(
  name: string,
  value: string,
  tone: Tone = "secondary",
  props: Record<string, PropValue> = {},
  type: "Button" | "SubmitButton" = "Button",
): SceneNode {
  const { variant, style } = TONES[tone];
  const made = node(type, name, { text: value, variant, ...props });
  return style ? withStyle(made, style) : made;
}

const submit = (name: string, value: string, props: Record<string, PropValue> = {}) =>
  button(name, value, "primary", props, "SubmitButton");

/** Adds a modifier, then sets its props. */
function withModifier(target: SceneNode, modifier: ModifierName, props: Record<string, PropValue>) {
  const added = addModifier(target, modifier);
  const own = Object.entries(props).map(([k, v]) => [modifierPropName(modifier, k), v]);
  return { ...added, props: { ...added.props, ...Object.fromEntries(own) } };
}

const set = (target: SceneNode, props: Record<string, PropValue>) => ({
  ...target,
  props: { ...target.props, ...props },
});

const row = (name: string, children: SceneNode[], props: Record<string, PropValue> = {}) =>
  node("Container", name, { direction: "row", gap: 8, align: "center", ...props }, children);

const column = (name: string, children: SceneNode[], props: Record<string, PropValue> = {}) =>
  node("Container", name, { gap: GAP, ...props }, children);

// A Container dressed as a card, since a Panel has no gap between what's inside it.
const card = (name: string, children: SceneNode[], props: Record<string, PropValue> = {}) =>
  withStyle(column(name, children, { gap: 10, ...props }), "Card");

const label = (name: string, value: string, props: Record<string, PropValue> = {}) =>
  node("Label", name, { text: value, ...props });

const note = (name: string, value: string, props: Record<string, PropValue> = {}) =>
  withStyle(label(name, value, props), "Note");

const heading = (name: string, value: string, level: "1" | "2" | "3", props = {}) =>
  node("Heading", name, { text: value, level, ...props });

/** A Field that checks its box: `rules` are the Validator's. */
function labeled(
  name: string,
  caption: string,
  box: SceneNode,
  rules: Record<string, PropValue> = {},
  hint = "",
): SceneNode {
  const made = node("Field", name, { label: caption, hint }, [box]);
  return Object.keys(rules).length ? withModifier(made, "Validator", rules) : made;
}

const input = (name: string, placeholder: string, props: Record<string, PropValue> = {}) =>
  node("TextInput", name, { placeholder, value: "", required: true, ...props });

const dropdown = (name: string, options: string[], value: string) =>
  node("Dropdown", name, { options, value });

/** Stays at the top or bottom of the view while the page scrolls under it. */
const pinned = (target: SceneNode, edge: "top" | "bottom", props: Record<string, PropValue> = {}) =>
  set(target, { position: "sticky", [edge]: "0", zIndex: 5, ...props });

/** A page's bar: its title, a line under it, and anything beside it. */
const header = (title: string, beside: SceneNode[] = [], under?: SceneNode) =>
  pinned(
    withStyle(
      row("Header", [
        column(
          "Titles",
          [
            heading("Title", title, "1", { fontSize: 32, letterSpacing: -1 }),
            ...(under ? [under] : []),
          ],
          {
            gap: 2,
            expand: true,
          },
        ),
        ...beside,
      ]),
      "Bar",
    ),
    "top",
  );

// It expands, so a short page still puts its tab bar at the bottom of the view.
const content = (name: string, children: SceneNode[]) =>
  column(name, children, { paddingX: EDGE, paddingY: EDGE, expand: true });

/**
 * A short message just above the tab bar. Its spot has no height and sticks to the bottom of the
 * view, so the message shows wherever the page is scrolled without moving anything.
 */
const toastNode = (undo: boolean) =>
  pinned(
    set(
      node("Container", "ToastSpot", {}, [
        set(
          row(
            "Toast",
            [
              label("ToastText", "", { color: "#ffffff", fontSize: 14, expand: true, wrap: false }),
              ...(undo
                ? [
                    button("UndoButton", "Undo", "ghost", {
                      background: INK,
                      color: "#a9d6c1",
                      paddingX: 8,
                      paddingY: 4,
                    }),
                  ]
                : []),
            ],
            {
              visible: false,
              gap: GAP,
              paddingX: EDGE,
              paddingY: 10,
              background: INK,
              borderRadius: 12,
            },
          ),
          { position: "absolute", anchor: "bottom", bottom: "8" },
        ),
      ]),
      { height: "0" },
    ),
    "bottom",
    { bottom: "56", zIndex: 10 },
  );

/** A Dialog asking before something that can't be undone. */
const confirmDialog = (title: string, confirm: string, name = "Dialog") =>
  node("Dialog", name === "Dialog" ? "ConfirmDialog" : name, {}, [
    heading(`${name}Title`, title, "3"),
    note(`${name}Text`, "", { fontSize: 15 }),
    row(
      `${name}Actions`,
      [
        button(`${name}Cancel`, "Cancel"),
        button(`${name}Confirm`, confirm, "primary", {
          variant: "destructive",
          background: DANGER,
        }),
      ],
      { justify: "end" },
    ),
  ]);

/** Each toast takes the next number, so an older one's timer doesn't hide a newer one. */
function toastFunctions(undo: boolean): FunctionDecl[] {
  return [
    b.fn("toast", { message: types.text, undo: types.boolean }, types.void, [
      add("toasts"),
      local("mine", v("toasts")),
      b.setProp("ToastText", "text", v("message")),
      ...(undo ? [show("UndoButton", v("undo"))] : []),
      b.setProp("Toast", "opacity", num(0)),
      show("Toast", true),
      b.tween("Toast", "opacity", num(1), num(0.15)),
      run("wait", b.conditional(v("undo"), num(6), num(3))),
      b.if(b.op(v("toasts"), "==", v("mine")), [
        b.tween("Toast", "opacity", num(0), num(0.2), "easeOut", true),
        b.if(b.op(v("toasts"), "==", v("mine")), [show("Toast", false)]),
      ]),
    ]),
    b.fn("hideToast", {}, types.void, [add("toasts"), show("Toast", false)]),
  ];
}

function page(
  name: string,
  title: string,
  children: SceneNode[],
  script: ReturnType<typeof b.program>,
) {
  return scene(name, withScript(column(name, children, { gap: 0, maxWidth: 480 }), script), {
    title,
    background: PAGE,
  });
}

/** One of the App page's subpages: what shows between its header and its tab bar. */
function subpage(name: string, children: SceneNode[], script: ReturnType<typeof b.program>) {
  return scene(
    name,
    withScript(column(name, children, { paddingX: EDGE, paddingY: EDGE }), script),
  );
}

// --- Store -------------------------------------------------------------------------------------

/**
 * What every page shares. An Autoload runs beside each page and its public variables read like a
 * node's (`Store.tasks`). Tasks are a cloud variable, so they follow you to your other devices when
 * you're signed in; the preferences stay on this device.
 */
function storeProgram() {
  const shared = (name: string, value: Expr, type: Type, keep?: "saved" | "cloud") => {
    const let_ = b.let(name, value, type);
    let_.public = true;
    if (keep) let_.saved = true;
    if (keep === "cloud") let_.storage = "cloud";
    return let_;
  };
  return b.program({
    records: [
      b.record("Task", {
        title: types.text,
        notes: types.text,
        list: types.text,
        priority: types.text,
        done: types.boolean,
      }),
      b.record("ListInfo", { name: types.text, color: types.text }),
    ],
    globals: [
      shared("tasks", b.list(Task), types.list(Task), "cloud"),
      shared("lists", startingLists(), types.list(ListInfo), "cloud"),
      shared("highFirst", b.bool(false), types.boolean, "saved"),
      shared("confirmDelete", b.bool(true), types.boolean, "saved"),
      shared("filter", text("all"), types.text),
      // The one list to show, or empty for them all.
      shared("listFilter", text(""), types.text),
      // Set askList to open the ListDialog: listWas is the list to change, or empty for a new one
      // that starts out named listStart. listMade is the new list, for the picker that asked.
      shared("askList", b.bool(false), types.boolean),
      shared("listWas", text(""), types.text),
      shared("listStart", text(""), types.text),
      shared("listMade", text(""), types.text),
      // The list Settings asks about before deleting it.
      shared("listGoing", text(""), types.text),
      shared("listColor", text(COLORS[0][1]), types.text),
      // The task the Edit page shows, as its place in tasks.
      shared("editing", num(-1), types.number),
      // A message for the next page to show, and whether it offers Undo.
      shared("toast", text(""), types.text),
      shared("toastUndo", b.bool(false), types.boolean),
      shared(
        "removed",
        b.rec("Task", {
          title: text(""),
          notes: text(""),
          list: text(LISTS[0][0]),
          priority: text("Normal"),
          done: b.bool(false),
        }),
        Task,
      ),
      shared("removedAt", num(-1), types.number),
    ],
  });
}

// --- App ---------------------------------------------------------------------------------------

/**
 * The shell: a header and a tab bar that stay, and a Subpages node between them showing Tasks,
 * Stats or Settings, like a layout around nested routes.
 */
function appPage(tab: Scene) {
  return page(
    "App",
    "Tasks",
    [
      header("Tasks"),
      node("Subpages", "Views", { expand: true }),
      pinned(
        row(
          "TabBar",
          TABS.map(([name, value, target]) => copy(tab, name, { page: target }, { text: value })),
          { gap: 4, paddingX: 8, paddingY: 6, background: "#ffffff" },
        ),
        "bottom",
      ),
    ],
    b.program({
      scripts: [b.onSubsceneStart([b.setProp("Title", "text", b.call("subsceneName"))])],
    }),
  );
}

// --- Tasks -------------------------------------------------------------------------------------

function tasksPage(filter: Scene, listPicker: Scene, listDialog: Scene) {
  return scene(
    "Tasks",
    withCode(
      column(
        "Tasks",
        [
          card("AddCard", [
            node("Form", "AddForm", { gap: 8, clearOnSubmit: true }, [
              labeled(
                "NewTaskField",
                "New task",
                row(
                  "NewTaskRow",
                  [
                    input("NewTaskInput", "Add a task", { width: "100%" }),
                    copy(listPicker, "NewTaskList", {}, { width: "150" }),
                    submit("AddSubmit", "Add", { expand: true }),
                  ],
                  { wrap: true },
                ),
                { maxLength: 60, message: "Keep it under 60 characters." },
              ),
            ]),
          ]),
          row(
            "Filters",
            FILTERS.map(([name, id, value]) =>
              copy(filter, name, { shows: id, label: value }, { text: value }),
            ),
            { gap: 6 },
          ),
          row("ListFilters", [], { gap: 6, wrap: true }),
          column(
            "Content",
            [
              column("Rows", [], { gap: 8 }),
              column(
                "NoTasks",
                [
                  label("EmptyTitle", "No tasks yet", {
                    fontWeight: "semibold",
                    fontSize: 17,
                    horizontalAlign: "center",
                  }),
                  note("EmptyHint", "Add one above.", { horizontalAlign: "center" }),
                ],
                { paddingY: 40, gap: 4 },
              ),
            ],
            { expand: true, gap: 0 },
          ),
          toastNode(true),
          copy(listDialog, "NewListDialog", {}),
        ],
        { paddingX: EDGE, paddingY: EDGE },
      ),
      `let toasts: number = 0;
let listShown: string = "";
let chips: number = 0;

function matches(task: Task): boolean {
  if (Store.listFilter !== "" && task.list !== Store.listFilter) {
    return false;
  }
  return Store.filter === "all" || task.done === (Store.filter === "done");
}

function addRows(priority: string): void {
  let spot: number = 0;
  for (const task of Store.tasks) {
    if (matches(task) && (priority === "" || task.priority === priority)) {
      spawn(TaskRow, Rows, { spot: spot });
    }
    spot = spot + 1;
  }
}

function refresh(): void {
  Rows.clear();
  listShown = Store.listFilter;
  if (Store.highFirst) {
    addRows("High");
    addRows("Normal");
    addRows("Low");
  } else {
    addRows("");
  }
}

function showLists(): void {
  ListFilters.clear();
  chips = Store.lists.length;
  for (const list of Store.lists) {
    spawn(ListFilter, ListFilters, { list: list.name });
  }
}

function showEmpty(): void {
  let shown: number = 0;
  for (const task of Store.tasks) {
    if (matches(task)) {
      shown = shown + 1;
    }
  }
  NoTasks.visible = shown === 0;
  if (Store.tasks.length === 0) {
    EmptyTitle.text = "No tasks yet";
    EmptyHint.text = "Add one above.";
  } else if (Store.filter === "all") {
    EmptyTitle.text = "No tasks in " + Store.listFilter;
    EmptyHint.text = "Add one above.";
  } else if (Store.filter === "todo") {
    EmptyTitle.text = "All done";
    EmptyHint.text = "There's nothing left to do.";
  } else {
    EmptyTitle.text = "Nothing done yet";
    EmptyHint.text = "Tasks you check show up here.";
  }
}

async function toast(message: string, undo: boolean): Promise<void> {
  toasts = toasts + 1;
  let mine: number = toasts;
  ToastText.text = message;
  UndoButton.visible = undo;
  Toast.opacity = 0;
  Toast.visible = true;
  tween(Toast, { opacity: 1 }, 0.15);
  await wait(undo ? 6 : 3);
  // A newer message has its own time.
  if (toasts === mine) {
    await tween(Toast, { opacity: 0 }, 0.2, "easeOut");
    if (toasts === mine) {
      Toast.visible = false;
    }
  }
}

function pick(filter: string): void {
  Store.filter = filter;
  refresh();
}

onStart(async () => {
  showLists();
  refresh();
  showEmpty();
  if (Store.toast !== "") {
    let message: string = Store.toast;
    let undo: boolean = Store.toastUndo;
    Store.toast = "";
    Store.toastUndo = false;
    await toast(message, undo);
  }
});

onFrame((delta: number) => {
  if (chips !== Store.lists.length) {
    showLists();
  }
  if (listShown !== Store.listFilter) {
    refresh();
  }
  // Each row changes its own task.
  showEmpty();
});

AddForm.submitted.listen(async () => {
  Store.tasks.push({ title: NewTaskInput.value, notes: "", list: NewTaskList.value, priority: "Normal", done: false });
  if (Store.filter === "done") {
    Store.filter = "all";
  }
  if (Store.listFilter !== NewTaskList.value) {
    Store.listFilter = "";
  }
  refresh();
  NewTaskInput.grabFocus();
  await toast("Task added", false);
});

AllFilter.pressed.listen(() => {
  pick("all");
});

TodoFilter.pressed.listen(() => {
  pick("todo");
});

DoneFilter.pressed.listen(() => {
  pick("done");
});

UndoButton.pressed.listen(async () => {
  let kept: Task[] = [];
  for (const task of Store.tasks) {
    if (kept.length === Store.removedAt) {
      kept.push(Store.removed);
    }
    kept.push(task);
  }
  if (kept.length === Store.removedAt) {
    kept.push(Store.removed);
  }
  Store.tasks = kept;
  Store.removedAt = -1;
  refresh();
  await toast("Task restored", false);
});`,
    ),
  );
}

/** One task in the list. Its box checks it, and its title opens the Edit page. */
function rowComponent(): Scene {
  return scene(
    "TaskRow",
    withCode(
      withStyle(
        row(
          "TaskRow",
          [
            node("CheckBox", "Check", { text: "", paddingX: 14, paddingY: 16 }),
            row(
              "Body",
              [
                column(
                  "Words",
                  [
                    row(
                      "TitleLine",
                      [
                        node("Button", "TaskTitle", {
                          text: "Task",
                          variant: "plain",
                          fontWeight: "medium",
                        }),
                        node("Icon", "Pencil", {
                          icon: "pencil-line",
                          size: 15,
                          color: MUTED,
                          opacity: 0,
                          fade: 0.15,
                        }),
                      ],
                      { gap: 6 },
                    ),
                    note("TaskList", LISTS[0][0], { fontSize: 13 }),
                  ],
                  { gap: 1 },
                ),
              ],
              { expand: true, gap: 6, paddingY: 10, cursor: "pointer" },
            ),
            set(
              label("HighBadge", "High", { color: DANGER, fontSize: 12, fontWeight: "semibold" }),
              {
                marginX: 14,
                background: "#f8e9e6",
                paddingX: 8,
                paddingY: 3,
                borderRadius: 6,
              },
            ),
          ],
          { gap: 0 },
        ),
        "Row",
      ),
      `export default class TaskRow extends Container {
  // Its task's place in Store.tasks.
  public spot: number = 0;
  private over: boolean = false;

  private showPencil(): void {
    Pencil.opacity = this.over || TaskTitle.hasFocus ? 1 : 0;
  }

  private mark(): void {
    TaskTitle.color = Check.checked ? "${MUTED}" : "${INK}";
    TaskTitle.opacity = Check.checked ? 0.7 : 1;
  }

  private start() {
    if (this.spot < Store.tasks.length) {
      let task: Task = Store.tasks[this.spot];
      TaskTitle.text = task.title;
      TaskList.text = task.list;
      for (const list of Store.lists) {
        if (list.name === task.list) {
          TaskList.color = list.color;
        }
      }
      HighBadge.visible = task.priority === "High";
      Check.checked = task.done;
      this.mark();
    }
  }

  @on(Check.toggled)
  private onToggled(checked: boolean) {
    Store.tasks[this.spot].done = checked;
    this.mark();
    if (Store.filter !== "all") {
      this.remove();
    }
  }

  @on(Body.pressed)
  private onPressed() {
    Store.editing = this.spot;
    openPage("Edit");
  }

  /* The pencil shows under the mouse or with the keyboard focus, never on a touch screen. */
  @on(TaskRow.hovered)
  private onHovered() {
    this.over = true;
    this.showPencil();
  }

  @on(TaskRow.unhovered)
  private onUnhovered() {
    this.over = false;
    this.showPencil();
  }

  @on(TaskTitle.focused)
  private onFocused() {
    this.showPencil();
  }

  @on(TaskTitle.unfocused)
  private onUnfocused() {
    this.showPencil();
  }
}`,
    ),
  );
}

// --- Edit --------------------------------------------------------------------------------------

function editPage(listPicker: Scene, listDialog: Scene) {
  const editing = b.at(store("tasks"), store("editing"));
  const t = (name: string) => field(v("t"), name);
  return page(
    "Edit",
    "Edit task",
    [
      pinned(
        withStyle(
          row(
            "Header",
            [
              button("BackButton", "Back", "ghost", { icon: "arrow-left-s-line", paddingX: 6 }),
              heading("Title", "Edit task", "2"),
            ],
            { paddingX: EDGE - 6 },
          ),
          "Bar",
        ),
        "top",
      ),
      content("EditContent", [
        card("EditCard", [
          node("Form", "EditForm", { gap: 14 }, [
            labeled("TitleField", "Title", input("TitleInput", "Task"), {
              maxLength: 60,
              message: "Keep it under 60 characters.",
            }),
            labeled(
              "NotesField",
              "Notes",
              node("TextArea", "NotesInput", { rows: 3, placeholder: "" }),
              {},
              "Optional.",
            ),
            node("Grid", "Choices", { columns: 2, gap: GAP }, [
              labeled("ListField", "List", copy(listPicker, "ListInput", {}, { width: "100%" })),
              labeled(
                "PriorityField",
                "Priority",
                set(dropdown("PriorityInput", PRIORITIES, "Normal"), { width: "100%" }),
              ),
            ]),
            node("Switch", "DoneSwitch", { text: "Done" }),
            node("Separator", "EditLine"),
            row(
              "EditActions",
              [
                button("DeleteButton", "Delete", "danger", { icon: "delete-bin-line" }),
                row("SaveActions", [
                  button("CancelButton", "Cancel"),
                  submit("SaveSubmit", "Save"),
                ]),
              ],
              { justify: "space-between" },
            ),
          ]),
        ]),
      ]),
      confirmDialog("Delete this task?", "Delete"),
      copy(listDialog, "NewListDialog", {}),
    ],
    b.program({
      functions: [
        b.fn("deleteTask", {}, types.void, [
          setStore("removed", editing),
          setStore("removedAt", store("editing")),
          run("removeAt", store("tasks"), store("editing")),
          setStore("editing", num(-1)),
          setStore("toast", join("Deleted “", field(store("removed"), "title"), "”")),
          setStore("toastUndo", b.bool(true)),
          go("App"),
        ]),
      ],
      scripts: [
        b.onStart([
          b.comment("Nothing to edit: back to the list"),
          b.if(
            b.op(
              b.op(store("editing"), "<", num(0)),
              "or",
              b.op(store("editing"), ">=", length(store("tasks"))),
            ),
            [go("App")],
            [
              local("t", editing, Task),
              b.setProp("TitleInput", "value", t("title")),
              b.setProp("NotesInput", "value", t("notes")),
              b.setProp("ListInput", "value", t("list")),
              b.setProp("PriorityInput", "value", t("priority")),
              b.setProp("DoneSwitch", "on", t("done")),
              focus("TitleInput"),
            ],
          ),
        ]),
        b.on("EditForm", "submitted", {}, [
          local("t", editing, Task),
          b.setField(v("t"), "title", b.prop("TitleInput", "value")),
          b.setField(v("t"), "notes", b.prop("NotesInput", "value")),
          b.setField(v("t"), "list", b.prop("ListInput", "value")),
          b.setField(v("t"), "priority", b.prop("PriorityInput", "value")),
          b.setField(v("t"), "done", b.prop("DoneSwitch", "on")),
          setStore("toast", text("Changes saved")),
          go("App"),
        ]),
        pressed("BackButton", [go("App")]),
        pressed("CancelButton", [go("App")]),
        b.onKey("Escape", [go("App")]),
        pressed("DeleteButton", [
          b.if(
            store("confirmDelete"),
            [
              b.setProp(
                "DialogText",
                "text",
                join("“", field(editing, "title"), "” will be deleted."),
              ),
              show("ConfirmDialog", true),
            ],
            [run("deleteTask")],
          ),
        ]),
        pressed("DialogCancel", [show("ConfirmDialog", false)]),
        pressed("DialogConfirm", [show("ConfirmDialog", false), run("deleteTask")]),
      ],
    }),
  );
}

// --- Stats -------------------------------------------------------------------------------------

function statsPage() {
  return subpage(
    "Stats",
    [
      card("ProgressCard", [
        note("ProgressLabel", "Progress"),
        heading("ProgressValue", "0 of 0 done", "2"),
        node("ProgressBar", "ProgressBar", {
          value: 0,
          max: 1,
          height: "10",
          fillColor: ACCENT,
          background: PAGE,
        }),
        note("ProgressNote", "Add tasks to see your progress."),
      ]),
      card("ListsCard", [
        heading("ListsHeading", "By list", "3"),
        withCode(
          node("Grid", "ListCounts", { columns: 3, gap: 8 }),
          `onStart(() => {
  for (const list of Store.lists) {
    spawn(ListCount, ListCounts, { list: list.name });
  }
});`,
        ),
      ]),
      card("PriorityCard", [
        heading("PriorityHeading", "High priority", "3"),
        note("HighCount", "No high priority tasks left."),
      ]),
    ],
    b.program({
      functions: [plural()],
      scripts: [
        b.onStart([
          local("total", length(store("tasks"))),
          local("done", num(0)),
          local("high", num(0)),
          b.forEach("task", store("tasks"), [
            b.if(task("done"), [add("done")], [b.if(is(task("priority"), "High"), [add("high")])]),
          ]),
          b.setProp(
            "ProgressValue",
            "text",
            join(asText(v("done")), " of ", asText(v("total")), " done"),
          ),
          b.setProp("ProgressBar", "max", b.conditional(is(v("total"), 0), num(1), v("total"))),
          b.setProp("ProgressBar", "value", v("done")),
          b.setProp(
            "ProgressNote",
            "text",
            b.conditional(
              is(v("total"), 0),
              text("Add tasks to see your progress."),
              join(
                asText(b.call("round", b.op(b.op(v("done"), "*", num(100)), "/", v("total")))),
                "% complete",
              ),
            ),
          ),
          b.setProp(
            "HighCount",
            "text",
            b.conditional(
              is(v("high"), 0),
              text("No high priority tasks left."),
              join(b.call("plural", v("high"), text("high priority task")), " left to do."),
            ),
          ),
        ]),
      ],
    }),
  );
}

// --- Settings ----------------------------------------------------------------------------------

/** The Lists card adds, renames, and deletes lists. A deleted list's tasks move to the first one left. */
const LISTS_CARD = `let shown: number = 0;
let first: string = "";

function showLists(): void {
  ListRows.clear();
  shown = Store.lists.length;
  let spot: number = 0;
  for (const list of Store.lists) {
    spawn(ListRow, ListRows, { spot: spot });
    spot = spot + 1;
  }
}

onStart(() => {
  Store.listGoing = "";
  showLists();
});

onFrame((delta: number) => {
  if (shown !== Store.lists.length) {
    showLists();
  }
  if (Store.listGoing !== "" && !DeleteList.visible) {
    first = Store.lists[0].name;
    if (first === Store.listGoing) {
      first = Store.lists[1].name;
    }
    DeleteListTitle.text = "Delete “" + Store.listGoing + "”?";
    DeleteListText.text = "Its tasks move to " + first + ".";
    DeleteList.visible = true;
  }
});

AddListButton.pressed.listen(() => {
  Store.listWas = "";
  Store.listStart = "";
  Store.askList = true;
});

DeleteList.closed.listen(() => {
  Store.listGoing = "";
});

DeleteListCancel.pressed.listen(() => {
  Store.listGoing = "";
  DeleteList.visible = false;
});

DeleteListConfirm.pressed.listen(() => {
  let kept: ListInfo[] = [];
  for (const list of Store.lists) {
    if (list.name !== Store.listGoing) {
      kept.push(list);
    }
  }
  for (const task of Store.tasks) {
    if (task.list === Store.listGoing) {
      task.list = first;
    }
  }
  if (Store.listFilter === Store.listGoing) {
    Store.listFilter = "";
  }
  Store.lists = kept;
  Store.listGoing = "";
  DeleteList.visible = false;
});`;

function settingsPage(listDialog: Scene) {
  const ask = (action: string, title: string, message: Expr, confirm: string): Stmt[] => [
    b.set("confirming", text(action)),
    b.setProp("DialogTitle", "text", text(title)),
    b.setProp("DialogText", "text", message),
    b.setProp("DialogConfirm", "text", text(confirm)),
    show("ConfirmDialog", true),
  ];
  return subpage(
    "Settings",
    [
      column(
        "SettingsCards",
        [
          card("PrefsCard", [
            heading("PrefsHeading", "Preferences", "3"),
            node("Switch", "HighFirstSwitch", { text: "Show high priority tasks first" }),
            node("Switch", "ConfirmSwitch", { text: "Ask before deleting a task", on: true }),
          ]),
          withCode(
            card("ListsCard", [
              row(
                "ListsTop",
                [
                  heading("ListsTitle", "Lists", "3"),
                  button("AddListButton", "New list", "ghost", { icon: "add-line" }),
                ],
                { justify: "space-between" },
              ),
              column("ListRows", [], { gap: 0 }),
              confirmDialog("Delete this list?", "Delete", "DeleteList"),
              copy(listDialog, "ListDialog", {}),
            ]),
            LISTS_CARD,
          ),
          card("DataCard", [
            heading("DataHeading", "Data", "3"),
            note("DataInfo", "No tasks yet."),
            row(
              "DataActions",
              [
                button("ClearDoneButton", "Clear done tasks"),
                button("ResetButton", "Erase everything", "danger"),
              ],
              { wrap: true },
            ),
          ]),
        ],
        { expand: true },
      ),
      toastNode(false),
      confirmDialog("Erase everything?", "Erase"),
    ],
    b.program({
      globals: [b.let("toasts", num(0), types.number), b.let("confirming", text(""), types.text)],
      functions: [
        plural(),
        ...toastFunctions(false),
        b.fn("doneCount", {}, types.number, [
          local("count", num(0)),
          b.forEach("task", store("tasks"), [b.if(task("done"), [add("count")])]),
          b.return(v("count")),
        ]),
        b.fn("showData", {}, types.void, [
          local("total", length(store("tasks"))),
          b.setProp(
            "DataInfo",
            "text",
            b.conditional(
              is(v("total"), 0),
              text("No tasks yet."),
              join(
                b.call("plural", v("total"), text("task")),
                ", kept with your account when you're signed in.",
              ),
            ),
          ),
          b.setProp("ClearDoneButton", "disabled", is(b.call("doneCount"), 0)),
        ]),
        b.fn("clearDone", {}, types.void, [
          local("cleared", b.call("doneCount")),
          local("kept", b.list(Task), types.list(Task)),
          b.forEach("task", store("tasks"), [
            b.if(b.not(task("done")), [run("push", v("kept"), v("task"))]),
          ]),
          setStore("tasks", v("kept")),
          b.if(is(store("filter"), "done"), [setStore("filter", text("all"))]),
          run("showData"),
          run(
            "toast",
            join(b.call("plural", v("cleared"), text("done task")), " cleared"),
            b.bool(false),
          ),
        ]),
      ],
      scripts: [
        b.onStart([
          b.setProp("HighFirstSwitch", "on", store("highFirst")),
          b.setProp("ConfirmSwitch", "on", store("confirmDelete")),
          run("showData"),
        ]),
        b.on("HighFirstSwitch", "toggled", { on: types.boolean }, [setStore("highFirst", v("on"))]),
        b.on("ConfirmSwitch", "toggled", { on: types.boolean }, [
          setStore("confirmDelete", v("on")),
        ]),
        pressed(
          "ClearDoneButton",
          ask(
            "clear",
            "Clear done tasks?",
            join(b.call("plural", b.call("doneCount"), text("done task")), " will be deleted."),
            "Clear",
          ),
        ),
        pressed(
          "ResetButton",
          ask(
            "reset",
            "Erase everything?",
            text("Your tasks, lists, and settings will be deleted, here and from your account."),
            "Erase",
          ),
        ),
        pressed("DialogCancel", [show("ConfirmDialog", false)]),
        pressed("DialogConfirm", [
          show("ConfirmDialog", false),
          b.if(is(v("confirming"), "clear"), [run("clearDone")]),
          b.if(is(v("confirming"), "reset"), [
            setStore("tasks", b.list(Task)),
            setStore("lists", startingLists()),
            setStore("listFilter", text("")),
            setStore("highFirst", b.bool(false)),
            setStore("confirmDelete", b.bool(true)),
            setStore("filter", text("all")),
            b.setProp("HighFirstSwitch", "on", b.bool(false)),
            b.setProp("ConfirmSwitch", "on", b.bool(true)),
            run("showData"),
            run("toast", text("Everything erased"), b.bool(false)),
          ]),
        ]),
      ],
    }),
  );
}

/** A placed copy of a component, with its script's variables and any props of its own. */
const copy = (
  from: Scene,
  name: string,
  values: Record<string, PropValue>,
  props: Record<string, PropValue> = {},
): SceneNode => ({
  ...place(from, name, props),
  fields: { [from.root!.scripts![0]!]: values },
});

/** One of the tab bar's buttons: it goes to its subpage, and is filled in while that shows. */
const tabComponent = () =>
  scene(
    "Tab",
    withCode(
      button("Tab", "Tasks", "ghost", { expand: true, paddingX: 6, paddingY: 10 }),
      `export default class Tab extends Button {
  public page: string = "Tasks";

  private mark(): void {
    this.background = subscenes.name === this.page ? "${ACCENT_SOFT}" : "#ffffff";
    this.color = subscenes.name === this.page ? "${ACCENT}" : "${MUTED}";
  }

  private start() {
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }

  @on(Tab.pressed)
  private onPressed() {
    subscenes.switchTo(this.page);
  }
}`,
    ),
  );

/** One of the filters above the list, with its count. The Tasks page hears its press. */
const filterComponent = () =>
  scene(
    "Filter",
    withCode(
      button("Filter", "All", "secondary", { borderRadius: 10, paddingY: 6, fontSize: 14 }),
      `export default class Filter extends Button {
  public shows: string = "all";
  public label: string = "All";

  private mark(): void {
    let count: number = 0;
    for (const task of Store.tasks) {
      if (this.shows === "all" || task.done === (this.shows === "done")) {
        count = count + 1;
      }
    }
    this.text = this.label + " " + String(count);
    let picked: boolean = Store.filter === this.shows;
    this.background = picked ? "${INK}" : "#ffffff";
    this.color = picked ? "#ffffff" : "${INK}";
    this.borderColor = picked ? "${INK}" : "${LINE}";
  }

  private start() {
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }
}`,
    ),
  );

/** One of the lists above the tasks. Pressing it shows only that list, and pressing it again shows all. */
const listFilterComponent = () =>
  scene(
    "ListFilter",
    withCode(
      button("ListFilter", LISTS[0][0], "secondary", {
        icon: "circle-fill",
        iconSize: 9,
        borderRadius: 999,
        paddingX: 10,
        paddingY: 4,
        fontSize: 13,
      }),
      `export default class ListFilter extends Button {
  public list: string = "${LISTS[0][0]}";
  private tint: string = "${LISTS[0][1]}";

  private mark(): void {
    let picked: boolean = Store.listFilter === this.list;
    this.background = picked ? this.tint : "#ffffff";
    this.color = picked ? "#ffffff" : this.tint;
    this.borderColor = picked ? this.tint : "${LINE}";
  }

  private start() {
    this.text = this.list;
    for (const known of Store.lists) {
      if (known.name === this.list) {
        this.tint = known.color;
      }
    }
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }

  @on(ListFilter.pressed)
  private onPressed() {
    Store.listFilter = Store.listFilter === this.list ? "" : this.list;
  }
}`,
    ),
  );

/** Picks a list, or makes one from what's typed. */
const listPickerComponent = () =>
  scene(
    "ListPicker",
    withCode(
      node(
        "Combobox",
        "ListPicker",
        {
          options: LISTS.map(([name]) => name),
          value: LISTS[0][0],
          placeholder: "Pick a list",
          required: true,
        },
        [
          node("Option", "CreateOption", {
            text: "Create",
            icon: "add-line",
            action: true,
            noMatches: true,
          }),
          node("Option", "NewListOption", {
            text: "New list…",
            icon: "play-list-add-line",
            action: true,
          }),
        ],
      ),
      `export default class ListPicker extends Combobox {
  private fill(): void {
    let names: string[] = [];
    for (const list of Store.lists) {
      names.push(list.name);
    }
    this.options = names;
    if (!names.includes(this.value)) {
      this.value = names[0];
    }
  }

  private makeList(): void {
    Store.listWas = "";
    Store.listStart = this.search;
    Store.askList = true;
  }

  private start() {
    Store.listMade = "";
    this.fill();
  }

  private update(delta: number) {
    // Clearing the form puts back the list it began with, which may be gone.
    if (this.options.length !== Store.lists.length || !this.options.includes(this.value)) {
      this.fill();
    }
    if (Store.listMade !== "") {
      this.value = Store.listMade;
      Store.listMade = "";
    }
  }

  @on(ListPicker.searched)
  private onSearched(text: string) {
    CreateOption.text = "Create “" + text + "”";
  }

  @on(CreateOption.pressed)
  private onCreate() {
    this.makeList();
  }

  @on(NewListOption.pressed)
  private onNew() {
    this.makeList();
  }
}`,
    ),
  );

/** One of the ListDialog's colors. */
const swatchComponent = () =>
  scene(
    "Swatch",
    withCode(
      node("Button", "Swatch", {
        text: "",
        alt: COLORS[0][0],
        variant: "plain",
        color: "#ffffff",
        background: COLORS[0][1],
        borderRadius: 999,
        width: "32",
        height: "32",
      }),
      `export default class Swatch extends Button {
  private mark(): void {
    this.icon = Store.listColor === this.background ? "check-line" : "";
  }

  private start() {
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }

  @on(Swatch.pressed)
  private onPressed() {
    Store.listColor = this.background;
  }
}`,
    ),
  );

/** Asks for a list's name and color, for a new list or one being changed. */
const listDialogComponent = (swatch: Scene) =>
  scene(
    "ListDialog",
    withCode(
      node("Dialog", "ListDialog", {}, [
        heading("ListDialogTitle", "New list", "3"),
        node("Form", "ListForm", { gap: 14 }, [
          labeled("ListNameField", "Name", input("ListNameInput", "Groceries"), {
            maxLength: 24,
            message: "Keep it under 24 characters.",
          }),
          label("ColorLabel", "Color", { fontSize: 14, fontWeight: "medium" }),
          row(
            "Swatches",
            COLORS.map(([name, color]) =>
              copy(swatch, `${name}Swatch`, {}, { alt: name, background: color }),
            ),
            { gap: 8, wrap: true },
          ),
          row("ListActions", [button("ListCancel", "Cancel"), submit("ListSubmit", "Create")], {
            justify: "end",
          }),
        ]),
      ]),
      `export default class ListDialog extends Dialog {
  private colors: string[] = [${COLORS.map(([, color]) => JSON.stringify(color)).join(", ")}];

  private open(): void {
    Store.askList = false;
    let changing: boolean = Store.listWas !== "";
    ListDialogTitle.text = changing ? "Change list" : "New list";
    ListSubmit.text = changing ? "Save" : "Create";
    ListNameInput.value = changing ? Store.listWas : Store.listStart;
    ListNameInput.error = "";
    Store.listColor = this.colors[Store.lists.length % this.colors.length];
    for (const list of Store.lists) {
      if (list.name === Store.listWas) {
        Store.listColor = list.color;
      }
    }
    this.visible = true;
    ListNameInput.grabFocus();
  }

  private taken(name: string): boolean {
    for (const list of Store.lists) {
      if (list.name === name && name !== Store.listWas) {
        return true;
      }
    }
    return false;
  }

  private save(name: string): void {
    if (Store.listWas === "") {
      Store.lists.push({ name: name, color: Store.listColor });
      Store.listMade = name;
      return;
    }
    for (const list of Store.lists) {
      if (list.name === Store.listWas) {
        list.name = name;
        list.color = Store.listColor;
      }
    }
    for (const task of Store.tasks) {
      if (task.list === Store.listWas) {
        task.list = name;
      }
    }
    if (Store.listFilter === Store.listWas) {
      Store.listFilter = name;
    }
  }

  private update(delta: number) {
    if (Store.askList) {
      this.open();
    }
  }

  @on(ListForm.submitted)
  private onSubmitted() {
    if (this.taken(ListNameInput.value)) {
      ListNameInput.error = "You already have a list with this name.";
      ListNameInput.grabFocus();
    } else {
      this.save(ListNameInput.value);
      this.visible = false;
    }
  }

  @on(ListCancel.pressed)
  private onCancel() {
    this.visible = false;
  }
}`,
    ),
  );

/** A list in Settings, with its buttons to change and delete it. */
const listRowComponent = () => {
  const iconButton = (name: string, alt: string, icon: string, tone: Tone = "ghost") =>
    button(name, "", tone, { variant: "ghost", icon, alt });
  return scene(
    "ListRow",
    withCode(
      row(
        "ListRow",
        [
          node("Icon", "ListDot", { icon: "circle-fill", size: 12, color: LISTS[0][1] }),
          label("ListLabel", LISTS[0][0], { expand: true, fontWeight: "medium" }),
          iconButton("ChangeList", "Change list", "pencil-line"),
          iconButton("RemoveList", "Delete list", "delete-bin-line", "danger"),
        ],
        { gap: 8 },
      ),
      `export default class ListRow extends Container {
  // Its list's place in Store.lists.
  public spot: number = 0;

  private mark(): void {
    if (this.spot < Store.lists.length) {
      let list: ListInfo = Store.lists[this.spot];
      ListLabel.text = list.name;
      ListDot.color = list.color;
    }
    RemoveList.disabled = Store.lists.length === 1;
  }

  private start() {
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }

  @on(ChangeList.pressed)
  private onChange() {
    Store.listWas = Store.lists[this.spot].name;
    Store.askList = true;
  }

  @on(RemoveList.pressed)
  private onRemove() {
    Store.listGoing = Store.lists[this.spot].name;
  }
}`,
    ),
  );
};

/** How many tasks one list has left, on Stats. */
const listCountComponent = () =>
  scene(
    "ListCount",
    withCode(
      column(
        "ListCount",
        [
          note("ListName", LISTS[0][0], { fontSize: 13 }),
          heading("ListLeft", "0", "2"),
          note("ListNote", "to do", { fontSize: 12 }),
        ],
        { gap: 2, paddingX: GAP, paddingY: 10, background: PAGE, borderRadius: 12 },
      ),
      `export default class ListCount extends Container {
  public list: string = "${LISTS[0][0]}";

  private start() {
    let left: number = 0;
    for (const task of Store.tasks) {
      if (!task.done && task.list === this.list) {
        left = left + 1;
      }
    }
    ListName.text = this.list;
    ListLeft.text = String(left);
  }
}`,
    ),
  );

/**
 * Tasks: a to-do app built the way real ones are. The App page is a header and
 * tab bar around a Subpages node showing Tasks, Stats or Settings (ADR 0028). Editing a task is its
 * own page. A Store autoload holds what they share; tasks are a cloud variable
 * (ADR 0043).
 */
export function tasks(): Project {
  const components = { id: newId(), name: "Components" };
  const component = (made: Scene): Scene => ({ ...made, folder: components.id });
  const tab = component(tabComponent());
  const filter = component(filterComponent());
  const listCount = component(listCountComponent());
  const taskRow = component(rowComponent());
  const listPicker = component(listPickerComponent());
  const swatch = component(swatchComponent());
  const listDialog = component(listDialogComponent(swatch));
  const listFilter = component(listFilterComponent());
  const listRow = component(listRowComponent());
  const app = appPage(tab);
  const font = { id: newId(), name: "Fonts" };
  const sub = (made: Scene): Scene => ({ ...made, parent: app.id });
  const built: Project = {
    schema: SCHEMA,
    name: "Untitled",
    type: "app",
    scenes: [
      app,
      sub(tasksPage(filter, listPicker, listDialog)),
      sub(statsPage()),
      sub(settingsPage(listDialog)),
      editPage(listPicker, listDialog),
      taskRow,
      tab,
      filter,
      listCount,
      listPicker,
      listDialog,
      swatch,
      listFilter,
      listRow,
    ],
    folders: [components, font],
    assets: fonts.assets(font.id, ["outfit"]),
    main: app.id,
    settings: { ...defaultsFor(PROJECT_SETTINGS), font: fonts.ref("outfit") },
    files: [{ id: newId(), name: "Store", program: storeProgram(), layout: {}, autoload: true }],
  };
  return organize(addStyles(built, LOOKS));
}
