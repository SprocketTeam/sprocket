import { describe, expect, it } from "vite-plus/test";
import { exportedHtml, exportFileName } from "../src/project/exportHtml.ts";
import { oneScene } from "./project.ts";

describe("exportedHtml", () => {
  const player = { js: 'console.log("</script><!--")', css: "a{}</style>" };

  it("puts the project, assets, script and styles in one page", () => {
    const project = { ...oneScene(null), name: "My <app>" };
    const html = exportedHtml(project, { a: "data:image/png;base64,AAAA" }, player);
    expect(html).toContain("<title>My &lt;app&gt;</title>");
    expect(html).toContain("data:image/png;base64,AAAA");
    expect(html).not.toMatch(/<script src|<link /);
  });

  it("can't be ended early by inlined text", () => {
    const project = { ...oneScene(null), name: "</script><b>" };
    const html = exportedHtml(project, {}, player);
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    const data = html.match(/id="sprocket-data">(.*?)<\/script>/s)![1]!;
    expect(JSON.parse(data).project.name).toBe("</script><b>");
  });

  it("carries the workspace it came from, which keeps its saved data apart", () => {
    const html = exportedHtml(oneScene(null), {}, player, "p42");
    const data = html.match(/id="sprocket-data">(.*?)<\/script>/s)![1]!;
    expect(JSON.parse(data).storage).toBe("p42");
  });

  it("never has the project's own id, and has the app's only with an app ID", () => {
    const project = { ...oneScene(null), id: "mine", signIn: { app: "a1", project: "mine" } };
    const dataOf = (html: string) =>
      JSON.parse(html.match(/id="sprocket-data">(.*?)<\/script>/s)![1]!) as Record<string, unknown>;
    expect(JSON.stringify(dataOf(exportedHtml(project, {}, player)))).not.toContain("mine");
    const app = { id: "a1", project: "mine", site: "https://s", studio: "https://t" };
    expect(dataOf(exportedHtml(project, {}, player, "", app)).app).toEqual(app);
  });

  it("names the file after the project", () => {
    expect(exportFileName("a/b: c")).toBe("a-b- c.html");
    expect(exportFileName(" ")).toBe("project.html");
  });
});
