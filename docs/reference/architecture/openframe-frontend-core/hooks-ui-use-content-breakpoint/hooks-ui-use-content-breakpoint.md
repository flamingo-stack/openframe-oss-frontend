# Hooks Ui Use Content Breakpoint

The Hooks Ui Use Content Breakpoint module provides responsive layout decisions for OpenFrame content areas. It combines viewport media-query state with an optional content-area width published through React context, allowing components to select mobile, tablet, or desktop behavior based on the space they can actually use rather than only on the browser viewport.

The module is implemented in the shared OpenFrame Frontend Core artifact and consumed at runtime by this application's web surfaces. Its source is available in [use-content-breakpoint.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-content-breakpoint.ts).

## Purpose and Scope

The Hooks Ui Use Content Breakpoint module addresses a common responsive-layout problem: an application can have a wide viewport while a side panel, drawer, or composer dock leaves a much narrower content area. The module exposes one breakpoint model for both situations:

- Inside a content area, decisions use the width supplied by `ContentAreaWidthContext`.
- Outside a content area, decisions use viewport media queries from the shared media-query hooks.
- During the first client render, viewport-derived hooks may return `undefined` until the viewport is known.
- Portal-mounted window chrome can reset the content-area context with `ViewportBreakpoints`.

The module does not measure elements directly. `AppLayout` is responsible for publishing a stepped content width; this module interprets that width and exposes the resulting responsive state.

## Architecture Overview

```mermaid
flowchart TD
    LayoutSteps["Layout Steps"] --> BreakpointConstants["CONTENT_BREAKPOINTS"]
    MediaQueryHooks["Viewport Media Query Hooks"] --> ContentHook["useContentBreakpoint"]
    ContentContext["Content Area Width Context"] --> ContentHook
    BreakpointConstants --> ContentHook
    BreakpointConstants --> StepHelpers["contentStepFor and contentBreakpointFor"]
    ContentHook --> ConvenienceHooks["useContentMdUp and useContentLgUp"]
    ContentContext --> XlHook["useContentXlUp"]
    MediaQueryHooks --> XlHook
    BreakpointConstants --> XlHook
    ViewportReset["ViewportBreakpoints"] --> ContentContext
    ViewportReset --> DockContext["Composer Dock Height Context"]
    ViewportReset --> BackSlot["Column Back Slot Reset"]
```

The module has four collaborating concerns:

1. **Breakpoint definitions** derive content thresholds from shared layout steps.
2. **Pure helpers** convert a width into a stepped count or a semantic breakpoint.
3. **Context-aware hooks** choose content-area state when context is present and viewport state otherwise.
4. **Viewport reset behavior** isolates modal and drawer subtrees from the surrounding content-area layout.

## Breakpoint Model

The public semantic breakpoint type is:

```typescript
type ContentBreakpoint = 'mobile' | 'tablet' | 'desktop'
```

The numeric content thresholds are exported as `CONTENT_BREAKPOINTS`:

```typescript
const CONTENT_BREAKPOINTS = {
  md: LAYOUT_STEPS.md.content,
  lg: LAYOUT_STEPS.lg.content,
  xl: LAYOUT_STEPS.xl.content,
} as const
```

The exact pixel values are owned by `LAYOUT_STEPS`; this module deliberately reuses those shared values instead of defining a second set of responsive constants. The semantic mapping is:

| Content width | `contentBreakpointFor` result |
| --- | --- |
| Below the `md` content threshold | `mobile` |
| At or above `md`, but below `lg` | `tablet` |
| At or above `lg` | `desktop` |

The `xl` threshold is a separate step used by `contentStepFor` and `useContentXlUp`. It does not create a fourth semantic value in `ContentBreakpoint`.

## Core Components

### `CONTENT_BREAKPOINTS`

`CONTENT_BREAKPOINTS` is a readonly object containing the `md`, `lg`, and `xl` content-width thresholds. It is the shared source of truth for the pure conversion helpers and the content-aware hooks.

Because the values come from `LAYOUT_STEPS`, changes to the layout system can update responsive behavior consistently across consumers without changing each hook call site.

### `ContentAreaWidthContext`

`ContentAreaWidthContext` stores either:

- A stepped content-area width represented by a number, or
- `null`, meaning that the current subtree should use viewport breakpoints.

The context is initialized to `null`. A surrounding layout may provide a number when a content area has a side panel or composer dock. The documented width is not intended to be a continuously updated measurement; it changes when the content area crosses a configured step.

### `ViewportBreakpoints`

`ViewportBreakpoints` is a provider component for subtrees that should use viewport responsive rules even when rendered from within a content-area tree. This is especially relevant to window chrome opened through a portal, such as a modal or drawer.

It composes three behaviors:

- Sets `ContentAreaWidthContext` to `null`, restoring viewport-based decisions.
- Sets `ComposerDockHeightContext` to `0`, so overlay positioning does not reserve the surrounding composer dock height.
- Renders `ColumnBackSlotReset`, so a title or back action in the overlay remains owned by the overlay rather than the underlying column header.

