import { defineConfig } from "fumadocs-mdx/config";
import {
  createFileSystemGeneratorCache,
  createGenerator,
  remarkAutoTypeTable,
} from "fumadocs-typescript";
import { remarkPlaygroundCode } from "./playgrounds.ts";

// Type tables are read from packages/lang at build time; the Worker never runs the compiler.
const generator = createGenerator({
  cache: createFileSystemGeneratorCache(".cache/fumadocs-typescript"),
});

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [[remarkAutoTypeTable, { generator }], remarkPlaygroundCode],
  },
});
