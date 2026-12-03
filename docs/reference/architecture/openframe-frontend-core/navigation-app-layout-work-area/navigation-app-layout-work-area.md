# Navigation App Layout Work Area

The Navigation App Layout Work Area module provides the two-column workspace used by the OpenFrame application shell. It coordinates a chat surface and a page surface, allowing either surface to occupy the full area or allowing both to appear side by side. In split mode, users can resize the divider, keyboard users can control it, and an optional squeeze policy preserves usable content when the available width is limited.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this repository's web application. The component source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-layout-work-area.tsx).

## Purpose and Responsibilities

The Navigation App Layout Work Area is responsible for:

- Rendering a stable chat column and page column in the application layout.
- Supporting `chat`, `split`, and `page` display modes.
- Keeping previously displayed columns mounted when they are hidden, preserving scroll positions, component state, and responsive layout measurements.
- Providing a draggable, keyboard-accessible divider in split mode.
- Persisting the chat column's proportional width through a validated local-storage record when configured.
- Enforcing minimum column widths, with an optional squeeze mode for narrow viewports.
- Reporting the mode that is actually visible after accounting for chat availability and available width.
- Exposing per-column squeeze state through `useWorkAreaColumn()`.
- Maintaining content-breakpoint context independently for the chat column.
- Supporting fullscreen-like page overlays through the `data-work-area-raise` attribute.

The component is a layout coordinator rather than a data-fetching or routing layer. Its host supplies the chat and page React nodes and decides the requested mode from route and application state.

## Module Architecture

The module has one rendering component, one public column-state hook, and one context. The rendering component owns measurement, width selection, accessibility state, persistence, and resize interaction. The context lets descendants adapt their content when the column is narrower than its normal minimum.

```mermaid
flowchart TD
    Host["Application Layout Host"] --> WorkArea["AppLayoutWorkArea"]
    WorkArea --> ChatColumn["Chat Column"]
    WorkArea --> Divider["Panel Resize Handle"]
    WorkArea --> PageColumn["Page Column"]
    ChatColumn --> ChatContext["WorkAreaColumnContext"]
    PageColumn --> PageContext["WorkAreaColumnContext"]
    ChatColumn --> ChatWidth["Content Width Context"]
    WorkArea --> Storage["Validated Local Storage"]
    WorkArea --> Resize["Resize Observer Measurements"]
    Divider --> WorkArea
```

### Component Relationships

| Element | Responsibility | Important behavior |
| --- | --- | --- |
| `AppLayoutWorkArea` | Owns the complete workspace row | Calculates visible mode, column widths, squeeze state, hidden-column layout, and divider behavior |
| Chat column | Hosts the supplied chat content | Has an accessible region label, independent content-width context, and an optional horizontal scroller when squeezed |
| Page column | Hosts the supplied page content | Provides column context and discovers a host scroller marked with `data-work-area-scroller` when needed |
| `PanelResizeHandle` | Provides pointer and keyboard resize interaction | Supports dragging, arrow-step movement, Home and End, and double-click reset to the middle |
| `WorkAreaColumnContext` | Shares squeeze state with descendants | Supplies `squeezed` and the configured `minWidth` |
| Local-storage adapter | Stores a validated chat share | Reads only after hydration and persists a normalized share between zero and one |

## Display Modes

The `mode` property expresses the host's requested layout. The component can report a different shown mode when constraints make the requested layout impossible.

| Requested mode | Result |
| --- | --- |
| `chat` | The chat column fills the work area and the page column is hidden. |
| `split` | Chat and page are displayed side by side with a divider, provided there is room for both columns. |
| `page` | The page column fills the work area and the chat column is hidden. |
| Any mode with `chat: null` | The page column is shown regardless of the requested mode. |
| `split` below the available floor | The shown mode becomes `page`, unless squeeze mode makes two floor widths possible. |

The effective mode is written to the root as `data-work-area`, and `onShownModeChange` receives this effective value. Hosts should use this callback when chrome must follow what is actually visible, such as placing a composer or fullscreen control below the currently shown column.

```mermaid
flowchart TD
    Input["Requested Mode and Chat Node"] --> HasChat{{"Chat Content Present?"}}
    HasChat -->|"No"| PageOnly["Shown Mode: page"]
    HasChat -->|"Yes"| Requested{{"Requested split?"}}
    Requested -->|"No"| Direct["Shown Mode: chat or page"]
    Requested -->|"Yes"| Room{{"Enough Width for Two Floors?"}}
    Room -->|"Yes"| Split["Shown Mode: split"]
    Room -->|"No"| Narrow["Shown Mode: page"]
    PageOnly --> Notify["Notify Host"]
    Direct --> Notify
    Split --> Notify
    Narrow --> Notify
```

## Width Management

### Default Split Behavior

The default `minColumnWidth` is 360 pixels. In split mode, the chat width is represented as a share of the measured row width rather than as a fixed value. The initial share is 0.5, so the divider starts in the middle. The selected share is clamped between the minimum chat width and the maximum width that leaves at least the minimum page width.

