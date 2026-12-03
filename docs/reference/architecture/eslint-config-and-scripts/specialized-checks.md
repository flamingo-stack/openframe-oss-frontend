# Specialized Checks

The Specialized Checks module is the specialized layer of the shared OpenFrame frontend ESLint configuration. It packages focused checks for Relay GraphQL usage, Storybook files, test code, type-aware TypeScript, and Prettier formatting. The module is consumed by applications through the `@flamingo-stack/openframe-frontend-core` package and is intended to be composed with the framework and base configuration layers rather than used as a standalone application configuration.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, pinned by this repository to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Module Position

Specialized Checks is a child of the `eslint-config-and-scripts` module. Its five exports are configuration layers or formatting settings:

| Export | Source | Primary Responsibility |
| --- | --- | --- |
| `relay` | [`relay.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/relay.js) | Correlates Relay GraphQL declarations with their component usage. |
| `storybook` | [`storybook.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/storybook.js) | Applies Storybook recommendations and fixture-specific exceptions. |
| `tests` | [`tests.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/tests.js) | Protects Vitest and Testing Library tests from false positives and weak assertions. |
| `typeChecked` | [`type-checked.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/type-checked.js) | Enables type-aware TypeScript safety and control-flow checks. |
| `prettierConfig` | [`prettier.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/prettier.js) | Provides shared formatting and Tailwind class-sorting settings. |

The first four exports are ESLint flat-config layers. `prettierConfig` is a Prettier configuration object and participates in formatting rather than ESLint rule composition.

```mermaid
flowchart TD
    App["Frontend Application"] --> Package["@flamingo-stack/openframe-frontend-core"]
    Package --> Base["Base Configuration"]
    Package --> Framework["Framework Integrations"]
    Package --> Specialized["Specialized Checks"]
    Specialized --> Relay["Relay Layer"]
    Specialized --> Storybook["Storybook Layer"]
    Specialized --> Tests["Test Layer"]
    Specialized --> Types["Type-Checked Layer"]
    Specialized --> Prettier["Prettier Configuration"]
    Base --> Lint["ESLint Flat Configuration"]
    Framework --> Lint
    Specialized --> Lint
    Prettier --> Format["Prettier Formatting"]
```

## Architecture Overview

The module follows an additive composition model. Each ESLint export selects a file scope and contributes plugins, settings, or rules. Consumers normally spread the applicable layers after the base and framework layers so that specialized behavior augments, rather than replaces, general JavaScript, React, and Next.js checks.

```mermaid
flowchart LR
    Source["Source Files"] --> Match["File Pattern Matching"]
    Match --> RelayRules["Relay Rules"]
    Match --> StoryRules["Storybook Rules"]
    Match --> TestRules["Test Rules"]
    Match --> TypeRules["Type-Aware Rules"]
    RelayRules --> Report["ESLint Findings"]
    StoryRules --> Report
    TestRules --> Report
    TypeRules --> Report
    Source --> PrettierRules["Prettier and Tailwind Formatting"]
    PrettierRules --> Formatted["Formatted Source"]
```

### Composition Order

The source comments define the expected order for the additive layers:

1. Apply the base configuration.
2. Apply the framework layer, such as React or Next.js.
3. Apply `relay` after the framework layer when Relay code is present.
4. Apply `storybook` after React when Storybook files are present.
5. Apply `tests` after the applicable framework layer for test files.
6. Apply `typeChecked` for TypeScript files, with a usable TypeScript project service.
7. Load `prettierConfig` from the Prettier configuration entry point.

The configuration does not define application routes, runtime services, API endpoints, or persisted data. Its runtime effect is limited to static analysis and formatting during development and CI.

## Relay Checks

The `relay` export registers `eslint-plugin-relay` manually because the plugin's recommended configuration is not a complete flat configuration. It spreads the plugin's TypeScript-recommended rules and adds three promoted errors:

- `relay/unused-fields` rejects fields fetched by a GraphQL operation but not consumed by the component.
- `relay/must-colocate-fragment-spreads` keeps fragment spreads close to the component that consumes them.
- `relay/hook-required-argument` ensures Relay hooks receive the required argument.

The layer targets JavaScript and TypeScript source files with JavaScript or JSX extensions as well as TypeScript and TSX extensions. It is intentionally additive and should follow the React or Next.js layer.

```mermaid
flowchart TD
    Template["GraphQL Tagged Template"] --> Compiler["Relay Compiler"]
    Template --> Linter["Relay ESLint Rules"]
    Component["Component Consumption"] --> Linter
    Fragment["Fragment Location"] --> Linter
    Linter --> Unused["Unused Field Finding"]
    Linter --> Colocation["Fragment Colocation Finding"]
    Linter --> Hook["Hook Argument Finding"]
    Compiler --> Build["Build-Time GraphQL Validation"]
```

This split is important: compiler validation checks the GraphQL document, while the specialized lint rules correlate the document with how the component consumes it.

## Storybook Checks

The `storybook` export spreads the plugin's flat recommended configuration from `eslint-plugin-storybook`. It then applies Storybook-only adjustments to story files and `.storybook` configuration files:

- Disables `@typescript-eslint/no-explicit-any`, allowing fixture-oriented story data.
- Disables `unused-imports/no-unused-vars`, avoiding noise from story fixtures.
- Disables `@next/next/no-img-element`, because story images are stand-ins and should not require application-specific remote image configuration.

The layer applies to JavaScript, JSX, TypeScript, and TSX story files, plus matching files below `.storybook`. It does not weaken the corresponding rules for ordinary application files.

## Test Checks

The `tests` export is built with `promoteWarnings`, so the selected test rules are treated as errors. It registers Vitest and Testing Library plugins for test and test-directory patterns.

### Test Safety Rules

The inherited recommended rules and explicit settings address several failure modes:

- Awaiting Testing Library `findBy*` queries prevents tests from continuing before asynchronous assertions are ready.
- Testing Library's `no-node-access` rule discourages coupling tests to implementation markup.
- `no-conditional-expect` prevents assertions from being skipped by conditional control flow.
- `vitest/valid-expect` allows Vitest's documented two-argument form, where the second argument labels an assertion.
- `vitest/expect-expect` recognizes both direct `expect` calls and assertion helpers named with the `assert*` convention.
- `testing-library/custom-renders` is disabled because the repository has helper names containing `render` that do not return Testing Library render results.
- `no-script-url` is disabled in tests so security cases can directly express rejected `javascript:` input.
- `@next/next/no-img-element` is disabled because test files do not ship browser UI and commonly mock image components.

The configuration deliberately does not include `eslint-plugin-jest-dom`. The source documents that its preference rules do not catch the targeted safety failures and that an autofix can change assertion semantics.

```mermaid
flowchart TD
    TestFile["Test or Spec File"] --> Vitest["Vitest Recommended Rules"]
    TestFile --> Library["Testing Library Rules"]
    TestFile --> Local["Specialized Test Overrides"]
    Vitest --> Assertion["Assertion Validity"]
    Vitest --> Helper["Assertion Helper Recognition"]
    Library --> Async["Async Query Safety"]
    Library --> Dom["DOM Coupling Checks"]
    Local --> Fixtures["Fixture and Security-Test Exceptions"]
    Assertion --> TestResult["Reliable Test Feedback"]
    Helper --> TestResult
    Async --> TestResult
    Dom --> TestResult
    Fixtures --> TestResult
```

## Type-Checked Rules

The `typeChecked` export enables the TypeScript ESLint parser with `projectService: true` and uses the current working directory as `tsconfigRootDir`. It targets TypeScript and TSX source files and requires a TypeScript project that can cover the linted files.

The source describes this layer as required rather than optional for the shared lint contract. It also notes that type-aware linting builds a TypeScript program and therefore needs more memory than the fast lint pass. Consumers that spread this layer should provide the documented Node.js heap configuration in their lint or CI environment.

### Asynchrony and Control Flow

The layer reports:

- Floating promises.
- Misused promises, while allowing promise-returning JSX attributes through the configured `checksVoidReturn.attributes` exception.
- Awaiting non-thenable values.
- Functions marked or inferred as requiring `await` but containing none.
- Incorrect `return await` usage except inside `try` blocks, where retaining the frame improves error stack traces.
- Non-exhaustive switches over unions, with configured default handling.
- Non-atomic updates.

### Unsafe Type and Injection Checks

The layer also rejects unsafe assignment, member access, arguments, calls, and returns. It catches unnecessary assertions, requires unknown catch callback variables, checks for implied evaluation through the TypeScript-aware rule, and enforces dot notation for literal property keys.

The plain `no-implied-eval` and `dot-notation` rules are disabled where their TypeScript-aware replacements take over. This avoids duplicate or less-informed diagnostics.

## Prettier Configuration

`prettierConfig` is the formatting half of the module. It establishes a shared style contract:

- 120-character print width.
- Two-space indentation without tabs.
- Semicolons and single quotes in JavaScript and TypeScript.
- Double quotes in JSX attributes.
- Trailing commas wherever valid.
- Bracket spacing and non-same-line brackets.
- Omitted parentheses for a single arrow-function parameter where valid.
- LF line endings.

The configuration resolves `prettier-plugin-tailwindcss` to an absolute path. This prevents plugin resolution from depending on the directory from which Prettier is invoked.

### Tailwind-Aware Formatting

The shared Tailwind configuration recognizes the functions `cn`, `cva`, `clsx`, and `twMerge` as class-string producers. It also sorts class strings supplied through the following custom properties:

- `triggerClassName`
- `contentClassName`
- `backgroundClassName`
- `rowClassName`
- `valueClassName`
- `inputClassName`
- `labelClassName`
- `initialsClassName`
- `indicatorClassName`
- `iconClassName`
- `containerClassName`
- `mainClassName`
- `buttonClassName`
- `wrapperClassName`
- `shadowClassName`

The source records a compatibility detail: Prettier can format embedded GraphQL while Biome leaves it unchanged. Consumers that need to avoid that formatting churn can disable embedded-language formatting locally.

## End-to-End Processing Flow

The following flow shows how a changed file is evaluated. Only the matching specialized layer runs for a given file, although a file can match more than one layer when its role overlaps, such as a TypeScript Storybook test.

```mermaid
flowchart TD
    Change["Changed File"] --> Classify["Classify by Extension and Path"]
    Classify --> RelayMatch{{"Relay Source?"}}
    RelayMatch -->|"Yes"| RelayRun["Run Relay Checks"]
    RelayMatch -->|"No"| StoryMatch{{"Storybook File?"}}
    StoryMatch -->|"Yes"| StoryRun["Run Storybook Checks"]
    StoryMatch -->|"No"| TestMatch{{"Test File?"}}
    TestMatch -->|"Yes"| TestRun["Run Test Checks"]
    TestMatch -->|"No"| TypeMatch{{"TypeScript File?"}}
    TypeMatch -->|"Yes"| TypeRun["Build TypeScript Program and Run Checks"]
    TypeMatch -->|"No"| Basic["No Type-Aware Specialized Layer"]
    RelayRun --> Findings["Report Findings"]
    StoryRun --> Findings
    TestRun --> Findings
    TypeRun --> Findings
    Basic --> Findings
    Change --> Format["Run Prettier When Formatting Is Requested"]
    Format --> Output["Formatted Output"]
```

## Operational Considerations

### Memory and Performance

The type-checked layer is substantially more expensive than syntax-only linting because it constructs a TypeScript program. CI and scripts that include it should allocate the heap documented by the source configuration. The other layers are primarily rule matching and plugin evaluation, although Relay, Storybook, and Testing Library still depend on their respective plugin versions and flat-config behavior.

### Configuration Compatibility

The specialized exports assume ESLint flat configuration. In particular:

- Relay registers its plugin explicitly because the plugin's recommended object does not register a plugin.
- Storybook uses `configs['flat/recommended']`, not the legacy unprefixed recommended configuration.
- Vitest contributes only its recommended `rules` because its preset is in legacy eslintrc shape.
- The TypeScript layer supplies its parser and plugin directly.

These details should be preserved when upgrading dependencies. Replacing a flat entry with a legacy preset can result in a configuration that loads without applying the intended rules.

### Formatting Engine Migration

The Prettier values are designed to reproduce the existing Biome formatting contract as closely as possible. Tailwind sorting is intentionally enabled through the resolved plugin. Changes to print width, quoting, embedded-language formatting, or Tailwind function recognition can produce broad diffs and should be reviewed as formatting changes rather than ordinary lint changes.

## Maintenance Guidance

When extending Specialized Checks:

1. Keep each concern in its own additive layer and preserve file scoping.
2. Prefer rules that catch correctness, safety, or maintainability defects over stylistic preferences.
3. Add explicit plugin registration when a dependency does not expose a complete flat configuration.
4. Keep test exceptions limited to fixtures, mocks, and security payloads that are not shipped.
5. Reassess memory requirements when adding type-aware rules, even if the rule itself appears inexpensive.
6. Verify formatting changes against both application source and GraphQL-tagged templates.
7. Preserve the source-of-truth implementations in the OpenFrame OSS Library and update the pinned artifact intentionally.

The authoritative implementations for this module are [`relay.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/relay.js), [`storybook.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/storybook.js), [`tests.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/tests.js), [`type-checked.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/type-checked.js), and [`prettier.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/prettier.js).
