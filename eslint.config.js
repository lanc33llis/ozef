import prettier from "eslint-config-prettier";
import react from "eslint-plugin-react";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      tseslint.configs.recommended,
      react.configs.flat.recommended,
      react.configs.flat["jsx-runtime"],
      prettier,
    ],
    settings: { react: { version: "detect" } },
    rules: {
      "react/prop-types": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
    },
  },
  {
    // The library's Rollup build uses the classic JSX runtime.
    files: ["src/ozef.tsx", "src/default-components.tsx"],
    languageOptions: { parserOptions: { jsxPragma: "React" } },
  },
  {
    // Generated component namespaces and Zod compatibility use dynamic keys.
    files: ["src/ozef.tsx", "src/types.ts", "src/schema.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "react/display-name": "off",
    },
  },
);
