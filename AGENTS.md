# Sprocket

A studio for learning real software engineering, in blocks or code. Read the pages in `apps/docs/content/docs/development` first: how it's built, and the decisions behind it. A larger decision goes in `decisions.mdx` there. "ADR 0043" in a comment names an older record, which only the owner has. The shared work list is `docs/TODO.md` in the private repository beside this one (`../proprietary`), which only the team has, beside the plans that are still active. It holds only open work: when you finish an item, delete it there and add it to `.vault/todo-history.md`, which isn't committed, with any notes.

## Layout

- `apps/studio`: the editor (TanStack Start on Void, React, Blockly, dockview). Port 3001. `src/editor` is split by area (`canvas`, `sidebar`, `shell`, `scene`, `projects`, `panels`); components used across areas go in `src/ui`. `src/course` is the built-in Academy extension, online and account-only: lessons are data (`docs/course-authoring.md` in the lessons repository), never code, and only the server grades them.
- `apps/site`: the marketing site, Academy's course pages, and accounts (TanStack Start on Void, ADR 0080). Port 3000. It is the account server: Better Auth, sign-in, Account and organization pages; the studio asks it who is signed in (ADR 0034). It uses `@sprocket/ui` and is dark only; the course pages read the outline from `@sprocket/course`. Every page has the header in `src/lib/Header.tsx` and starts at its left edge, except those under `/dashboard`, which have the sidebar in `src/lib/dashboard/DashboardShell.tsx` (ADR 0105). Staff write news at `/staff/news` (ADR 0104). Pages load through server functions in their route file; `src/lib/server` and `db` never reach the browser. A server function tells the page what went wrong only with `PageError`, `notFound`, or `redirect`. Staff pages are under `/dashboard/staff`, and everything they load or do starts with `staffOnly()`.
- `apps/docs`: the developer docs at docs.sprocket.ethen.net (Fumadocs on TanStack Start on Void, ADR 0046). Port 3002. MDX pages in `content/docs` cover all of Sprocket: mark what isn't built with `status: planned` (a page) or `<Planned>` (a section), which only `vp dev` shows; `<Playground>` examples run and `vpr docs#test` checks them. The API reference is type tables generated from `packages/lang` at build time, and examples import `@sprocket/ui`.
- `apps/rooms`: the multiplayer rooms server (a native Void app, ADR 0061). Port 3003. One typed WebSocket route, `routes/rooms/[code].ws.ts`; Void only runs those in native apps, so it isn't part of the studio. `ROOMS_OFF` turns it off. `routes/matches` runs a shared project's server scripts, with no player as host (ADR 0067); the studio gives it the scripts and time, and `MATCHES_OFF` turns only that off.
- `apps/desktop`: the Tauri desktop app. In development it loads the studio from port 3001, and its build bundles the studio's desktop build. `vp run appdev` runs it with the dev servers (needs Rust).
- `packages/lang`: the program tree, type checker, interpreter, TypeScript printer, and extension API.
- `packages/ui`: the studio's shadcn/ui components (ui-sdk-mira, [ui-sdk](https://ui-sdk.dev), Remix Icon), Blockly chrome, forms.
- `packages/devtools`: the dev tools all three web apps use: the Vite plugin that pauses hot updates, and the Sprocket devtools panel in the site and docs. The studio has its own, larger panel in `src/devtools`.
- `packages/multiplayer`: what rooms say (`protocol.ts`), the client games use (`client.ts`), and the room's rules (`room.ts`, which `apps/rooms` runs), and matches, where the project's scripts decide (`match.ts`). `blocks.ts` has Networking's blocks, because the server checks scripts with them. `serve.ts` runs the same rules on Node for people with their own server; `vpr multiplayer#build` writes it to `apps/docs/public/rooms-server.mjs`, so run that after changing a rule. The studio's Networking extension (web requests, connections, and rooms) is `apps/studio/src/networking`. Its tools are tabs in the built-in Devtools extension (`apps/studio/src/extensions/devtools`, ADR 0062), which holds any extension panel with the location `devtools`; `apps/studio/src/devtools` is a different thing, for working on Sprocket itself.
- `packages/safety`: checks for text that other people see, and the SVG cleaner (ADR 0078). Anything new that people write in public goes through `publicTextProblem` on the server; only servers import `@sprocket/safety/text`. The text checks, the free chat check, and what reports weigh are simple versions here. Our servers and tests swap in the full ones from the private repository (`packages/safety/vite.ts`), so a change to one of those files usually belongs there, with the same exports.
- `packages/course`: the course outline, the lesson schema, and links between the studio and the site.
- Templates are code in `apps/studio/src/project/games` and `apps`, so the tests cover them. Their art, sounds, and fonts are in `../proprietary/templates`, and `scripts/templates` packs both into the `.sprocket` files that New Project downloads: the dev server when it's asked, and a deploy into the studio's storage.
- Academy's lessons are not here. They are in a private repository beside this one, `../proprietary`, with every test that has an answer in it; `apps/studio`'s tests run those too when the folder exists. The studio serves lessons from D1, and only its server sees checks, answers, and solutions (ADR 0036). After any change to a lesson, always run `vp run lessons:local` so the local studio has it. A worktree uses `../proprietary/.claude/worktrees/<same name>` when it exists. Never put an answer in this repository: the commit hook (`scripts/lessons/check.ts`) refuses one, and `vpx scripts/lessons/check.ts --all` checks every file. `vp run deploy` (`scripts/deploy.ts`) ships production: checks, tests, and builds, then the rooms server, studio, site, and docs, then every lesson. When a step fails, it asks whether to try again, stop, or sometimes continue. In CI it stops. If an app still fails, the ones before it are rolled back. Database migrations aren't, so a migration only adds. A new WebSocket route in `apps/rooms` adds a Durable Object class, so deploy rooms once by itself first with `vp exec void deploy --platform cloudflare --atomic`; it can't be rolled back past that. App code never imports the lessons. `vp run release` (`scripts/release.ts`) releases the newest version in `../proprietary/CHANGELOG.md`: it asks about uncommitted changes in both repositories, then deploys, pushes `nightly` and `main`, and publishes the GitHub release. `--dry-run` only looks.

