# Openframe Frontend Core Config

## Purpose

The Openframe Frontend Core Config module is the shared lint configuration layer consumed by the frontend application in this repository through the `@flamingo-stack/openframe-frontend-core` artifact. It packages Oxlint configuration builders, framework presets, type-aware checks, test and Storybook layers, and Flamingo-specific correctness rules.

The module is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) and is consumed from the pinned preview package version `0.0.1124`. Its role is build-time and review-time: it does not run in the browser, but it controls which source patterns are accepted before an application is built or shipped.

## Architecture Overview

The configuration is layered rather than monolithic. A consumer selects a framework base, optionally adds Relay, Storybook, or test rules, and must add the type-aware layer for TypeScript projects. `defineLint` converts the ordered blocks into the Oxlint configuration format and validates plugin names and file patterns before Oxlint runs.

```mermaid
flowchart TD
    Consumer["Frontend application"] --> Builder["defineLint"]
    Builder --> Base["base"]
    Base --> Presets["Recommended presets"]
    Base --> Flamingo["Flamingo custom plugin"]
    Consumer --> Framework["react or next"]
    Framework --> Hooks["React Hooks and Compiler rules"]
    Consumer --> Optional["relay, storybook, or tests"]
    Consumer --> Types["typeChecked or typeCheckedIn"]
    Builder --> Oxlint["Oxlint configuration"]
    Oxlint --> Findings["Blocking lint findings"]
```

## Configuration Layers

Detailed component-level documentation is available in [Oxlint Config](oxlint-config.md).

### Base Rules

`base` is the framework-independent foundation for JavaScript and TypeScript files. It enables recommended correctness rules, import hygiene, type-only import conventions, safe handling of TypeScript escape hatches, injection protections, and Flamingo-specific rules for navigation, layout, images, clipboard writes, and WebKit-sensitive rendering.

The base configuration applies rules as errors or disables them; it does not use warnings as a suppression baseline. It also distinguishes ordinary source files from declarations, CommonJS files, tooling, tests, and stories so that narrowly scoped exceptions do not weaken application code.

### Framework Layers

`react` extends `base` for Vite and Tauri-style React applications. `next` extends `base` with Next.js, React, accessibility, import, and React Hooks rules. Both framework layers enable the React Compiler-derived correctness checks, including immutability, purity, refs, state updates, and static component behavior.

The Next.js layer additionally checks framework-specific hazards such as raw image elements, document placement, synchronous scripts, unsafe page navigation, and invalid head usage.

### Additive Layers

The following layers are applied after a framework layer:

- `relay` adds Relay plugin rules and promotes unused fields, fragment colocation, and required hook arguments to errors.
- `storybook` applies Storybook recommendations to stories and Storybook configuration while making fixture-specific exceptions explicit.
- `tests` adds Vitest and Testing Library rules. It checks for meaningful assertions, awaited queries, valid test titles, disabled or focused tests, and unsafe test patterns.

### Type-Aware Layer

`typeChecked` contains checks that require a TypeScript project, including floating promises, unsafe assignments and calls, promise misuse, exhaustive switches, atomic updates, and type-aware dot notation. `typeCheckedIn` reads a `tsconfig.json`, translates its include and exclude patterns into Oxlint file blocks, and marks the resulting layer as originating from that project.

The type-aware layer is required for TypeScript consumers because the most valuable asynchronous and unsafe-type checks cannot be performed from syntax alone.

## Custom Flamingo Rules

The `flamingoPlugin` aggregates the module's local rules under the `flamingo/` namespace. The rules encode application architecture and operational lessons that generic presets cannot express.

| Rule area | Enforced behavior | Reason |
| --- | --- | --- |
| Boxed primitives | Use the library's boxed Link and Form components instead of raw anchors and forms | Preserves host routing and avoids form interception by collected-forms tooling |
| Clipboard | Copy through `useCopyToClipboard` or `writeClipboard` | Centralizes success and failure behavior and preserves value handling |
| Dead classes | Use Tailwind and ODS-defined utilities or declared stylesheet classes | Prevents silently dropped visual styles |
| Image sizes | Obtain `sizes` and quality from the image-size table | Prevents unnecessary cached image variants |
| Layout variants | Do not mix viewport and content-area breakpoints in one class string unintentionally | Avoids breakpoint precedence surprises |
| Navigation | Use the shared navigation executor without router or location fallbacks | Keeps host runtime navigation in control |
| Popup portals | Pass the active portal container to Radix popup portals | Keeps overlays above modal and panel surfaces |
| Re-exports | Re-export only from index barrels | Gives public symbols one discoverable address |
| WebView performance | Avoid rendered style elements and whole-store subscriptions | Reduces WebKit relayout and unnecessary streamed-render updates |

