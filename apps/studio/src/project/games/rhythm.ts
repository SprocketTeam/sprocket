import type { Project, PropValue, Scene, SceneNode } from "../model.ts";
import { button, column, label, over, pauseCode, row } from "../menus.ts";
import {
  addStyles,
  autoload,
  node,
  organize,
  place,
  projectOf,
  scene,
  shared,
  withCode,
  withSounds,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";
import { fonts } from "../templateAssets.ts";
import { art } from "./rhythmArt.ts";
import * as code from "./rhythmCode.ts";

const WIDTH = 960;
const HEIGHT = 540;
const NAVY = "#1c2033";
const PANEL = "#2d3452";
const LINE = "#4b5480";
const WHITE = "#ffffff";
const PALE = "#c5cbe6";
const YELLOW = "#ffcc00";
const DIM = "#0d1020cc";

type Picture = Parameters<typeof art.ref>[0];

const words = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) => node("Text2D", name, { text, x, y, size, color: WHITE, fontWeight: "semibold", ...rest });

const box = (
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  rest: Record<string, PropValue> = {},
) => node("Shape2D", name, { x, y, width, height, color, ...rest });

const sound = (name: Picture, rest = {}) => [name, art.ref(name), rest] as [string, string, object];
const select = sound("select", { volume: 50 });

const title = (name: string, text: string) =>
  label(name, text, { fontSize: 34, horizontalAlign: "center" });

const background = () =>
  box("Background", 0, 0, WIDTH, HEIGHT, NAVY, { anchor: "top-left", layer: "Background" });

