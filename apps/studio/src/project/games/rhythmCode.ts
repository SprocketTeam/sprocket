import { playKeys } from "../menus.ts";
import { art } from "./rhythmArt.ts";

// The Rhythm Game's scripts, as the TypeScript view shows them.

export const LANES = [
  { name: "Left", key: "D", arrow: "ArrowLeft" },
  { name: "Down", key: "F", arrow: "ArrowDown" },
  { name: "Up", key: "J", arrow: "ArrowUp" },
  { name: "Right", key: "K", arrow: "ArrowRight" },
] as const;

/** Where the first lane is, how far apart they are, and the height of the line. */
export const LANE_X = 345;
export const LANE_WIDTH = 90;
export const LINE_Y = 440;

// Both were measured from the files: each starts exactly on its first beat.
export const SONGS = [
  {
    name: "Pop City",
    level: "Easy",
    sound: "popCity",
    bpm: 100,
    bars: [
      "........",
      "1...4...",
      "1.2.3...",
      "4.3.2...",
      "1.2.3...",
      "4.3.2...",
      "2.3.2.1.",
      "1.4.1.4.",
      "2.3.4...",
      "3.2.1.2.",
      "1.3.2.4.",
      "1..2.3.4",
      "3.2.4.1.",
      "4..3.2.1",
      "2.1.2.3.",
      "4.3.4.2.",
      "1..2.3.4",
      "3..4.2.1",
      "2.3.1.34",
      "3.4.2.21",
      "2.1.4.34",
      "3.1.2.12",
      "1..2.3.4",
      "3..4.2.1",
      "2.3.1.4.",
      "4.3.2.1.",
      "1.......",
    ],
  },
  {
    name: "Disco Challenge",
    level: "Hard",
    sound: "discoChallenge",
    bpm: 140,
    bars: [
      "........",
      "1...4...",
      "2...3...",
      "1...4.3.",
      "1.2.3.4.",
      "4.3.2.1.",
      "1.3.2.4.",
      "1...4321",
      "2.1.3.23",
      "4.3.2.32",
      "1.2.3.23",
      "4.2.1234",
      "3.4.1.21",
      "3.2.4.34",
      "3.4.1.21",
      "3.2.1234",
      "1.3.1.3.",
      "2.4.2.4.",
      "1.3.1.3.",
      "2.4.1...",
      "1.3.2.4.",
      "1.4.2.3.",
      "4.2.3.1.",
      "4.1.2...",
      "123.4.3.",
      "4.32.1.2",
      "123.4.34",
      "3.21.23.",
      "12.3.4.3",
      "1.2.4.34",
      "12.3.4.3",
      "4.3.1234",
      "1.2.3423",
      "4.3.2132",
      "1.2.3423",
      "4.3.2132",
      "1.23.4.3",
      "4.32.1.2",
      "1.2.1234",
      "3214....",
    ],
  },
] as const;

export const CHART = `type Song = {
  name: string;
  level: string;
  sound: SoundName;
  bpm: number;
  bars: string[];
};

export default class Chart extends Node {
  // Each text in \`bars\` is one bar of the song, with a character for every half beat.
  // 1 to 4 is a note in that lane, from the left. A dot is a rest.
  public static songs: Song[] = [
${SONGS.map(
  (song) => `    {
      name: "${song.name}",
      level: "${song.level}",
      sound: "${song.sound}",
      bpm: ${song.bpm},
      bars: [
${song.bars.map((bar) => `        "${bar}",`).join("\n")}
      ],
    },`,
).join("\n")}
  ];
}`;

export const STATS = `export default class Stats extends Node {
  public static song: number = 0;
  // One best score for each song.
  public static best: number[] = [${SONGS.map(() => 0).join(", ")}];
  // Notes are prefabs, which cannot see the scene, so what they follow and report is here.
  // Seconds since the first beat of the song. Everything in the game follows this.
  public static time: number = 0;
  // When each lane's key was last pressed. The first is lane 0, which isn't used.
  public static pressed: number[] = [-9, -9, -9, -9, -9];
  public static score: number = 0;
  public static combo: number = 0;
  public static longest: number = 0;
  public static perfect: number = 0;
  public static good: number = 0;
  public static miss: number = 0;
  public static word: string = "";
  public static wordAt: number = -9;
}`;

