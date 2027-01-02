# Ui Sticky Toolbar Hooks

The Ui Sticky Toolbar Hooks module provides the `useStickyToolbar` React hook used to coordinate a sticky filter toolbar with a sticky data-table header. It measures the toolbar at runtime, publishes its height as a CSS custom property, and returns the offset contract required by the table header.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose And Scope

`useStickyToolbar` solves a layout problem created by two independently sticky elements:

- A filter or action toolbar remains pinned near the top of a scrolling view.
- A table header must remain visible, but must begin immediately below the toolbar.
- The toolbar can change height when controls appear, disappear, wrap, or change content.

Instead of relying on a hard-coded header offset, the hook observes the toolbar's actual `offsetHeight` and exposes that value through `--sticky-toolbar-h` on the containing element. The table header uses the returned `stickyHeaderOffset` class contract to read that custom property.

The hook is marked deprecated for new tables. New table implementations should prefer `DataTable.Frame`, which performs the measurement and header pinning internally. The hook remains relevant to existing device and log views and to consumers that still connect the toolbar and table manually.

## Module Ownership And Source

The module is defined in the OpenFrame OSS Library rather than in this repository's application source:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`use-sticky-toolbar.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-sticky-toolbar.ts)
- **Exported component:** `useStickyToolbar`
- **Runtime environment:** Client-side React

The dependency is consumed by OpenFrame OSS Frontend at the pinned package reference recorded for the frontend-core artifact. The hook itself has no network, NATS, persistence, or application-data responsibilities.

## Architecture Overview

The hook is a small adapter between React lifecycle state, browser layout measurement, and the data-table sticky-header styling contract.

```mermaid
flowchart LR
    Consumer["Table view"] --> Hook["useStickyToolbar"]
    Hook --> Ref["Callback ref"]
    Ref --> Toolbar["Sticky toolbar element"]
    Toolbar --> Observer["ResizeObserver"]
    Observer --> Height["Measured height"]
    Height --> Style["containerStyle"]
    Style --> Variable["--sticky-toolbar-h"]
    Hook --> Offset["stickyHeaderOffset"]
    Variable --> Header["Sticky table header"]
    Offset --> Header
```

The consumer applies `toolbarRef` to the toolbar, applies `containerStyle` to a wrapper containing the toolbar and table, and passes `stickyHeaderOffset` to the table header. The browser then keeps the header directly below the measured toolbar.

## Public API

### `useStickyToolbar`

```typescript
function useStickyToolbar(): {
  toolbarRef: (node: HTMLDivElement | null) => void;
  containerStyle: CSSProperties;
  stickyHeaderOffset: string;
};
```

The returned fields have distinct responsibilities:

| Field | Type | Purpose |
| --- | --- | --- |
| `toolbarRef` | `(node: HTMLDivElement \| null) => void` | Callback ref attached to the toolbar element being measured. |
| `containerStyle` | `CSSProperties` | Inline style containing the current `--sticky-toolbar-h` value in pixels. |
| `stickyHeaderOffset` | `string` | Styling class contract imported from the data-table pinning implementation. Pass it to `DataTable.Header` through `stickyHeaderOffset`. |

The hook does not accept options. The toolbar element and the table wrapper determine the layout context.

## How Measurement Works

The hook uses a callback ref instead of a conventional object ref because the toolbar is allowed to mount and unmount conditionally.

```mermaid
sequenceDiagram
    participant View as "Table view"
    participant Hook as "useStickyToolbar"
    participant Browser as "Browser layout"
    participant Resize as "ResizeObserver"
    participant Header as "Sticky table header"
    View->>Hook: Attach toolbarRef
    Hook->>Browser: Read offsetHeight
    Browser-->>Hook: Toolbar height in pixels
    Hook->>Resize: Observe toolbar
    Hook-->>View: Return containerStyle and stickyHeaderOffset
    View->>Header: Apply CSS variable and offset class
    Resize->>Hook: Report toolbar resize
    Hook->>Browser: Read offsetHeight again
    Browser-->>Hook: Updated height
    Hook-->>View: Re-render with updated variable
```

### Initial Mount

When the callback ref receives an element, the hook stores that element as the active node. Its effect immediately reads `node.offsetHeight`, so the first rendered measurement is corrected after the element mounts. A `ResizeObserver` is then attached to the same node.

### Resize Updates

Every observer notification invokes the measurement function and updates the stored height. This covers changes caused by:

- A single-row tag list appearing or collapsing.
- Toolbar controls wrapping onto another line.
- Responsive layout changes.
- Font or content changes that alter the toolbar's rendered height.

The observer is disconnected when the node changes or the consuming component unmounts.

### Toolbar Removal

When the callback ref receives `null`, the hook resets the height to zero. This prevents the table header from retaining an offset for a toolbar that is no longer rendered.

The reset is handled during render when the active node changes. This is intentional: the effect is reserved for observer setup, while the zero-offset transition happens without waiting for an effect to run.

## Data Flow And Layout Contract

The layout contract consists of three values that must be applied to the correct elements.

