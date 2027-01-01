import { b } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { attach, lifted } from "./project.ts";
import { AppUnderTest } from "../src/extensions/testing.ts";
import { styleOf } from "../src/project/style.ts";
import {
  createNode,
  defaultsFor,
  isA,
  nodeSpec,
  PROJECT_SETTINGS,
  SCHEMA,
  type Project,
  type Scene,
  type SceneNode,
} from "../src/project/model.ts";

const node = (
  type: Parameters<typeof createNode>[0],
  name: string,
  props = {},
  children: SceneNode[] = [],
) => {
  const made = createNode(type, name);
  return { ...made, props: { ...made.props, ...props }, children };
};
const withScript = (target: SceneNode, program: ReturnType<typeof b.program>): SceneNode =>
  attach({ ...target }, { id: `${target.name}-script`, name: target.name, program, layout: {} });
const page = (id: string, root: SceneNode, parent?: string): Scene => ({
  id,
  name: root.name,
  root,
  settings: {},
  ...(parent && { parent }),
});

// A Sign Up page, then the App: a header and tab bar that stay, with a subpage per tab between them.
function project(): Project {
  const subpage = (name: string) =>
    withScript(
      node("Container", name, {}, [node("Label", `${name}Text`, { text: name })]),
      b.program({
        scripts: [b.onStart([b.do(b.call("print", b.text(`${name} started`)))])],
      }),
    );
  const app = withScript(
    node("Container", "App", { gap: 0 }, [
      node("Label", "Header", { text: "My App" }),
      node("Subpages", "Views", { expand: true }),
      node("Container", "TabBar", { direction: "row" }, [
        node("Button", "HomeTab", { text: "Home" }),
        node("Button", "ProfileTab", { text: "Profile" }),
      ]),
    ]),
    b.program({
      scripts: [
        b.on("HomeTab", "pressed", {}, [b.switchSubscene(b.text("Home"))]),
        b.on("ProfileTab", "pressed", {}, [b.switchSubscene(b.text("Profile"))]),
      ],
    }),
  );
  const signUp = withScript(
    node("Container", "SignUp", {}, [node("Button", "Join", { text: "Join" })]),
    b.program({
      scripts: [b.on("Join", "pressed", {}, [b.changeScene("App")])],
    }),
  );
  return lifted({
    schema: SCHEMA,
    name: "Untitled",
    scenes: [
      page("signup", signUp),
      page("app", app),
      page("home", subpage("Home"), "app"),
      page("profile", subpage("Profile"), "app"),
    ],
    main: "signup",
    settings: defaultsFor(PROJECT_SETTINGS),
  });
}

describe("Subpages", () => {
  test("is a layout control, so it sits in a page's column and fills the space it's given", () => {
    expect(isA("Subpages", "Control")).toBe(true);
    expect(nodeSpec("Subpages").props.map((p) => p.name)).toContain("start");
    expect(styleOf("Subpages", {})).toMatchObject({
      display: "flex",
      flexDirection: "column",
    });
  });

  test("an app's tabs switch subpages while the header and tab bar stay", () => {
    const app = new AppUnderTest(project());
    expect(app.scene).toBe("SignUp");
    app.press("Join");
    expect(app.scene).toBe("App");
    expect(app.prop("HomeText", "text")).toBe("Home");
    expect(app.prop("ProfileText", "text")).toBeUndefined();
    app.press("ProfileTab");
    expect(app.prop("ProfileText", "text")).toBe("Profile");
    expect(app.prop("HomeText", "text")).toBeUndefined();
    expect(app.prop("Header", "text")).toBe("My App");
    app.press("HomeTab");
    expect(app.prop("HomeText", "text")).toBe("Home");
    // Each subpage is set up fresh when it shows.
    expect(app.output).toEqual(["Home started", "Profile started", "Home started"]);
    expect(app.errors).toEqual([]);
  });
});
