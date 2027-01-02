# Oxlint Config

The Oxlint Config module is the shared lint-configuration layer exported by `@flamingo-stack/openframe-frontend-core`. It gives OpenFrame frontend applications one ordered, type-aware Oxlint configuration for JavaScript, TypeScript, React, Next.js, Relay, Storybook, and test files.

Rather than relying on mutable Oxlint categories, the module defines its recommended rules explicitly. Its rules are intended to prevent correctness, accessibility, security, navigation, styling, performance, and test-quality regressions. The configuration is consumed at runtime by the repository's web application through the OpenFrame OSS Library artifact.

## Module Scope

The module is implemented in the OpenFrame OSS Library and consumed here as the pinned npm artifact `@flamingo-stack/openframe-frontend-core` at `0.0.1124`. The source files documented below are maintained in that library:

- [`base.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/base.js) defines the framework-independent foundation.
- [`define.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/define.js) converts ordered rule blocks into an Oxlint configuration.
- [`presets.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/presets.js) records explicit recommended rule sets.
- [`plugin.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/plugin.js) aggregates the library's `flamingo/` rules.
- [`type-checked.js`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/type-checked.js) supplies required TypeScript-program rules.

## Architecture Overview

The module separates reusable rule content from configuration assembly. Framework layers extend the base layer, specialized layers add rules for a file category, and `defineLint` validates and serializes the final ordered block list.

```mermaid
flowchart TD
    Presets["Explicit Recommended Presets"] --> Base["Base Configuration"]
    CustomRules["Flamingo Custom Rule Plugins"] --> Plugin["flamingo Plugin"]
    Base --> React["React Layer"]
    Base --> Next["Next.js Layer"]
    React --> Relay["Relay Layer"]
    React --> Storybook["Storybook Layer"]
    Next --> Relay
    Next --> Storybook
    Tests["Test Layer"] --> Define["defineLint"]
    TypeChecked["Type-Checked Layer"] --> Define
    React --> Define
    Next --> Define
    Relay --> Define
    Storybook --> Define
    Base --> Define
    Plugin --> Define
    Define --> Oxlint["Oxlint Configuration"]
```

## Configuration Assembly

`defineLint` accepts an ordered list of blocks. Every block contains a name, file patterns, optional exclusions, and rules. The order is significant: a later matching block overrides an earlier block. This permits a framework layer to add or turn off a rule for a narrower purpose without duplicating the entire configuration.

The function performs several safeguards before returning the configuration:

1. It extracts rule namespaces and rejects a namespace for which no built-in, package-provided, or application-provided plugin is available.
2. It rejects blocks that name one concrete file. Rules belong to file patterns; a moved file should not silently leave stale configuration behind.
3. It normalizes unsupported glob syntax such as `@(js|ts)` into Oxlint's supported brace form.
4. It enables the built-in plugins, resolves JavaScript plugins only when their namespaces are used, and appends application plugins.
5. It disables Oxlint correctness categories so rules run only when a block explicitly names them.
6. It configures browser, Node, and built-in environments, shared settings, ignore patterns, type awareness, warning limits, and unused-disable reporting.
7. It honors `oxlint-disable` comments only when the project rule accepts them and explicitly ignores ESLint disable directives.

```mermaid
flowchart LR
    Blocks["Ordered Rule Blocks"] --> Validate["Validate Namespaces and File Scope"]
    Validate --> Normalize["Normalize Globs"]
    Normalize --> Plugins["Resolve Built-In and JavaScript Plugins"]
    Plugins --> Overrides["Build Ordered Overrides"]
    Overrides --> Options["Apply Settings, Ignores, and Type Awareness"]
    Options --> Result["Oxlint Configuration"]
```

### Layer Precedence

The intended composition is additive:

- `base` is the common foundation.
- `react` extends `base` for React applications without Next.js.
- `next` extends `base` for Next.js applications.
- `relay` is added after either framework layer.
- `storybook` is added after either React or Next.js layer.
- `tests` is added after the framework layer.
- `typeChecked` or `typeCheckedIn` is added for TypeScript projects and is required when type-aware linting is enabled.

The configuration does not use warnings for shared rules. Rules are either errors or explicitly off, preserving a predictable pass/fail boundary.

## Base Configuration

The base layer applies to JavaScript and TypeScript source files, including JSX and module-extension variants. It combines explicit JavaScript and TypeScript recommendations with project-specific correctness rules.

### Core Correctness Rules

The base configuration includes rules for:

- invalid JavaScript syntax and unsafe control flow;
- unused variables, duplicate imports, namespace imports, and import ordering;
- type-only import syntax and import side effects;
- `const` usage, `var` removal, parameter mutation, callback returns, consistent returns, shadowing, and declaration order;
- equality, empty blocks, duplicate declarations, duplicate class members, and constructor issues;
- unsafe TypeScript escape hatches such as `any`, non-null assertions, and undocumented `ts-expect-error` comments;
- dynamic code execution through `eval`, `new Function`, and script URLs.