## Dev log

`vp run dev` and `vp run appdev` write the output of every dev server to `logs/dev.log` in the repo root, and each run starts the file again. Read it to see server errors. The servers are usually running already, so read the log before you start a second copy, because a second run also replaces the file.

## Secrets

`vp run secrets` copies the values that are the same everywhere from each app's `.env` to production (`vp run secrets STAFF_EMAILS` for one, `vp run secrets --dry-run` to only look). Each value it sends redeploys that app at once, with the code that is live now. `scripts/secrets.ts` lists their names. Never add `BETTER_AUTH_SECRET`, `GITHUB_APP_TOKEN_KEY`, `APPS_SECRET`, `MATCHES_SECRET`, or `BETTER_AUTH_URL` to it, and don't run `void secret sync .env`.

## Conventions

- Run everything with `vp`. A package's script is `vpr <pkg>#<script>` (for example `vpr studio#check`). Install with `vp install` and `vp add`, and run package binaries with `vpx` or `vp exec`, never pnpm, npx, or pnpm dlx.
- Before using ui-sdk, follow the ui-sdk skill if it's installed, and read `packages/ui/node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `docs/core.md` there by heading, and read `rendering.md` next to it.
- Add studio UI components with the shadcn CLI in `packages/ui`, never by hand. Text colors are named `-fg` here, so rename `-foreground` in what the CLI writes.
- Settings icons: `RiSettings3Line` is Sprocket settings, `RiSettings4Line` the Quick Settings menu, `RiSettingsLine` a scene's, template's or project's settings. Don't use them for anything else.
- Pick UI colors from the theme tokens: `apps/docs/content/docs/development/design-tokens.mdx` says which one does which job.
- Names in the language are verbose and say exactly what they mean (`isTemplateOf`, not `isA`).
- UI text uses the plain wording apps use ("No matches"), and real terms ("Type", "Returns").
- The React Compiler is on: don't name a hook-like method `use` (`x.use()` is treated as React's `use`).
- Everything a person can do in the studio is a command, so the palette, menus, and Keyboard Shortcuts share it. Add it to a list that `COMMANDS` includes (`editor/shell/commands.ts`, or `gitCommands.ts`, `nodeCommands.ts`, `fileCommands.ts`, `studioCommands.ts` by area), then show it in a menu with `<CommandMenuItem>` or, in the menu bar, `byId`; never write its title, icon, or action again. A menu for the row someone clicked keeps its own items, but the same action on the selection is a command.
- Delete files, scenes, styles, folders, and Backpack items through `editor/shell/deleteFiles.ts`, which offers Undo in a toast (ADR 0111). A new kind of file or item goes in `projectItems` (`editor/shell/projectSearch.ts`), or ⌘P doesn't find it.
- In development, `window.__SPROCKET_AGENT__` works the studio without a mouse: `snapshot()` reads what's on screen, `act()` uses it, `commands()` lists every command, and `run(id)` runs one. It never ships: a build that has it fails.
- A command that returns a promise keeps the palette open, with a spinner, until it settles, and shows its error there. A panel that takes files dropped on it calls `takeFiles` (`panels/assets/useFileDrop.ts`), or the window opens them.
- Keep comments rare: a short line where the why isn't obvious, nothing that restates the code.
- Blocks follow TurboWarp's scratch-gui conventions; every dropdown is searchable; nothing that means something floats loose on the canvas.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
