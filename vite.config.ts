import { defineConfig } from "vite-plus"

const config: ReturnType<typeof defineConfig> = defineConfig({
  lint: {
    categories: {
      correctness: "error",
      nursery: "error",
      pedantic: "error",
      perf: "error",
      restriction: "error",
      style: "error",
      suspicious: "error",
    },
    env: { builtin: true, node: true },
    // Cinnamon JS test scripts use GI globals and run with cjs, outside Node.
    ignorePatterns: [
      "**/.stryker-tmp*/**",
      "**/node_modules/**",
      "**/dist/**",
      "tests/fixtures/lint/**",
      "**/scripts/*.cjs",
    ],
    plugins: [
      "unicorn",
      "typescript",
      "oxc",
      "eslint",
      "import",
      "node",
      "promise",
      "jsdoc",
    ],
    rules: {
      "eslint/arrow-body-style": ["error", "as-needed"],
      "eslint/func-style": ["error", "expression"],
      "eslint/one-var": ["error", "never"],
      "eslint/no-unneeded-ternary": "error",
      "eslint/sort-imports": ["error", { ignoreDeclarationSort: true }],
      "eslint/id-length": "off",
      "eslint/max-depth": "off",
      "eslint/max-lines": "off",
      "eslint/max-lines-per-function": "off",
      "eslint/max-params": "off",
      "eslint/no-console": "off",
      "eslint/no-continue": "off",
      "eslint/no-duplicate-imports": "off",
      "eslint/no-magic-numbers": "off",
      "eslint/no-ternary": "off",
      "eslint/no-undefined": "off",
      "eslint/sort-keys": "off",
      "eslint/sort-vars": "off",
      "import/exports-last": "off",
      "import/extensions": "off",
      "import/group-exports": "off",
      "import/max-dependencies": "off",
      // Node built-ins are part of the target runtime.
      "import/no-nodejs-modules": "off",
      "import/no-default-export": "off",
      "import/no-named-export": "off",
      "import/prefer-default-export": "off",
      "oxc/no-barrel-file": "off",
      "oxc/no-rest-spread-properties": "off",
      "typescript/no-empty-interface": ["error", { allowSingleExtends: true }],
      "typescript/no-empty-object-type": [
        "error",
        { allowInterfaces: "with-single-extends" },
      ],
      "unicorn/filename-case": [
        "error",
        {
          cases: {
            camelCase: true,
            kebabCase: false,
            pascalCase: true,
            snakeCase: false,
          },
        },
      ],
      "typescript/consistent-type-imports": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-floating-promises": "error",
      "typescript/no-misused-promises": "error",
      "typescript/no-non-null-assertion": "error",
      "typescript/no-unnecessary-boolean-literal-compare": "error",
      "typescript/no-unnecessary-condition": "error",
      "typescript/no-unnecessary-parameter-property-assignment": "error",
      "typescript/no-unnecessary-qualifier": "error",
      "typescript/no-unnecessary-template-expression": "error",
      "typescript/no-unnecessary-type-arguments": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/no-unnecessary-type-constraint": "error",
      "typescript/no-unnecessary-type-conversion": "error",
      "typescript/no-unnecessary-type-parameters": "error",
      "typescript/no-unsafe-argument": "error",
      "typescript/no-unsafe-assignment": "error",
      "typescript/no-unsafe-call": "error",
      "typescript/no-unsafe-class-instance-assignment": "error",
      "typescript/no-unsafe-declaration-merging": "error",
      "typescript/no-unsafe-enum-assignment": "error",
      "typescript/no-unsafe-enum-comparison": "error",
      "typescript/no-unsafe-function-type": "error",
      "typescript/no-unsafe-member-access": "error",
      "typescript/no-unsafe-return": "error",
      "typescript/no-unsafe-type-assertion": "error",
      "typescript/no-unsafe-unary-minus": "error",
      "typescript/strict-boolean-expressions": [
        "error",
        { allowNumber: false, allowString: false, allowNullableObject: false },
      ],
      "typescript/switch-exhaustiveness-check": "error",
    },
    settings: {
      jsdoc: {
        augmentsExtendsReplacesDocs: false,
        exemptDestructuredRootsFromChecks: false,
        ignoreInternal: false,
        ignorePrivate: false,
        ignoreReplacesDocs: true,
        implementsReplacesDocs: false,
        overrideReplacesDocs: true,
        tagNamePreference: {},
      },
    },
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        // Ambient GI declarations must remain in script scope.
        files: ["tests/pool/gi.d.ts"],
        rules: { "import/unambiguous": "off" },
      },
      // Native lifecycle code and ordered desktop scenarios are procedural.
      {
        files: [
          "packages/*/src/**/*.ts",
          "packages/vitest-cinnamon/stage.mts",
          "tests/acceptance/**/*.ts",
          "tests/pool/**/*.ts",
        ],
        rules: {
          "eslint/max-statements": ["error", 20],
          "oxc/no-optional-chaining": "off",
          "import/no-relative-parent-imports": "off",
          "oxc/no-async-await": "off",
        },
      },
      {
        files: ["tests/acceptance/locked.cinnamon.ts"],
        rules: {
          // Cinnamon exposes the keybinding checks with leading underscores.
          "eslint/no-underscore-dangle": [
            "error",
            { allow: ["_lookupEntry", "_shouldFilterKeybinding"] },
          ],
          "eslint/max-statements": ["error", 36],
        },
      },
      {
        files: [
          "packages/vite-plugin-cinnamon/src/index.ts",
          "packages/vitest-cinnamon/src/config.ts",
          "packages/vitest-cinnamon/src/bridge.ts",
          "packages/vitest-cinnamon-runner/src/runtime.ts",
        ],
        rules: {
          // Vitest and Vite supply mutable contexts and source map payloads.
          "typescript/prefer-readonly-parameter-types": "off",
        },
      },
      {
        files: ["tests/**/*.ts", "examples/*.mts"],
        rules: {
          "oxc/no-async-await": "off",
          "import/no-relative-parent-imports": "off",
        },
      },
      {
        files: ["**/tests/**/*.ts"],
        plugins: [
          "unicorn",
          "typescript",
          "oxc",
          "eslint",
          "import",
          "node",
          "promise",
          "jsdoc",
          "vitest",
        ],
        rules: {
          "import/no-relative-parent-imports": "off",
          "vitest/no-unneeded-async-expect-function": "error",
          "vitest/consistent-test-it": [
            "error",
            { fn: "test", withinDescribe: "test" },
          ],
        },
      },
    ],
  },
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: { provider: "v8", include: ["packages/*/src/*.ts"] },
  },
  fmt: {
    ignorePatterns: [
      "**/.stryker-tmp*/**",
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/*.md",
      "**/*.markdown",
    ],
    printWidth: 80,
    semi: false,
    trailingComma: "es5",
  },
})
export default config