The width is measured with `ResizeObserver` when available. Before the first measurement, the chat column uses a CSS `clamp()` expression based on the default share. This avoids an abrupt unstyled layout while allowing the client to determine the actual row width.

### Persisted Divider Position

When `storageKey` is supplied, the component stores the divider position as:

```json
{
  "share": 0.5
}
```

The stored value is accepted only when it is a finite number strictly greater than zero and strictly less than one. The value is loaded after hydration because the server cannot read browser storage and must not render a width that differs during hydration. A wider or narrower viewport therefore scales both columns while retaining the user's proportional preference.

Without `storageKey`, the selected share lasts only for the component mount. Calling the divider reset action returns the share to 0.5, clears persisted state, and removes the narrow-row override described below.

### Narrow Rows and Squeeze Mode

Without `squeezeFloor`, both columns must have at least `minColumnWidth` pixels. If the row cannot fit two such columns, the requested split is replaced with page-only mode.

With `squeezeFloor`, the component may display two columns down to:

```text
floor = round(minColumnWidth * squeezeFloor)
```

The squeeze floor must be greater than zero and less than one. A squeezed column is narrower on screen than its configured minimum, but its child content remains laid out at `minColumnWidth` and can scroll horizontally inside the column. This prevents the content from reflowing into an unusable narrow layout.

On a narrow row before the divider is moved in the current mount, the chat column is protected at its minimum width and the page column absorbs the squeeze. Once the user moves the divider, the chosen position is honored within the configured floors.

## Squeeze State and Edge Fades

Descendants can call `useWorkAreaColumn()` to determine whether they are rendered in a squeezed column.

```typescript
interface WorkAreaColumnState {
  squeezed: boolean;
  minWidth: number;
}
```

The hook returns `null` outside an `AppLayoutWorkArea` column. Inside the chat or page column it returns the state for that specific column. The page side uses the host element marked with `data-work-area-scroller` when present; otherwise it observes the page column itself.

While a squeezed column is horizontally scrolled, the work area detects whether content is hidden at its start or end. It renders a short gradient shadow only on edges where content is actually out of view:

- Chat start: the outer left edge.
- Chat end: the divider edge.
- Page start: the divider edge.
- Page end: the outer right edge.

The hidden-side calculation updates on scroll and on resize. A column that has not been laid out yet is treated as being at its start, so the far edge is initially marked as hidden.

```mermaid
flowchart LR
    Column["Squeezed Column"] --> Content["Content at Minimum Width"]
    Content --> Scroller["Horizontal Scroller"]
    Scroller --> Sides["Hidden Start and End Sides"]
    Sides --> OuterFade["Outer Edge Fade"]
    Sides --> DividerFade["Divider Edge Fade"]
    Column --> ColumnHook["useWorkAreaColumn()"]
    ColumnHook --> Consumer["Adaptive Descendant"]
```

## Hidden Column Preservation

A hidden column is not immediately unmounted. This is a deliberate part of the module's behavior:

- A previously visible column remains mounted at the last width it occupied.
- Its column is marked `inert` and `aria-hidden` so it is excluded from keyboard focus and the accessibility tree.
- It is positioned outside normal row flow, placed beneath the visible column, and made transparent to pointer events.
- Its descendants can remain laid out, preserving scroll offsets, responsive breakpoints, and component state.
- A column that has never been shown uses `display: none` until it has a meaningful width.

This avoids common layout regressions. For example, a chat thread that sticks to the bottom does not interpret a temporarily zero-width hidden box as a reason to jump to its end, and a page does not repeatedly re-enter phone breakpoints or replay entrance animations when the chat side is selected.

During an active divider drag, last-width bookkeeping is deferred so React state updates do not compete with the live drag width. On release, the selected width becomes the next kept width.

## Resize Interaction

The divider is rendered only in split mode. It is a zero-width slot whose handle straddles the boundary between the columns. The handle receives the current size, minimum size, maximum size, and clamping function.

Supported interaction patterns are:

- Pointer dragging for continuous resizing.
- Arrow keys for incremental movement.
- Shift plus arrow keys for larger movement.
- Home for the smallest permitted chat width.
- End for the largest permitted chat width.
- Double click to return to the middle.

While dragging, `dragWidth` is kept separately from the committed proportional share. This allows the visible width to follow every drag frame without writing directly to the DOM or allowing a concurrent row resize to make the divider jump. On release, the width is converted to a share of the current row and optionally persisted.

The resize handle's accessible label is derived from `chatLabel`, defaulting to `Resize chat column`.

## Content Breakpoints and Layout Context

Both columns are marked as content areas through the `ods-content-area` class. The chat column additionally supplies a `ContentAreaWidthContext` value that updates only when the column crosses a content breakpoint. This mirrors the application layout's breakpoint behavior while avoiding unnecessary updates for every pixel of a resize.

A squeezed column keeps its descendants at the minimum layout width through the `--work-area-min-width` custom property. The column itself remains visually narrower, while its content can be inspected by horizontal scrolling. This allows content-breakpoint classes and `useContentBreakpoint()` consumers to behave according to the intended content width rather than the visible viewport slice.

## Accessibility and Layering

