import { defineExtension } from "@sprocket/lang";
import { CLOUD_BLOCKS } from "./blocks.ts";

export const CLOUD = "sprocket.cloud";

const README = `# Cloud

Your Sprocket account in the studio, and everything that needs it:

- **Sprocket Cloud** keeps your projects, so you can open them on your other devices.
- **Share** makes a link that anyone can open.
- **Teams** save projects in one place and work on them together.
- **Settings sync** keeps your settings the same on every device.

You don't need an account to use Sprocket. Without one, your projects stay on this device.

Cloud variables and the **username** block come from Cloud Blocks, which Cloud uses.
`;

/** Accounts, projects in Sprocket Cloud, sharing, and teams. What it adds to the window is in `parts.tsx`. */
export const cloud = defineExtension({
  id: CLOUD,
  name: "Cloud",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "Your Sprocket account, projects in Sprocket Cloud, sharing, and teams.",
  readme: README,
  module: "",
  permissions: ["commands"],
  dependencies: [{ id: CLOUD_BLOCKS, version: "^1.0.0" }],
  builtIn: true,
  required: true,
  behaviors: {},
  contributes: {},
});
