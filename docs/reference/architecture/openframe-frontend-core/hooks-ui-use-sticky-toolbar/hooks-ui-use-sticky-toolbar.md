# Hooks Ui Use Sticky Toolbar

The Hooks Ui Use Sticky Toolbar module provides the `useStickyToolbar` React hook from the OpenFrame Frontend Core library. It coordinates a conditionally rendered, resizable filter toolbar with a table header that is also sticky. The hook measures the toolbar at runtime, publishes its height as a CSS custom property, and returns the offset class consumed by the table header.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package, consumed by this repository at the pinned preview version `0.0.977`.

## Module Scope

This module contains one public component:

- `useStickyToolbar` — returns a callback ref, container styles, and a sticky-header offset.

The module does not fetch data, manage filters, or render toolbar controls. Its responsibility is layout coordination between a toolbar and the table header beneath it.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than directly in this application repository:

- [use-sticky-toolbar.ts source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-sticky-toolbar.ts)
- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `0.0.977`

## Architectural Role

The hook sits at the boundary between React state, browser layout measurement, and CSS-driven table positioning. A consuming page owns the toolbar and table markup. The hook supplies the wiring needed to keep their sticky regions aligned.

```mermaid
flowchart LR
    Page["Page Orchestrator"] --> Hook["useStickyToolbar"]
    Hook --> Ref["Callback Ref"]
    Hook --> Style["Container CSS Variable"]
    Hook --> Offset["stickyHeaderOffset"]
    Ref --> Toolbar["Sticky Filter Toolbar"]
    Style --> Container["Toolbar and Table Container"]
    Offset --> Header["Sticky Table Header"]
    Toolbar --> Measure["offsetHeight"]
    Measure --> Observer["ResizeObserver"]
    Observer --> Hook
```

### Why The Hook Exists

A toolbar may appear or disappear based on page state. Its height may also change when a tag list expands or collapses. A hard-coded table-header offset would become incorrect in either case. `useStickyToolbar` makes the offset a function of the toolbar currently mounted in the DOM.

The page's global header and announcement-bar height are separate concerns. This hook measures only the toolbar element passed to `toolbarRef`; it does not inspect document chrome.

## Public API

`useStickyToolbar` takes no arguments and returns a `StickyToolbar` object.

| Property | Type | Purpose |
| --- | --- | --- |
| `toolbarRef` | `(node: HTMLDivElement \| null) => void` | Callback ref attached to the toolbar element. |
| `containerStyle` | `CSSProperties` | Inline style containing the measured `--sticky-toolbar-h` custom property. |
| `stickyHeaderOffset` | `string` | Offset class passed to the sticky table header: `top-[var(--sticky-toolbar-h)]`. |

The returned interface is intentionally small: the page supplies the DOM structure, while the hook supplies measurement and positioning state.

## Integration Pattern

The toolbar and table should share the element receiving `containerStyle`. Attach the callback ref to the toolbar, then pass `stickyHeaderOffset` to the table header's sticky-offset property.

```tsx
import { useStickyToolbar } from '@flamingo-stack/openframe-frontend-core';

export function FilteredTablePage() {
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();

  return (
    <div style={containerStyle}>
      <div ref={toolbarRef}>
        {/* Filter controls and optional tag list */}
      </div>
      <DataTable>
        <DataTable.Header stickyHeaderOffset={stickyHeaderOffset} />
      </DataTable>
    </div>
  );
}
```

The example illustrates the contract without prescribing the page's filter controls or table implementation. The toolbar must be an `HTMLDivElement`, matching the callback ref's declared type.

## Runtime Data Flow

The height travels through three representations:

1. The browser reports the toolbar's `offsetHeight` in pixels.
2. React stores that value as `height`.
3. The hook publishes the value as `--sticky-toolbar-h`, while the table header consumes `top-[var(--sticky-toolbar-h)]`.

```mermaid
flowchart TD
    Toolbar["Mounted Toolbar"] --> Height["toolbar.offsetHeight"]
    Height --> State["React height state"]
    State --> Variable["--sticky-toolbar-h: Npx"]
    Variable --> HeaderOffset["top-[var(--sticky-toolbar-h)]"]
    HeaderOffset --> TableHeader["Table Header Position"]
```

This avoids duplicating the measurement in the table component and avoids a fixed spacing constant that can drift from the actual toolbar size.

## Lifecycle And Conditional Rendering

The callback ref is central to the design. React invokes it with the element when the toolbar mounts and with `null` when it is removed. The hook stores the current element in `node`.

When the current node changes:

- A newly mounted node becomes the observation target.
- A removed node immediately resets the height to `0` during render bookkeeping.
- The returned CSS variable therefore stops reserving space for a toolbar that no longer exists.

The effect then measures the current node immediately and installs a `ResizeObserver`. When the node changes or unmounts, the prior observer is disconnected.

```mermaid
stateDiagram-v2
    [*] --> NoToolbar
    NoToolbar --> ToolbarMounted: callback ref receives element
    ToolbarMounted --> Measuring: effect starts
    Measuring --> Observing: initial height published
    Observing --> Observing: ResizeObserver reports size change
    Observing --> NoToolbar: callback ref receives null
    ToolbarMounted --> NoToolbar: toolbar removed before effect
    NoToolbar --> [*]
```

### Initial Measurement

