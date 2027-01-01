import { CLOUD_BLOCKS } from "../../cloud/blocks.ts";
import { NETWORKING } from "../../networking/ids.ts";
import type { Project, PropValue, Scene, SceneNode } from "../model.ts";
import { button, column, label, over, row } from "../menus.ts";
import { fonts } from "../templateAssets.ts";
import {
  addStyles,
  autoload,
  node,
  organize,
  place,
  projectOf,
  scene,
  shared,
  useCalls,
  withCode,
  withSounds,
  withStyle,
} from "../templateKit.ts";
import { newId } from "../../id";
import { ANIMALS, art } from "./multiplayerArt.ts";
import * as code from "./multiplayerCode.ts";

const WIDTH = 640;
const HEIGHT = 360;
const BAR = 44;
const INK = "#17402a";
const WHITE = "#ffffff";
const GRASS = "#3ac270";
const GOLD = "#ffc94d";
const SOFT = "#dcefe2";
const OVERLAY = "#0d2a1a99";
// A plain font for room codes, which people read out and type.
const CODE = { font: fonts.ref("dmMono") };
// Its round letters keep a smooth outline.
const OUTLINED = { font: fonts.ref("sniglet"), outlineColor: INK };
const CENTERED = { horizontalAlign: "center" };

type Picture = Parameters<typeof art.ref>[0];

const words = (
  name: string,
  text: string,
  x: number,
  y: number,
  size: number,
  rest: Record<string, PropValue> = {},
) => node("Text2D", name, { text, x, y, size, color: WHITE, fontWeight: "bold", ...rest });

const sprite = (name: string, picture: Picture, x: number, y: number, size: number) =>
  node("Sprite", name, { x, y, size, image: art.ref(picture) });

const slider = (name: string) =>
  node("Slider", name, {
    value: 100,
    step: 5,
    width: "172",
    fillColor: GRASS,
    trackColor: SOFT,
    trackHeight: 10,
    thumbWidth: 22,
    thumbHeight: 22,
    thumbRadius: 999,
    thumbColor: GOLD,
    thumbBorderWidth: 3,
    thumbBorderColor: INK,
  });

/** A panel in the middle of the screen, hidden in the editor so it isn't in the way there. */
const panel = (
  name: string,
  children: SceneNode[],
  props: Record<string, PropValue> = {},
  rest: Record<string, PropValue> = {},
): SceneNode =>
  over(
    node("Center", name, { visible: false, background: OVERLAY }, [
      withStyle(column(`${name}Panel`, children, { width: "280", gap: 10, ...props }), "Panel"),
    ]),
    "fill",
    rest,
  );

const field = (plants: [Picture, number, number, number][]) => [
  node(
    "Group2D",
    "Plants",
    { layer: "Background" },
    plants.map(([picture, x, y, size], i) => sprite(`Plant${i + 1}`, picture, x, y, size)),
  ),
  node("Shape2D", "Grass", {
    width: WIDTH,
    height: HEIGHT,
    anchor: "top-left",
    color: GRASS,
    image: art.ref("grass"),
    layer: "Background",
  }),
];

const same = undefined;
useCalls(CLOUD_BLOCKS, { accountName: same });
useCalls(NETWORKING, {
  createRoom: same,
  hostNumber: same,
  inRoom: same,
  isHost: same,
  joinRoom: same,
  leaveRoom: same,
  myNumber: same,
  playerCount: same,
  playerHere: same,
  playerName: same,
  playerNumbers: same,
  playerValue: [1, 0, 2],
  reconnecting: same,
  roomCode: same,
  roomProblem: same,
  roomTimer: same,
  roomValue: same,
  setPlayerValue: [1, 0, 2],
  setRoomValue: same,
  share: [1, 0],
  smoothValue: [1, 0, 2],
});

/**
 * Multiplayer Game: up to 8 players collect coins in one field. Every player's game runs all of it,
 * but only the host's Referee gives out points, and it keeps everything in room values so anyone can
 * take over.
 */
