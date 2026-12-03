# Styles Layout Steps

The Styles Layout Steps module defines the canonical responsive layout breakpoints used by OpenFrame frontend applications. It keeps viewport breakpoints and their corresponding content-area breakpoints in one immutable, import-free constant so Tailwind configuration and runtime responsive helpers use the same values.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web applications.

## Purpose and Scope

The Styles Layout Steps module solves a coordination problem between two responsive-width systems:

- **Viewport steps** describe the browser window and are used by viewport-oriented breakpoint utilities such as `md:` and `useMdUp`.
- **Content steps** describe the usable application content area after navigation is accounted for and are used by content-oriented utilities such as `content-md:` and `useContentMdUp`.

The module is intentionally small. It does not calculate breakpoints at runtime, inspect the browser, or perform layout changes itself. Instead, it publishes the shared numeric source of truth from which styling configuration and responsive hooks can derive their behavior.

## Module Location and Ownership

| Item | Value |
| --- | --- |
| Export | `LAYOUT_STEPS` |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/styles/layout-steps.ts` |
| Value unit | Pixels |
| Mutability | Read-only at the type level through `as const` |
| Import constraints | No imports or aliases |

The source implementation is maintained in the OpenFrame OSS Library repository: [layout-steps.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/styles/layout-steps.ts).

## Architecture Overview

`LAYOUT_STEPS` is a shared configuration boundary between the design-system library, Tailwind configuration, and runtime responsive helpers. The source file remains dependency-free because it is imported by build-time configuration.

```mermaid
flowchart LR
    LayoutSteps["LAYOUT_STEPS"] --> TailwindConfig["Tailwind configuration"]
    LayoutSteps --> RuntimeHelpers["Runtime responsive helpers"]
    TailwindConfig --> ViewportClasses["Viewport classes"]
    TailwindConfig --> ContentClasses["Content-area classes"]
    RuntimeHelpers --> ViewportHooks["Viewport hooks"]
    RuntimeHelpers --> ContentHooks["Content-area hooks"]
    ViewportClasses --> ApplicationUI["Application UI"]
    ContentClasses --> ApplicationUI
    ViewportHooks --> ApplicationUI
    ContentHooks --> ApplicationUI
```

### Design Principles

1. **One source of truth**: Each named step has a viewport value and a content-area value in the same record.
2. **Explicit separation**: Navigation-aware content thresholds do not have to be inferred from viewport thresholds by every consumer.
3. **Build-time compatibility**: The module has no imports, aliases, or runtime dependencies, so Tailwind configuration can load it directly.
4. **Type safety**: `as const` preserves literal keys and numeric values and prevents consumers from treating the exported configuration as mutable.
5. **Consistent naming**: The breakpoint names align with the familiar responsive vocabulary of `sm`, `md`, `lg`, `xl`, and `2xl`.

## Exported API

### `LAYOUT_STEPS`

`LAYOUT_STEPS` is a readonly object whose keys identify responsive layout steps. Each key maps to an object with two pixel thresholds:

- `viewport`: the minimum window width for the step.
- `content`: the minimum usable content width for the step after navigation space is considered.

The exported object has this conceptual shape:

```typescript
const LAYOUT_STEPS = {
  sm: { viewport: number, content: number },
  md: { viewport: number, content: number },
  lg: { viewport: number, content: number },
  xl: { viewport: number, content: number },
  '2xl': { viewport: number, content: number },
} as const
```

Because the value is declared with `as const`, TypeScript retains the literal keys and values. Consumers can derive types from the constant without introducing a second breakpoint schema.

## Breakpoint Reference

The current layout steps are:

| Step | Viewport threshold | Content threshold | Interpretation |
| --- | ---: | ---: | --- |
| `sm` | 640 px | 640 px | Small layout threshold; viewport and content thresholds are equal. |
| `md` | 800 px | 720 px | Medium viewport threshold with a narrower content threshold. |
| `lg` | 1280 px | 1024 px | Large layout threshold for wider application surfaces. |
| `xl` | 1440 px | 1216 px | Extra-large layout threshold for expanded content. |
| `2xl` | 1536 px | 1312 px | Highest defined layout threshold for the widest supported surfaces. |

The content threshold is lower than the viewport threshold for `md` and above because navigation consumes part of the window. This distinction allows an application to select a content layout based on usable space rather than total browser width.

## Dependency and Data Flow

The module has no code dependencies. Its consumers depend on the values it exports.

```mermaid
flowchart TD
    Source["layout-steps.ts"] --> Constant["LAYOUT_STEPS"]
    Constant --> StepRecord["Named step record"]
    StepRecord --> ViewportValue["viewport threshold"]
    StepRecord --> ContentValue["content threshold"]
    ViewportValue --> WindowDecision["Window breakpoint decision"]
    ContentValue --> ContentDecision["Content-area breakpoint decision"]
    WindowDecision --> ResponsiveRender["Responsive styling and rendering"]
    ContentDecision --> ResponsiveRender
