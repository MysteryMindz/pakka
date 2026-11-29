import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Same "@/*" alias as tsconfig.json, so route handlers can be imported in tests.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    exclude: [...configDefaults.exclude, "tests/browser/**"],
    // Route imports and real scrypt password checks can exceed 5 s on a busy laptop or CI runner.
    testTimeout: 20_000,
  },
});