This component changes responsive and layout context for its entire descendant subtree; it does not alter the browser viewport.

### `contentStepFor`

`contentStepFor(width)` returns how many content thresholds the supplied width has passed, including the `xl` threshold. The function checks the `md`, `lg`, and `xl` values and counts the thresholds for which `width >= step`.

Its output is therefore an integer in the range `0` through `3`:

| Result | Meaning |
| ---: | --- |
| `0` | Below `md` |
| `1` | At or above `md`, below `lg` |
| `2` | At or above `lg`, below `xl` |
| `3` | At or above `xl` |

The inclusive comparison means that an exact threshold crossing is considered to be in the higher step.

### `contentBreakpointFor`

`contentBreakpointFor(width)` converts a numeric width into the semantic `ContentBreakpoint` union. It checks the `lg` threshold first, then `md`, and falls back to `mobile`.

```typescript
function contentBreakpointFor(width: number): ContentBreakpoint {
  if (width >= CONTENT_BREAKPOINTS.lg) return 'desktop'
  if (width >= CONTENT_BREAKPOINTS.md) return 'tablet'
  return 'mobile'
}
```

The function is pure and does not access React context, browser APIs, or media-query state. It is suitable for code that already has a content-area width and needs a semantic layout decision.

### `useContentBreakpoint`

`useContentBreakpoint()` returns the responsive breakpoint for the current rendering context:

1. If `ContentAreaWidthContext` contains a number, it maps that width with `contentBreakpointFor`.
2. Otherwise, it reads the viewport's `md` and `lg` state through the shared media-query hooks.
3. If the viewport state is not yet known, it returns `undefined`.
4. Otherwise, it returns `desktop` for `lg` and above, `tablet` for `md` and above, or `mobile` below `md`.

The return type is `ContentBreakpoint | undefined`. Consumers should account for the initial `undefined` state when rendering client-dependent responsive content.

### `useContentMdUp`

`useContentMdUp()` is the content-area counterpart of the shared `useMdUp` behavior. It returns:

- `true` for `tablet` or `desktop`.
- `false` for `mobile`.
- `undefined` while the viewport breakpoint is not yet known.

When a content width is present, the result is derived from `useContentBreakpoint`; it does not independently query the viewport.

### `useContentLgUp`

`useContentLgUp()` returns `true` only for the `desktop` semantic breakpoint. It returns `false` for `mobile` and `tablet`, and `undefined` during the unresolved initial viewport state.

This is useful for toggling controls that need the larger content layout without repeating semantic breakpoint comparisons.

### `useContentXlUp`

`useContentXlUp()` handles the `xl` step, which is intentionally separate from the three-value semantic breakpoint model:

- With a content-area width, it returns whether the width is at least `CONTENT_BREAKPOINTS.xl`.
- With no content-area width, it uses the shared viewport `xl` media query.
- Its result can be `undefined` while the viewport media query has not resolved.

This hook is the JavaScript counterpart of an `content-xl` layout step. It should be preferred over inferring `xl` from `useContentLgUp`, because `desktop` begins at `lg` and includes widths below `xl`.

## Responsive Decision Flow

```mermaid
flowchart TD
    Start["Responsive Hook Called"] --> ReadContext["Read Content Area Width"]
    ReadContext --> HasContent{{"Content Width Present?"}}
    HasContent -->|"Yes"| MapContent["Map Width Against Content Thresholds"]
    HasContent -->|"No"| ReadViewport["Read Viewport Media Queries"]
    MapContent --> Semantic["Return Content Breakpoint"]
    ReadViewport --> ViewportKnown{{"Viewport State Known?"}}
    ViewportKnown -->|"No"| Unknown["Return Undefined"]
    ViewportKnown -->|"Yes"| MapViewport["Map md and lg State"]
    MapViewport --> Semantic
```

For `useContentXlUp`, the same context choice applies, but the final comparison is against the `xl` threshold rather than the semantic `md` and `lg` mapping.

## Context And Portal Interaction

A content-area component may be rendered under a layout that has reduced its usable width. In that case, viewport-only hooks would incorrectly report a larger breakpoint. The content-area context avoids that mismatch.

Conversely, a modal or drawer may be rendered through a portal while logically belonging to the viewport rather than the narrowed content column. `ViewportBreakpoints` establishes a boundary for that subtree so its hooks do not inherit the content width accidentally.

```mermaid
flowchart LR
    Viewport["Browser Viewport"] --> AppLayout["App Layout"]
    AppLayout --> ContentTree["Content Tree"]
    AppLayout --> Overlay["Portal Overlay"]
    AppLayout -->|"Publishes stepped width"| ContentTree
    ContentTree -->|"Uses content thresholds"| ContentHooks["Content Responsive Hooks"]
    Overlay --> Reset["ViewportBreakpoints"]
    Reset -->|"Publishes null content width"| OverlayTree["Overlay Tree"]
    OverlayTree -->|"Uses viewport thresholds"| ViewportHooks["Viewport Responsive Hooks"]
```