## Configuration Construction

`defineLint` accepts ordered blocks and turns them into Oxlint overrides. Later blocks win when their file patterns overlap earlier blocks. It also:

1. Resolves built-in and JavaScript plugin namespaces.
2. Rejects unknown rule namespaces.
3. Rejects blocks that target one literal file instead of a file kind.
4. Normalizes supported glob syntax.
5. Configures browser, Node, and built-in environments.
6. Controls type-aware mode, warning limits, ignore patterns, and unused-disable reporting.
7. Disables ESLint-style comments that would otherwise bypass the intended Oxlint policy.

This ordering makes composition explicit. A consumer can start with `next`, then spread `relay`, `storybook`, `tests`, and the TypeScript layer without replacing the shared base.

## Typical Composition

A Next.js application generally composes the exported layers in this order:

```javascript
import { defineLint } from '@flamingo-stack/openframe-frontend-core/oxlint-config/define';
import { next } from '@flamingo-stack/openframe-frontend-core/oxlint-config/next';
import { relay } from '@flamingo-stack/openframe-frontend-core/oxlint-config/relay';
import { tests } from '@flamingo-stack/openframe-frontend-core/oxlint-config/tests';
import { typeCheckedIn } from '@flamingo-stack/openframe-frontend-core/oxlint-config/type-checked';

export default defineLint({
  blocks: [...next, ...relay, ...tests, ...typeCheckedIn('tsconfig.json')],
  typeAware: true,
});
```

The exact consumer entry points and package export map should be checked in the consuming application's manifest. The example shows the layer relationship represented by this module, not a claim about an additional repository route.

## Data Flow During Linting

```mermaid
sequenceDiagram
    participant App as "Frontend application"
    participant Config as "Openframe Frontend Core Config"
    participant Oxlint
    participant Source as "Application source"

    App->>Config: Compose ordered configuration blocks
    Config->>Config: Validate plugins and globs
    Config->>Oxlint: Return overrides and settings
    Oxlint->>Source: Match files and execute rules
    Oxlint-->>App: Errors or a clean result
```

## Component Responsibilities

- [`base`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/base.js) defines the framework-independent rule blocks.
- [`defineLint`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/define.js) validates and serializes configuration blocks.
- [`next`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/next.js) and [`react`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/react.js) select framework behavior.
- [`presets`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/presets.js) records the recommended rule sets explicitly.
- [`plugin`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/plugin.js) aggregates local Flamingo rules.
- [`relay`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/relay.js), [`storybook`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/storybook.js), and [`tests`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/tests.js) provide additive workflow-specific layers.
- [`type-checked`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/oxlint-config/type-checked.js) scopes type-aware rules to TypeScript project files.

## Operational Guidance

### Adding a Rule

Add a rule only when it prevents a concrete correctness, security, performance, or maintainability defect. Keep it in the narrowest layer that needs it, and use an explicit error or off severity. If a rule needs type information, place it in `type-checked` rather than imposing a type-program requirement on every lint run.

### Handling Exceptions

Do not lower a shared rule to a warning. A source-level disable must identify the rule and explain why the exception is necessary. Prefer a local configuration block or a narrowly scoped rule change when the exception represents a file category rather than a one-off case.

### Updating Presets

The recommended presets are written out explicitly because Oxlint categories can change between releases. When upgrading dependencies, review the generated rule set and verify that the rules still represent defects rather than stylistic preferences.

## Dependency and Delivery Context

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at preview version `0.0.1124`. The frontend application publishes the `openframe_console` Cargo artifact, while this module contributes JavaScript and TypeScript development policy rather than a runtime binary. CI produces the repository's container image during test and release workflows.

## Source of Truth

The implementation documented here lives in the OpenFrame OSS Library. Follow the source links in the component list when behavior needs to be changed; this repository consumes the artifact and does not redefine these configuration components locally.
