import { describe, expect, test } from "vite-plus/test";
import { AppUnderTest } from "../src/extensions/testing.ts";
import { allNodes, isPrefab } from "../src/project/model.ts";
import type { AppSession } from "../src/project/session.ts";
import { tasks as make } from "../src/project/apps/tasks.ts";

function open() {
  const project = make();
  const app = new AppUnderTest(project);
  const shown = (node: string) => app.prop(node, "visible");
  const text = (node: string) => app.prop(node, "text");
  const session = () => (app as unknown as { session: AppSession }).session;
  const copies = () => session().tree!.spawned?.[session().placedIdOf("Rows")!] ?? [];
  const inRow = (index: number, name: string) => `${copies()[index]!.id}/${partId(name)}`;
  const partOf = (scene: string, name: string) =>
    allNodes(project.scenes.find((s) => s.name === scene)!.root).find((n) => n.name === name)!.id;
  const partId = (name: string) => partOf("TaskRow", name);
  /** What a part of each copy spawned into a node has. */
  const spawnedIn = (into: string, scene: string, name: string, prop: string) =>
    (session().tree!.spawned?.[session().placedIdOf(into)!] ?? []).map(({ id }) => {
      const root = project.scenes.find((s) => s.name === scene)!.root!;
      return session().prop(root.name === name ? id : `${id}/${partOf(scene, name)}`, prop);
    });
  const pressIn = (into: string, scene: string, index: number, name: string) => {
    const { id } = session().tree!.spawned![session().placedIdOf(into)!]![index]!;
    session().press(name, "", scene === name ? id : `${id}/${partOf(scene, name)}`);
    app.wait(0.1);
  };
  const part = (index: number, name: string, prop: string) =>
    session().prop(inRow(index, name), prop);
  const rows = () =>
    copies().map((_, i) => {
      const high = part(i, "HighBadge", "visible") ? " (High)" : "";
      return `${String(part(i, "TaskTitle", "text"))} · ${String(part(i, "TaskList", "text"))}${high}`;
    });
  const checks = () => copies().map((_, i) => part(i, "Check", "checked"));
  const toggle = (index: number, checked: boolean) => {
    session().input("Check", "checked", checked, "toggled", "", inRow(index, "Check"));
    app.wait(0.1);
  };
  const focus = (index: number, on: boolean) => {
    session().focus("TaskTitle", "", on, inRow(index, "TaskTitle"));
    app.wait(0.3);
  };
  const signal = (index: number, node: string, name: string) => {
    const id = node === "TaskRow" ? copies()[index]!.id : inRow(index, node);
    session().emit(node, name, [], "", id);
    app.wait(0.3);
  };
  const addTask = (title: string, list = "Personal") => {
    app.change("NewTaskList", "value", list);
    app.submit("NewTaskInput", title);
  };
  const edit = (index: number) => {
    signal(index, "Body", "pressed");
    expect(app.scene).toBe("Edit");
  };
  return {
    app,
    session,
    shown,
    text,
    rows,
    checks,
    toggle,
    part,
    signal,
    focus,
    addTask,
    edit,
    spawnedIn,
    pressIn,
  };
}

