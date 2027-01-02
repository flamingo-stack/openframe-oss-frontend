# Ui Content Breakpoint Hooks

The Ui Content Breakpoint Hooks module provides responsive layout decisions for content rendered inside OpenFrame application layouts. It combines viewport media queries with an optional content-area width supplied through React context, allowing the same component to select the correct mobile, tablet, or desktop layout whether it is rendered in the main page, beside a side panel, or inside a composer-constrained area.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The source file is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-content-breakpoint.ts).

## Purpose and Scope

The module solves a responsive-layout problem that ordinary viewport media queries cannot solve on their own:

- A page may have a wide viewport but a narrow content column because a side panel or composer dock is open.
- Components inside that content column should respond to the column's width rather than the browser viewport.
- Portaled window chrome, such as a modal or drawer, should return to viewport-based breakpoints even when it originates inside a content column.
- Server rendering and the first client render must be able to represent an unknown viewport without prematurely choosing a layout.

The module exposes breakpoint constants, pure width-to-breakpoint helpers, a context boundary for viewport behavior, and React hooks for semantic breakpoint checks.

## Architecture Overview

```mermaid
flowchart TD
    LayoutSteps["Layout Steps"] --> ContentConstants["CONTENT_BREAKPOINTS"]
    MediaQueries["Viewport Media Queries"] --> BreakpointHook["useContentBreakpoint"]
    ContentContext["Content Area Width Context"] --> BreakpointHook
    ContentConstants --> WidthHelpers["contentStepFor and contentBreakpointFor"]
    ContentContext --> XlHook["useContentXlUp"]
    MediaQueries --> XlHook
    BreakpointHook --> LayoutConsumers["Responsive Layout Consumers"]
    XlHook --> LayoutConsumers
    ViewportBoundary["ViewportBreakpoints"] --> PortalConsumers["Modal and Drawer Subtrees"]
```

The module is deliberately small and has two decision paths:

1. **Content-area path:** when `ContentAreaWidthContext` contains a number, hooks use that width.
2. **Viewport path:** when the context contains `null`, hooks use viewport media-query results.

`ViewportBreakpoints` creates an explicit boundary that forces the viewport path for a subtree and resets related layout context used by window chrome.

## Component Relationships

```mermaid
flowchart LR
    AppLayout["AppLayout"] --> WidthProvider["Content Area Width Provider"]
    WidthProvider --> ContentContext["ContentAreaWidthContext"]
    ContentContext --> ContentBreakpoint["useContentBreakpoint"]
    ContentContext --> ContentLg["useContentLgUp"]
    ContentContext --> ContentXl["useContentXlUp"]
    ViewportBreakpoints["ViewportBreakpoints"] --> ResetContext["Content Width set to null"]
    ResetContext --> PortalHooks["Hooks in Portal Subtree"]
    PortalHooks --> ViewportQueries["Viewport Media Queries"]
```

The source also composes with three layout concerns outside this file:

- `use-media-query` supplies viewport breakpoint hooks and the generic media-query primitive.
- `LAYOUT_STEPS` supplies the canonical content-width thresholds.
- `ComposerDockHeightContext` and `ColumnBackSlotReset` are reset by `ViewportBreakpoints` so portaled window chrome does not inherit page-column behavior.

## Breakpoint Model

### Content Breakpoint Categories

`ContentBreakpoint` has three values:

| Value | Meaning |
| --- | --- |
| `mobile` | The effective width is below the content `md` threshold. |
| `tablet` | The effective width has reached `md` but not `lg`. |
| `desktop` | The effective width has reached `lg` or higher. |

The `xl` threshold is intentionally not a fourth categorical layout. It is exposed as a separate boolean through `useContentXlUp` for components that need a larger desktop variant.

### Content Thresholds

`CONTENT_BREAKPOINTS` is a read-only object derived from `LAYOUT_STEPS`:

| Key | Source value | Use |
| --- | --- | --- |
| `md` | `LAYOUT_STEPS.md.content` | Tablet boundary and the lower bound for `useContentMdUp`. |
| `lg` | `LAYOUT_STEPS.lg.content` | Desktop boundary and the lower bound for `useContentLgUp`. |
| `xl` | `LAYOUT_STEPS.xl.content` | Extra-large content step for `useContentXlUp` and `contentStepFor`. |