export const MUSIC = `export default class Music extends Node {
  private count: number = 5;
  private playing: boolean = false;
  private over: boolean = false;

  private start() {
    let song: Song = Chart.songs[Stats.song];
    // Four beats to get ready.
    Stats.time = -4 * 60 / song.bpm;
    Stats.pressed = [-9, -9, -9, -9, -9];
    Stats.score = 0;
    Stats.combo = 0;
    Stats.longest = 0;
    Stats.perfect = 0;
    Stats.good = 0;
    Stats.miss = 0;
    Stats.word = "";
    Stats.wordAt = -9;
    // Loads the song now, so that it starts right on time.
    this.audio.play(song.sound);
    this.audio.stop(song.sound);
  }

  private update(delta: number) {
    let song: Song = Chart.songs[Stats.song];
    Stats.time = Stats.time + delta;
    if (!this.playing) {
      let left: number = Math.floor(-Stats.time * song.bpm / 60) + 1;
      if (Stats.time >= 0) {
        this.playing = true;
        Stats.time = 0;
        CountText.visible = false;
        this.audio.play(song.sound);
      } else if (left < this.count) {
        this.count = left;
        CountText.text = String(left);
        this.audio.play("count");
      }
    }
    SongProgress.value = Math.max(0, Stats.time * song.bpm / 240 / song.bars.length * 100);
    if (Stats.time * song.bpm / 240 >= song.bars.length) {
      this.end();
    }
  }

  private end(): void {
    if (!this.over) {
      this.over = true;
      loadScene("Results");
    }
  }

  @on(Music.finished)
  private onFinished(sound: string) {
    if (this.playing && sound !== "count") {
      this.end();
    }
  }
}`;

export const NOTES = `export default class Notes extends Group2D {
  // How long a note can be seen before it reaches the line, in seconds.
  public ahead: number = 1.6;
  private bar: number = 0;
  private step: number = 0;

  private update(delta: number) {
    let song: Song = Chart.songs[Stats.song];
    while (this.bar < song.bars.length) {
      // Eight steps in a bar, each half a beat.
      let time: number = (this.bar * 8 + this.step) * 30 / song.bpm;
      if (time - Stats.time > this.ahead) {
        return;
      }
      let lane: string = song.bars[this.bar][this.step];
      if (lane !== ".") {
        spawn(Note, Notes, { lane: Number(lane), time: time });
      }
      this.step = this.step + 1;
      if (this.step === 8) {
        this.step = 0;
        this.bar = this.bar + 1;
      }
    }
  }
}`;

export const NOTE = `export default class Note extends Sprite {
  public lane: number = 1;
  public time: number = 0;
  public speed: number = 300;
  // How far from the beat a press can be, in seconds.
  public perfectTime: number = 0.06;
  public goodTime: number = 0.13;
  private done: boolean = false;
  private pictures: ImageAsset[] = [${LANES.map((l) => `"${art.ref(`note${l.name}`)}"`).join(", ")}];

  private start() {
    this.image = this.pictures[this.lane - 1];
    this.position.x = ${LANE_X - LANE_WIDTH} + this.lane * ${LANE_WIDTH};
    this.move();
  }

  private move(): void {
    this.position.y = ${LINE_Y} - (this.time - Stats.time) * this.speed;
  }

  private async update(delta: number) {
    if (this.done) {
      return;
    }
    this.move();
    let off: number = Math.abs(Stats.pressed[this.lane] - this.time);
    if (off <= this.goodTime) {
      // One press hits one note.
      Stats.pressed[this.lane] = -9;
      await this.hit(off <= this.perfectTime);
    } else if (Stats.time - this.time > this.goodTime) {
      await this.missed();
    }
  }

  private async hit(perfect: boolean): Promise<void> {
    this.done = true;
    Stats.combo = Stats.combo + 1;
    Stats.longest = Math.max(Stats.longest, Stats.combo);
    // Every 10 in a row adds 1 to what notes are multiplied by, up to 4.
    let times: number = Math.min(4, 1 + Math.floor(Stats.combo / 10));
    Stats.score = Stats.score + (perfect ? 100 : 50) * times;
    if (perfect) {
      Stats.perfect = Stats.perfect + 1;
    } else {
      Stats.good = Stats.good + 1;
    }
    Stats.word = perfect ? "Perfect" : "Good";
    Stats.wordAt = Stats.time;
    this.position.y = ${LINE_Y};
    tween(this.scale, { x: 1.6 }, 0.15, "easeOut");
    tween(this.scale, { y: 1.6 }, 0.15, "easeOut");
    await tween(this, { opacity: 0 }, 0.15, "linear");
    this.remove();
  }

  private async missed(): Promise<void> {
    this.done = true;
    Stats.combo = 0;
    Stats.miss = Stats.miss + 1;
    Stats.word = "Miss";
    Stats.wordAt = Stats.time;
    tween(this.position, { y: this.position.y + 60 }, 0.2, "linear");
    await tween(this, { opacity: 0 }, 0.2, "linear");
    this.remove();
  }
}`;

export const TARGET = `export default class Target extends Sprite {
  public lane: number = 1;
  public key: string = "D";
  public arrow: string = "ArrowLeft";
  private wasDown: boolean = false;

  private update(delta: number) {
    let down: boolean = isKeyDown(this.key) || isKeyDown(this.arrow);
    if (down && !this.wasDown) {
      Stats.pressed[this.lane] = Stats.time;
    }
    this.wasDown = down;
    this.opacity = down ? 1 : 0.45;
    this.scale.x = down ? 0.9 : 1;
    this.scale.y = down ? 0.9 : 1;
  }
}`;

