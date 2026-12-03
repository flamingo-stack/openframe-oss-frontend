# Eslint Config And Scripts

The Eslint Config And Scripts module is the shared development-tooling layer used by the OpenFrame frontend. It is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and consumed by the web application. The module standardizes linting, formatting, type-aware analysis, test checks, framework integrations, generated icon loading, stylesheet delivery, and source-stamp validation.

The implementation documented here lives in the upstream OpenFrame OSS Library. The source snapshot used by this repository is [openframe-oss-lib/openframe-frontend-core](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core).

## Purpose And Scope

Eslint Config And Scripts has two complementary responsibilities:

- **Static correctness:** compose ESLint flat-config layers for JavaScript, TypeScript, React, Next.js, Relay, Storybook, tests, import cycles, and type-aware checks.
- **Build and delivery support:** provide Prettier settings, generated icon loader creation, stylesheet measurement and route-style client types, route stylesheet integration, and reproducible source fingerprints.

The module is not runtime application functionality. It influences how application code is authored, checked, formatted, built, and delivered.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame Frontend"] --> Core["Shared Frontend Core Package"]
    Core --> Base["Base ESLint Layer"]
    Core --> Framework["React and Next Layers"]
    Core --> Specialized["Relay, Storybook, Test, Type Layers"]
    Core --> Scripts["Build and Delivery Scripts"]
    Base --> Rules["Flamingo Correctness Rules"]
    Framework --> Rules
    Specialized --> Rules
    Scripts --> Generated["Generated Assets and Build Metadata"]
```

## Configuration Composition

The configuration is intentionally layered. Consumers start with `base`, choose either `next` or `react`, and then add optional layers such as `relay`, `storybook`, `tests`, `typeChecked`, and `cycles`.

```mermaid
flowchart TD
    Start["Consumer ESLint Config"] --> Base["base"]
    Base --> Choice{"Framework"}
    Choice --> Next["next"]
    Choice --> React["react"]
    Next --> Optional["Optional Additive Layers"]
    React --> Optional
    Optional --> Relay["relay"]
    Optional --> Storybook["storybook"]
    Optional --> Tests["tests"]
    Optional --> Types["typeChecked"]
    Optional --> Cycles["cycles"]
    Relay --> Run["ESLint Run"]
    Storybook --> Run
    Tests --> Run
    Types --> Run
    Cycles --> Run
```

`base` supplies the common parser, globals, import handling, unused-import fixing, correctness rules, generated-code ignores, and the Flamingo rule namespace. `next` adds Next.js, React, and accessibility presets; `react` adds the standalone React Hooks preset without requiring Next.js. Later layers deliberately override earlier preset values where the shared policy requires error severity or automatic JSX behavior.

## Static Analysis Layers

### Base Rules

The [Base Configuration](base-configuration.md) is the framework-independent foundation. It promotes third-party warnings to errors, disables inline suppression, rejects unsafe or ambiguous TypeScript patterns, enforces import discipline, and registers custom rules for navigation, styling, layout, images, portals, boxed primitives, and WebView performance.

### Framework Integrations

The [Framework Integrations](framework-integrations.md) layer documents `next` and `react`. Both are additive to `base`; Next.js requires the consuming project to have `next` installed, while the standalone React entry uses the flat `recommended-latest` React Hooks configuration directly.

### Specialized Checks

The [Specialized Checks](specialized-checks.md) layer covers:

- `typeChecked`, which creates a TypeScript project service and enforces async, unsafe-type, injection, and exhaustiveness rules.
- `cycles`, which runs import-cycle detection as a separate, resolver-backed CI pass.
- `relay`, which correlates GraphQL fragments with component usage.
- `storybook`, which applies Storybook's flat recommended preset to stories and Storybook configuration.
- `tests`, which protects Vitest and Testing Library assertions from false-positive or structurally weak tests.
- `prettierConfig`, which keeps formatting and Tailwind class ordering consistent with the former formatter contract.

## Build And Delivery Scripts

The [Build And Delivery Scripts](build-and-delivery-scripts.md) documentation covers the scripts and declaration files that support application builds.

- **Icon generation:** reads generated icon category barrels, emits one dynamic loader per icon, and writes compact name registries for the application resolver.
- **Stylesheet delivery:** exposes types for inline and route-specific stylesheet integration, stylesheet measurement, import resolution, deployment-aware sheet URLs, and client-side route-style loading.
- **Source stamping:** hashes source files and build inputs so local or copied package builds can be recognized as stale.
- **Style source discovery:** describes the options used to discover route imports for Tailwind content generation.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant Consumer as "Frontend Consumer"
    participant Config as "Shared Config"
    participant ESLint as "ESLint"
    participant Script as "Build Script"
    participant Output as "Generated Output"

    Consumer->>Config: Import flat configuration layers
    Config->>ESLint: Register parsers, plugins, ignores, and rules
    ESLint->>Consumer: Report or fix source findings
    Consumer->>Script: Run generation or build helper
    Script->>Output: Write loaders, styles, or source metadata
    Output-->>Consumer: Supply build-time or runtime assets
```

## Operational Guidance

### Layer Ordering

Spread `base` before framework presets. Spread `relay` after `next` or `react`, and add `typeChecked` only when the lint command provisions enough heap for a TypeScript project service. The cycle layer must run over a parser and resolver configuration that can follow TypeScript imports; a green result from an unresolvable graph is not evidence that the graph is acyclic.

### Error Severity

The shared policy treats actionable findings as errors rather than warnings. `promoteWarnings` transforms warning severities while preserving rule options, so a future preset rule cannot silently become non-blocking. Local exceptions should be narrow and scoped to the files or generated fixtures that require them.

### Generated Files

Generated icon files and generated source directories are intentionally excluded from ordinary linting. Their source inputs, generation commands, and consistency tests are the authoritative maintenance points.

## Dependencies And Provenance

This repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded by the repository ecosystem metadata. The module also integrates third-party ESLint, React, Next.js, Relay, Storybook, Vitest, Testing Library, Prettier, Tailwind, and TypeScript tooling through that package. The configuration code and its source links belong to the upstream library, not this repository.

## Maintenance Checklist

1. Preserve flat-config ordering when adding a preset or correction block.
2. Keep custom rules tied to a concrete correctness, performance, or delivery failure.
3. Ensure resolver and parser settings are present in standalone layers.
4. Regenerate icon outputs rather than editing generated files directly.
5. Recompute source stamps whenever package source or build inputs change.
6. Validate stylesheet changes against both server-rendered and client-navigation paths.
