# Base Configuration

## Overview

The Base Configuration module is the framework-independent ESLint foundation exported by `@flamingo-stack/openframe-frontend-core`. It gives OpenFrame frontend applications a single, opinionated baseline for correctness, import hygiene, module boundaries, navigation, layout, styling, image delivery, popup layering, and WebKit performance.

The module is implemented in the `openframe-oss-lib` repository and consumed by this frontend through the shared `openframe-frontend-core` artifact. Its central export is `base`, a flat-config array. The same file also assembles the library-owned `flamingoPlugin` and exposes `promoteWarnings` for framework presets that still contain warning-severity rules.

The configuration is intentionally more than a style preset. Most rules protect a runtime contract: host-aware navigation, portal stacking, image-cache cardinality, Tailwind token validity, content-area breakpoints, render performance, or discoverable module ownership.

## Responsibilities

The Base Configuration module provides the following capabilities:

- Establishes global ignore patterns for generated output, dependencies, build artifacts, public assets, and generated source.
- Enables recommended JavaScript and TypeScript checks.
- Defines browser, Node.js, and ES2025 globals for application source.
- Enforces import ordering, unused-import removal, dependency declarations, duplicate-import detection, and type-only import syntax.
- Enforces correctness rules for mutation, callback returns, shadowing, declarations, equality, constructors, and error handling.
- Bans unsafe escape hatches such as `any`, non-null assertions, unchecked TypeScript directives, dynamic code execution, and script URLs.
- Installs Flamingo-specific rules for navigation, layout variants, dead classes, image sizing, popup portals, boxed primitives, and WebKit-sensitive render patterns.
- Adapts the baseline for JSX, declaration files, CommonJS files, tooling, tests, and scripts without weakening application code unnecessarily.

## Package and Ownership

The module runs from the `openframe-oss-lib` repository, at the package path `openframe-frontend-core/eslint-config`. The source implementation is versioned at commit `7a569d782b661df3a80986fb78063b66ec1c244b`.

The frontend consumes `@flamingo-stack/openframe-frontend-core` from the package preview URL recorded for the repository. The configuration therefore operates as shared library code rather than application-local policy. Changes to these files can affect every consuming frontend and should be reviewed as contract changes.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["OpenFrame Frontend Application"] --> Base["base flat config"]
    Base --> Standard["ESLint and TypeScript recommended rules"]
    Base --> Imports["Import and unused-code rules"]
    Base --> Correctness["Correctness and safety rules"]
    Base --> Flamingo["flamingoPlugin"]
    Flamingo --> Webview["WebView performance"]
    Flamingo --> Layout["Layout variants"]
    Flamingo --> Dead["Dead classes"]
    Flamingo --> Navigation["Navigation contract"]
    Flamingo --> Images["Image-size contract"]
    Flamingo --> Boxed["Boxed primitives"]
    Flamingo --> Popup["Popup portal contract"]
    Flamingo --> ReExports["Re-export ownership"]
    Consumer --> Promote["promoteWarnings"]
    Promote --> Framework["Framework preset rules"]