Import sorting uses `perfectionist/sort-imports` with natural, case-insensitive ordering, no inserted blank lines, preserved side-effect order, and an internal alias pattern for `@/` imports. Export order is intentionally not enforced because it does not prevent a demonstrated defect.

The base layer also restores undeclared-dependency checking and permits peer dependencies while allowing development dependencies in tests, stories, scripts, setup files, configuration files, and the Oxlint Config module itself.

### Render-Path Performance

The WebView performance block applies to production-like render paths but excludes tests and stories. Its custom rules prevent:

- inline `style` elements that force WebKit to restyle and relayout the document on every React render;
- whole-store subscriptions such as `useSomethingStore()` or identity selectors that cause rerenders for unrelated state changes.

These rules target Safari and desktop or iOS WKWebView behavior, where the same patterns can cost substantially more than in Chrome.

### UI Contract Rules

The base layer includes custom rules for shared frontend contracts:

| Rule | Contract Enforced |
|---|---|
| `flamingo/no-raw-anchor` | Use the boxed `Link` so host routing and plain-browser fallback are consistent. |
| `flamingo/no-raw-form` | Use the shared `Form` component so HubSpot's collected-forms script does not process the form unexpectedly. |
| `flamingo/no-direct-clipboard-write` | Copy through `writeClipboard` or `useCopyToClipboard`, preserving shared value handling and feedback. |
| `flamingo/no-dead-class` | Use Tailwind utilities known by the ODS preset or classes declared by configured stylesheets. |
| `flamingo/no-mixed-layout-variants` | Do not mix viewport breakpoints and content-area breakpoints in one class string unless deliberately stacked. |
| `flamingo/no-navigation-fallback` | Route links through the shared navigation executor rather than adding router, location, or fallback navigation beside it. |
| `flamingo/no-ad-hoc-image-size` | Obtain image `sizes` and quality from the shared image-size table. |
| `flamingo/popup-portal-container` | Portal Radix popups into the active portal container instead of directly into the document body. |
| `flamingo/no-re-export` | Re-export only from index barrels, preserving a single owner and address for each symbol. |
| `flamingo/disable-says-why` | Require an explanation when a rule is disabled. |
| `flamingo/no-unread-file` | Detect source files that Oxlint does not read because of their names or placement. |

The custom rules are assembled by [`flamingoPlugin`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/plugin.js), which exposes the rules under one `flamingo/` namespace.

## Framework Layers

### React Layer

The React layer is intended for Vite and Tauri applications that do not use Next.js. It adds the React Hooks v7 and React Compiler-derived correctness rules to every JavaScript and TypeScript extension, because hooks may be implemented in plain `.ts` files as well as JSX or TSX files.

The rules cover hook ordering and dependencies, static components, memoization, immutability, refs, state updates during effects or render, purity, error boundaries, unsupported syntax, and global access. `react/incompatible-library` is disabled because the compiler can report an optimization it declined to make for a third-party hook even when there is no actionable defect.

### Next.js Layer

The Next.js layer includes the base rules plus React, accessibility, import, Next.js, and React Hooks recommendations. It detects issues such as missing JSX keys, invalid page constructs, unoptimized images, unsafe script placement, incorrect document usage, missing ARIA properties, and relative location assignment.

The layer intentionally disables `react/incompatible-library` for the same third-party-library limitation and disables `react/no-unescaped-entities` because ordinary user-facing apostrophes and quotes are not defects in trusted JSX copy.

### Relay Layer

The Relay layer is additive and should be placed after `react` or `next`. It converts the TypeScript-recommended Relay rules to errors and adds checks that correlate GraphQL tagged templates with their consumers:

- unused fields are rejected to avoid unnecessary payload cost;
- fragment spreads must remain colocated with their consumer;
- hooks must receive their required arguments.

GraphQL syntax validation remains the responsibility of the Relay compiler rather than being duplicated by this layer.

### Storybook Layer

The Storybook layer is additive and should follow a framework layer. It imports Storybook's flat recommended configuration, keeps only Storybook rules, and promotes them to errors. It applies to stories and Storybook configuration files.

Because stories are fixtures rather than shipped UI, it makes targeted exceptions: hook rules, explicit `any`, and unused-variable rules are disabled for the story file scope, and raw images are allowed as stand-ins for consumer-provided images.

## Test Configuration

The test layer applies to test and specification files and files below `__tests__`. It combines explicit Vitest recommendations with React Testing Library rules.

Important test-safety checks include disabled or focused tests, invalid assertions, conditional expectations, un-awaited asynchronous queries, direct DOM access, and invalid test titles. The layer allows Vitest's documented second assertion argument and recognizes helper functions named with the `assert*` convention.

The testing-library `custom-renders` setting is disabled because names such as `renderStable`, `renderHtml`, and `renderMarkdown` are project helpers rather than React Testing Library render functions. The exact `render` call remains subject to the normal result-naming checks.

