import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

Object.assign(process.env, parseEnv(readFileSync(".env.test", "utf8")));

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["{src,scripts}/**/*.test.ts"], globalSetup: "./vitest.setup-db.ts" },
});