export const HIT_WORD = `export default class HitWord extends Text2D {
  private shownAt: number = -9;

  private update(delta: number) {
    if (Stats.wordAt !== this.shownAt) {
      this.shownAt = Stats.wordAt;
      this.text = Stats.word;
      this.color = Stats.word === "Perfect" ? "#ffcc00" : Stats.word === "Good" ? "#ffffff" : "#ff8a9b";
      this.audio.play(Stats.word === "Miss" ? "miss" : "hit");
    }
    let age: number = Stats.time - this.shownAt;
    this.visible = age < 0.5;
    this.scale.x = 1 + Math.max(0, 0.1 - age) * 3;
    this.scale.y = 1 + Math.max(0, 0.1 - age) * 3;
  }
}`;

export const HUD = `export default class HUD extends Group2D {
  private start() {
    SongName.text = Chart.songs[Stats.song].name;
    BestText.text = String(Stats.best[Stats.song]);
  }

  private update(delta: number) {
    ScoreText.text = String(Stats.score);
    ComboText.text = String(Stats.combo);
    TimesText.text = "x" + String(Math.min(4, 1 + Math.floor(Stats.combo / 10)));
  }
}`;

export const MAIN = `export default class Main extends Group2D {
${playKeys("PlayButton", "MenuButtons.visible && !HowToPlayButton.hasFocus")}

  private async start() {
    MusicSlider.value = volumeOf("Music");
    SoundsSlider.value = volumeOf("Effects");
    await this.waitForKeys();
  }

  private showOptions(open: boolean): void {
    Options.visible = open;
    MenuButtons.visible = !open;
    if (open) {
      MusicSlider.grabFocus();
    }
  }

  private play(): void {
    this.audio.play("select");
    subscenes.switchTo("Songs");
  }

  @on(PlayButton.pressed)
  private onPlay() {
    this.play();
  }

  @on(HowToPlayButton.pressed)
  private onHowToPlay() {
    this.audio.play("select");
    subscenes.switchTo("HowToPlay");
  }

  @on(OptionsButton.pressed)
  private onOptions() {
    this.audio.play("select");
    this.showOptions(true);
  }

  @on(MusicSlider.changed)
  private onMusic(value: number) {
    setVolume("Music", value);
  }

  @on(SoundsSlider.changed)
  private onSounds(value: number) {
    setVolume("Effects", value);
  }

  @on(BackButton.pressed)
  private onBack() {
    this.audio.play("select");
    this.showOptions(false);
  }

  @onKey("Escape")
  private onEscape() {
    if (Options.visible) {
      this.showOptions(false);
    }
  }
}`;

const BACK = `  @on(BackButton.pressed)
  private onBack() {
    this.audio.play("select");
    subscenes.switchTo("Main");
  }

  @onKey("Escape")
  private onEscape() {
    subscenes.switchTo("Main");
  }
}`;

export const SONG_LIST = `export default class Songs extends Group2D {
  private start() {
    let i: number = 0;
    while (i < Chart.songs.length) {
      // A song that was just added has no best score yet.
      if (i === Stats.best.length) {
        Stats.best.push(0);
      }
      spawn(SongCard, SongList, { index: i });
      i = i + 1;
    }
  }

${BACK}`;

export const SONG_CARD = `export default class SongCard extends Container {
  public index: number = 0;

  private start() {
    let song: Song = Chart.songs[this.index];
    SongTitle.text = song.name;
    SongLevel.text = song.level + ", " + String(song.bpm) + " BPM";
    SongBest.text = "Best: " + String(Stats.best[this.index]);
    if (this.index === Stats.song) {
      StartButton.grabFocus();
    }
  }

  @on(StartButton.pressed)
  private onStart() {
    this.audio.play("select");
    Stats.song = this.index;
    loadScene("Game");
  }
}`;

export const HOW_TO_PLAY = `export default class HowToPlay extends Group2D {
  private start() {
    BackButton.grabFocus();
  }

${BACK}`;

export const RESULTS = `export default class Results extends Group2D {
${playKeys("PlayAgainButton")}

  private async start() {
    SongName.text = Chart.songs[Stats.song].name;
    ScoreText.text = String(Stats.score);
    if (Stats.score > Stats.best[Stats.song]) {
      Stats.best[Stats.song] = Stats.score;
      BestText.text = "New best";
    } else {
      BestText.text = "Best: " + String(Stats.best[Stats.song]);
    }
    PerfectCount.text = String(Stats.perfect);
    GoodCount.text = String(Stats.good);
    MissCount.text = String(Stats.miss);
    ComboCount.text = String(Stats.longest);
    await this.waitForKeys();
  }

  private play(): void {
    this.audio.play("select");
    loadScene("Game");
  }

  @on(PlayAgainButton.pressed)
  private onPlayAgain() {
    this.play();
  }

  @on(MenuButton.pressed)
  private onMenu() {
    this.audio.play("select");
    loadScene("Menu");
  }
}`;
