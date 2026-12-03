import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Code under vendor/ is imported by its bare name, as it would be from node_modules.
const vendor = fileURLToPath(new URL("./vendor/", import.meta.url));

export default defineConfig({
  plugins: [
    {
      name: "vendor",
      enforce: "pre",
      resolveId(id) {
        if (!/^[a-z][a-z0-9-]*$/.test(id)) return null;
        const entry = `${vendor}${id}/index.ts`;
        return existsSync(entry) ? entry : null;
      },
    },
  ],
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
