interface Description {
  text: string;
  /** Added after `text` in the block's tooltip only. */
  tip?: string;
  /** Added after `text` in the add-block menu only. */
  menu?: string;
}

const GLOBAL = "A variable every event handler and function in this script can use.";
const STORAGE = "Data that's still there the next time the app runs, kept under text keys.";
const SOUND_TIP = "Add sounds in its Audio modifier.";

// Keyed by block type, plus a few keys for menu entries and tooltip states without a block of their own.
const DESCRIPTIONS = {
  // Events
  sp_when_started: { text: "Runs when the scene starts." },
  sp_when_key: {
    text: "Runs every time a key or shortcut is pressed, or let go, while the app runs.",
    tip: "Mod is ⌘ on a Mac and Ctrl everywhere else.",
  },
  sp_when_frame: {
    text: "Runs once every frame while the app runs, about 60 times a second. `delta` is the seconds since the last frame: multiply a speed by it to move the same amount on any screen.",
  },
  sp_when_subscene_starts: {
    text: "Runs each time the Subscenes node shows a subscene, fresh: at the start and after next subscene, restart subscene or switch to subscene.",
  },
  sp_when_cloned: { text: "Runs in each new clone of this node, as soon as it's made." },
  sp_when_signal: { text: "Runs every time this node sends this signal." },
  sp_when_copy_signal: {
    text: "Runs every time any copy of this prefab sends this signal, both the copies placed in the scene and the ones a script spawns. The first input is the copy that sent it.",
    tip: "Drag the copy into a “field of” block to read its public variables.",
  },

  // Functions and variables
  sp_function: {
    text: "A named set of blocks you can run from anywhere. Name it and add inputs right on the block.",
    tip: "+ adds an input; click an input to change it, or drag it out to use it.",
  },
  sp_param: {
    text: "An input of this function. Drag it out to use its value, or click it to change it.",
  },
  sp_let: { text: "Local variable. Only the blocks below it can use it." },
  sp_global: { text: GLOBAL },
  sp_global_public: {
    text: "Public variable. It shows in the Inspector, where each node with this script can start it at a different value.",
  },
  sp_global_saved: { text: "It keeps its value the next time the app runs." },
  sp_global_static: {
    text: "Static: every node running this script shares one value, clones too, and other scripts read it from the class.",
  },
  sp_global_kept_off: {
    text: "It keeps its value the next time the app runs. The extension that keeps it somewhere else too is off, so for now it's only saved on this device.",
  },
  create_variable: { text: `${GLOBAL} It appears on the canvas and in Outline.` },
  create_storage: { text: `${STORAGE} It appears in Outline.` },
  create_record: {
    text: "A new kind of value made of named fields, like a Goal with a name and a streak.",
  },
  sp_set: { text: "Change a variable." },
  sp_set_field: { text: "Change a field of a record." },
  sp_set_index: { text: "Change the item at a position in a list. The first item is at 0." },
  sp_field: { text: "A field of a record." },
  sp_index: { text: "The item at a position in a list. The first item is at 0." },
  sp_list: { text: "A new list. Right-click it to add or remove items." },
  sp_conditional: {
    text: "One of two values: the first when the condition is true, otherwise the second.",
    menu: "In code, `condition ? a : b`.",
  },

  // Nodes
  sp_set_prop: {
    text: "Change a property of a node in the scene.",
    menu: "The preview shows it right away.",
  },
  sp_prop: { text: "A property of a node in the scene, like a label's text." },
  sp_node_call: { text: "Tell a node in the scene to do something, like submit a Form." },
  sp_shake: {
    text: "Shake what a camera shows for some seconds, less and less, like when something explodes. The first number is how many pixels it moves at first. It stays still for people who turned on Reduce Motion.",
  },
  sp_tween: {
    text: "Change a number property of a node smoothly over some seconds, while the script goes on. Fade it with opacity, slide it with position.x and position.y, grow it with scale.x and scale.y.",
  },
  sp_tween_wait: {
    text: "Change a number property of a node smoothly over some seconds, then go on. Fade it with opacity, slide it with position.x and position.y, grow it with scale.x and scale.y.",
  },
  sp_spawn: {
    text: "Place a copy of a scene in this one while the game runs, like a coin or an enemy. Its scripts run.",
  },
  sp_spawn_in: {
    text: "Place a copy of a scene inside a node, after what's already in it, like a row in a list. Its scripts run.",
    tip: "Right-click it to set the copy's public variables. “clear” takes the copies out again.",
  },
  sp_is_a: {
    text: "Whether the node with this name is a placed copy of the prefab, like `other` in “when touched”.",
  },
  sp_start_sound: {
    text: "Start one of this node's sounds and go straight on to the next block.",
    tip: SOUND_TIP,
  },
  sp_play_sound: {
    text: "Play one of this node's sounds and wait until it ends before the next block.",
    tip: SOUND_TIP,
  },
  sp_stop_sound: { text: "Stop one of this node's sounds." },

  // Scenes and subscenes
  sp_change_scene: {
    text: "Go to another scene in place of this one. Its “when Run clicked” handlers run.",
  },
  open_page: {
    text: "Show a page in place of this one. Its “when Run clicked” handlers run.",
  },
  sp_next_subscene: { text: "Show the next subscene, fresh. On the last one, it does nothing." },
  sp_restart_subscene: { text: "Show this subscene again, fresh: everything in it starts over." },
  sp_switch_subscene: {
    text: "Show one of this scene's subscenes, fresh: pick it by name, or give its number counting from 1.",
  },
  sp_switch_subscene_with: {
    text: "Show one of this scene's subscenes with the transition picked here instead of its Subscenes node's. The node's time and other options still apply.",
  },
  sp_change_scene_with: {
    text: "Go to another scene with the transition picked here instead of the scene's. Its time and other options still apply.",
  },

  // Control
  sp_if: { text: "Run the blocks inside only when the condition is true." },
  sp_if_else: { text: "Run one set of blocks or the other." },
  sp_repeat: { text: "Run the blocks inside a number of times." },
  sp_while: { text: "Run the blocks inside while the condition is true." },
  sp_for_each: { text: "Run the blocks inside once for every item in a list." },
  sp_count: {
    text: "Run the blocks inside once for each number, with the number to use in them.",
    tip: "“To” includes the last number, “until” stops before it, and “down to” counts backward.",
  },
  sp_break: { text: "End the nearest loop and go on with what's after it." },
  sp_continue: { text: "Skip the rest of this round of the nearest loop and start the next one." },
  sp_forever: { text: "Run the blocks inside every frame, forever." },
  sp_return: {
    text: "Stop the event handler or function here. A function can give back a value: right-click to add or remove one.",
  },
  sp_clone: {
    text: "Makes a copy of this node, or another one in the scene, with separate variables. The copy runs its “when I start as a clone” handlers.",
  },
  sp_delete_clone: {
    text: "Removes this clone, or this copy made by spawn, and stops its scripts. Does nothing on other nodes.",
  },
  sp_comment: {
    text: "A note for people reading the code; it doesn't run.",
    menu: "Type `// your note` to fill it in.",
  },

  // Classes
  sp_class: {
    text: "A kind of object with fields and methods.",
    tip: "Make one with “new”. Right-click to extend another class.",
    menu: "Most programs don't need one: records and functions cover a lot.",
  },
  sp_class_field: {
    text: "A value each object keeps. Leave the value empty to set it in the constructor.",
    tip: "A static one belongs to the class.",
  },
  sp_class_field_static: { text: "A value the class keeps, shared by every object." },
  sp_method: {
    text: "A function each object has. Inside it, `this` is the object.",
    tip: "A static one belongs to the class.",
  },
  sp_method_static: { text: "A function that belongs to the class, not to an object." },
  sp_method_abstract: {
    text: "A method with no code. Each class that extends this one has to have it.",
  },
  sp_constructor: {
    text: "Runs when an object is made with `new`, which takes its inputs.",
  },
  sp_super: { text: "Runs the constructor of the class this one extends. It comes first." },
  sp_this: { text: "The object this method or constructor is running for." },
  sp_parent: {
    text: "Runs the method of the class this one extends, not the one that replaces it.",
  },
  sp_new: { text: "A new object made from a class. Its constructor runs first." },
  sp_static_field: { text: "A static field: one value the class keeps, shared by every object." },
  sp_set_static: { text: "Change a static field, shared by every object of the class." },
  sp_method_call: { text: "Run a method on an object." },
  sp_static_call: { text: "Run a static method: one that belongs to the class, not an object." },
} satisfies Record<string, Description>;

export type DescribedBlock = keyof typeof DESCRIPTIONS;

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ");

/** Block text for an app says page and subpage where a game says scene and subscene. */
export function appWords(text: string, app: boolean | undefined): string {
  if (!app) return text;
  return text
    .replaceAll("subscene", "subpage")
    .replaceAll("Subscene", "Subpage")
    .replaceAll("scene", "page")
    .replaceAll("Scene", "Page");
}

/** Plain text for a Blockly tooltip, without the backticks the add-block menu renders as code. */
export function blockTooltip(key: DescribedBlock, app?: boolean): string {
  const d: Description = DESCRIPTIONS[key];
  return appWords(join(d.text, d.tip).replaceAll("`", ""), app);
}

/** Markdown for an add-block menu entry. */
export function blockDoc(key: DescribedBlock, app?: boolean): string {
  const d: Description = DESCRIPTIONS[key];
  return appWords(join(d.text, d.menu), app);
}