The module includes several accessibility and stacking safeguards:

- The chat column is a labeled `region`; `chatLabel` can provide a host-specific accessible name.
- Hidden columns receive both `aria-hidden` and `inert`.
- Squeeze shadows are decorative and hidden from assistive technology.
- The divider is delegated to the shared resize handle, which supplies keyboard semantics.
- The page column is an isolated stacking context, preventing page descendants from leaking z-index values into surrounding chrome.
- A descendant inside the page column can opt into the raised layer by carrying `data-work-area-raise`. The page column then rises above the divider and adjacent sidebars for fullscreen-like surfaces.

The raise is scoped to the presence of the attribute. Removing the attribute or unmounting the marked element restores normal stacking behavior. This avoids requiring the host to coordinate global z-index state.

## Public API

### `AppLayoutWorkArea`

```typescript
interface AppLayoutWorkAreaProps {
  mode: 'chat' | 'split' | 'page';
  chat: ReactNode;
  page: ReactNode;
  minColumnWidth?: number;
  squeezeFloor?: number;
  onShownModeChange?: (shown: 'chat' | 'split' | 'page') => void;
  storageKey?: string;
  chatLabel?: string;
  pageClassName?: string;
  className?: string;
}
```

The `chat` prop may be `null`. This differs from an empty fragment: `null` means the chat column is not present and the page is always the effective shown surface.

### `useWorkAreaColumn`

```typescript
function useWorkAreaColumn(): WorkAreaColumnState | null;
```

Use this hook only from descendants rendered inside the chat or page column. It is useful for changing overflow behavior, selecting a compact presentation, or accounting for the minimum content width when squeezed.

### Exported Constants

| Constant | Meaning |
| --- | --- |
| `WORK_AREA_MIN_COLUMN_WIDTH` | Default minimum column width, 360 pixels. |
| `WORK_AREA_RAISE_ATTRIBUTE` | Attribute name, `data-work-area-raise`, for raising a page overlay above adjacent layout chrome. |
| `WorkAreaColumnContext` | React context carrying column squeeze state. |

## Data and Event Flow

```mermaid
sequenceDiagram
    participant Host as Application Host
    participant Area as AppLayoutWorkArea
    participant Observer as Resize Observer
    participant Handle as Resize Handle
    participant Store as Local Storage
    participant Child as Column Content

    Host->>Area: Render mode, chat, and page
    Area->>Store: Load share after hydration
    Area->>Observer: Observe row and active scrollers
    Observer-->>Area: Report row or content size
    Area-->>Host: Report effective shown mode
    Area-->>Child: Provide column and content-width context
    Handle->>Area: Drag or keyboard resize
    Area->>Area: Clamp width and update drag frame
    Handle->>Area: Release divider
    Area->>Store: Save proportional share when configured
    Area-->>Child: Re-render width and squeeze state
```

## Rendering and State Transitions

1. The host supplies the requested mode and both content nodes.
2. The component measures the work-area row and determines whether the requested split can fit.
3. Hydration enables an optional persisted share; invalid storage data is ignored.
4. The effective shown mode is calculated from chat presence, requested mode, row width, and squeeze settings.
5. The component computes each column's on-screen width and records the last visible width for columns that have been shown.
6. Column contexts are created with current squeeze state.
7. Active squeezed scrollers report hidden sides, which controls edge fades.
8. In split mode, the resize handle receives current and bounded dimensions.
9. A resize commit updates the share, marks the divider as moved, and saves the share when configured.
10. A mode change invokes `onShownModeChange` in a layout effect so host chrome can move before the browser paints.

## Integration Guidance

When embedding the module in an application shell:

- Pass the route-derived requested mode rather than attempting to duplicate width calculations in the host.
- Use `onShownModeChange` for any chrome whose placement depends on the visible column.
- Provide a stable `storageKey` only when the divider preference should survive remounts and browser sessions.
- Use `data-work-area-scroller` on the page's actual scrolling element when page content is squeezed.
- Keep the supplied chat and page nodes stable where possible so preserving the mounted column also preserves their local state.
- Use `useWorkAreaColumn()` for descendants that need to distinguish normal and squeezed layouts.
- Apply `data-work-area-raise` only to page content that genuinely needs to cover the surrounding application chrome.
- Avoid assuming that `mode="split"` means split content is visible; consult the effective mode callback when the row can become narrow.

## Operational Considerations

The component is client-only and relies on browser layout APIs when available. It still renders a usable initial structure when `ResizeObserver` is unavailable, but live row and scroller measurements are reduced. Local storage is intentionally deferred until hydration to keep server and client markup consistent.

The implementation uses bounded numeric widths and validates persisted data before use. It does not fetch application data, perform navigation, or own chat lifecycle state. Those concerns remain with the host application and the supplied column content.

## Related Navigation Building Blocks

The surrounding navigation system includes the application layout, application header, app layout drawer, app layout side panel, and navigation sidebar modules. They provide the outer shell and adjacent chrome; the Navigation App Layout Work Area provides the central chat and page workspace within that shell. Their detailed documentation is not included here because no sibling documentation files were generated in this run.