The numeric values are not duplicated in this module. This keeps JavaScript breakpoint decisions aligned with the shared layout-step definitions.

## Public API

### `CONTENT_BREAKPOINTS`

A read-only map of content-area breakpoint widths. Consumers should use this exported map instead of duplicating threshold numbers.

### `ViewportBreakpoints`

A React provider component that establishes viewport semantics for its descendants. It performs three coordinated actions:

1. Sets `ContentAreaWidthContext` to `null`, preventing an ancestor content width from crossing a portal.
2. Sets `ComposerDockHeightContext` to `0`, so poppers and other window chrome do not reserve composer-dock space.
3. Renders `ColumnBackSlotReset`, keeping a window's page title and back action local to the window instead of handing them to the originating column header.

Use this boundary around modal, drawer, or similar window content that should respond to browser viewport breakpoints.

### `contentStepFor(width)`

Returns the number of content thresholds passed by a width, including `xl`:

- `0` when the width is below `md`.
- `1` when the width reaches `md` but not `lg`.
- `2` when the width reaches `lg` but not `xl`.
- `3` when the width reaches `xl`.

The function uses inclusive comparisons, so a width exactly equal to a threshold enters that step.

### `contentBreakpointFor(width)`

Maps a numeric width to `mobile`, `tablet`, or `desktop`. It uses `lg` as the desktop boundary and `md` as the tablet boundary. The `xl` threshold does not change this categorical result.

### `useContentBreakpoint()`

Returns the effective `ContentBreakpoint`, or `undefined` while the viewport is not known during the initial client-side media-query evaluation.

Resolution order:

1. If `ContentAreaWidthContext` contains a number, classify that content width.
2. Otherwise, wait for `useMdUp()` to resolve.
3. Return `desktop` when `useLgUp()` is true.
4. Return `tablet` when `useMdUp()` is true but `useLgUp()` is false.
5. Return `mobile` when `useMdUp()` is false.

This hook is the preferred API when a component needs a three-way layout choice.

### `useContentMdUp()`

Returns `true` for tablet or desktop content widths, `false` for mobile widths, and `undefined` while the effective breakpoint is unknown. It is the content-area counterpart of the generic `useMdUp` hook.

### `useContentLgUp()`

Returns `true` only for desktop content widths, `false` for mobile and tablet widths, and `undefined` while the effective breakpoint is unknown. It is the content-area counterpart of `useLgUp`.

### `useContentXlUp()`

Returns whether the effective width has reached the content `xl` threshold. Inside a content area it compares the contextual width with `CONTENT_BREAKPOINTS.xl`; outside one it delegates to the viewport `xl` media query.

Unlike `useContentBreakpoint`, this hook does not wait for the `md` and `lg` hooks. Its initial value follows the generic media-query behavior and may be `undefined` until the viewport is available.

## Decision Flow

```mermaid
flowchart TD
    Start["Hook Called"] --> HasWidth{{"Content Width Available?"}}
    HasWidth -->|"Yes"| Classify["Classify Contextual Width"]
    HasWidth -->|"No"| ViewportKnown{{"Viewport Media Query Known?"}}
    ViewportKnown -->|"No"| Unknown["Return undefined"]
    ViewportKnown -->|"Yes"| ViewportClassify["Classify Viewport Width"]
    Classify --> Category["Return Mobile Tablet or Desktop"]
    ViewportClassify --> Category
```

For `useContentXlUp`, the flow differs slightly:

```mermaid
flowchart TD
    XlStart["useContentXlUp Called"] --> ContextWidth{{"Content Width Is Null?"}}
    ContextWidth -->|"No"| ContentCompare["Compare Width with Content XL"]
    ContextWidth -->|"Yes"| ViewportCompare["Use Viewport XL Media Query"]
    ContentCompare --> XlResult["Return XL Boolean"]
    ViewportCompare --> XlResult
```

## Runtime Behavior

### Content-Area Rendering

When `AppLayout` or another layout publisher supplies a numeric width, the hooks treat that value as the effective width of the component's enclosing content area. This supports responsive behavior that tracks the available column rather than the full browser window.

The width is a breakpoint-step value rather than a continuously updated measurement. The layout publishes a new value when the content area crosses a configured step. This reduces unnecessary updates while preserving each breakpoint crossing relevant to the hooks.

### Viewport Rendering