```

The `base` array is the primary integration point. It first establishes ignores and linter options, then applies standard presets and shared rules, followed by targeted file-pattern overrides. The custom plugin is assembled once and reused by the rule blocks that need it.

## Core Components

### Base Export

Source: [base.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/base.js)

The `base` export is a flat-config array. It composes `@eslint/js` recommended rules and `typescript-eslint` recommended rules with the shared Flamingo policy. Its language configuration uses the latest ECMAScript syntax, ES modules, and browser, Node.js, and ES2025 globals.

The base rules include:

- `perfectionist/sort-imports` with natural, case-insensitive ordering and no inserted blank lines.
- `unused-imports/no-unused-imports` as an autofixable error.
- `unused-imports/no-unused-vars`, allowing intentionally unused names beginning with `_`.
- Import boundary checks for undeclared dependencies, duplicate imports, namespace imports, and type-only imports.
- TypeScript-aware checks for mutation, callback returns, consistent returns, shadowing, declaration order, default parameter order, redeclarations, duplicate class members, and useless constructors.
- Safety checks for empty blocks, explicit `any`, non-null assertions, weak TypeScript directives, `require` imports, evaluation, dynamic functions, and script URLs.

The module deliberately does not enable `no-console`. Consuming repositories may opt into that rule locally when their logging migration permits it.

### Flamingo Plugin Assembly

The `flamingoPlugin` export combines the rules from the shared custom rule modules under the single `flamingo/` namespace. This keeps consuming configuration readable and gives application findings a consistent namespace.

The assembled rules are:

| Rule | Purpose |
| --- | --- |
| `flamingo/no-inline-style-element` | Prevents render-time `<style>` elements that cause expensive WebKit restyles. |
| `flamingo/no-whole-store-subscription` | Requires selectors when subscribing to store hooks. |
| `flamingo/no-mixed-layout-variants` | Prevents accidental mixing of viewport and content-area breakpoints. |
| `flamingo/no-dead-class` | Detects Tailwind utility tokens that produce no CSS rule. |
| `flamingo/no-navigation-fallback` | Prevents a second navigation path beside the runtime navigation executor. |
| `flamingo/no-ad-hoc-image-size` | Centralizes image `sizes` and quality values. |
| `flamingo/no-raw-anchor` | Requires the host-aware boxed link primitive instead of raw anchors. |
| `flamingo/popup-portal-container` | Keeps Radix popup portals inside the active overlay container. |
| `flamingo/no-re-export` | Keeps symbol ownership in declaring modules or public barrels. |

### Warning Promotion

Source: [base.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/base.js)

`promoteWarnings(configs)` transforms each flat-config object that contains rules. A rule with severity `warn` or numeric severity `1` becomes `error`, while array options are preserved. Config objects without rules are returned unchanged.

This function is designed for third-party framework presets. It prevents a framework preset from silently creating a non-failing lint result where the shared policy expects either an error or an explicitly disabled rule.

### Ignore Patterns

Source: [ignores.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/ignores.js)

The `ignores` export is a plain array intended to be spread into a consumer's global ignore configuration. It excludes dependencies, build and deployment output, coverage, framework-generated directories, minified JavaScript, TypeScript build metadata, public assets, and generated source.

Notable exclusions include `node_modules`, `dist`, `build`, `out`, `coverage`, `.next`, `.turbo`, `.vercel`, Storybook output, `next-env.d.ts`, `__generated__`, and `src/generated`.

### Boxed Primitives

Source: [boxed-primitives.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/boxed-primitives.js)

The `boxedPrimitivesPlugin` exports `no-raw-anchor`. It reports every JSX opening element named `a`. Applications must use the library's boxed link primitive so the host can provide router navigation and prefetching where available, while non-router hosts can still fall back to a normal anchor.

The rule is intentionally structural and does not attempt to infer whether a particular URL is internal or external. The abstraction boundary belongs to the boxed link component.

### Circular Imports

Source: [cycles.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/cycles.js)

The `cycles` export is a separate flat-config layer rather than part of `base`. It enables `import/no-cycle` at error severity with a maximum traversal depth of three and external imports ignored.

The layer supplies the TypeScript parser and a TypeScript import resolver because it is commonly spread as its own CI step. Consumers must spread the base configuration first and then add this layer; otherwise the cycle checker can run without a useful export graph.

### Dead Classes

Source: [dead-classes.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/dead-classes.js)

The `deadClassesPlugin` asks Tailwind, using the shared ODS preset, whether utility-like tokens resolve to generated CSS. It scans JSX class attributes, class-list helper calls such as `cn` and `clsx`, and bindings whose names indicate class values.

The rule also reads configured CSS files and directories so application-defined selectors are accepted. It handles ambiguous animation utility families with a targeted diagnostic that suggests explicit CSS properties instead of allowing a token that Tailwind cannot emit.

### Layout Variants

Source: [layout-variants.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/layout-variants.js)

The `layoutVariantsPlugin` distinguishes viewport breakpoints such as `md:` from content-area breakpoints such as `content-md:`. It reports a class string that contains both kinds unless they are deliberately stacked in one combined variant.

This protects responsive behavior from precedence surprises when the two breakpoint systems assign the same property.

### Navigation

Source: [navigation.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/navigation.js)

The `navigationPlugin` protects the shared navigation executor and its hooks. It detects calls to the executor and then looks for a second navigation path in the same function, including router pushes, router replacements, location changes, and `window.open` calls. It also rejects fallback-like options passed to the executor.

The intended flow is to let the host's runtime navigation implementation decide whether to handle same-tab navigation. A host that needs custom routing should wire the runtime navigation implementation rather than bypassing it at a call site.

### Image Sizes

Source: [image-sizes.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/image-sizes.js)

The `imageSizesPlugin` reports literal `sizes` values and any `quality` attribute on an `<Image>` element. Image sizing and quality must come from the shared image-size table so the image host does not generate multiple independently cached variants for the same visual slot.

The rule only targets the `Image` JSX identifier and only treats literal size strings as ad hoc values. Dynamic values remain available for the shared table APIs to resolve.

### Popup Portals

Source: [popup-portal.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/popup-portal.js)

The `popupPortalPlugin` checks Radix popup packages including context menus, dropdown menus, hover cards, menubars, popovers, selects, and tooltips. A namespace-based `Portal` must provide a `container` attribute, and a directly imported or escaped portal reference is reported.

The required container is the active portal container supplied by the host surface. This preserves overlay ordering when a popup appears inside a modal, chat panel, or another surface with its own stacking context.

### Re-Exports

Source: [re-exports.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/re-exports.js)

The `reExportsPlugin` permits re-exports only from `index` barrels. Ordinary modules must import symbols from their declaring module or from a public barrel rather than forwarding a second address.

This preserves dependency ownership and makes symbol moves easier to reason about. The rule checks export-all declarations, named re-exports, and default exports of imported bindings.

### WebView Performance

Source: [webview-performance.js](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/eslint-config/webview-performance.js)

The `webviewPerformancePlugin` protects render paths used by Safari and desktop or mobile WebKit shells:

- `no-inline-style-element` rejects JSX `<style>` elements because rewriting their contents during React renders can trigger document-wide restyle and layout work.
- `no-whole-store-subscription` rejects a store hook call without a selector and rejects identity selectors. Consumers must select the fields they read, or use a shallow selector for several fields.

Tests and stories are excluded from these render-path checks because they are not user-facing render paths.

## Rule Application by File Type

```mermaid
flowchart LR
    Source["Application source"] --> Common["Common base rules"]
    JSX["JSX and TSX"] --> Pragma["Disable synthetic JSX pragma"]
    JSX --> Render["WebView and UI contracts"]
    Declarations["Declaration files"] --> Decl["Relax implementation-only checks"]
    CommonJS["CommonJS files"] --> Cjs["Enable CommonJS semantics"]
    Tooling["Configs scripts and tests"] --> Node["Node globals and tooling allowances"]
    Source --> Imports["Import boundaries"]
    Source --> Safety["Safety and correctness"]