Test-specific exceptions are deliberate: script URLs may be test payloads for security checks, Next image optimization is irrelevant to files that are not shipped, and the story-like test environment may use explicit `any` where it models external behavior.

## Type-Aware Configuration

The type-checked layer is required by the module's lint specification but is separate because its rules need a TypeScript project. It enables rules for:

- floating and misused promises, awaited thenables, and unnecessary `async` functions;
- `return await` in `try` and `catch` contexts;
- exhaustive switches and atomic updates;
- unsafe assignments, member access, arguments, calls, returns, and catch variables;
- unnecessary type assertions and type-aware dot notation;
- implied evaluation through TypeScript's type-aware rule.

The layer intentionally lists the required rules instead of enabling a broad strict preset. This keeps lint cost focused on rules tied to the project's correctness and safety requirements.

### Selecting Files With `typeCheckedIn`

`typeCheckedIn(tsconfig)` reads a TypeScript configuration file and translates its `include` and `exclude` entries into Oxlint file patterns. It accounts for directory globs, explicit files, TypeScript extensions, dot-prefixed names, and excluded directories. The returned blocks are marked as originating from the TypeScript configuration so concrete paths in the project definition are not mistaken for stale one-file lint blocks.

```javascript
import { defineLint } from '@flamingo-stack/openframe-frontend-core/oxlint-config/define.js';
import { next } from '@flamingo-stack/openframe-frontend-core/oxlint-config/next.js';
import { tests } from '@flamingo-stack/openframe-frontend-core/oxlint-config/tests.js';
import { typeCheckedIn } from '@flamingo-stack/openframe-frontend-core/oxlint-config/type-checked.js';

export default defineLint({
  blocks: [...next, ...tests, ...typeCheckedIn('./tsconfig.json')],
  typeAware: true,
});
```

The exact framework layer and import paths may vary by application, but the composition principle remains the same: choose one framework layer, append specialized layers, and include the type-aware layer for TypeScript projects.

## Rule Processing Flow

The following flow illustrates how a source file is checked.

```mermaid
sequenceDiagram
    participant App as Application Config
    participant Define as defineLint
    participant Oxlint as Oxlint
    participant Plugin as Flamingo Plugin
    participant TypeScript as TypeScript Program

    App->>Define: Supply ordered blocks and settings
    Define->>Define: Validate namespaces and normalize globs
    Define-->>Oxlint: Return plugins, overrides, options, and ignores
    Oxlint->>Oxlint: Select blocks matching the source file
    Oxlint->>Plugin: Run custom Flamingo rules
    Oxlint->>TypeScript: Run type-aware rules when enabled
    Plugin-->>Oxlint: Return project contract findings
    TypeScript-->>Oxlint: Return type-aware findings
    Oxlint-->>App: Report errors and unused disable directives
```

## Operational Guidance

### Adding A Rule

Add a rule to the narrowest appropriate block. A rule should be an error or off, and its description should explain the concrete bug it prevents. Framework-specific behavior belongs in `react.js`, `next.js`, `relay.js`, `storybook.js`, or `tests.js`; rules requiring a TypeScript program belong in `type-checked.js`.

For a custom rule, add the rule implementation under the `rules` directory, expose it through `plugin.js`, and add its namespace to a block in the base or specialized layer. Avoid silently relying on an Oxlint category because category membership may change between Oxlint releases.

### Handling An Exception

Do not create a one-file override. Disable the rule at the source location using the supported `oxlint-disable` form and include a reason. This keeps exceptions close to the code and prevents a moved file from retaining invisible configuration.

### Debugging A Missing Rule

When a rule does not run, inspect the following in order:

1. Confirm that the file matches the block's `files` pattern and is not excluded by `ignores`.
2. Confirm that the rule namespace is known to Oxlint or is supplied through `jsPlugins`.
3. Confirm that the rule is named by a block; categories do not activate rules automatically.
4. For type-aware rules, confirm that the file is included by the selected TypeScript project and that `typeAware` is enabled.
5. Check whether a later block turns the rule off for the same file.
6. Check whether the file is ignored by the repository's ignore configuration or by an explicit `ignorePatterns` entry.

## Dependencies And Ownership

The OpenFrame OSS Frontend application consumes this module from the OpenFrame OSS Library. The configuration itself integrates Oxlint built-in plugins with JavaScript plugins including ESLint compatibility, import, Next.js, perfectionist, Relay, Storybook, testing-library, and the custom Flamingo plugin. Type-aware rules additionally depend on the TypeScript program supplied by the consuming application.

The module does not perform application runtime work. Its runtime role is configuration assembly and static analysis during lint commands, CI, editor integrations, or other developer tooling workflows.

## Summary

Oxlint Config provides a single policy surface for OpenFrame frontend code. Its architecture is intentionally layered: explicit presets establish predictable behavior, framework layers add context, custom Flamingo rules enforce shared UI and platform contracts, test rules protect the safety net, and type-aware rules catch errors that syntax-only analysis cannot see. `defineLint` validates the composition and emits the final ordered configuration consumed by Oxlint.
