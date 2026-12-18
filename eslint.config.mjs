import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import vitest from "@vitest/eslint-plugin";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";
import { defineConfig, globalIgnores } from "eslint/config";

// UI standard (docs/agents/conventions.md): use ShadCN Alert, not a plain element with role="alert".
const NO_PLAIN_ALERT = {
  selector:
    "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='role']:matches([value.value='alert'], [value.expression.value='alert'])",
  message: 'Use the ShadCN Alert component (@/components/ui/alert) instead of a plain element with role="alert".',
};

// Colors go through theme tokens (docs/adr/0005-four-themes.md): every class string must look right in
// four Themes, each light and dark. Matches Tailwind palette utilities such as text-red-500 or
// dark:from-slate-200 in any string literal.
const PALETTE_CLASS =
  "(^|[\\s:])(bg|text|border|from|via|to|ring|outline|fill|stroke|decoration|divide|placeholder|shadow|accent|caret)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d";
const NO_PALETTE_COLORS = [`Literal[value=/${PALETTE_CLASS}/]`, `TemplateElement[value.raw=/${PALETTE_CLASS}/]`].map(
  (selector) => ({
    selector,
    message:
      "Use a theme token (bg-muted, text-primary, text-success, ...) instead of a Tailwind palette color, so it follows the Theme. Year in Review and the Summary Card are exempt.",
  }),
);

// A script's .catch(console.error) logs the crash and still exits 0, so cron reports success.
const NO_CATCH_CONSOLE_ERROR = {
  selector:
    "CallExpression[callee.property.name='catch'][arguments.0.object.name='console'][arguments.0.property.name='error']",
  message: "Use exitOnError from scripts/lib/script-exit.ts so a crash exits non-zero.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: {
      "simple-import-sort": simpleImportSort,
      "unused-imports": unusedImports,
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        {
          prefer: "type-imports",
          fixStyle: "separate-type-imports",
        },
      ],
      // Turn off the default no-unused-vars rule (replaced by unused-imports plugin)
      "@typescript-eslint/no-unused-vars": "off",
      // Warn about unused imports (auto-fixable)
      "unused-imports/no-unused-imports": "warn",
      // Warn about unused variables (not auto-fixable, but helps catch issues)
      "unused-imports/no-unused-vars": [
        "warn",
        {
          vars: "all",
          varsIgnorePattern: "^_",
          args: "after-used",
          argsIgnorePattern: "^_",
        },
      ],
      // Enforce arrow functions for React components
      "react/function-component-definition": [
        "warn",
        {
          namedComponents: "arrow-function",
          unnamedComponents: "arrow-function",
        },
      ],
      // Require explicit return types on complex functions
      "@typescript-eslint/explicit-function-return-type": [
        "warn",
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
          allowHigherOrderFunctions: true,
          allowDirectConstAssertionInArrowFunctions: true,
          allowConciseArrowFunctionExpressionsStartingWithVoid: true,
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "node:test",
              message: "Use vitest instead of node:test",
            },
            {
              name: "next/router",
              message: "Use router from next/navigation instead",
            },
          ],
          patterns: [
            {
              group: ["@radix-ui", "@radix-ui/*"],
              message: "Import from ui/components or add new ShadCN component instead",
            },
          ],
        },
      ],
      "no-restricted-syntax": ["error", NO_PLAIN_ALERT],
    },
  },
  {
    // A later block replaces no-restricted-syntax rather than merging, so it repeats NO_PLAIN_ALERT.
    files: ["src/**/*.tsx"],
    ignores: ["src/**/year-in-review/**", "src/components/ui/**", "src/**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": ["error", NO_PLAIN_ALERT, ...NO_PALETTE_COLORS],
    },
  },
  {
    // A later block replaces no-restricted-syntax rather than merging, so it repeats NO_PLAIN_ALERT.
    files: ["scripts/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", NO_PLAIN_ALERT, NO_CATCH_CONSOLE_ERROR],
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx"],
    plugins: { vitest },
    rules: {
      // A skipped test is a test that no longer runs: fix it or delete it.
      "vitest/no-disabled-tests": "error",
      // Test-naming standard (docs/agents/conventions.md, "Test structure"): no leading "should",
      // no magic numbers, no " and " joining two behaviours, no "correctly"/"properly".
      // Digits are allowed inside names and identifiers (ISBN-13, IPv4, isValidIsbn13), for 0,
      // 100% and four-digit years (19xx/20xx). " and " is only flagged before a lowercase word
      // ending in a single "s", i.e. a third-person verb ("and returns"); conditions and noun
      // lists ("outside December and January", "and progress", "and series") pass.
      // Escape hatch for other genuine cases, with the reason after "--":
      //   // eslint-disable-next-line vitest/valid-title -- 978 is the ISBN-13 prefix, not a tunable
      "vitest/valid-title": [
        "error",
        {
          disallowedWords: ["correctly", "properly"],
          mustNotMatch: [
            "^[Ss]hould\\b|(?<![\\p{L}\\d-])(?!0(?!\\d)|100%|(?:19|20)\\d\\d(?!\\d))\\d|\\sand\\s+(?!(?:is|has|was|does|its|this|series)\\b)[a-z]*[a-rt-z]s\\b",
            'Test titles follow docs/agents/conventions.md: no leading "should", no magic numbers (name the mechanic), and no " and " joining two behaviours (split the test). See the escape hatch in eslint.config.mjs.',
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/components/ui/**",
    "eslint.config.mjs",
    // Agent worktrees live under .claude/worktrees/ and must not be linted as repo files.
    ".claude/**",
  ]),
]);

export default eslintConfig;