/** Rhythm Game: songs written as data, a note spawned for each one, and a clock that they follow. */
export function rhythm(): Project {
  const prefabs = { id: newId(), name: "Prefabs" };
  const pictures = { id: newId(), name: "Pictures" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };
  const prefab = (root: SceneNode): Scene => ({
    ...scene(root.name, root),
    folder: prefabs.id,
  });

  const note = prefab(
    withCode(node("Sprite", "Note", { size: 64, image: art.ref("noteLeft") }), code.NOTE),
  );
  const target = prefab(
    withCode(
      node("Sprite", "Target", { size: 64, opacity: 0.45, image: art.ref("targetLeft") }),
      code.TARGET,
    ),
  );
  const songCard = prefab(
    withCode(
      withSounds(
        withStyle(
          row(
            "SongCard",
            [
              column(
                "SongText",
                [
                  label("SongTitle", "Song", { fontSize: 26 }),
                  withStyle(label("SongLevel", "Easy, 100 BPM"), "Note"),
                ],
                { gap: 2, expand: true },
              ),
              withStyle(label("SongBest", "Best: 0"), "Note"),
              // A button starts at the top of a row, and a column is centered in it.
              column("StartColumn", [button("StartButton", "Play")], { width: "110" }),
            ],
            { gap: 24 },
          ),
          "Panel",
        ),
        select,
      ),
      code.SONG_CARD,
    ),
  );

  const slider = (name: string) =>
    node("Slider", name, {
      value: 100,
      step: 5,
      width: "246",
      fillColor: YELLOW,
      trackColor: LINE,
      trackHeight: 10,
      thumbWidth: 24,
      thumbHeight: 24,
      thumbRadius: 999,
      thumbColor: WHITE,
    });

  const menu = scene(
    "Menu",
    withSounds(
      node("Group2D", "Menu", {}, [node("Subscenes", "Screens"), background()]),
      sound("popCity", { bus: "Music", loop: true, autoplay: true, volume: 50 }),
    ),
  );

  const main = scene(
    "Main",
    withCode(
      withSounds(
        node("Group2D", "Main", {}, [
          over(
            node("Center", "Options", { visible: false, background: DIM }, [
              withStyle(
                column(
                  "OptionsPanel",
                  [
                    title("OptionsTitle", "Options"),
                    row("MusicRow", [
                      label("MusicLabel", "Music", { width: "90" }),
                      slider("MusicSlider"),
                    ]),
                    row("SoundsRow", [
                      label("SoundsLabel", "Sounds", { width: "90" }),
                      slider("SoundsSlider"),
                    ]),
                    button("BackButton", "Back"),
                  ],
                  { width: "400", gap: 20 },
                ),
                "Panel",
              ),
            ]),
            "fill",
          ),
          over(
            column(
              "MenuButtons",
              [
                button("PlayButton", "Play"),
                button("HowToPlayButton", "How to play"),
                button("OptionsButton", "Options"),
              ],
              { gap: 12 },
            ),
            "none",
            { left: "350", top: "296", width: "260" },
          ),
          words("Title", "Rhythm Game", WIDTH / 2, 86, 76),
          node(
            "Group2D",
            "Arrows",
            { x: WIDTH / 2, y: 210 },
            code.LANES.map((lane, i) =>
              node("Sprite", `${lane.name}Arrow`, {
                x: (i - 1.5) * code.LANE_WIDTH,
                size: 64,
                image: art.ref(`note${lane.name}`),
              }),
            ),
          ),
        ]),
        select,
      ),
      code.MAIN,
    ),
  );

  const backButton = () =>
    over(button("BackButton", "Back"), "none", { left: "390", top: "450", width: "180" });

  const songs = scene(
    "Songs",
    withCode(
      withSounds(
        node("Group2D", "Songs", {}, [
          backButton(),
          over(column("SongList", [], { gap: 16 }), "none", {
            left: "200",
            top: "140",
            width: "560",
          }),
          words("SongsTitle", "Pick a song", WIDTH / 2, 76, 48),
        ]),
        select,
      ),
      code.SONG_LIST,
    ),
  );

  const help = [
    ["Press a lane's key when its arrow reaches the line.", "noteLeft"],
    ["Use D, F, J, and K, or the arrow keys.", "noteDown"],
    ["The closer to the beat you are, the more you score.", "noteUp"],
    ["Every 10 hits in a row multiply your score, up to x4.", "noteRight"],
  ] as const;
  const howToPlay = scene(
    "HowToPlay",
    withCode(
      withSounds(
        node("Group2D", "HowToPlay", {}, [
          backButton(),
          words("HelpTitle", "How to play", WIDTH / 2, 76, 48),
          node(
            "Group2D",
            "Instructions",
            { x: 180, y: 166 },
            help.map(([text, picture], i) =>
              node("Group2D", `Step${i + 1}`, { y: i * 66 }, [
                node("Sprite", `StepPicture${i + 1}`, { size: 44, image: art.ref(picture) }),
                words(`StepText${i + 1}`, text, 48, 0, 22, { anchor: "left" }),
              ]),
            ),
          ),
          box("InstructionsPanel", WIDTH / 2, 265, 700, 290, PANEL, { borderRadius: 16 }),
        ]),
        select,
      ),
      code.HOW_TO_PLAY,
    ),
  );

  const targetScript = target.root!.scripts![0]!;
  const lanesWidth = code.LANE_WIDTH * 4;
  const music = withCode(
    withSounds(
      node("Node", "Music"),
      ...code.SONGS.map((song) => sound(song.sound, { bus: "Music" })),
      sound("count", { volume: 60 }),
    ),
    code.MUSIC,
  );
  const pauseMenu = withCode(
    withSounds(
      over(
        node("Center", "PauseMenu", { visible: false, process: "always", background: DIM }, [
          withStyle(
            column(
              "PausePanel",
              [
                title("PausedTitle", "Paused"),
                button("ResumeButton", "Resume"),
                button("RestartButton", "Restart"),
                button("QuitButton", "Main menu"),
              ],
              { width: "320", gap: 14 },
            ),
            "Panel",
          ),
        ]),
        "fill",
      ),
      select,
    ),
    pauseCode(`loadScene("Game");`, `loadScene("Menu");`),
  );
  const stat = (name: string, text: string, value: string, x: number, y: number, size = 36) => [
    words(`${name}Label`, text, x, y, 20, { color: PALE }),
    words(`${name}Text`, value, x, y + 34, size),
  ];
  const hud = withCode(
    node("Group2D", "HUD", {}, [
      shared(words("CountText", "4", WIDTH / 2, 230, 110)),
      withCode(
        withSounds(
          words("HitWord", "Perfect", WIDTH / 2, 300, 44, {
            visible: false,
            outlineWidth: 4,
            outlineColor: NAVY,
          }),
          sound("hit", { volume: 35 }),
          sound("miss", { volume: 30 }),
        ),
        code.HIT_WORD,
      ),
      words("SongName", "Song", 150, 60, 24, { color: YELLOW }),
      ...stat("Score", "Score", "0", 150, 130),
      ...stat("Best", "Best", "0", 150, 230, 26),
      ...stat("Combo", "Combo", "0", 810, 130),
      words("TimesText", "x1", 810, 214, 30, { color: YELLOW }),
      words("PauseHint", "P to pause", 810, 500, 18, { color: PALE }),
    ]),
    code.HUD,
  );

  const game = scene(
    "Game",
    node("Group2D", "Game", {}, [
      // First, so the time is new before anything reads it.
      music,
      pauseMenu,
      over(
        node("ProgressBar", "SongProgress", {
          value: 0,
          max: 100,
          fillColor: YELLOW,
          background: PANEL,
          borderRadius: 0,
          height: "8",
          width: "100%",
        }),
        "top-left",
      ),
      hud,
      withCode(node("Group2D", "Notes"), code.NOTES),
      node(
        "Group2D",
        "Targets",
        {},
        code.LANES.map((lane, i) => ({
          ...place(target, `${lane.name}Target`, {
            x: code.LANE_X + i * code.LANE_WIDTH,
            y: code.LINE_Y,
            image: art.ref(`target${lane.name}`),
          }),
          fields: { [targetScript]: { lane: i + 1, key: lane.key, arrow: lane.arrow } },
        })),
      ),
      node("Group2D", "Lanes", { layer: "Background" }, [
        ...code.LANES.map((lane, i) =>
          words(`${lane.name}Key`, lane.key, code.LANE_X + i * code.LANE_WIDTH, 502, 26),
        ),
        box("Line", WIDTH / 2, code.LINE_Y, lanesWidth, 4, LINE),
        ...[1, 2, 3].map((n) =>
          box(
            `Divider${n}`,
            WIDTH / 2 + (n - 2) * code.LANE_WIDTH,
            HEIGHT / 2,
            2,
            HEIGHT,
            "#3b4367",
          ),
        ),
        box("LanePanel", WIDTH / 2, HEIGHT / 2, lanesWidth, HEIGHT, PANEL),
      ]),
      background(),
    ]),
  );

  const count = (name: string, text: string, color: string, i: number) =>
    node("Group2D", `${name}Row`, { x: WIDTH / 2, y: 260 + i * 34 }, [
      words(`${name}Label`, text, -150, 0, 22, { anchor: "left", color }),
      words(`${name}Count`, "0", 150, 0, 22, { anchor: "right" }),
    ]);
  const results = scene(
    "Results",
    withCode(
      withSounds(
        node("Group2D", "Results", {}, [
          over(
            row(
              "EndButtons",
              [button("PlayAgainButton", "Play again"), button("MenuButton", "Main menu")],
              { gap: 16 },
            ),
            "none",
            { left: "260", top: "440", width: "440" },
          ),
          words("ResultsTitle", "Results", WIDTH / 2, 48, 48),
          words("SongName", "Song", WIDTH / 2, 94, 24, { color: YELLOW }),
          words("ScoreText", "0", WIDTH / 2, 164, 60),
          words("BestText", "Best: 0", WIDTH / 2, 212, 22, { color: PALE }),
          count("Perfect", "Perfect", YELLOW, 0),
          count("Good", "Good", WHITE, 1),
          count("Miss", "Miss", "#ff8a9b", 2),
          count("Combo", "Longest combo", PALE, 3),
          box("ResultsPanel", WIDTH / 2, 268, 440, 290, PANEL, { borderRadius: 16 }),
          background(),
        ]),
        select,
      ),
      code.RESULTS,
    ),
  );

  const isSound = (type: string) => type.startsWith("audio/");
  return organize(
    addStyles(
      projectOf(
        "game",
        {
          width: WIDTH,
          height: HEIGHT,
          font: fonts.ref("outfit"),
          layers: ["Background", "Default"],
        },
        {
          main: menu.id,
          scenes: [
            menu,
            ...[main, songs, howToPlay].map((s) => ({ ...s, parent: menu.id })),
            game,
            results,
            note,
            target,
            songCard,
          ],
          folders: [prefabs, pictures, sounds, font],
          assets: [
            ...art.assets(pictures.id).filter((a) => !isSound(a.type)),
            ...art.assets(sounds.id).filter((a) => isSound(a.type)),
            ...fonts.assets(font.id, ["outfit"]),
          ],
          files: [autoload("Chart", code.CHART), autoload("Stats", code.STATS, { best: "" })],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: YELLOW,
            color: NAVY,
            fontSize: 22,
            fontWeight: "semibold",
            borderRadius: 10,
            borderWidth: 0,
            paddingX: 18,
            paddingY: 9,
          },
        },
        {
          name: "Text",
          types: ["Label"],
          props: { color: WHITE, fontSize: 22, fontWeight: "semibold" },
        },
        { name: "Note", props: { color: PALE, fontSize: 18 } },
        {
          name: "Panel",
          props: { background: PANEL, borderRadius: 16, paddingX: 28, paddingY: 24 },
        },
      ],
    ),
  );
}