export function multiplayer(): Project {
  const prefabs = { id: newId(), name: "Prefabs" };
  const pictures = { id: newId(), name: "Pictures" };
  const sounds = { id: newId(), name: "Sounds" };
  const font = { id: newId(), name: "Fonts" };
  const prefab = (root: SceneNode): Scene => ({
    ...scene(root.name, root),
    folder: prefabs.id,
  });
  const sound = (name: Picture, volume: number, rest = {}) =>
    [name, art.ref(name), { volume, ...rest }] as [string, string, object];
  const select = sound("select", 60);
  const music = sound("music", 60, { bus: "Music", loop: true, autoplay: true });

  const player = prefab(
    withCode(
      withSounds(
        node("Group2D", "Player", { layer: "Players" }, [
          words("NameTag", "Player", 0, -36, 13, { ...OUTLINED, outlineWidth: 4 }),
          sprite("Animal", "panda", 0, 0, 50),
        ]),
        sound("coin", 70, { overlap: true }),
        sound("gem", 70, { overlap: true }),
      ),
      code.PLAYER,
    ),
  );
  const coin = prefab(
    withCode(
      node("Sprite", "Coin", { size: 52, image: art.ref("goldCoin"), layer: "Coins" }),
      code.COIN,
    ),
  );
  const placeCoin = (
    name: string,
    n: number,
    x: number,
    y: number,
    props: Record<string, PropValue> = {},
  ) => ({
    ...place(coin, name, { x, y, ...props }),
    fields: { [coin.root!.scripts![0]!]: { coin: n } },
  });
  const playerScore = prefab(
    withCode(
      row(
        "PlayerScore",
        [
          node("Image", "Picture", { url: art.ref("panda"), alt: "", width: "20", height: "20" }),
          label("PlayerName", "Player", { width: "178", wrap: false }),
          label("Score", "0", { width: "26" }),
        ],
        { gap: 5 },
      ),
      code.PLAYER_SCORE,
    ),
  );
  const volume = prefab(
    withCode(
      column(
        "Volume",
        [
          row("MusicRow", [label("MusicLabel", "Music", { width: "64" }), slider("MusicSlider")]),
          row("SoundsRow", [
            label("SoundsLabel", "Sounds", { width: "64" }),
            slider("SoundsSlider"),
          ]),
        ],
        { gap: 12 },
      ),
      code.VOLUME,
    ),
  );

  const title = (name: string, text: string) => withStyle(label(name, text, CENTERED), "Title");
  const quiet = (name: string, text: string) => withStyle(button(name, text), "Second Button");

  const help = (
    name: string,
    picture: Picture,
    text: string,
    look: Record<string, PropValue> = {},
  ) =>
    row(
      `${name}Row`,
      [
        node("Image", `${name}Picture`, {
          url: art.ref(picture),
          alt: "",
          width: "40",
          height: "40",
          ...look,
        }),
        label(`${name}Text`, text),
      ],
      { gap: 12 },
    );

  const menu = scene(
    "Menu",
    withCode(
      withSounds(
        node("Group2D", "Menu", {}, [
          withCode(
            withSounds(
              panel("Options", [
                title("OptionsTitle", "Options"),
                place(volume, "Volume"),
                button("OptionsBack", "Back"),
              ]),
              select,
            ),
            code.popup("Options", "OptionsButton", "OptionsBack"),
          ),
          withCode(
            withSounds(
              panel(
                "HowToPlay",
                [
                  title("HelpTitle", "How to play"),
                  help("Move", "arrowKeys", "Move with the arrow keys or WASD.", {
                    background: INK,
                    borderRadius: 10,
                  }),
                  help("Coin", "goldCoin", "A coin is 1 point."),
                  help("Gem", "blueGem", "A gem is 3 points."),
                  label("GoalText", "The most points when time runs out wins.", CENTERED),
                  button("HelpBack", "Back"),
                ],
                { width: "330", gap: 8 },
              ),
              select,
            ),
            code.popup("HowToPlay", "HowToPlayButton", "HelpBack"),
          ),
          over(
            withStyle(
              column(
                "MenuPanel",
                [
                  node("TextInput", "NameInput", { placeholder: "Your name" }),
                  button("CreateButton", "Create room"),
                  row("JoinRow", [
                    node("TextInput", "CodeInput", {
                      ...CODE,
                      placeholder: "Room code",
                      expand: true,
                    }),
                    button("JoinButton", "Join", { width: "80" }),
                  ]),
                  row("MoreRow", [
                    shared(quiet("OptionsButton", "Options")),
                    shared(quiet("HowToPlayButton", "How to play")),
                  ]),
                  label("Status", "", { ...CENTERED, fontSize: 13, color: "#a32d22" }),
                ],
                { gap: 9 },
              ),
              "Panel",
            ),
            "none",
            { left: "180", top: "104", width: "280" },
          ),
          words("Title", "Multiplayer", WIDTH / 2, 56, 60, {
            ...OUTLINED,
            outlineWidth: 10,
          }),
          node("Group2D", "Animals", {}, [
            sprite("Panda", "panda", 96, 150, 92),
            sprite("Chick", "chick", 66, 262, 72),
            sprite("Pig", "pig", 540, 140, 84),
            sprite("Hippo", "hippo", 566, 254, 90),
          ]),
          node("Group2D", "Coins", {}, [
            sprite("Coin1", "goldCoin", 140, 226, 56),
            sprite("Coin2", "goldCoin", 134, 316, 56),
            sprite("Coin3", "goldCoin", 500, 204, 56),
            sprite("Gem", "blueGem", 500, 316, 60),
          ]),
          ...field([
            ["tree", 20, 40, 84],
            ["bush", 82, 24, 44],
            ["tree", 616, 338, 84],
            ["bush", 612, 48, 48],
            ["bush", 30, 336, 48],
          ]),
        ]),
        select,
        music,
      ),
      code.MENU,
      "Menu",
      { playerName: "" },
    ),
    { background: GRASS },
  );

  const game = scene(
    "Game",
    withSounds(
      node("Group2D", "Game", {}, [
        node("Group2D", "Menus", { layer: "HUD" }, [
          withCode(
            withSounds(
              panel("GameMenu", [
                title("GameMenuTitle", "Menu"),
                label("MenuCode", "Room code: ABCDE", CENTERED),
                place(volume, "Volume"),
                button("ResumeButton", "Resume"),
                withStyle(
                  button("LeaveButton", "Leave room", {
                    variant: "destructive",
                    icon: "logout-box-r-line",
                  }),
                  "Danger Button",
                ),
              ]),
              select,
            ),
            code.GAME_MENU,
          ),
        ]),
        withCode(
          withSounds(
            node("Group2D", "HUD", { layer: "HUD" }, [
              over(
                shared(
                  button("MenuButton", "Menu", {
                    width: "auto",
                    fontSize: 14,
                    paddingX: 14,
                    paddingY: 4,
                  }),
                ),
                "top-right",
                { right: "8", top: "8" },
              ),
              withCode(
                over(row("Scores", [], { gap: 4 }), "top-left", { left: "10", top: "10" }),
                code.spawner("Scores", "Container", "PlayerScore"),
              ),
              over(
                label("Reconnecting", "Reconnecting…", {
                  visible: false,
                  color: WHITE,
                  background: "#a32d22",
                  borderRadius: 999,
                  paddingX: 14,
                  paddingY: 5,
                }),
                "bottom",
                { bottom: "12" },
              ),
              words("TimeText", "Time: 60", 508, BAR / 2 + 1, 18),
              words("CountText", "3", WIDTH / 2, 190, 120, {
                visible: false,
                ...OUTLINED,
                outlineWidth: 14,
              }),
              node("Shape2D", "TopBar", {
                width: WIDTH,
                height: BAR,
                anchor: "top-left",
                color: INK,
              }),
            ]),
            sound("count", 60),
            sound("end", 80),
          ),
          code.HUD,
        ),
        node("Group2D", "Panels", { layer: "Panels" }, [
          withCode(
            withSounds(
              panel(
                "Lobby",
                [
                  title("LobbyTitle", "Room code"),
                  label("RoomCode", "ABCDE", {
                    ...CODE,
                    ...CENTERED,
                    fontSize: 44,
                    letterSpacing: 6,
                  }),
                  label("LobbyText", "", CENTERED),
                  row("LobbyActions", [
                    shared(button("StartButton", "Start", { expand: true })),
                    withStyle(
                      button("CopyButton", "", {
                        icon: "file-copy-line",
                        iconSize: 20,
                        alt: "Copy code",
                        width: "auto",
                        paddingX: 11,
                      }),
                      "Second Button",
                    ),
                  ]),
                ],
                {},
                { top: String(BAR) },
              ),
              select,
            ),
            code.LOBBY,
          ),
          withCode(
            panel(
              "Results",
              [
                withStyle(label("ResultsTitle", "", { ...CENTERED, fontSize: 24 }), "Title"),
                column("Ranking", [], { gap: 1 }),
                label("BestText", "", CENTERED),
                shared(button("PlayAgainButton", "Play again")),
                label("ResultsText", "", CENTERED),
              ],
              { gap: 4, paddingY: 10 },
              { top: String(BAR) },
            ),
            code.RESULTS,
          ),
        ]),
        withCode(withSounds(node("Node", "Referee"), select), code.REFEREE),
        withCode(node("Group2D", "Players"), code.spawner("Players", "Group2D", "Player")),
        node("Group2D", "Coins", {}, [
          placeCoin("Coin1", 1, 110, 130),
          placeCoin("Coin2", 2, 230, 250),
          placeCoin("Coin3", 3, 320, 150),
          placeCoin("Coin4", 4, 430, 270),
          placeCoin("Coin5", 5, 540, 130),
          placeCoin("Gem", 6, 320, 300, { image: art.ref("blueGem"), size: 58 }),
        ]),
        ...field([
          ["tree", 30, 92, 72],
          ["bush", 86, 72, 40],
          ["bush", 604, 76, 44],
          ["tree", 606, 326, 76],
          ["bush", 548, 338, 40],
          ["bush", 24, 336, 44],
        ]),
      ]),
      music,
    ),
    { background: GRASS },
  );

  return organize(
    addStyles(
      projectOf(
        "game",
        {
          width: WIDTH,
          height: HEIGHT,
          font: fonts.ref("nunito"),
          layers: ["Background", "Default", "Coins", "Players", "Panels", "HUD"],
        },
        {
          main: menu.id,
          extensions: [NETWORKING, CLOUD_BLOCKS],
          scenes: [menu, game, player, coin, playerScore, volume],
          folders: [prefabs, pictures, sounds, font],
          assets: [
            ...art.assets(pictures.id, [
              ...ANIMALS,
              "goldCoin",
              "blueGem",
              "grass",
              "tree",
              "bush",
              "arrowKeys",
            ]),
            ...art.assets(sounds.id, ["music", "select", "coin", "gem", "count", "end"]),
            ...fonts.assets(font.id, ["nunito", "sniglet", "dmMono"]),
          ],
          files: [
            autoload("Stats", code.STATS, { best: "" }),
            autoload("Animals", code.animals(ANIMALS.map((name) => art.ref(name)))),
          ],
        },
      ),
      [
        {
          name: "Buttons",
          types: ["Button"],
          props: {
            width: "100%",
            background: GOLD,
            color: INK,
            fontSize: 17,
            fontWeight: "bold",
            borderRadius: 12,
            paddingX: 6,
            paddingY: 6,
          },
        },
        { name: "Second Button", props: { background: SOFT } },
        { name: "Danger Button", props: { background: "#a32d22", color: WHITE } },
        {
          name: "Text Boxes",
          types: ["TextInput"],
          props: {
            background: WHITE,
            color: INK,
            fontSize: 16,
            borderColor: "#8fb39c",
            borderRadius: 12,
            paddingX: 12,
            paddingY: 6,
          },
        },
        {
          name: "Text",
          types: ["Label"],
          props: { color: INK, fontSize: 15, fontWeight: "semibold" },
        },
        { name: "Title", props: { fontSize: 28, fontWeight: "bold" } },
        {
          name: "Panel",
          props: { background: WHITE, borderRadius: 20, paddingX: 20, paddingY: 16 },
        },
      ],
    ),
  );
}
