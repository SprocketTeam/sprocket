import { defineConfig } from "vite-plus";
import { ownSafety } from "./vite.ts";

export default defineConfig({ plugins: [ownSafety()] });
