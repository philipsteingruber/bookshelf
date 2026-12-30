import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { configDefaults, defineConfig } from "vitest/config";

// Tests that render React or run hooks need a DOM; everything else runs in plain Node,
// which skips creating a jsdom instance for each file.
const DOM_TESTS = [
  "src/app/**/*.test.tsx",
  "src/components/**/*.test.tsx",
  "src/hooks/**/*.test.tsx",
  // Plain .ts tests that still touch document or localStorage.
  "src/components/year-in-review/story-keys.test.ts",
  "src/lib/theme/themes.test.ts",
];
// Tests that run against a real in-process Postgres (PGlite), see src/lib/test-database.ts.
const DB_TESTS = ["**/*.db.test.ts"];
const EXCLUDE = [...configDefaults.exclude, ".next", ".dist", ".worktrees", ".claude/**"];

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    setupFiles: ["./vitest.setup.ts"],

    globals: true,

    // No root include: projects with `extends: true` merge arrays with the root,
    // so a root include would add every file to the dom project too.
    exclude: EXCLUDE,

    projects: [
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          include: DOM_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["**/*.{test,spec}.{ts,tsx}"],
          exclude: [...EXCLUDE, ...DOM_TESTS, ...DB_TESTS],
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          environment: "node",
          include: DB_TESTS,
          globalSetup: ["./vitest.db-setup.ts"],
        },
      },
    ],

    coverage: {
      exclude: [
        "src/generated/**",
        "node_modules/**",
        ".next/**",
        "**/*.test.{ts,tsx}",
        "**/*.config.{ts,js}",
        "vitest.setup.ts",
      ],
      reporter: ["text", "html"],
    },
  },
});
