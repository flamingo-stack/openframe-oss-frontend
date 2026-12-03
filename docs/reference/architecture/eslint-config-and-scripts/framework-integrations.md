# Framework Integrations

The Framework Integrations module provides the framework-specific flat ESLint configurations used by OpenFrame OSS Frontend. It exposes separate presets for Next.js applications and React applications that do not use Next.js, while sharing the repository's base lint policy and warning-promotion behavior.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact consumed by `apps/web`. Its two public configuration exports are `next` and `react`.

## Purpose and Scope

Framework Integrations solves the framework boundary in the linting stack:

- The Next.js preset adds Next Core Web Vitals and Next TypeScript rules.
- The React preset adds the flat `recommended-latest` configuration from `eslint-plugin-react-hooks` without importing Next.js rules.
- Both presets start with the shared `base` configuration.
- Both presets pass framework presets through `promoteWarnings`, ensuring preset warnings follow the repository's enforcement policy.
- Both presets append local corrections after third-party presets so the module's intended severities and parser options win through flat-config ordering.

This module contains lint configuration rather than runtime application behavior. It does not define routes, UI components, API endpoints, or application state.

## Module Position

Framework Integrations is a child of the repository's ESLint configuration and script area. At runtime, the configuration is assembled by the consuming ESLint process rather than by the OpenFrame application itself.

```mermaid
flowchart LR
    App["OpenFrame application"] --> ESLint["ESLint flat-config loader"]
    ESLint --> Framework["Framework Integrations"]
    Framework --> Next["next preset"]
    Framework --> React["react preset"]
    Framework --> Base["Shared base configuration"]
    Framework --> Promotion["promoteWarnings"]
    Next --> NextConfig["eslint-config-next"]
    React --> Hooks["eslint-plugin-react-hooks"]
```

## Public Configuration Exports

### `next`

The `next` export is an ordered flat-config array for Next.js applications. Its composition is:

1. The shared `base` array.
2. `nextCoreWebVitals`, passed through `promoteWarnings`.
3. `nextTypescript`, passed through `promoteWarnings`.
4. A severity correction block named `flamingo/next/severities`.
5. A JSX parser correction block named `flamingo/next/jsx-pragma`.
6. A CommonJS exception block named `flamingo/next/commonjs`.
7. A framework-specific rules block named `flamingo/next`.

The preset requires `next` to be installed in the consuming project. The imported Next configuration loads its parser from Next's compiled dependencies while the configuration is being loaded, so a missing Next installation fails before lint rules run.

### `react`

The `react` export is an ordered flat-config array for React applications that are not Next.js applications, such as Vite or Tauri applications. Its composition is:

1. The shared `base` array.
2. The flat `recommended-latest` configuration from `eslint-plugin-react-hooks`, passed through `promoteWarnings`.
3. A JSX parser-options block named `flamingo/react`.
4. A framework-specific severity block named `flamingo/react/severities`.

The preset intentionally uses `reactHooks.configs.flat['recommended-latest']`. The flat configuration is required because the legacy top-level `recommended-latest` configuration uses an array of plugin names, which flat config rejects.

## Configuration Architecture

The module uses composition instead of maintaining separate copies of the complete base policy. The ordering is significant: later flat-config objects override earlier objects when their file globs overlap.

```mermaid
flowchart TD
    Base["Shared base policy"] --> NextStack["Next.js configuration stack"]
    Base --> ReactStack["React configuration stack"]
    NextStack --> NextVitals["Next Core Web Vitals"]
    NextStack --> NextTypescript["Next TypeScript"]
    ReactStack --> ReactHooks["React Hooks recommended-latest"]
    NextVitals --> PromoteNext["promoteWarnings"]
    NextTypescript --> PromoteNext
    ReactHooks --> PromoteReact["promoteWarnings"]
    PromoteNext --> NextCorrections["Next corrections"]
    PromoteReact --> ReactCorrections["React corrections"]
    NextCorrections --> NextResult["next export"]
    ReactCorrections --> ReactResult["react export"]
```

### Why Corrections Come Last

Both framework ecosystems contribute rules that overlap with the shared policy. The module therefore restates selected settings after spreading the third-party presets:

- Next's TypeScript preset can re-declare the recommended TypeScript rules, so the Next severity block restores the intended local severities.
- Next's parser options can overwrite the JSX pragma setting, so the Next JSX correction restores `jsxPragma: null`.
- The React preset's final severity block applies its framework-specific exception after the recommended rules.

This is a flat-config precedence contract. Moving a correction block earlier can silently change lint results without changing the rule names.

## Next.js Integration Details

The Next preset integrates two configurations supplied by `eslint-config-next`:

- `core-web-vitals`, which supplies Next.js and web-vitals-oriented rules.
- `typescript`, which supplies Next's TypeScript-oriented rules.

The module runs both through `promoteWarnings`. The source comments identify 25 warning-level rules across these configurations, including every `@next/next/*` rule and five of the six `jsx-a11y` rules. Promotion prevents those preset warnings from weakening the repository's enforcement policy.

The `flamingo/next/severities` block applies to JavaScript and TypeScript extensions and enforces the following policy:

- `@typescript-eslint/no-unused-vars`: disabled.
- `no-unused-vars`: disabled.
- `@typescript-eslint/no-explicit-any`: error.
- `@typescript-eslint/no-empty-object-type`: error, allowing interfaces with a single extension.
- `@typescript-eslint/ban-ts-comment`: error, with descriptive `ts-expect-error` comments allowed when the description is at least 20 characters; `ts-ignore` and `ts-nocheck` remain disallowed, while `ts-check` is permitted.

