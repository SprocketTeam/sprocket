import type { Project, Scene } from "../model.ts";
import { button, column, label, row } from "../menus.ts";
import { files, fonts } from "../templateAssets.ts";
import {
  addStyles,
  autoload,
  node,
  organize,
  place,
  projectOf,
  scene,
  withCode,
  withSounds,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";

const INK = "#1c2430";
const MUTED = "#667085";
const PAGE = "#eef1f6";
const BLUE = "#2f62e6";
const PALE = "#dbe5fe";

const sound = files("timer", { done: ["mp3", 19479] });

const PRESETS = [1, 5, 10, 25];

/** Timer: one page. The time, the buttons under it, and the presets share a Countdown. */
export function timerApp(): Project {
  const components = { id: newId(), name: "Components" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };

  const presetRoot = withCode(
    withStyle(button("Preset", "5 min"), "Preset"),
    `export default class Preset extends Button {
  public minutes: number = 5;

  private mark(): void {
    let picked: boolean = Countdown.total === this.minutes * 60;
    this.background = picked ? "${PALE}" : "#ffffff";
    this.color = picked ? "${BLUE}" : "${INK}";
  }

  private start() {
    this.text = String(this.minutes) + " min";
    this.mark();
  }

  private update(delta: number) {
    this.mark();
  }

  @on(Preset.pressed)
  private onPressed() {
    Countdown.running = false;
    Countdown.total = this.minutes * 60;
    Countdown.left = Countdown.total;
  }
}`,
  );
  const preset: Scene = { ...scene("Preset", presetRoot), folder: components.id };
  const presets = node(
    "Grid",
    "Presets",
    { columns: PRESETS.length, gap: 10 },
    PRESETS.map((minutes) => ({
      ...place(preset, `Preset${minutes}`, { text: `${minutes} min` }),
      fields: { [presetRoot.scripts![0]!]: { minutes } },
    })),
  );

  const display = withCode(
    column(
      "Display",
      [
        withStyle(label("Status", "", { horizontalAlign: "center" }), "Status"),
        row(
          "Time",
          [
            withStyle(
              button("LessButton", "", { icon: "subtract-line", alt: "One minute less" }),
              "Round",
            ),
            label("TimeText", "5:00", {
              fontSize: 70,
              fontWeight: "semibold",
              horizontalAlign: "center",
              lineHeight: 1,
              letterSpacing: -2,
              expand: true,
            }),
            withStyle(
              button("MoreButton", "", { icon: "add-line", alt: "One minute more" }),
              "Round",
            ),
          ],
          { gap: 4 },
        ),
        node("ProgressBar", "Progress", {
          value: 300,
          max: 300,
          height: "10",
          fillColor: BLUE,
          background: PALE,
        }),
      ],
      { gap: 20 },
    ),
    `onFrame((delta: number) => {
  let seconds: number = Math.floor(Countdown.left + 0.99);
  let rest: number = seconds % 60;
  TimeText.text = String(Math.floor(seconds / 60)) + (rest < 10 ? ":0" : ":") + String(rest);
  Progress.max = Countdown.total;
  Progress.value = Countdown.left;
  LessButton.disabled = Countdown.left <= 60;
  MoreButton.disabled = Countdown.total >= 5940;
  if (Countdown.left <= 0) {
    Status.text = "Time's up";
  } else if (Countdown.running) {
    Status.text = "Running";
  } else {
    Status.text = Countdown.left < Countdown.total ? "Paused" : "";
  }
  Status.color = Countdown.left <= 0 ? "${BLUE}" : "${MUTED}";
});

LessButton.pressed.listen(() => {
  Countdown.total = Countdown.total - 60;
  Countdown.left = Countdown.left - 60;
});

MoreButton.pressed.listen(() => {
  // After the time is up, adding a minute starts from 0:00.
  Countdown.total = Countdown.left <= 0 ? 60 : Countdown.total + 60;
  Countdown.left = Countdown.left + 60;
});`,
  );

  const controls = withCode(
    withSounds(
      row(
        "Controls",
        [
          withStyle(button("StartButton", "Start", { width: "50%", expand: true }), "Main Button"),
          button("ResetButton", "Reset", { width: "50%", expand: true, disabled: true }),
        ],
        { gap: 10 },
      ),
      ["done", sound.ref("done")],
    ),
    `onFrame((delta: number) => {
  if (Countdown.running) {
    Countdown.left = Math.max(0, Countdown.left - delta);
    if (Countdown.left <= 0) {
      Countdown.running = false;
      self.audio.play("done");
    }
  }
  if (Countdown.running) {
    StartButton.text = "Pause";
  } else if (Countdown.left > 0 && Countdown.left < Countdown.total) {
    StartButton.text = "Resume";
  } else {
    StartButton.text = "Start";
  }
  ResetButton.disabled = Countdown.left === Countdown.total;
});

StartButton.pressed.listen(() => {
  if (Countdown.left <= 0) {
    Countdown.left = Countdown.total;
  }
  Countdown.running = !Countdown.running;
});

ResetButton.pressed.listen(() => {
  Countdown.running = false;
  Countdown.left = Countdown.total;
});`,
  );

  const page = scene(
    "Timer",
    column(
      "Timer",
      [
        node("Heading", "Title", {
          text: "Timer",
          level: "1",
          fontSize: 28,
          horizontalAlign: "center",
        }),
        withStyle(column("Card", [display, controls], { gap: 28 }), "Card"),
        presets,
      ],
      { maxWidth: 460, gap: 20, paddingX: 20, paddingY: 32, justify: "center" },
    ),
    { title: "Timer", background: PAGE },
  );

  return organize(
    addStyles(
      projectOf(
        "app",
        { font: fonts.ref("outfit") },
        {
          main: page.id,
          scenes: [page, preset],
          folders: [components, sounds, font],
          assets: [...sound.assets(sounds.id), ...fonts.assets(font.id, ["outfit"])],
          files: [
            autoload(
              "Countdown",
              `// Both are in seconds.
let total: number = 300;
let left: number = 300;
let running: boolean = false;`,
            ),
          ],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            background: PAGE,
            color: INK,
            fontSize: 17,
            fontWeight: "medium",
            borderRadius: 14,
            paddingX: 12,
            paddingY: 14,
          },
        },
        { name: "Main Button", props: { background: BLUE, color: "#ffffff" } },
        { name: "Preset", props: { background: "#ffffff", width: "100%", fontSize: 16 } },
        {
          name: "Round",
          props: {
            width: "48",
            alignSelf: "center",
            height: "48",
            borderRadius: 24,
            fontSize: 24,
            lineHeight: 1,
            paddingX: 0,
            paddingY: 0,
          },
        },
        { name: "Text", types: ["Label", "Heading"], props: { color: INK } },
        { name: "Status", props: { color: MUTED, fontSize: 18, fontWeight: "medium" } },
        {
          name: "Card",
          props: {
            background: "#ffffff",
            borderRadius: 24,
            paddingX: 24,
            paddingY: 28,
            shadow: "small",
          },
        },
      ],
    ),
  );
}
