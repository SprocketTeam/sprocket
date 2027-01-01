import type { AppDetails } from "../appDetails.ts";
import { embedSize, websiteFiles, type ExportedFiles, type ExportInput } from "./website.ts";
import { icnsOf, icoOf, macIcon, pngOf } from "./icons.ts";
import { markdownText, slug, tomlString } from "./text.ts";

/** The same as `apps/desktop`; a test keeps them in step. */
export const TAURI = { cli: "2.12.4", tauri: "2.12", build: "2.7", opener: "2" };

// Android makes a Java package from the ID, so these can't be parts of it.
const JAVA_WORDS = new Set(
  "abstract as assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for fun goto if implements import in instanceof int interface is long native new null object package private protected public return short static strictfp super switch synchronized this throw throws transient true try typealias typeof val var void volatile when while".split(
    " ",
  ),
);

export function identifierProblem(id: string): string | undefined {
  const parts = id.split(".");
  if (parts.length < 2 || parts.length > 6 || id.length > 100)
    return "Write the app identifier with dots between its parts, like com.name.game.";
  const wrong = parts.find((part) => !/^[a-z][a-z0-9]*$/i.test(part));
  if (wrong !== undefined)
    return "Each part of the app identifier has to start with a letter and have only letters and numbers.";
  const word = parts.find((part) => JAVA_WORDS.has(part.toLowerCase()));
  if (word)
    return `The app identifier can't have ${word} as a part, because Android keeps that word.`;
  if (parts.at(-1)!.toLowerCase() === "app")
    return "The app identifier can't end in .app on a Mac.";
  return undefined;
}

const idPart = (text: string, fallback: string) => {
  const part = slug(text, fallback).replaceAll("-", "").slice(0, 30);
  return JAVA_WORDS.has(part) || part === "app" ? `${part}1` : part;
};

/** The ID to start from: com.<author>.<name>. */
export const suggestedIdentifier = (details: Pick<AppDetails, "name" | "author">) =>
  `com.${idPart(details.author, "example")}.${idPart(details.name, "myapp")}`;

