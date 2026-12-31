import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    // dist/ holds compiled copies of the tests: run each test once, from src/
    exclude: [...configDefaults.exclude, "dist/**"],
  },
});