The effect calls its update function immediately before observing the node. This ensures the first rendered toolbar height is captured even when no resize event is emitted after observation begins.

### Resize Updates

`ResizeObserver` updates the stored height whenever the toolbar's border-box size changes. This supports layout changes such as optional tags appearing, controls wrapping, or a toolbar collapsing to a different row count.

### Cleanup

The effect returns `observer.disconnect()`. This prevents the hook from retaining an observer for a toolbar that has been replaced or unmounted.

## Component Interaction

The consuming page, toolbar, hook, and table header have distinct responsibilities:

```mermaid
sequenceDiagram
    participant Page as Page
    participant Hook as useStickyToolbar
    participant Toolbar as Toolbar Element
    participant Browser as Browser Layout
    participant Header as Sticky Table Header
    Page->>Hook: Create hook instance
    Hook-->>Page: Return callback ref, style, offset
    Page->>Toolbar: Attach toolbarRef
    Browser-->>Hook: Report offsetHeight
    Hook->>Browser: Install ResizeObserver
    Hook-->>Page: Publish --sticky-toolbar-h
    Page->>Header: Pass stickyHeaderOffset
    Browser-->>Hook: Report later size changes
    Hook-->>Page: Publish updated height
    Page->>Header: Header repositions below toolbar
```

## Implementation Details

### State

The hook maintains two pieces of state:

- `node`: the current toolbar element or `null`.
- `height`: the latest measured toolbar height, initialized to `0`.

`toolbarRef` is memoized with `useCallback`, so consumers receive a stable callback that updates `node`.

### Node Transition Handling

The hook tracks `lastNode` separately. If the current node differs from the last recorded node, it records the new node. When the new node is `null`, it also sets `height` to `0`.

This immediate zeroing is important for removal: waiting for an effect to run could leave the table header using the previous toolbar height for an extra render.

### CSS Contract

The hook returns the following style and class contract:

```typescript
{
  containerStyle: {
    '--sticky-toolbar-h': `${height}px`,
  },
  stickyHeaderOffset: 'top-[var(--sticky-toolbar-h)]',
}
```

`containerStyle` belongs on the wrapper containing both the toolbar and table. The header offset reads the custom property from that layout context.

## Usage Guidance

### Recommended Usage

- Attach `toolbarRef` directly to the toolbar element whose height should control the table-header position.
- Apply `containerStyle` to the wrapper containing both the toolbar and table.
- Pass the returned `stickyHeaderOffset` unchanged to the sticky table header.
- Allow the toolbar to mount conditionally; the callback ref handles late mounting and removal.
- Keep the toolbar and table in the same container so the CSS custom property is available to the header.

### Avoid These Patterns

- Do not replace the callback ref with a plain `useRef` and a mount-only measurement effect.
- Do not hard-code a toolbar height in the table-header offset.
- Do not attach the ref to a parent whose height includes unrelated content.
- Do not apply `containerStyle` to an ancestor that is outside the table-header layout context.
- Do not combine this toolbar offset with the application's global header measurement; they represent different layout regions.

## Accessibility And Layout Considerations

The hook does not create controls, alter focus, or change semantic roles. Accessibility remains the responsibility of the toolbar and table components that consume it.

For layout correctness, the measured element should be the visible toolbar surface. If the ref is attached to a wrapper containing additional content, the table header will reserve space for all of that content. If the toolbar is hidden by removing it from the tree, the callback ref receives `null` and the published offset returns to `0px`.

## Performance Characteristics

The hook performs one synchronous height read when a toolbar node becomes available, then relies on `ResizeObserver` rather than polling or a global resize listener. Observer work is scoped to the current toolbar element. Cleanup disconnects the observer whenever the dependency node changes or the component unmounts.

The CSS variable is derived from React state and changes only when the measured height changes or when the toolbar is removed. The table header can therefore respond through CSS without a second measurement mechanism.

## Testing And Troubleshooting

When testing a consumer, cover the following cases:

1. **No toolbar:** the custom property should be `0px`, and the header should use the zero offset.
2. **Toolbar mounts later:** attaching the callback ref should trigger an initial measurement.
3. **Toolbar resizes:** a mocked `ResizeObserver` callback should update the custom property.
4. **Toolbar unmounts:** the property should return to `0px` rather than retaining the previous height.
5. **Observer cleanup:** replacing or unmounting the toolbar should disconnect the previous observer.

If the header appears too low, verify that the ref is attached to the intended toolbar element and that the wrapper carrying `containerStyle` also contains the table header. If the header does not move after a toolbar resize, verify that the test or browser environment provides `ResizeObserver` and that the observer callback is being delivered.

## Relationship To Nearby Layout Hooks

This module is narrowly focused on a toolbar-to-table relationship. It should not be treated as a general viewport or application-header measurement utility:

- The global page header and announcement-bar measurement belongs to the separate header-height behavior described in the source comments.
- Sticky section navigation and page action bars are separate layout concerns.
- This hook does not own filter state, pagination, table data, or navigation state.

Keeping these responsibilities separate makes the offset predictable: the hook reports exactly the height of the toolbar element it receives.

## Summary

Hooks Ui Use Sticky Toolbar is a small layout coordination hook with a precise contract. It uses a callback ref to support conditional rendering, measures the active toolbar immediately, tracks subsequent size changes with `ResizeObserver`, resets the offset when the toolbar disappears, and exposes the result through a CSS custom property consumed by a sticky table header.
