import { b } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { readUpload } from "../src/cloud/freeChat.ts";
import { NETWORKING } from "../src/networking/ids.ts";
import { toFile } from "../src/project/files.ts";
import { node, projectOf, scene } from "../src/project/templateKit.ts";

// What the simple version and Sprocket's own both do.

const upload = (sends: boolean) => {
  const root = node("Container", "Main", {}, [node("TextInput", "ChatInput")]);
  root.scripts = ["chat"];
  const program = b.program({
    scripts: [
      b.onStart(
        sends
          ? [b.ext(NETWORKING, "sendMessage", {}, [b.text("chat"), b.prop("ChatInput", "value")])]
          : [],
      ),
    ],
  });
  const files = [{ id: "chat", name: "Chat", program }];
  return toFile(projectOf("app", {}, { scenes: [scene("Main", root)], files }));
};
const read = (bytes: Uint8Array) => readUpload(new Uint8Array(bytes).buffer);

test("a project that sends typed text to others is refused, and says where", () => {
  const { problem, chat } = read(upload(true));
  expect(problem).toContain("text that players type to other players");
  expect(chat).toMatchObject([{ block: "send message", scriptName: "Chat", input: "ChatInput" }]);
});

test("a project that doesn't, or a file that isn't one, isn't a problem", () => {
  expect(read(upload(false)).problem).toBeUndefined();
  expect(readUpload(new ArrayBuffer(4))).toEqual({});
});