```mermaid
flowchart TD
    Start["Toolbar is rendered"] --> Attach["Attach toolbarRef"]
    Attach --> Measure["Measure offsetHeight"]
    Measure --> Publish["Publish --sticky-toolbar-h on wrapper"]
    Publish --> Pin["Apply stickyHeaderOffset to table header"]
    Pin --> Below["Header pins below toolbar"]
    Below --> Change{{"Toolbar height changes?"}}
    Change -->|"Yes"| Remeasure["ResizeObserver measures again"]
    Remeasure --> Publish
    Change -->|"No"| Stable["Keep current offset"]
    Stable --> Removed{{"Toolbar removed?"}}
    Removed -->|"Yes"| Clear["Reset height to zero"]
    Removed -->|"No"| Stable
```

The wrapper must contain both the toolbar and the table so the CSS custom property is available to the header's styling context. The header offset class is not calculated by the hook; it is the shared data-table pinning class imported from the library.

## Typical Integration

The following example shows the intended manual wiring for an existing table view. The exact table component API may vary by application, but the three hook outputs should retain the same roles.

```tsx
import { useStickyToolbar } from '@flamingo-stack/openframe-frontend-core';

export function DeviceTableView() {
  const {
    toolbarRef,
    containerStyle,
    stickyHeaderOffset,
  } = useStickyToolbar();

  return (
    <section style={containerStyle}>
      <div ref={toolbarRef}>
        {/* Filter controls and actions */}
      </div>
      <DataTable>
        <DataTable.Header stickyHeaderOffset={stickyHeaderOffset} />
        {/* Table rows */}
      </DataTable>
    </section>
  );
}
```

### Integration Requirements

1. Attach `toolbarRef` to the actual `HTMLDivElement` whose rendered height should offset the table header.
2. Apply `containerStyle` to an ancestor that wraps both the toolbar and the table header.
3. Pass `stickyHeaderOffset` to the table header's `stickyHeaderOffset` property.
4. Do not replace the measured custom property with a hard-coded toolbar height.
5. Prefer `DataTable.Frame` for new table implementations because it encapsulates this wiring.

## State And Lifecycle Details

The implementation maintains two pieces of React state:

- `node`: the current toolbar element received by the callback ref.
- `height`: the most recently measured toolbar height, initially `0`.

It also tracks `lastNode` to detect a node transition during render. When the current node becomes `null`, the height is cleared immediately. The callback ref is memoized with `useCallback`, so its identity remains stable across renders.

The effect depends on `node`:

- With no node, it returns without creating an observer.
- With a node, it measures once, creates a `ResizeObserver`, and observes the node.
- On cleanup, it disconnects the observer.

This lifecycle prevents stale observers and supports conditional toolbar rendering.

## Dependencies

| Dependency | Role |
| --- | --- |
| React `useCallback` | Stabilizes the callback ref used by consumers. |
| React `useEffect` | Owns observer setup and cleanup. |
| React `useState` | Stores the active toolbar node and measured height. |
| `CSSProperties` | Types the inline custom-property style object. |
| Browser `ResizeObserver` | Detects rendered toolbar-size changes. |
| `TABLE_PIN_UNDER_TOOLBAR_CLASS` | Supplies the data-table class that pins a header under the toolbar variable. |

The hook is client-only because it uses React client hooks and browser layout APIs. It does not perform a measurement during server rendering.

## Edge Cases And Behavior

### No Toolbar

Before a toolbar mounts, `height` is `0`, so the published custom property is `0px`. If a toolbar later appears, the callback ref starts the measurement lifecycle and the table header receives the new offset.

### Conditional Toolbar

A toolbar can be rendered only when filters or actions are available. When it disappears, React calls the callback ref with `null`; the hook clears the offset instead of leaving the header below an absent element.

### Dynamic Height

The hook observes the element rather than measuring only once. A toolbar that wraps, expands, or collapses therefore updates the table header offset without requiring a page reload or manual resize handler.

### Zero-Height Toolbar

A mounted toolbar whose layout height is zero produces `0px`. This is distinct from an unmounted toolbar internally, but both result in no visible header displacement.

### Browser Support

The consuming client environment must provide `ResizeObserver`. The hook does not include a fallback observer or a polyfill. Test environments that render this hook should provide a compatible `ResizeObserver` mock when exercising the mounted-node path.

## Performance Characteristics

The hook observes one toolbar element and performs a small `offsetHeight` read when the observer reports a size change. It does not attach a global window resize listener and does not poll. Observer cleanup occurs whenever the observed node changes and when the component unmounts.

The callback ref is stable, and the returned style object is intentionally derived from the latest height. Consumers should avoid attaching the ref to multiple toolbar elements because the hook models one active toolbar node at a time.

## Testing Guidance

Tests for a consumer or wrapper around this hook should verify:

- The initial custom property is `0px` before a toolbar is attached.
- Attaching a toolbar reads its `offsetHeight`.
- A `ResizeObserver` notification updates the custom property.
- Replacing the toolbar disconnects the old observer and observes the new node.
- Passing `null` clears the custom property to `0px`.
- Unmounting disconnects the active observer.
- The returned `stickyHeaderOffset` is passed through unchanged to the table header.

These checks validate the layout contract without coupling tests to a particular toolbar implementation.

## Maintenance Notes

`useStickyToolbar` should generally be treated as compatibility infrastructure. When adding a new data table, use `DataTable.Frame` unless the view has a specific reason to manage toolbar measurement manually. If the data-table pinning class or CSS custom-property contract changes in the library, update the hook and its consumers together so the toolbar and header remain aligned.
