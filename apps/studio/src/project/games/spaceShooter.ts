import type { Project, PropValue, SceneNode } from "../model.ts";
import { button, column, label, over, row } from "../menus.ts";
import {
  addStyles,
  autoload,
  node,
  organize,
  place,
  projectOf,
  scene,
  withCode,
  withModifiers,
  withSounds,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";
import { art } from "./spaceShooterArt.ts";
import * as code from "./spaceShooterCode.ts";

const WIDTH = 960;
const HEIGHT = 540;
const PURPLE = "#5e3f6b";
const DARK = "#2b1d33";
const YELLOW = "#ffcc00";
const WHITE = "#ffffff";

type Picture = Parameters<typeof art.ref>[0];

const words = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) => node("Text2D", name, { text, x, y, size, color: WHITE, fontWeight: "normal", ...rest });

const sound = (name: Picture, volume: number, rest = {}) =>
  [name, art.ref(name), { volume, ...rest }] as [string, string, object];
const song = (name: Picture) =>
  ["music", art.ref(name), { bus: "Music", volume: 35, loop: true, autoplay: true }] as [
    string,
    string,
    object,
  ];
const select = sound("select", 60);

const circle = (width: number) => ({
  "collider.shape": "circle",
  "collider.width": width,
  "collider.height": width,
});

const slider = (name: string) =>
  node("Slider", name, {
    value: 100,
    step: 5,
    width: "220",
    fillColor: YELLOW,
    trackColor: DARK,
    trackHeight: 10,
    thumbWidth: 24,
    thumbHeight: 24,
    thumbRadius: 999,
    thumbColor: WHITE,
  });

/** A box over the middle of the screen. Hidden in the editor, so it isn't in the way there. */
const popup = (
  name: string,
  title: string,
  width: number,
  children: SceneNode[],
  props: Record<string, PropValue> = {},
) =>
  over(
    node("Center", name, { visible: false, background: "#1a1020b3", ...props }, [
      withStyle(
        column(
          `${name}Box`,
          [label(`${name}Title`, title, { fontSize: 34, horizontalAlign: "center" }), ...children],
          { width: String(width), gap: 16 },
        ),
        "Box",
      ),
    ]),
    "fill",
  );

const help = (name: string, picture: Picture, text: string) =>
  row(
    `${name}Row`,
    [
      node("Image", `${name}Picture`, {
        url: art.ref(picture),
        alt: "",
        width: "40",
        height: "40",
      }),
      label(`${name}Text`, text, { fontSize: 18 }),
    ],
    { gap: 20, paddingX: 0, paddingY: 0 },
  );