describe("Tasks template", () => {
  test("the App page is a header and tab bar around Subpages for Tasks, Stats and Settings", () => {
    const project = make();
    const app = project.scenes.find((s) => s.name === "App")!;
    expect(project.main).toBe(app.id);
    expect(
      project.scenes.filter((s) => !s.parent && !isPrefab(project, s)).map((s) => s.name),
    ).toEqual(["App", "Edit"]);
    expect(project.scenes.filter((s) => s.parent === app.id).map((s) => s.name)).toEqual([
      "Tasks",
      "Stats",
      "Settings",
    ]);
    expect(app.root?.children.map((c) => c.type)).toEqual(["Container", "Subpages", "Container"]);
    expect(project.files?.find((f) => f.name === "Store")?.autoload).toBe(true);
  });

  test("it opens on an empty list", () => {
    const { app, shown, text, rows } = open();
    expect(app.errors).toEqual([]);
    expect(app.subscene).toBe("Tasks");
    expect(rows()).toEqual([]);
    expect(shown("NoTasks")).toBe(true);
    expect(text("EmptyTitle")).toBe("No tasks yet");
    expect(app.prop("TasksTab", "color")).toBe("#2f6650");
    expect(app.prop("StatsTab", "color")).toBe("#6b675f");
  });

  test("the pencil shows under the mouse and with the keyboard focus", () => {
    const { addTask, part, signal, focus } = open();
    addTask("One");
    addTask("Two");
    const pencils = () => [0, 1].map((i) => part(i, "Pencil", "opacity"));
    expect(pencils()).toEqual([0, 0]);
    signal(1, "TaskRow", "hovered");
    expect(pencils()).toEqual([0, 1]);
    signal(1, "TaskRow", "unhovered");
    expect(pencils()).toEqual([0, 0]);
    focus(0, true);
    expect(pencils()).toEqual([1, 0]);
    focus(0, false);
    expect(pencils()).toEqual([0, 0]);
  });

  test("adding tasks fills the list, the counts and the header, and keeps the focus in the box", () => {
    const { app, shown, text, rows, checks, addTask } = open();
    addTask("Read chapter 4", "School");
    addTask("Call grandma");
    expect(rows()).toEqual(["Read chapter 4 · School", "Call grandma · Personal"]);
    expect(checks()).toEqual([false, false]);
    expect(shown("NoTasks")).toBe(false);
    expect(app.prop("NewTaskInput", "value")).toBe("");
    expect(app.prop("NewTaskInput", "hasFocus")).toBe(true);
    expect(text("AllFilter")).toBe("All 2");
    expect(text("TodoFilter")).toBe("To do 2");
    expect(text("ToastText")).toBe("Task added");
    app.submit("NewTaskInput", "");
    app.submit("NewTaskInput", "y".repeat(61));
    expect(rows()).toHaveLength(2);
  });

  test("checking a row marks its task done, and the filters move it, with an empty state for each", () => {
    const { app, toggle, shown, text, rows, checks, addTask } = open();
    addTask("Wash the car");
    addTask("Finish essay", "School");
    toggle(0, true);
    expect(checks()).toEqual([true, false]);
    expect(text("DoneFilter")).toBe("Done 1");
    app.press("TodoFilter");
    expect(rows()).toEqual(["Finish essay · School"]);
    expect(app.prop("TodoFilter", "background")).toBe("#292723");
    expect(app.prop("AllFilter", "background")).toBe("#ffffff");
    app.press("DoneFilter");
    expect(rows()).toEqual(["Wash the car · Personal"]);
    // A filtered row is the task it shows, not the one at that place in the list.
    toggle(0, false);
    expect(shown("NoTasks")).toBe(true);
    expect(text("EmptyTitle")).toBe("Nothing done yet");
    app.press("AllFilter");
    toggle(0, true);
    toggle(1, true);
    app.press("TodoFilter");
    expect(text("EmptyTitle")).toBe("All done");
    // A new task isn't hidden behind the Done filter.
    app.press("DoneFilter");
    addTask("Plan the trip");
    expect(app.prop("AllFilter", "background")).toBe("#292723");
    expect(rows()).toHaveLength(3);
  });

  test("a task opens on the Edit page, saves its changes, and Back or Escape leave without saving", () => {
    const { app, text, rows, addTask, edit } = open();
    addTask("Read chapter 4", "School");
    edit(0);
    expect(app.prop("TitleInput", "value")).toBe("Read chapter 4");
    expect(app.prop("ListInput", "value")).toBe("School");
    expect(app.prop("TitleInput", "hasFocus")).toBe(true);
    app.type("TitleInput", "Read chapters 4 and 5");
    app.change("PriorityInput", "value", "High");
    app.type("NotesInput", "Pages 80 to 120");
    app.change("DoneSwitch", "on", true, "toggled");
    expect(app.submitForm("EditForm")).toEqual([]);
    expect(app.subscene).toBe("Tasks");
    expect(rows()).toEqual(["Read chapters 4 and 5 · School (High)"]);
    expect(text("ToastText")).toBe("Changes saved");

    edit(0);
    expect(app.prop("NotesInput", "value")).toBe("Pages 80 to 120");
    expect(app.prop("DoneSwitch", "on")).toBe(true);
    app.type("TitleInput", "Never mind");
    app.press("BackButton");
    expect(rows()[0]).toContain("Read chapters 4 and 5");
    edit(0);
    app.type("TitleInput", "");
    expect(app.submitForm("EditForm")).toEqual(["TitleInput"]);
    app.hotkey("Escape");
    expect(app.subscene).toBe("Tasks");
    expect(rows()[0]).toContain("Read chapters 4 and 5");
  });

  test("deleting asks in a Dialog first, and Undo puts the task back where it was", () => {
    const { app, shown, text, rows, addTask, edit } = open();
    const titles = () => rows().map((r) => r.split(" · ")[0]);
    addTask("One");
    addTask("Two");
    addTask("Three");
    edit(1);
    app.press("DeleteButton");
    expect(shown("ConfirmDialog")).toBe(true);
    expect(text("DialogText")).toBe("“Two” will be deleted.");
    app.press("DialogCancel");
    expect(shown("ConfirmDialog")).toBe(false);
    // Escape or a click outside closes it, as the Dialog does on its own.
    app.press("DeleteButton");
    app.change("ConfirmDialog", "visible", false, "closed");
    expect(shown("ConfirmDialog")).toBe(false);
    expect(app.scene).toBe("Edit");
    app.press("DeleteButton");
    app.press("DialogConfirm");
    expect(app.subscene).toBe("Tasks");
    expect(titles()).toEqual(["One", "Three"]);
    expect(text("ToastText")).toBe("Deleted “Two”");
    expect(shown("UndoButton")).toBe(true);
    app.press("UndoButton");
    expect(titles()).toEqual(["One", "Two", "Three"]);
    expect(text("ToastText")).toBe("Task restored");
    expect(shown("UndoButton")).toBe(false);
  });

  test("a toast hides itself, and a newer one isn't cut short by an older one's timer", () => {
    const { app, shown, text, addTask } = open();
    app.wait(2);
    addTask("First");
    app.wait(2);
    expect(shown("Toast")).toBe(true);
    expect(text("ToastText")).toBe("Task added");
    app.wait(2);
    expect(shown("Toast")).toBe(false);
  });

  test("Stats counts progress, what's left in each list, and high priority tasks", () => {
    const { app, toggle, text, addTask, edit, spawnedIn } = open();
    app.press("StatsTab");
    expect(app.subscene).toBe("Stats");
    expect(app.prop("StatsTab", "color")).toBe("#2f6650");
    expect(app.prop("TasksTab", "color")).toBe("#6b675f");
    expect(text("ProgressNote")).toBe("Add tasks to see your progress.");
    app.press("TasksTab");
    addTask("Essay", "School");
    addTask("Slides", "Work");
    addTask("Gym");
    addTask("Quiz", "School");
    edit(0);
    app.change("PriorityInput", "value", "High");
    app.submitForm("EditForm");
    toggle(2, true);
    app.press("StatsTab");
    expect(text("ProgressValue")).toBe("1 of 4 done");
    expect(app.prop("ProgressBar", "value")).toBe(1);
    expect(app.prop("ProgressBar", "max")).toBe(4);
    expect(text("ProgressNote")).toBe("25% complete");
    const shows = (name: string) => spawnedIn("ListCounts", "ListCount", name, "text");
    expect(shows("ListName")).toEqual(["Personal", "School", "Work"]);
    expect(shows("ListLeft")).toEqual(["0", "2", "1"]);
    expect(text("HighCount")).toBe("1 high priority task left to do.");
  });

  test("Settings sorts high priority first, skips the delete question, and clears done tasks", () => {
    const { app, toggle, shown, text, rows, addTask, edit } = open();
    addTask("Low one");
    addTask("Urgent one");
    edit(1);
    app.change("PriorityInput", "value", "High");
    app.submitForm("EditForm");
    app.press("SettingsTab");
    expect(app.subscene).toBe("Settings");
    app.change("HighFirstSwitch", "on", true, "toggled");
    expect(app.prop("ClearDoneButton", "disabled")).toBe(true);
    expect(text("DataInfo")).toBe("2 tasks, kept with your account when you're signed in.");
    app.change("ConfirmSwitch", "on", false, "toggled");

    app.press("TasksTab");
    expect(rows()[0]).toContain("Urgent one");
    edit(0);
    app.press("DeleteButton");
    expect(app.subscene).toBe("Tasks");
    expect(rows()).toEqual(["Low one · Personal"]);

    toggle(0, true);
    app.press("SettingsTab");
    expect(app.prop("ClearDoneButton", "disabled")).toBe(false);
    app.press("ClearDoneButton");
    expect(shown("ConfirmDialog")).toBe(true);
    expect(text("DialogText")).toBe("1 done task will be deleted.");
    app.press("DialogConfirm");
    expect(text("ToastText")).toBe("1 done task cleared");
    expect(text("DataInfo")).toBe("No tasks yet.");
  });

  test("tasks are a cloud variable, the preferences stay on the device, and Erase everything clears them", () => {
    const { app, toggle, text, rows, checks, addTask } = open();
    addTask("Water the plants");
    toggle(0, true);
    app.press("SettingsTab");
    app.change("HighFirstSwitch", "on", true, "toggled");
    expect(app.saved("$cloud:Store.tasks")).toEqual([
      { title: "Water the plants", notes: "", list: "Personal", priority: "Normal", done: true },
    ]);
    expect(app.saved("$saved:Store.highFirst")).toBe(true);
    expect(app.saved("$cloud:Store.highFirst")).toBeUndefined();

    app.restart();
    expect(app.subscene).toBe("Tasks");
    expect(rows()).toEqual(["Water the plants · Personal"]);
    expect(checks()).toEqual([true]);
    app.press("SettingsTab");
    expect(app.prop("HighFirstSwitch", "on")).toBe(true);

    app.press("ResetButton");
    expect(text("DialogTitle")).toBe("Erase everything?");
    app.press("DialogConfirm");
    expect(app.subscene).toBe("Settings");
    expect(text("ToastText")).toBe("Everything erased");
    expect(app.prop("HighFirstSwitch", "on")).toBe(false);
    app.restart();
    expect(rows()).toEqual([]);
    expect(app.errors).toEqual([]);
  });

  test("a list typed in the picker is made in the dialog, picked, saved, and shown in the filters", () => {
    const { app, shown, text, rows, edit, addTask, spawnedIn, pressIn } = open();
    const chips = () => spawnedIn("ListFilters", "ListFilter", "ListFilter", "text");
    expect(chips()).toEqual(["Personal", "School", "Work"]);
    addTask("Read chapter 4", "School");
    edit(0);
    app.change("ListInput", "search", "Books", "searched");
    app.press("CreateOption");
    expect(shown("NewListDialog")).toBe(true);
    expect(app.prop("ListNameInput", "value")).toBe("Books");
    app.press("BlueSwatch");
    expect(app.submitForm("ListForm")).toEqual([]);
    app.wait(0.1);
    expect(shown("NewListDialog")).toBe(false);
    expect(app.prop("ListInput", "value")).toBe("Books");
    expect(app.saved("$cloud:Store.lists")).toContainEqual({ name: "Books", color: "#2b5c9e" });
    app.submitForm("EditForm");
    expect(rows()).toEqual(["Read chapter 4 · Books"]);
    addTask("Call grandma");
    expect(chips()).toEqual(["Personal", "School", "Work", "Books"]);

    pressIn("ListFilters", "ListFilter", 3, "ListFilter");
    expect(rows()).toEqual(["Read chapter 4 · Books"]);
    pressIn("ListFilters", "ListFilter", 1, "ListFilter");
    expect(text("EmptyTitle")).toBe("No tasks in School");
    pressIn("ListFilters", "ListFilter", 1, "ListFilter");
    expect(rows()).toHaveLength(2);
    expect(app.errors).toEqual([]);
  });

  test("Settings renames and deletes lists, and their tasks go with them", () => {
    const { app, shown, text, rows, addTask, spawnedIn, pressIn } = open();
    addTask("Essay", "School");
    addTask("Slides", "Work");
    app.press("SettingsTab");
    const names = () => spawnedIn("ListRows", "ListRow", "ListLabel", "text");
    pressIn("ListRows", "ListRow", 1, "ChangeList");
    expect(app.prop("ListNameInput", "value")).toBe("School");
    app.type("ListNameInput", "Work");
    app.submitForm("ListForm");
    expect(app.prop("ListNameInput", "error")).toBe("You already have a list with this name.");
    app.type("ListNameInput", "University");
    app.submitForm("ListForm");
    app.wait(0.1);
    expect(names()).toEqual(["Personal", "University", "Work"]);

    pressIn("ListRows", "ListRow", 2, "RemoveList");
    expect(shown("DeleteList")).toBe(true);
    expect(text("DeleteListText")).toBe("Its tasks move to Personal.");
    app.press("DeleteListCancel");
    app.wait(0.1);
    expect(shown("DeleteList")).toBe(false);
    expect(names()).toHaveLength(3);
    pressIn("ListRows", "ListRow", 2, "RemoveList");
    app.press("DeleteListConfirm");
    app.wait(0.1);
    expect(names()).toEqual(["Personal", "University"]);
    app.press("TasksTab");
    expect(rows()).toEqual(["Essay · University", "Slides · Personal"]);
    pressIn("ListFilters", "ListFilter", 1, "ListFilter");
    expect(rows()).toEqual(["Essay · University"]);
    expect(app.errors).toEqual([]);
  });

  test("the Edit page with nothing to edit goes back to the list", () => {
    const project = make();
    const edit = project.scenes.find((s) => s.name === "Edit")!;
    const app = new AppUnderTest({ ...project, main: edit.id });
    expect(app.scene).toBe("App");
    expect(app.errors).toEqual([]);
  });
});
