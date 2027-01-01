import type { Project, PropValue, Scene, SceneNode } from "../model.ts";
import { button, column, label, over, pauseCode, row } from "../menus.ts";
import { fonts } from "../templateAssets.ts";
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
import { art } from "./platformerArt.ts";
import * as code from "./platformerCode.ts";
import {
  BOSS_LEVEL,
  GROUND_TOP,
  LEVELS,
  type LevelSpec,
  SPAWN,
  type Terrain,
} from "./platformerLevels.ts";

const WIDTH = 640;
const HEIGHT = 360;
const TILE = 40;
const NAVY = "#353541";
const WHITE = "#ffffff";
const GREEN = "#3ddc84";
const YELLOW = "#ffc531";
const SKY = "#c3e3ff";
const RED = "#e8453c";

type Picture = Parameters<typeof art.ref>[0];

const words = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) => node("Text2D", name, { text, x, y, size, color: NAVY, fontWeight: "normal", ...rest });

const heading = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) =>
  words(name, text, x, y, size, {
    color: WHITE,
    outlineWidth: 8,
    outlineColor: NAVY,
    shadowY: 4,
    shadowColor: NAVY,
    ...rest,
  });

const slider = (name: string) =>
  node("Slider", name, {
    value: 100,
    step: 5,
    width: "160",
    fillColor: GREEN,
    trackColor: "#d5dae1",
    trackHeight: 10,
    thumbWidth: 22,
    thumbHeight: 22,
    thumbRadius: 999,
    thumbColor: YELLOW,
    thumbBorderWidth: 3,
    thumbBorderColor: NAVY,
  });

const sound = (name: string, of: Picture, volume = 100) =>
  [name, art.ref(of), { volume }] as [string, string, { volume: number }];
const song = (of: Picture, rest = {}) =>
  ["music", art.ref(of), { bus: "Music", loop: true, ...rest }] as [string, string, object];

const frames = (name: string, pictures: Picture[], fps: number) =>
  node("Animation", name, { frames: pictures.map(art.ref), fps });

const SCENERY: Record<Terrain, Picture> = {
  Grass: "trees",
  Sand: "desert",
  Purple: "mushrooms",
  Stone: "mushrooms",
};

const PLANTS: Record<Terrain, Picture[]> = {
  Grass: ["bush", "grass"],
  Sand: ["cactus", "grass"],
  Purple: ["mushroom", "purpleGrass"],
  Stone: [],
};

/** The hills, clouds, and sky; the farther back, the slower it scrolls. */
const backdrop = (terrain: Terrain, width: number): SceneNode => {
  const strip = (name: string, picture: Picture, y: number, height: number, scroll: number) =>
    node("Shape2D", name, {
      y,
      height,
      width: Math.ceil(WIDTH + (width - WIDTH) * scroll),
      anchor: "top-left",
      color: "#00000000",
      image: art.ref(picture),
      scroll,
    });
  return node("Group2D", "Backdrop", { layer: "Background" }, [
    strip("Hills", SCENERY[terrain], 140, 220, 0.3),
    strip("Clouds", "clouds", -50, 190, 0.1),
    node("Shape2D", "Sky", {
      width: WIDTH,
      height: HEIGHT,
      anchor: "top-left",
      color: SKY,
      scroll: 0,
    }),
  ]);
};

/**
 * Platformer: a menu with options and help, six levels and a boss as the Game's subscenes, a pause
 * menu, a win screen, and a game over screen. The player, the HUD, and the music last across levels.
 */