When no content-area width is present, the hooks fall back to viewport media queries. This is the normal behavior for components rendered outside an `AppLayout` content column and for content wrapped in `ViewportBreakpoints`.

### Portal and Window-Chrome Rendering

React context can cross a portal boundary. Without an explicit reset, a modal or drawer opened from a narrow content column could incorrectly continue to use the column's breakpoints. `ViewportBreakpoints` prevents that leakage by publishing `null` for the content width.

The provider also neutralizes composer-dock height and column back-slot behavior, making the portaled subtree behave like independent viewport-level window chrome.

### Initial Unknown State

`useContentBreakpoint`, `useContentMdUp`, and `useContentLgUp` can return `undefined` during the first client render while viewport media-query state is unresolved. Consumers should handle this state explicitly when layout selection affects markup, measurements, or hydration-sensitive output.

## Data and Control Flow

```mermaid
sequenceDiagram
    participant Layout as AppLayout
    participant Context as Content Width Context
    participant Hook as Content Breakpoint Hook
    participant Consumer as Responsive Component
    Layout->>Context: Publish content step width
    Consumer->>Hook: Request effective breakpoint
    Hook->>Context: Read content width
    alt Content width exists
        Context-->>Hook: Numeric width
        Hook-->>Consumer: Content breakpoint
    else No content width
        Hook->>Hook: Read viewport media queries
        Hook-->>Consumer: Viewport breakpoint or undefined
    end
```

## Usage Guidance

### Choose the Categorical Hook for Layout Modes

Use `useContentBreakpoint` when the component has distinct mobile, tablet, and desktop arrangements. Treat `undefined` as an initialization state rather than as mobile, because defaulting immediately to mobile can produce avoidable layout shifts.

### Choose Boolean Hooks for Feature Gates

Use `useContentMdUp`, `useContentLgUp`, or `useContentXlUp` when a component only needs to enable or disable a feature at a threshold. These hooks make intent clearer than comparing string values throughout the component.

### Use the Provider for Portaled Windows

Wrap modal and drawer content with `ViewportBreakpoints` when the window should be responsive to the viewport. This is especially important when the window is opened from a side-panel layout or a composer-constrained page.

### Keep Threshold Ownership Centralized

Do not introduce local pixel constants for these decisions. Use `CONTENT_BREAKPOINTS` for numeric comparisons and the semantic hooks for component layout logic so that JavaScript remains aligned with `LAYOUT_STEPS` and the application's responsive design system.

## Boundary Conditions

| Condition | Result |
| --- | --- |
| Width is below `md` | `mobile`; `useContentMdUp()` and `useContentLgUp()` are false. |
| Width equals `md` | `tablet`; `useContentMdUp()` is true. |
| Width is between `md` and `lg` | `tablet`. |
| Width equals `lg` | `desktop`; `useContentLgUp()` is true. |
| Width is between `lg` and `xl` | `desktop`, but `useContentXlUp()` is false. |
| Width equals or exceeds `xl` | `desktop` and `useContentXlUp()` is true. |
| Viewport is not resolved | Breakpoint hooks may return `undefined`. |
| Context width is `null` | Use viewport media queries. |
| Context width is numeric | Use content-area thresholds instead of viewport thresholds. |

## Testing Considerations

Tests for this module should cover both the pure helpers and the context-dependent hooks:

- Verify every range and exact-boundary result for `contentBreakpointFor`.
- Verify that `contentStepFor` returns values from `0` through `3`, including exact `md`, `lg`, and `xl` boundaries.
- Verify that a numeric content width takes precedence over viewport media-query values.
- Verify that `null` content width delegates to viewport behavior.
- Verify the `undefined` state before viewport media-query initialization completes.
- Verify that `ViewportBreakpoints` resets inherited content width and composer-dock behavior for descendants.
- Verify that `useContentXlUp` uses the content `xl` threshold inside a content area and the viewport `xl` query outside one.

## Operational Summary

Ui Content Breakpoint Hooks is a responsive-layout adapter rather than a visual component. It centralizes the distinction between viewport width and effective content width, exposes stable semantic APIs for responsive decisions, and provides a portal-safe reset boundary for modal and drawer subtrees. Its dependency on the shared layout steps keeps JavaScript breakpoints consistent with the rest of the OpenFrame frontend while its context-first resolution ensures components remain usable in both full-page and constrained layouts.