The `flamingo/next/jsx-pragma` block applies to JSX and TSX files and sets `languageOptions.parserOptions.jsxPragma` to `null`. This matches the automatic JSX runtime used by the consuming applications.

The `flamingo/next/commonjs` block disables `@typescript-eslint/no-require-imports` only for CommonJS files. It does not broaden the exception to other JavaScript or TypeScript extensions.

The `flamingo/next` block makes three explicit policy decisions:

- `react/jsx-uses-react` is disabled because the automatic JSX runtime does not require a React binding to be marked as used. This allows unused React imports to be reported and removed.
- `react-hooks/incompatible-library` is disabled because the React Compiler may decline to memoize code using third-party hooks such as `useReactTable`; the source treats this as an optimization limitation rather than a correctness defect.
- `react/no-unescaped-entities` is disabled because the repository treats apostrophes and quotation marks in user-facing copy as valid source text.

The remaining React Hooks v7 correctness rules continue to use the plugin's error severity.

## React Integration Details

The React preset avoids `eslint-config-next` entirely. This keeps Next-specific rules out of Vite and Tauri applications and avoids making Next a required dependency for non-Next consumers.

It loads the flat entry at `reactHooks.configs.flat['recommended-latest']`. This version includes both the traditional rules-of-hooks and exhaustive-deps checks and newer React Compiler-derived correctness checks, including rules covering state updates in effects, refs, purity, and immutability.

The `flamingo/react` block enables JSX parsing for `.jsx` and `.tsx` files through `languageOptions.parserOptions.ecmaFeatures.jsx`.

The `flamingo/react/severities` block applies to all supported JavaScript and TypeScript extensions, not only JSX-bearing files. This is deliberate because hooks can be defined in plain `.ts` files. It disables only `react-hooks/incompatible-library`; the other correctness rules remain enforced by the recommended configuration.

## Rule and Dependency Flow

The following flow shows how a source file reaches the framework-specific rules. The selected preset depends on the application type, while the final effective rules depend on file extension and matching config blocks.

```mermaid
flowchart TD
    Source["Application source file"] --> Select{{"Next.js or React-only?"}}
    Select -->|"Next.js"| NextPreset["next export"]
    Select -->|"React without Next"| ReactPreset["react export"]
    NextPreset --> NextBase["base and Next presets"]
    ReactPreset --> ReactBase["base and React Hooks preset"]
    NextBase --> NextMatch["Matching Next corrections"]
    ReactBase --> ReactMatch["Matching React corrections"]
    NextMatch --> Effective["Effective flat ESLint configuration"]
    ReactMatch --> Effective
    Effective --> Lint["Lint diagnostics"]
```

## Policy Comparison

| Concern | Next.js preset | React preset |
| --- | --- | --- |
| Shared base | Included first | Included first |
| Framework source | `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript` | `eslint-plugin-react-hooks` flat `recommended-latest` |
| Warning handling | Both Next configurations pass through `promoteWarnings` | Hooks configuration passes through `promoteWarnings` |
| JSX handling | Restores `jsxPragma: null` for JSX and TSX | Enables JSX parsing for JSX and TSX |
| TypeScript severity corrections | Restates selected TypeScript rules | No separate TypeScript severity block |
| CommonJS handling | Allows `require` imports in `.cjs` files | No CommonJS exception |
| Incompatible library rule | Disabled | Disabled |
| Next-specific rules | Included | Excluded |
| Next dependency | Required by the preset | Not required |

## Operational Process

A consuming application should select exactly the framework preset that matches its runtime. ESLint then evaluates the ordered array against each file. Matching objects are merged in order, with later settings taking precedence.

```mermaid
sequenceDiagram
    participant App as "Application config"
    participant ESLint as "ESLint"
    participant Module as "Framework Integrations"
    participant Preset as "Framework preset"
    participant File as "Source file"
    App->>Module: Select next or react
    Module-->>App: Return ordered flat-config array
    App->>ESLint: Register configuration
    ESLint->>Preset: Resolve framework rules
    ESLint->>File: Match file globs
    File-->>ESLint: JavaScript or TypeScript source
    ESLint-->>App: Report effective diagnostics
```

## Maintenance Guidance

When changing this module:

1. Preserve the order of `base`, third-party presets, and local correction blocks.
2. Keep Next-only dependencies out of the React preset.
3. Use flat-config entries, not legacy eslintrc-shaped entries.
4. Apply hook rules to plain TypeScript files as well as JSX and TSX files.
5. Reconsider a disabled rule only with evidence that the underlying framework or compiler behavior has changed.
6. Keep accessibility rules at the repository's enforced severity rather than weakening them to accommodate framework behavior.
7. Verify that the consuming application has the peer dependencies required by the selected preset, especially `next` for the Next.js export.

## Source Files

- [`next.js` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/next.js) defines the Next.js flat configuration.
- [`react.js` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/react.js) defines the React flat configuration.

## Summary

Framework Integrations is the framework-aware layer of the OpenFrame ESLint stack. It keeps Next.js and React-only applications on a common base policy while adding the rules, parser options, dependency boundaries, and carefully documented exceptions required by each environment. Its most important implementation invariant is ordering: framework presets are composed first, and local corrections are applied last so the repository's intended policy remains authoritative.