/** Space Shooter: a menu, and a game whose enemies and waves are lists in scripts of their own. */
export function spaceShooter(): Project {
  const prefabs = { id: newId(), name: "Prefabs" };
  const pictures = { id: newId(), name: "Pictures" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };
  const prefab = (root: SceneNode) => ({ ...scene(root.name, root), folder: prefabs.id });

  const background = prefab(
    withCode(
      node("Shape2D", "Background", {
        y: -HEIGHT,
        width: WIDTH,
        height: HEIGHT * 2,
        anchor: "top-left",
        color: PURPLE,
        image: art.ref("background"),
        layer: "Background",
      }),
      code.BACKGROUND,
    ),
  );
  const shot = prefab(
    withCode(
      withModifiers(
        node("Sprite", "Shot", {
          image: art.ref("shot"),
          size: 48,
          "collider.width": 10,
          "collider.height": 44,
        }),
        "Collider",
      ),
      code.SHOT,
    ),
  );
  const enemyShot = prefab(
    withCode(
      withModifiers(
        node("Sprite", "EnemyShot", {
          image: art.ref("enemyShot"),
          size: 40,
          "collider.width": 8,
          "collider.height": 36,
        }),
        "Collider",
      ),
      code.ENEMY_SHOT,
    ),
  );
  const enemy = prefab(
    withCode(
      withModifiers(
        node("Sprite", "Enemy", { image: art.ref("greenShip"), size: 64, ...circle(50) }),
        "Collider",
      ),
      code.ENEMY,
    ),
  );
  const powerUp = prefab(
    withCode(
      withModifiers(
        node("Sprite", "PowerUp", { image: art.ref("shieldPower"), size: 36, ...circle(40) }),
        "Collider",
      ),
      code.POWER_UP,
    ),
  );
  const explosion = prefab(
    withCode(
      withSounds(
        node("Sprite", "Explosion", { image: art.ref("explosion"), size: 90 }),
        sound("explode", 35),
      ),
      code.EXPLOSION,
    ),
  );
  const life = prefab(node("Sprite", "Life", { image: art.ref("life"), size: 34 }));
  const options = prefab(
    withCode(
      withSounds(
        popup(
          "OptionsMenu",
          "Options",
          460,
          [
            row("MusicRow", [
              label("MusicLabel", "Music", { width: "130" }),
              slider("MusicSlider"),
            ]),
            row("SoundsRow", [
              label("SoundsLabel", "Sounds", { width: "130" }),
              slider("SoundsSlider"),
            ]),
            button("BackButton", "Back"),
          ],
          { process: "always" },
        ),
        select,
      ),
      code.OPTIONS_MENU,
    ),
  );

  const picture = (name: string, of: Picture, x: number, y: number, size: number, rotation = 0) =>
    node("Sprite", name, { image: art.ref(of), x, y, size, rotation });

  const menu = scene(
    "Menu",
    withCode(
      withSounds(
        node("Group2D", "Menu", {}, [
          place(options, "OptionsMenu"),
          withCode(
            withSounds(
              popup("HowToPlay", "How to play", 560, [
                column(
                  "Instructions",
                  [
                    help("Move", "arrowKeys", "Move"),
                    help("Shoot", "spaceKey", "Hold to shoot"),
                    help("Pause", "escapeKey", "Pause"),
                    help("Shield", "shieldPower", "Shield: blocks one hit"),
                    help("Double", "doublePower", "Double shots for 10 seconds"),
                    help("Life", "lifePower", "Extra life"),
                  ],
                  { gap: 10, paddingX: 0, paddingY: 0 },
                ),
                button("CloseButton", "Back"),
              ]),
              select,
            ),
            code.HOW_TO_PLAY,
          ),
          over(
            column(
              "MenuButtons",
              [
                button("PlayButton", "Play"),
                button("HelpButton", "How to play"),
                button("OptionsButton", "Options"),
              ],
              { gap: 12 },
            ),
            "none",
            { left: "350", top: "220", width: "260" },
          ),
          words("Title", "Space Shooter", WIDTH / 2, 112, 68),
          words("BestText", "Best: 0", WIDTH / 2, 176, 24, { color: YELLOW }),
          picture("Ship", "player", 170, 400, 110),
          picture("ShipFlame", "flame1", 170, 470, 50),
          picture("GreenShip", "greenShip", 800, 250, 84),
          picture("OrangeShip", "orangeShip", 700, 400, 92),
          picture("BigMeteor", "bigMeteor", 110, 200, 130, 20),
          picture("SmallMeteor", "smallMeteor", 250, 270, 54, -30),
          picture("CornerMeteor", "smallMeteor", 880, 460, 60, 40),
          place(background, "Background"),
        ]),
        select,
        song("menuMusic"),
      ),
      code.MENU,
    ),
    { background: PURPLE },
  );

  const player = withCode(
    withSounds(
      withModifiers(
        node(
          "Sprite",
          "Player",
          { x: WIDTH / 2, y: 450, image: art.ref("player"), size: 76, ...circle(50) },
          [
            withCode(
              node("Sprite", "Shield", { image: art.ref("shield"), size: 116, visible: false }),
              code.SHIELD,
            ),
            node(
              "Sprite",
              "Flame",
              { y: 44, image: art.ref("flame1"), size: 34, animation: "burn" },
              [
                node("Animation", "burn", {
                  frames: [art.ref("flame1"), art.ref("flame2")],
                  fps: 12,
                }),
              ],
            ),
          ],
        ),
        "Collider",
      ),
      sound("shoot", 20, { overlap: true }),
      sound("powerUp", 50),
      sound("hurt", 50),
      sound("shieldDown", 100),
    ),
    code.PLAYER,
  );

  const game = scene(
    "Game",
    withCode(
      withSounds(
        node("Node", "Game", {}, [
          place(options, "OptionsMenu"),
          withCode(
            withSounds(
              popup(
                "PauseMenu",
                "Paused",
                340,
                [
                  button("ResumeButton", "Resume"),
                  button("OptionsButton", "Options"),
                  button("RestartButton", "Restart"),
                  button("QuitButton", "Main menu"),
                ],
                { process: "always" },
              ),
              select,
            ),
            code.PAUSE_MENU,
          ),
          withCode(
            withSounds(
              popup("GameOver", "Game over", 380, [
                column(
                  "Scores",
                  [
                    label("FinalScore", "Score: 0", { horizontalAlign: "center" }),
                    label("BestScore", "Best: 0", { horizontalAlign: "center", color: YELLOW }),
                  ],
                  { gap: 6 },
                ),
                button("PlayAgainButton", "Play again"),
                button("MenuButton", "Main menu"),
              ]),
              select,
              sound("lose", 80),
            ),
            code.GAME_OVER,
          ),
          withCode(
            node("Group2D", "HUD", { layer: "Foreground" }, [
              words("ScoreText", "Score: 0", 24, 32, 24, { anchor: "left" }),
              words("WaveText", "Wave 1", WIDTH / 2, 32, 24),
              node(
                "Group2D",
                "Lives",
                { x: WIDTH - 38, y: 32 },
                [1, 2, 3, 4, 5].map((spot) => place(life, `Life${spot}`, { x: (spot - 1) * -42 })),
              ),
            ]),
            code.HUD,
          ),
          withCode(
            node("Group2D", "Spawner", { layer: "Foreground" }, [
              words("WaveTitle", "Wave 1", WIDTH / 2, 200, 60, { opacity: 0 }),
            ]),
            code.SPAWNER,
          ),
          player,
          place(background, "Background"),
        ]),
        song("gameMusic"),
      ),
      code.GAME,
    ),
    { background: PURPLE },
  );

  const isKind = (kind: string) => (a: { type: string }) => a.type.startsWith(kind);
  return organize(
    addStyles(
      projectOf(
        "game",
        {
          width: WIDTH,
          height: HEIGHT,
          font: art.ref("kenneyFuture"),
          layers: ["Background", "Default", "Foreground"],
          collisionLayers: ["Default", "Nothing"],
        },
        {
          main: menu.id,
          scenes: [
            menu,
            game,
            enemy,
            shot,
            enemyShot,
            explosion,
            powerUp,
            life,
            options,
            background,
          ],
          folders: [prefabs, pictures, sounds, font],
          assets: [
            ...art.assets(pictures.id).filter(isKind("image/")),
            ...art.assets(sounds.id).filter(isKind("audio/")),
            ...art.assets(font.id).filter(isKind("font/")),
          ],
          files: [
            autoload("Stats", code.STATS, { best: "" }),
            autoload("Enemies", code.ENEMIES),
            autoload("Waves", code.WAVE_LIST),
          ],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: YELLOW,
            color: DARK,
            fontSize: 22,
            fontWeight: "normal",
            borderRadius: 10,
            borderWidth: 0,
            paddingX: 16,
            paddingY: 11,
          },
        },
        {
          name: "Text",
          types: ["Label"],
          props: { color: WHITE, fontSize: 22, fontWeight: "normal" },
        },
        {
          name: "Box",
          props: {
            background: PURPLE,
            borderRadius: 16,
            borderWidth: 3,
            borderColor: WHITE,
            paddingX: 30,
            paddingY: 24,
          },
        },
      ],
    ),
  );
}
