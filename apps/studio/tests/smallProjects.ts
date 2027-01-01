import { b, SELF, types } from "@sprocket/lang";
import {
  addModifier,
  createNode,
  defaultsFor,
  PROJECT_SETTINGS,
  type NodeType,
  type Project,
  type PropValue,
  type Scene,
  type SceneNode,
  SCHEMA,
} from "../src/project/model.ts";
import { emojiImage, organize, withScript } from "../src/project/templateKit.ts";
import { newId } from "../src/id";

// Two small projects for tests that need one with a script.

function node(
  type: NodeType,
  name: string,
  props: Record<string, PropValue> = {},
  children: SceneNode[] = [],
): SceneNode {
  const made = createNode(type, name);
  return { ...made, props: { ...made.props, ...props }, children };
}

function scene(name: string, root: SceneNode, settings: Record<string, PropValue> = {}): Scene {
  return { id: newId(), name, root, settings };
}

const level = (name: string, children: SceneNode[] = []) =>
  scene(name, node("Group2D", name, {}, children));

const app = (...pages: Scene[]): Project =>
  organize({
    schema: SCHEMA,
    name: "Untitled",
    type: "app",
    scenes: pages,
    settings: defaultsFor(PROJECT_SETTINGS),
  });

const gameOf = (...scenes: Scene[]): Project =>
  organize({
    schema: SCHEMA,
    name: "Untitled",
    type: "game",
    scenes,
    settings: defaultsFor(PROJECT_SETTINGS),
  });

/** A number and a button that adds one to it. */
export function counter(): Project {
  const add = b.op(b.v("count"), "+", b.num(1));
  return app(
    scene(
      "Home",
      withScript(
        node("Center", "Home", { paddingX: 16, paddingY: 16 }, [
          node("Container", "Column", { align: "center", gap: 12 }, [
            node("Heading", "Count", { text: "0" }),
            node("Button", "AddButton", { text: "Add one" }),
          ]),
        ]),
        b.program({
          globals: [b.let("count", b.num(0), types.number)],
          scripts: [
            b.on("AddButton", "pressed", {}, [
              b.set("count", add),
              b.setProp("Count", "text", b.call("toText", b.v("count"))),
            ]),
          ],
        }),
      ),
    ),
  );
}

/** A ball that bounces around the screen, and scores when it is pressed. */
export function bounce(): Project {
  const ball = withScript(
    addModifier(
      addModifier(
        node("Sprite", "Ball", {
          x: 240,
          y: 180,
          image: emojiImage("⚽"),
          "collider.shape": "circle",
          "collider.width": 38,
          "collider.height": 38,
          "physics.edges": "bounce",
        }),
        "Collider",
      ),
      "Physics",
    ),
    b.program({
      globals: [b.let("hits", b.num(0), types.number)],
      scripts: [
        b.onStart([
          b.setProp(SELF, "physics.velocity.x", b.num(240)),
          b.setProp(SELF, "physics.velocity.y", b.num(180)),
        ]),
        b.on("Ball", "pressed", {}, [
          b.set("hits", b.op(b.v("hits"), "+", b.num(1))),
          b.setProp("Score", "text", b.op(b.text("Hits: "), "+", b.call("toText", b.v("hits")))),
        ]),
      ],
    }),
  );
  return gameOf(
    level("Main", [node("Text2D", "Score", { x: 240, y: 32, text: "Hits: 0", size: 20 }), ball]),
  );
}