/** A name Windows, macOS, and Linux all take for a file. */
export function productName(name: string) {
  const clean = name
    .replace(/['’]/g, "")
    .replace(/[\\/:*?"<>|%$`&;!#{}\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s-]+|[.\s]+$/g, "")
    .slice(0, 60)
    .trim();
  return !clean || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? "My App" : clean;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const MAIN_RS = `// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    app_lib::run()
}
`;

const LIB_RS = `use tauri::{webview::NewWindowResponse, Url, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

// The window only shows the app; links to anywhere else open in the browser.
fn is_app(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" => true,
        // \`npm run dev\` serves the app from a port on this computer or network.
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                || (cfg!(debug_assertions) && url.port().is_some())
        }
        _ => false,
    }
}

fn open_outside(app: &tauri::AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let on_nav = app.handle().clone();
            let on_new = app.handle().clone();
            WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .on_navigation(move |url| {
                    let inside = is_app(url);
                    if !inside {
                        open_outside(&on_nav, url);
                    }
                    inside
                })
                .on_new_window(move |url, _| {
                    open_outside(&on_new, &url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the app couldn't start");
}
`;

// Nothing typed by a person goes in here.
const WORKFLOW = `name: Build the apps

# Start it from the Actions tab with "Run workflow", or push a tag like v1.0.0.
on:
  workflow_dispatch:
  push:
    tags: ["v*"]

permissions:
  contents: read

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - name: macos
            runner: macos-latest
            args: --target universal-apple-darwin
            targets: aarch64-apple-darwin,x86_64-apple-darwin
          - name: windows
            runner: windows-latest
          - name: linux
            runner: ubuntu-22.04
    runs-on: \${{ matrix.runner }}
    steps:
      - uses: actions/checkout@v7
      - name: Install what Linux needs
        if: matrix.name == 'linux'
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf xdg-utils
      - uses: actions/setup-node@v7
        with:
          node-version: lts/*
      - name: Install Rust
        run: rustup toolchain install stable --profile minimal
      - name: Add both kinds of Mac
        if: matrix.name == 'macos'
        run: rustup target add aarch64-apple-darwin x86_64-apple-darwin
      - run: npm install
      - run: npm run build -- \${{ matrix.args }}
      - uses: actions/upload-artifact@v7
        with:
          name: \${{ matrix.name }}
          if-no-files-found: error
          path: |
            src-tauri/target/**/release/bundle/**/*.dmg
            src-tauri/target/**/release/bundle/**/*-setup.exe
            src-tauri/target/**/release/bundle/**/*.deb
            src-tauri/target/**/release/bundle/**/*.AppImage
`;

function readme(details: AppDetails) {
  const turned = details.orientation !== "any";
  return `# ${markdownText(details.name)}

This project makes a Mac, Windows, Linux, Android, and iPhone app. [Tauri](https://tauri.app) puts the files in \`website\` in a window. It was exported from Sprocket.

## Build it on GitHub

You don't need a Mac or a Windows PC for this, or Rust.

1. Make a repository on GitHub, and put everything in this folder in it. Include the \`.github\` folder, which file managers can hide.
2. Open **Actions**, pick **Build the apps**, and choose **Run workflow**.
3. When it finishes, open the run and download \`macos\`, \`windows\`, or \`linux\` under **Artifacts**.

GitHub limits how many minutes a private repository can use each month.

## Build it on your computer

A computer builds only its own kind of app. Install [Node.js](https://nodejs.org) and [what Tauri needs](https://tauri.app/start/prerequisites/), which includes Rust. Then run this in this folder:

\`\`\`sh
npm install
npm run dev
\`\`\`

\`npm run dev\` opens the app. This makes the installer:

\`\`\`sh
npm run build
\`\`\`

It's in \`src-tauri/target/release/bundle\`.

## Android

Install [Android Studio and the targets Tauri lists](https://tauri.app/start/prerequisites/#android). Then run:

\`\`\`sh
npm install
npm run tauri android init
npm run tauri icon src-tauri/icons/icon.png
npm run tauri android dev
\`\`\`

\`npm run tauri android build\` makes the app to publish, which has to be [signed](https://tauri.app/distribute/sign/android/).
${
  turned
    ? `
To keep it ${details.orientation}, add \`android:screenOrientation="${details.orientation}"\` to \`<activity\` in \`src-tauri/gen/android/app/src/main/AndroidManifest.xml\` after the \`init\` command.
`
    : ""
}
## iPhone and iPad

This needs a Mac with [Xcode and the targets Tauri lists](https://tauri.app/start/prerequisites/#ios). Run:

\`\`\`sh
npm install
npm run tauri ios init
npm run tauri icon src-tauri/icons/icon.png
npm run tauri ios dev
\`\`\`

To put it on someone else's phone, you need a paid [Apple Developer account](https://tauri.app/distribute/sign/ios/).

## Warnings when people open it

The apps aren't signed, so computers warn about them.

- **Mac:** macOS stops the app the first time. Open **System Settings › Privacy & Security** and choose **Open Anyway**.
- **Windows:** SmartScreen shows "Windows protected your PC". Choose **More info**, and then **Run anyway**.

Signing takes the warnings away. It needs a certificate from [Apple](https://tauri.app/distribute/sign/macos/) or [for Windows](https://tauri.app/distribute/sign/windows/), and both cost money.

## Change the app

Export the project from Sprocket again and replace the \`website\` folder. For a release, raise the version in \`src-tauri/tauri.conf.json\`. Don't change \`identifier\` after a release: computers and phones would treat it as another app, and people would lose what they saved.
`;
}

/** A Tauri project around the website, which makes desktop and phone apps. */
export async function tauriFiles(input: ExportInput): Promise<ExportedFiles> {
  const { details, project, icon } = input;
  const site = await websiteFiles(input);
  const { width, height } = embedSize(project);
  // The ending keeps it from being a name Cargo keeps for itself, like `test` or `build`.
  const name = `${slug(details.name, "my")}-app`;
  const files: ExportedFiles = {};
  for (const [path, data] of Object.entries(site)) files[`website/${path}`] = data;
  const shaped = macIcon(icon);
  const icons = "src-tauri/icons";
  files[`${icons}/icon.png`] = await pngOf(icon, 1024);
  files[`${icons}/32x32.png`] = await pngOf(icon, 32);
  files[`${icons}/128x128.png`] = await pngOf(icon, 128);
  files[`${icons}/128x128@2x.png`] = await pngOf(icon, 256);
  files[`${icons}/icon.ico`] = await icoOf(icon);
  files[`${icons}/icon.icns`] = await icnsOf(shaped);
  files["package.json"] = json({
    name,
    version: details.version,
    private: true,
    type: "module",
    scripts: { dev: "tauri dev", build: "tauri build", tauri: "tauri" },
    devDependencies: { "@tauri-apps/cli": TAURI.cli },
  });
  files["src-tauri/tauri.conf.json"] = json({
    $schema: "https://schema.tauri.app/config/2",
    productName: productName(details.name),
    version: details.version,
    identifier: details.identifier || suggestedIdentifier(details),
    build: { frontendDist: "../website" },
    app: {
      windows: [
        {
          label: "main",
          create: false,
          title: details.name,
          width: Math.min(1600, Math.max(480, width)),
          height: Math.min(1000, Math.max(360, height)),
          fullscreen: details.fullscreen === "start",
          ...(details.background && { backgroundColor: details.background }),
        },
      ],
      security: { csp: null },
    },
    bundle: {
      active: true,
      targets: ["app", "dmg", "nsis", "deb", "appimage"],
      icon: ["32x32.png", "128x128.png", "128x128@2x.png", "icon.icns", "icon.ico"].map(
        (file) => `icons/${file}`,
      ),
      ...(details.author && { publisher: details.author }),
      ...(details.description && { shortDescription: details.description }),
      // Signs it for this computer only. Without it, Macs say a downloaded app is damaged.
      macOS: { signingIdentity: "-" },
    },
  });
  files["src-tauri/Cargo.toml"] = `[package]
name = ${tomlString(name)}
version = ${tomlString(details.version)}
description = ${tomlString(details.description || details.name)}
authors = [${details.author ? tomlString(details.author) : ""}]
edition = "2021"
rust-version = "1.77.2"

[lib]
name = "app_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = ${tomlString(TAURI.build)}, features = [] }

[dependencies]
tauri = { version = ${tomlString(TAURI.tauri)}, features = [] }
tauri-plugin-opener = ${tomlString(TAURI.opener)}

[profile.release]
codegen-units = 1
lto = true
opt-level = "s"
strip = true
`;
  files["src-tauri/build.rs"] = "fn main() {\n    tauri_build::build()\n}\n";
  files["src-tauri/src/main.rs"] = MAIN_RS;
  files["src-tauri/src/lib.rs"] = LIB_RS;
  // The page asks nothing of Rust, so it gets no permissions.
  files["src-tauri/capabilities/default.json"] = json({
    $schema: "../gen/schemas/desktop-schema.json",
    identifier: "default",
    description: "What the app's window may do.",
    windows: ["main"],
    permissions: [],
  });
  files[".github/workflows/build.yml"] = WORKFLOW;
  files[".gitignore"] = "node_modules/\nsrc-tauri/target/\nsrc-tauri/gen/schemas/\n";
  files["README.md"] = readme(details);
  return files;
}