```

The configuration uses scoped blocks rather than global exceptions:

- JSX and TSX set `jsxPragma` to `null`, allowing unused React imports to be removed under the automatic JSX runtime.
- Declaration files relax checks that describe external shapes rather than implementation logic.
- CommonJS files use CommonJS source semantics and permit `require` imports.
- Configuration files, scripts, tests, and test directories receive Node globals and narrowly scoped allowances for `require`, explicit `any`, and inconsistent returns.
- Render-path custom rules exclude tests and stories where appropriate.

## Lint Execution Flow

```mermaid
sequenceDiagram
    participant App as Application
    participant ESLint as ESLint
    participant Base as Base Configuration
    participant Tailwind as Tailwind Context
    participant Resolver as TypeScript Resolver
    App->>ESLint: Load flat configuration
    ESLint->>Base: Apply ignores and scoped rules
    Base->>ESLint: Register standard and Flamingo rules
    ESLint->>Resolver: Resolve TypeScript imports when needed
    ESLint->>Tailwind: Validate utility tokens on first class check
    Tailwind-->>ESLint: Return known utility results
    ESLint-->>App: Report errors or apply safe fixes
```

The dead-class rule lazily creates one Tailwind context on first use and caches it for the process. CSS selector discovery is also cached by its configured path set. Import sorting and unused-import removal participate in ESLint's fix pipeline, while architectural and runtime-contract findings remain errors for the author to resolve.

## Configuration Contract

A consuming flat configuration normally spreads the shared array and then adds application-specific blocks. The following is a representative integration pattern:

```javascript
import { base, promoteWarnings } from '@flamingo-stack/openframe-frontend-core/eslint-config/base';
import next from '@flamingo-stack/openframe-frontend-core/eslint-config/next';