```

### Build-Time Flow

1. Tailwind configuration imports `LAYOUT_STEPS`.
2. The configuration maps `viewport` values to viewport-oriented breakpoint names.
3. The configuration maps `content` values to navigation-aware content breakpoint names.
4. The generated styling system exposes both breakpoint families to application code.

### Runtime Flow

1. A responsive helper reads the same named step values or configuration derived from them.
2. The helper compares the current window or content area with the selected threshold.
3. The application chooses the corresponding layout, visibility, sizing, or navigation behavior.
4. Styling and runtime behavior remain aligned because both originate from the same table.

## Component Interaction

The module is a data provider rather than a component in the rendered UI. Its interaction boundary is therefore configuration-oriented:

```mermaid
sequenceDiagram
    participant Config as Tailwind configuration
    participant Steps as LAYOUT_STEPS
    participant Hooks as Responsive helpers
    participant UI as Application UI
    Config->>Steps: Read named layout steps
    Steps-->>Config: Return viewport and content thresholds
    Config->>UI: Generate responsive class names
    Hooks->>Steps: Read matching threshold definitions
    Steps-->>Hooks: Return immutable step values
    Hooks->>UI: Report responsive state
    UI->>UI: Combine classes and runtime state
```

## Usage Guidance

### Selecting a Threshold

Use the `viewport` value when the decision is about the full browser window, such as whether a global navigation mode can fit. Use the `content` value when the decision is about the usable application work area, such as a table layout, detail pane, or content grid.

```typescript
import { LAYOUT_STEPS } from '@flamingo-stack/openframe-frontend-core'

const mediumViewport = LAYOUT_STEPS.md.viewport
const mediumContent = LAYOUT_STEPS.md.content
```

The example illustrates the intended read-only access pattern. Consumers should not mutate a step or add ad hoc keys at runtime.

### Keeping Build Configuration Safe

Because Tailwind configuration imports this module, changes should preserve the following constraints:

- Keep the file free of imports and path aliases.
- Keep values expressed as pixel numbers.
- Preserve the `viewport` and `content` property names unless all consumers are migrated together.
- Keep breakpoint keys compatible with the generated class and hook naming conventions.
- Avoid browser-only APIs, React hooks, or application state in this file.

## Responsive Decision Model

The two dimensions can be understood as separate decisions over the same named step:

```mermaid
flowchart TD
    Start["A layout decision is needed"] --> Scope{"Which width is relevant?"}
    Scope -->|"Browser window"| Viewport["Use viewport threshold"]
    Scope -->|"Usable content area"| Content["Use content threshold"]
    Viewport --> CompareViewport["Compare window width with the step"]
    Content --> CompareContent["Compare content width with the step"]
    CompareViewport --> Apply["Apply responsive layout"]
    CompareContent --> Apply
```

This model prevents a common source of drift: using a viewport threshold for a content-area decision and assuming the navigation width is negligible.

## Testing and Validation Considerations

The module contains no algorithmic branching, so validation should focus on contract stability and integration:

- Confirm every expected step key is present.
- Confirm each step contains numeric `viewport` and `content` values.
- Confirm threshold ordering remains sensible for responsive progression.
- Confirm Tailwind-generated viewport and content class names still resolve.
- Confirm runtime helpers use the same values as build-time configuration.
- Confirm navigation changes do not silently invalidate the content thresholds.

A useful integration check compares the generated CSS breakpoints with the values in `LAYOUT_STEPS` and verifies that runtime responsive states transition at the same boundaries.

## Change Management

Update this module when the product's responsive layout contract changes, for example when navigation width, content density, or supported display sizes changes. Treat a breakpoint change as a cross-cutting design-system change rather than a local styling tweak.

Before changing a value:

1. Identify whether the change affects the viewport threshold, content threshold, or both.
2. Check build-time configuration and runtime responsive helpers that derive behavior from the value.
3. Review layouts that depend on the affected step, especially tables, split panes, navigation, and mobile or desktop transitions.
4. Validate generated classes and runtime behavior at widths just below and above the new threshold.
5. Document any intentional difference between viewport and content thresholds.

## Summary

The Styles Layout Steps module is the canonical breakpoint table for OpenFrame frontend layout behavior. Its single export, `LAYOUT_STEPS`, pairs viewport and navigation-aware content thresholds for five responsive steps. Keeping this data dependency-free and immutable lets Tailwind configuration and runtime responsive helpers share one stable contract, reducing breakpoint drift across the application.