export function platformer(): Project {
  const prefabs = { id: newId(), name: "Prefabs" };
  const pictures = { id: newId(), name: "Pictures" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };
  const prefab = (root: SceneNode): Scene => ({
    ...scene(root.name, root),
    folder: prefabs.id,
  });

  const player = prefab(
    withCode(
      withSounds(
        withModifiers(
          {
            ...node("Sprite", "Player", {
              layer: "Player",
              image: art.ref("playerIdle"),
              size: 64,
              animation: "idle",
              "collider.width": 26,
              "collider.height": 42,
              "collider.y": 11,
              "physics.gravity": 1500,
              "physics.bounciness": 0,
              "physics.edges": "stop",
            }),
            children: [
              node("Camera2D", "Camera", {
                smoothing: 9,
                limitLeft: 0,
                limitTop: 0,
                limitRight: WIDTH,
                limitBottom: HEIGHT,
              }),
              frames("idle", ["playerIdle"], 1),
              frames("run", ["playerWalk1", "playerWalk2"], 9),
              frames("jump", ["playerJump"], 1),
              frames("fall", ["playerJump"], 1),
              frames("hurt", ["playerHurt"], 1),
            ],
          },
          "Collider",
          "Physics",
        ),
        sound("jump", "jump", 60),
        sound("coin", "coin", 70),
        sound("hurt", "hurt"),
        sound("stomp", "stomp"),
        sound("flag", "flag"),
      ),
      code.PLAYER,
    ),
  );
  const coin = prefab(
    withCode(
      withModifiers(
        {
          ...node("Sprite", "Coin", {
            size: 44,
            image: art.ref("coin1"),
            animation: "spin",
            "collider.shape": "circle",
            "collider.width": 28,
            "collider.height": 28,
          }),
          children: [frames("spin", ["coin1", "coin1", "coin1", "coin2"], 5)],
        },
        "Collider",
      ),
      code.COIN,
    ),
  );
  const flag = prefab(
    withCode(
      withModifiers(
        {
          ...node("Sprite", "Flag", {
            size: 60,
            anchor: "bottom",
            image: art.ref("flag1"),
            animation: "wave",
            "collider.width": 30,
            "collider.height": 60,
          }),
          children: [frames("wave", ["flag1", "flag2"], 4)],
        },
        "Collider",
      ),
      code.FLAG,
    ),
  );
  const slime = prefab(
    withCode(
      withModifiers(
        {
          ...node("Sprite", "Slime", {
            size: 44,
            image: art.ref("slimeWalk1"),
            animation: "walk",
            "collider.width": 34,
            "collider.height": 26,
            "collider.y": 9,
            "physics.gravity": 1200,
            "physics.edges": "none",
          }),
          children: [
            frames("walk", ["slimeWalk1", "slimeWalk2"], 4),
            frames("flat", ["slimeFlat"], 1),
          ],
        },
        "Collider",
        "Physics",
      ),
      code.SLIME,
    ),
  );
  const water = prefab(
    withModifiers(
      node("Shape2D", "Water", {
        width: 80,
        height: TILE,
        anchor: "top-left",
        color: "#00000000",
        image: art.ref("water"),
        "collider.height": 24,
        "collider.y": 8,
      }),
      "Collider",
    ),
  );
  const spikes = prefab(
    withModifiers(
      node("Shape2D", "Spikes", {
        width: TILE,
        height: TILE,
        anchor: "bottom",
        color: "#00000000",
        image: art.ref("spikes"),
        "collider.height": 16,
        "collider.y": 12,
      }),
      "Collider",
    ),
  );
  const ground = prefab(
    withModifiers(
      node("Shape2D", "Ground", {
        width: 160,
        height: TILE * 2,
        anchor: "top-left",
        color: "#00000000",
        image: art.ref("groundGrass"),
        "collider.solid": true,
      }),
      "Collider",
    ),
  );
  const groundEdge = prefab(
    node("Sprite", "GroundEdge", {
      size: TILE * 2,
      anchor: "top-left",
      image: art.ref("leftGrass"),
    }),
  );
  const platform = prefab(
    withModifiers(
      node("Shape2D", "Platform", {
        width: 80,
        height: TILE,
        color: "#00000000",
        image: art.ref("smallGrass"),
        "collider.solid": true,
        "collider.height": 28,
        "collider.y": -6,
      }),
      "Collider",
    ),
  );
  const hud = prefab(
    withCode(
      over(
        node("Container", "HUD", { gap: 4, align: "start", paddingX: 14, paddingY: 10 }, [
          row(
            "Counters",
            [
              node("Image", "Heart", { url: art.ref("heart"), width: "38", height: "38" }),
              label("LifeCount", "3", { width: "28" }),
              node("Image", "CoinIcon", { url: art.ref("coin1"), width: "38", height: "38" }),
              label("CoinCount", "0", { width: "40" }),
              label("LevelName", "Level 1"),
            ],
            { gap: 2 },
          ),
          node("ProgressBar", "BossBar", {
            visible: false,
            value: 6,
            max: 6,
            fillColor: RED,
            background: WHITE,
            width: "200",
            height: "12",
          }),
        ]),
        "top-left",
      ),
      code.HUD,
    ),
  );
  const slimeScript = slime.root!.scripts![0]!;

  /** A stretch of ground, with an edge wherever it ends inside the level. */
  const stretch = (
    terrain: Terrain,
    [from, to]: [number, number],
    width: number,
    number: number,
  ) => {
    const left = from > 0 ? TILE : 0;
    const right = to < width ? TILE : 0;
    const edge = (side: "Left" | "Right", x: number, picture: Picture) =>
      place(groundEdge, `${side}Edge${number}`, { x, y: GROUND_TOP, image: art.ref(picture) });
    return [
      ...(left ? [edge("Left", from, `left${terrain}` as Picture)] : []),
      ...(right ? [edge("Right", to - TILE * 2, `right${terrain}` as Picture)] : []),
      place(ground, `Ground${number}`, {
        x: from + left,
        y: GROUND_TOP,
        width: to - from - left - right,
        image: art.ref(`ground${terrain}`),
        "collider.width": to - from,
        "collider.x": (right - left) / 2,
      }),
    ];
  };

  // --- Levels ---
  const level = (name: string, spec: LevelSpec, extra: SceneNode[] = []): SceneNode => {
    const { terrain, width } = spec;
    const flagX = width - 60;
    const pits = spec.ground.slice(1).map(([from], i) => [spec.ground[i]![1], from] as const);
    const taken = [
      ...(spec.spikes ?? []).map(([x, w]) => [x, w / 2 + 24]),
      ...(extra.length ? [] : [[flagX, 60]]),
      [SPAWN[0], 30],
    ];
    const pictures = PLANTS[terrain];
    const plants = (pictures.length ? spec.ground : [])
      .flatMap(([from, to]) => {
        const xs: number[] = [];
        for (let x = from + 32; x <= to - 32; x += 150) xs.push(x);
        return xs;
      })
      .filter((x) => taken.every(([at, room]) => Math.abs(x - at!) >= room!));
    const group = (of: string, children: SceneNode[]) =>
      children.length ? [node("Group2D", of, {}, children)] : [];
    return node("Group2D", name, {}, [
      node("Group2D", "Spawn", { x: SPAWN[0], y: SPAWN[1] }),
      ...extra,
      ...(extra.length ? [] : [place(flag, "Flag", { x: flagX, y: GROUND_TOP })]),
      ...group(
        "Coins",
        spec.coins.map(([x, y], i) => place(coin, `Coin${i + 1}`, { x, y })),
      ),
      ...group(
        "Slimes",
        (spec.slimes ?? []).map(([x, range], i) => ({
          ...place(slime, `Slime${i + 1}`, { x, y: GROUND_TOP - 22 }),
          fields: { [slimeScript]: { range } },
        })),
      ),
      ...group(
        "Hazards",
        (spec.spikes ?? []).map(([x, w], i) =>
          place(spikes, `Spikes${i + 1}`, { x, y: GROUND_TOP, width: w }),
        ),
      ),
      ...group(
        "Platforms",
        spec.platforms.map(([x, y, w], i) =>
          place(platform, `Platform${i + 1}`, {
            x,
            y,
            width: w,
            image: art.ref(`${w === 80 ? "small" : "large"}${terrain}` as Picture),
          }),
        ),
      ),
      ...group(
        "Plants",
        plants.map((x, i) =>
          node("Sprite", `Plant${i + 1}`, {
            x,
            y: GROUND_TOP + 1,
            size: TILE,
            anchor: "bottom",
            image: art.ref(pictures[i % pictures.length]!),
          }),
        ),
      ),
      ...group(
        "Terrain",
        spec.ground.flatMap((g, i) => stretch(terrain, g, width, i + 1)),
      ),
      ...group(
        "Pits",
        pits.map(([from, to], i) =>
          place(water, `Water${i + 1}`, { x: from, y: HEIGHT - TILE, width: to - from }),
        ),
      ),
      backdrop(terrain, width),
    ]);
  };

  const select = sound("select", "select", 60);
  /** What's behind every menu screen. */
  const menuBackground = () => [
    node("Sprite", "Bush", {
      x: 590,
      y: GROUND_TOP + 1,
      size: 48,
      anchor: "bottom",
      image: art.ref("bush"),
    }),
    node("Sprite", "Grass", {
      x: 34,
      y: GROUND_TOP + 1,
      size: 40,
      anchor: "bottom",
      image: art.ref("grass"),
    }),
    place(ground, "Ground", { x: 0, y: GROUND_TOP, width: WIDTH }),
    backdrop("Grass", WIDTH),
  ];

  const menu = scene(
    "Menu",
    withSounds(
      node("Group2D", "Menu", {}, [
        node("Subscenes", "Screens", { transition: "slide", transitionTime: 0.4 }),
        ...menuBackground(),
      ]),
      song("menuMusic", { autoplay: true, volume: 70 }),
    ),
    { transition: "fade", transitionTime: 0.3 },
  );
  const main = scene(
    "Main",
    withCode(
      withSounds(
        node("Group2D", "Main", {}, [
          over(
            node("Center", "OptionsPopup", { visible: false, background: "#35354199" }, [
              withStyle(
                column(
                  "OptionsPanel",
                  [
                    label("OptionsTitle", "Options", { fontSize: 28, horizontalAlign: "center" }),
                    row("MusicRow", [
                      label("MusicLabel", "Music", { width: "64" }),
                      slider("MusicSlider"),
                    ]),
                    row("SoundRow", [
                      label("SoundLabel", "Sound", { width: "64" }),
                      slider("SoundSlider"),
                    ]),
                    button("DifficultyButton", "Difficulty: Normal"),
                    button("BackButton", "Back"),
                  ],
                  { width: "280", gap: 12 },
                ),
                "Panel",
              ),
            ]),
            "fill",
          ),
          over(
            column("MenuButtons", [
              button("PlayButton", "Play"),
              button("OptionsButton", "Options"),
              button("HowToPlayButton", "How to Play"),
            ]),
            "none",
            { left: "220", top: "126", width: "200" },
          ),
          heading("Title", "Platformer", 320, 68, 64),
          node("Sprite", "Character", {
            x: 120,
            y: GROUND_TOP + 1,
            size: 130,
            anchor: "bottom",
            image: art.ref("playerIdle"),
          }),
          node(
            "Sprite",
            "Enemy",
            {
              x: 510,
              y: GROUND_TOP + 1,
              size: 80,
              anchor: "bottom",
              image: art.ref("slimeWalk1"),
              animation: "walk",
            },
            [frames("walk", ["slimeWalk1", "slimeWalk2"], 3)],
          ),
        ]),
        select,
      ),
      code.MAIN,
    ),
  );
  const howToPlay = scene(
    "HowToPlay",
    withCode(
      withSounds(
        node("Group2D", "HowToPlay", {}, [
          over(button("BackButton", "Back"), "none", { left: "250", top: "304", width: "140" }),
          heading("HelpTitle", "How to Play", 320, 46, 44),
          node(
            "Group2D",
            "Instructions",
            { x: 160, y: 127 },
            (
              [
                ["Move", "playerWalk1", 48, -6, "Arrow keys, or A and D, to run"],
                ["Jump", "playerJump", 48, -6, "Space to jump, and again in the air"],
                ["Enemy", "slimeWalk1", 40, -8, "Jump on enemies to beat them"],
                ["Flag", "flag1", 34, 0, "Reach the flag to finish the level"],
              ] as const
            ).map(([name, picture, size, y, text], i) =>
              node("Group2D", `${name}Row`, { y: i * 44 }, [
                node("Sprite", `${name}Picture`, { y, size, image: art.ref(picture) }),
                words(`${name}Text`, text, 40, 0, 19, { anchor: "left" }),
              ]),
            ),
          ),
          node("Shape2D", "InstructionsPanel", {
            x: 320,
            y: 194,
            width: 400,
            height: 190,
            borderRadius: 16,
            color: WHITE,
          }),
          node("Shape2D", "PanelBorder", {
            x: 320,
            y: 194,
            width: 406,
            height: 196,
            borderRadius: 19,
            color: NAVY,
          }),
        ]),
        select,
      ),
      code.HOW_TO_PLAY,
    ),
  );

  const game = scene(
    "Game",
    withCode(
      withSounds(
        node("Node", "Game", {}, [
          withCode(
            withSounds(
              over(
                node(
                  "Center",
                  "PauseMenu",
                  { visible: false, process: "always", background: "#35354199" },
                  [
                    withStyle(
                      column(
                        "PausePanel",
                        [
                          label("PausedTitle", "Paused", {
                            fontSize: 28,
                            horizontalAlign: "center",
                          }),
                          button("ResumeButton", "Resume"),
                          button("RestartButton", "Restart Level"),
                          button("QuitButton", "Main Menu"),
                        ],
                        { width: "240", gap: 10 },
                      ),
                      "Panel",
                    ),
                  ],
                ),
                "fill",
              ),
              select,
            ),
            pauseCode(`this.visible = false;\n    subscenes.restart();`, `loadScene("Menu");`),
          ),
          place(hud, "HUD"),
          place(player, "Player", { x: SPAWN[0], y: SPAWN[1] }),
          node("Subscenes", "Levels", { transition: "none" }),
        ]),
        song("levelMusic", { volume: 60 }),
      ),
      code.GAME,
    ),
  );
  const levels = LEVELS.map((spec, i) => ({
    ...scene(`Level${i + 1}`, level(`Level${i + 1}`, spec)),
    parent: game.id,
  }));
  const bossLevel = {
    ...scene(
      "BossLevel",
      level("BossLevel", BOSS_LEVEL, [
        withCode(
          withSounds(
            withModifiers(
              {
                ...node("Sprite", "Boss", {
                  x: 480,
                  y: 220,
                  size: 110,
                  image: art.ref("bossIdle1"),
                  animation: "idle",
                  "collider.width": 92,
                  "collider.height": 86,
                  "collider.y": 12,
                  "physics.gravity": 1400,
                  "physics.edges": "stop",
                }),
                children: [
                  frames("idle", ["bossIdle1", "bossIdle2"], 3),
                  frames("jump", ["bossJump"], 1),
                  frames("hurt", ["bossHurt"], 1),
                ],
              },
              "Collider",
              "Physics",
            ),
            sound("hit", "bossHit"),
            sound("down", "bossDown"),
            song("bossMusic", { autoplay: true, volume: 65 }),
          ),
          code.BOSS,
        ),
      ]),
    ),
    parent: game.id,
  };

  const ending = (name: string, title: string, over2d: SceneNode[], music: SceneNode) =>
    scene(
      name,
      withCode(
        withSounds(
          node("Group2D", name, {}, [
            over(
              column("EndButtons", [
                button("PlayAgainButton", "Play Again"),
                button("MenuButton", "Main Menu"),
              ]),
              "none",
              { left: "220", top: "178", width: "200" },
            ),
            heading("Heading", title, 320, 62, 60),
            words("Results", "Coins: 0", 320, 140, 22, {
              lineHeight: 1.1,
              horizontalAlign: "center",
            }),
            ...over2d,
            ...menuBackground(),
            music,
          ]),
          select,
        ),
        code.ending(name),
      ),
      { transition: "fade", transitionTime: 0.3 },
    );
  const gameOver = ending(
    "GameOver",
    "Game Over",
    [
      node("Sprite", "Character", {
        x: 120,
        y: GROUND_TOP + 1,
        size: 130,
        anchor: "bottom",
        image: art.ref("playerHurt"),
      }),
    ],
    withSounds(
      node("Node", "GameOverMusic"),
      song("endMusic", { autoplay: true, speed: 0.7, volume: 60 }),
    ),
  );
  const win = ending(
    "Win",
    "You Win",
    [
      withCode(
        withModifiers(
          node("Sprite", "Character", {
            x: 120,
            y: 200,
            size: 130,
            image: art.ref("playerJump"),
            "collider.width": 60,
            "collider.height": 90,
            "collider.y": 20,
            "physics.gravity": 1100,
            "physics.edges": "stop",
            "physics.bounciness": 0,
          }),
          "Collider",
          "Physics",
        ),
        code.WIN_PLAYER,
        "WinPlayer",
      ),
      withCode(
        node(
          "Sprite",
          "FallingCoin",
          { y: -60, size: 44, visible: false, image: art.ref("coin1"), animation: "spin" },
          [frames("spin", ["coin1", "coin1", "coin1", "coin2"], 5)],
        ),
        code.FALLING_COIN,
      ),
    ],
    withSounds(node("Node", "WinMusic"), [
      "music",
      art.ref("endMusic"),
      { bus: "Music", intro: art.ref("winStart"), loop: true, autoplay: true, volume: 70 },
    ]),
  );

  const isSound = (type: string) => type.startsWith("audio/");
  return organize(
    addStyles(
      projectOf(
        "game",
        {
          width: WIDTH,
          height: HEIGHT,
          font: fonts.ref("lilitaOne"),
          layers: ["Background", "Default", "Player", "Foreground"],
        },
        {
          main: menu.id,
          scenes: [
            menu,
            { ...main, parent: menu.id },
            { ...howToPlay, parent: menu.id },
            game,
            ...levels,
            bossLevel,
            gameOver,
            win,
            player,
            coin,
            flag,
            slime,
            platform,
            ground,
            groundEdge,
            water,
            spikes,
            hud,
          ],
          folders: [prefabs, pictures, sounds, font],
          assets: [
            ...art.assets(pictures.id).filter((a) => !isSound(a.type)),
            ...art.assets(sounds.id).filter((a) => isSound(a.type)),
            ...fonts.assets(font.id, ["lilitaOne"]),
          ],
          files: [autoload("Stats", code.STATS)],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: GREEN,
            color: NAVY,
            fontSize: 20,
            fontWeight: "normal",
            borderRadius: 12,
            borderWidth: 3,
            borderColor: NAVY,
            paddingX: 16,
            paddingY: 4,
          },
        },
        {
          name: "Text",
          types: ["Label"],
          props: { color: NAVY, fontSize: 20, fontWeight: "normal" },
        },
        {
          name: "Panel",
          props: {
            background: WHITE,
            borderRadius: 16,
            borderWidth: 3,
            borderColor: NAVY,
            paddingX: 22,
            paddingY: 18,
          },
        },
      ],
    ),
  );
}