The reset is not merely a breakpoint override. It also resets composer dock collision behavior and column back-slot ownership, keeping overlay layout behavior consistent with its viewport-level role.

## Usage Patterns

### Selecting A Semantic Layout

Use `useContentBreakpoint` when the component needs to choose among three named layouts.

```typescript
function ContentToolbar() {
  const breakpoint = useContentBreakpoint()

  if (breakpoint === undefined) return null
  if (breakpoint === 'mobile') return <CompactToolbar />
  if (breakpoint === 'tablet') return <MediumToolbar />
  return <WideToolbar />
}
```

The example treats the unresolved state explicitly. A consumer may instead render a stable loading or skeleton state, depending on the surrounding component contract.

### Checking A Minimum Content Size

Use the convenience hooks when the decision is a threshold check rather than a full layout mode.

```typescript
function BulkActions() {
  const canShowInline = useContentLgUp()

  if (canShowInline === undefined) return null
  return canShowInline ? <InlineActions /> : <ActionsMenu />
}
```

Use `useContentXlUp` for features that require the additional `xl` content step.

### Isolating A Modal Or Drawer

Wrap a portal-owned overlay subtree in `ViewportBreakpoints` when it must respond to the viewport rather than the content column.

```typescript
function OverlayShell({ children }: { children: ReactNode }) {
  return <ViewportBreakpoints>{children}</ViewportBreakpoints>
}
```

The provider should be placed at the boundary where the overlay's responsive and collision behavior diverges from the content area.

## Data And State Flow

The module has no network requests, persistent storage, or application-level state. Its runtime inputs are local layout and browser state:

| Input | Source | Used By |
| --- | --- | --- |
| `md`, `lg`, and `xl` content thresholds | `LAYOUT_STEPS` | Constants and conversion helpers |
| Optional content width | `ContentAreaWidthContext` | Content-aware hooks |
| Viewport `md` and `lg` state | Shared media-query hooks | `useContentBreakpoint` fallback |
| Viewport `xl` state | `useMediaQuery(breakpoints.xl)` | `useContentXlUp` fallback |
| Overlay context reset | `ViewportBreakpoints` | Portal subtree behavior |

A supplied content width takes precedence over viewport media-query state for content-aware hooks. This precedence is the central contract of the module.

## Boundary Conditions And Invariants

- Threshold comparisons are inclusive: a width exactly equal to a threshold belongs to the higher step.
- `desktop` begins at the `lg` content threshold, not at `xl`.
- `xl` is a boolean step and does not expand the `ContentBreakpoint` union.
- `null` in `ContentAreaWidthContext` means viewport behavior, not a mobile content area.
- `undefined` represents an unresolved viewport state, not a responsive breakpoint.
- A numeric content width bypasses viewport media-query state for `useContentBreakpoint`, `useContentMdUp`, and `useContentLgUp`.
- `useContentXlUp` follows the same content-versus-viewport precedence rule.
- The module is client-only because the source file declares `'use client'` and its hooks depend on React context and browser media-query state.

## Testing Considerations

Tests for this module should focus on deterministic threshold behavior and context precedence:

1. Verify `contentStepFor` at widths below, exactly at, and above each `md`, `lg`, and `xl` threshold.
2. Verify `contentBreakpointFor` returns `mobile`, `tablet`, and `desktop` at the expected boundaries.
3. Verify content context overrides viewport state for the semantic hooks.
4. Verify `useContentXlUp` uses the content `xl` threshold when a width is supplied.
5. Verify viewport fallback behavior when the content context is `null`.
6. Verify unresolved viewport state is surfaced as `undefined` rather than being guessed.
7. Verify `ViewportBreakpoints` resets content width, composer dock height, and column back-slot behavior for descendants.

Because the pure helpers do not require React, they can be tested independently from hook rendering. Hook tests should provide explicit context values and controlled media-query results so that content-area and viewport paths remain distinguishable.

## Dependency And Ownership Notes

The Hooks Ui Use Content Breakpoint module is not defined in the application repository itself. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file imports and coordinates with shared layout and responsive primitives from that artifact:

- `LAYOUT_STEPS` supplies content-width thresholds.
- `useMdUp`, `useLgUp`, `useMediaQuery`, and `breakpoints` supply viewport state.
- `ComposerDockHeightContext` participates in overlay collision behavior.
- `ColumnBackSlotReset` prevents overlay back actions from being captured by the underlying column.

When changing breakpoint semantics, update the shared layout-step contract and this module together. Consumers should use the exported hooks and helpers rather than duplicating threshold comparisons, so content-area behavior remains consistent across the application.

## Summary

Hooks Ui Use Content Breakpoint is the responsive bridge between viewport-level media queries and layout-aware content widths. Its semantic hooks cover mobile, tablet, and desktop decisions; its `xl` hook exposes the additional wide-content step; and its `ViewportBreakpoints` provider prevents portal overlays from inheriting the wrong content-area constraints. Together, these pieces let OpenFrame components remain responsive to the space they actually occupy.