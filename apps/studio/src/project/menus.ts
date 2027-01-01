import type { PropValue, SceneNode } from "./model.ts";
import { node } from "./templateKit.ts";

// Menu pieces the games share. Their looks come from each game's own styles.

/** A control placed over the 2D screen: `fill` covers all of it, other anchors pin it there. */
export const over = (
  target: SceneNode,
  anchor: string,
  props: Record<string, PropValue> = {},
): SceneNode => ({
  ...target,
  props: { ...target.props, position: "absolute", anchor, ...props },
});

export const button = (name: string, text: string, props: Record<string, PropValue> = {}) =>
  node("Button", name, { text, ...props });

export const label = (name: string, text: string, props: Record<string, PropValue> = {}) =>
  node("Label", name, { text, ...props });

export const column = (
  name: string,
  children: SceneNode[],
  props: Record<string, PropValue> = {},
) => node("Container", name, { gap: 8, ...props }, children);

export const row = (name: string, children: SceneNode[], props: Record<string, PropValue> = {}) =>
  node("Container", name, { direction: "row", gap: 8, align: "center", ...props }, children);

/**
 * A pause menu's script: Escape or P opens and shuts it. Its process is always, so it still runs
 * while everything else is paused.
 */
export const pauseCode = (
  restart: string,
  quit: string,
) => `export default class PauseMenu extends Center {
  private toggle(): void {
    if (game.paused) {
      game.paused = false;
      this.visible = false;
    } else {
      game.paused = true;
      this.visible = true;
      ResumeButton.grabFocus();
    }
  }

  @onKey("Escape")
  private onEscape() {
    this.toggle();
  }

  @onKey("P")
  private onP() {
    this.toggle();
  }

  @on(ResumeButton.pressed)
  private onResume() {
    this.audio.play("select");
    this.toggle();
  }

  @on(RestartButton.pressed)
  private onRestart() {
    this.audio.play("select");
    game.paused = false;
    ${restart}
  }

  @on(QuitButton.pressed)
  private onQuit() {
    this.audio.play("select");
    game.paused = false;
    ${quit}
  }
}`;

/**
 * Members for a screen's script that make Space and Enter press its main button, wherever the focus
 * is. The script calls `waitForKeys()` when it shows, and `play()` is what the button does. `when` is
 * one more thing that has to be true, such as no popup being open.
 */
export const playKeys = (main: string, when = "") => `  private acceptsKeys: boolean = false;

  private async waitForKeys(): Promise<void> {
    // The press that ended the game doesn't count, so wait a moment and until the keys are let go.
    await wait(0.4);
    while (isKeyDown("Space") || isKeyDown("Enter")) {
      await wait(0.05);
    }
    this.acceptsKeys = true;
${
  when
    ? `    if (${when}) {
      ${main}.grabFocus();
    }`
    : `    ${main}.grabFocus();`
}
  }

  private playByKey(): void {
    if (this.acceptsKeys${when && ` && ${when}`}) {
      this.acceptsKeys = false;
      this.play();
    }
  }

  @onKey("Space")
  private onSpace() {
    this.playByKey();
  }

  @onKey("Enter")
  private onEnter() {
    this.playByKey();
  }`;
