# @sprocket/ui

Sprocket's design system, shared by the studio and the marketing site: shadcn/ui
components on ui-sdk (ui-sdk-mira, from the preset `b3XotzRGmA`), Remix Icon, the theme, and motion.
Exported from source; apps import `@sprocket/ui/globals.css` and
`@sprocket/ui/chrome/<name>`.

## Adding a component

Run the shadcn CLI here, never hand-roll a lookalike:

```sh
cd packages/ui && pnpm dlx shadcn@4.23.0 add <component>
```

Then swap its enter/exit animation classes (`data-open:animate-in`, `zoom-in-95`, …)
for the motion utility below that fits.

## Motion

macOS-style: things appear **immediately** and only their leaving is animated.
`src/styles/motion.css` has one utility per kind of movement:

| Utility           | For                                             |
| ----------------- | ----------------------------------------------- |
| `motion-hover`    | Hover, focus, and press feedback.               |
| `motion-popup`    | Menus, selects, popovers, tooltips, comboboxes. |
| `motion-dialog`   | Centered dialogs.                               |
| `motion-fade`     | Backdrops and anything that only fades.         |
| `motion-collapse` | Collapsible panels.                             |
| `motion-reorder`  | Rows that make room in a sortable list.         |

All motion stops with the device's reduced-motion setting or `data-motion="reduce"`
on `<html>` (the studio's View › Reduce motion).

## ui-sdk, not Radix or Base UI

Read `node_modules/@ui-sdk/react/docs/llms.txt` before you build with it.

- Compose with `render={<Button />}`, not `asChild`.
- Menu items use `onClick`. `closeOnSelect={false}` keeps the menu open.
- A part always keeps its own `data-slot` (`menu-content`, `tabs-tab`), even if you pass one, so mark an element of yours with another attribute. The selected tab has `data-selected`: write `data-[selected]:`, because shadcn's `data-selected:` only matches `"true"`.
- To stop a part from handling a key or a press, call `event.preventDefault()` in your handler. It runs first.
- Popups go in the body of the window that they're in (`usePopupContainer`), and in the browser's top layer. `z-index` does nothing for them.
- To highlight a row from code, use `createComboboxController()`.
- A closed tooltip isn't in the page. `TooltipTrigger` puts it there on hover or focus, unless the trigger takes its name from it. Give an icon button an `aria-label`.
- `Matched` marks the part of a text that a search found, and `lib/match` ranks results.
- `NumberField` keeps typed numbers as they are. ui-sdk alone moves them to the nearest step.
- `Pages` (`chrome/pages`) shows one page at a time in a dialog or menu, slides between them, and moves focus. Give it the `page`, and `onBack` on every page but the first. It knows which way is back.
- Open a dialog from inside another one, not from a list of dialogs beside it, and the one below steps back (`data-nested-open`).

## Lists, drags, and toolbars

- `chrome/row-list` is a list, tree, or grid that people pick from (ADR 0112): `<RowList mode="multiple" value onValueChange>` with a `<RowListItem value>` for each row. Its element scrolls. Add `lasso` for a box drawn from empty space, `layout="grid"` for tiles that wrap, and `rows` with `rowHeight` to render only the rows in view. `onItemKeyDown` runs before the list's own keys.
- `hooks/use-virtual` renders only the rows in view, for a list with keys of its own.
- `lib/carry` drags things out of a list. It sends `dragover` and `drop` to what's under the pointer, so give a target the handlers it would have for the browser's drags.
- A list has one `ContextMenu`. `onTarget` says what was pressed before it opens.
- `chrome/toolbar` has one tab stop. Use `ToolbarButton` for each button, also as a menu's trigger: `<DropdownMenuTrigger render={<ToolbarButton />}>`.
- `chrome/inline-edit` edits a name where it shows. Its `problem` says why a name can't be used.

## Canvases

- `chrome/canvas-frame` is a frame that pans and zooms (ADR 0114): make its view with `useCanvasView`, place things in it with `px()`, and put `ZoomControls` in its corner.
- `hooks/use-canvas-drags` has every drag on a canvas: `move`, `resize`, `draw`, `lasso`, `span`, and `follow`. Show each step yourself, and save once in `onMove`, `onResize`, or `onSelect`.
- `hooks/use-connector` draws lines between ports, with the pointer or the keyboard, for a canvas like a workflow.
- `chrome/image-cropper` picks a part of a picture. Pass `pixelated` for pixel art.
- `pickFiles` (`chrome/file-input`) opens the file picker from code, and gives no files when it's canceled.
- `SegmentedControl` is for up to four short choices. Use a `Select` for more, or for long names.
- `UndoHistory` (`lib/undo`) is ui-sdk's undo stack for edits that belong together, can be listed, or can be forgotten.