export default [
  ...base,
  ...promoteWarnings(next),
  {
    name: 'application/local-rules',
    files: ['**/*.{js,jsx,ts,tsx}'],
    rules: {},
  },
];
```

The exact framework preset path is owned by the consuming package and is not part of the Base Configuration module. The important contract is that `base` is loaded first, warning promotion is applied to third-party configurations, and local exceptions remain file-scoped and explicit.

For a separate cycle check, add the exported `cycles` layer after the base layer:

```javascript
import { base } from '@flamingo-stack/openframe-frontend-core/eslint-config/base';
import { cycles } from '@flamingo-stack/openframe-frontend-core/eslint-config/cycles';

export default [...base, ...cycles];
```

## Data and Dependency Relationships

```mermaid
flowchart TD
    Config["Consumer flat config"] --> IgnoreData["Global ignore patterns"]
    Config --> LanguageData["Language and parser settings"]
    Config --> StandardData["ESLint and TypeScript presets"]
    Config --> PluginData["Flamingo rule plugins"]
    PluginData --> TailwindData["ODS Tailwind preset"]
    PluginData --> CssData["Consumer CSS selectors"]
    PluginData --> RuntimeData["Host navigation and portal contracts"]
    PluginData --> ImageData["Shared image-size table"]
    PluginData --> StoreData["Selector-based store access"]
    Config --> Result["Lint diagnostics and fixes"]
    IgnoreData --> Result
    LanguageData --> Result
    StandardData --> Result
    PluginData --> Result
```

The configuration does not execute application navigation, render portals, create image variants, or subscribe to stores. Instead, it statically verifies that application code uses the shared runtime contracts supplied by the broader frontend library and its host integrations.

## Operational Guidance

### Adding a Rule

Add a rule only when it prevents a concrete correctness, performance, architectural, or security failure. Put framework-independent behavior in the Base Configuration module. Put framework-specific behavior in the corresponding integration layer, and put repository-specific policy in the consuming repository.

When adding a custom rule:

1. Give it a stable `flamingo/` rule name.
2. Use error severity for an enforced invariant.
3. Scope it to the smallest relevant file patterns.
4. Exclude tests or stories only when the rule protects a user-facing runtime path.
5. Explain the failure mode in the rule message.
6. Add the rule to `flamingoPlugin` when it is part of the shared baseline.

### Changing a Rule

Treat changes to severity, file scope, parser settings, or allowed syntax as compatibility-sensitive. Check whether a framework preset or consuming application relies on the prior behavior. In particular, changing import resolution, Tailwind loading, navigation detection, or portal detection can change the set of files linted without changing the visible configuration shape.

### Debugging a Finding

Use ESLint's flat-config inspection to confirm which scoped block applies. For import problems, verify that the dependency is declared and that the TypeScript resolver can resolve extensionless source imports. For dead classes, verify the ODS token, the configured CSS path, and whether the value is actually a class list. For navigation or portal findings, follow the host runtime contract rather than adding a local bypass.

## Limitations and Boundaries

- The Base Configuration module does not provide framework integrations such as Next.js or React-specific presets; those are separate configuration components.
- The cycle checker is intentionally separate because it is graph-wide and expensive compared with the fast baseline.
- Static rules cannot prove the runtime destination of every URL, portal, or image. They enforce recognizable usage patterns and centralize the decisions that must remain consistent.
- CSS classes generated dynamically or defined outside the configured CSS paths may require an explicit application-level configuration or a redesign toward shared tokens.
- The configuration is a library artifact. Its source of truth is the linked `openframe-oss-lib` implementation, not a duplicate copy in this application repository.

## Summary

Base Configuration is the shared linting contract for OpenFrame frontends. It combines standard JavaScript and TypeScript correctness with Flamingo-specific safeguards for host integration, responsive layout, CSS validity, image caching, overlay stacking, module ownership, and WebKit performance. Its flat-config design supports framework presets and local file-scoped policy while keeping the common baseline consistent across applications.
