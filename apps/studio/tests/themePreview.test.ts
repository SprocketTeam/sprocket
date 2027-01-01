// @vitest-environment jsdom
import { defineExtension, registerExtension } from "@sprocket/lang";
import { beforeAll, expect, test, vi } from "vite-plus/test";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => null }));

beforeAll(() => vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {} })));

const theme = (id: string, background: string) => ({
  id,
  label: id,
  base: "dark" as const,
  ui: { background, primary: "#123456" },
});

test("a previewed theme covers the chosen one from an extension, and goes away after", async () => {
  const themes = await import("../src/extensions/themes.ts");
  const { getThemeState, previewThemes } = await import("../src/theme.ts");
  registerExtension(
    defineExtension({
      id: "test.themes",
      name: "Test Themes",
      version: "1.0.0",
      publisher: "Test",
      description: "",
      permissions: ["themes"],
      behaviors: {},
      contributes: { themes: [theme("night", "#000011"), theme("moss", "#001100")] },
    }),
  );
  const stop = themes.watchColorThemes();
  const drawn = () => document.documentElement.style.getPropertyValue("--background");
  const [night, moss] = themes.contributedThemes().map((t) => t.theme);

  themes.previewContributedTheme(night!);
  expect(drawn()).toBe("#000011");
  previewThemes(null);
  expect(drawn()).toBe("");

  themes.selectColorTheme({ extension: "test.themes", theme: "night" });
  expect(drawn()).toBe("#000011");
  previewThemes({ editor: getThemeState().editorThemes.find((t) => t.highContrast)! });
  expect(drawn()).toBe("");
  themes.previewContributedTheme(moss!);
  expect(drawn()).toBe("#001100");
  previewThemes(null);
  expect(drawn()).toBe("#000011");
  stop();
});
