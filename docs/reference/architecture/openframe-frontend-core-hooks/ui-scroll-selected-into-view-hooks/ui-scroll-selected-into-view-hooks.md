# Ui Scroll Selected Into View Hooks

The Ui Scroll Selected Into View Hooks module provides a focused React hook for keeping the selected item of a horizontally or sideways-scrolling control visible. When the selected key changes, the hook inspects the scrolling line for its selected child, identified by `aria-pressed="true"`, and adjusts only the line's horizontal scroll position.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The source is available in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-scroll-selected-into-view.ts).

## Responsibilities

The Ui Scroll Selected Into View Hooks module is intentionally small and has one responsibility:

- Expose a ref for a scrollable line of controls.
- Re-evaluate the selected child when `selectedKey` changes.
- Locate the selected child through the accessibility state selector `[aria-pressed="true"]`.
- Scroll the line just far enough to reveal the child when it is outside the visible horizontal range.
- Avoid changing the page scroll position.

The hook does not select an item, manage selection state, add accessibility attributes, or render controls. The consuming component remains responsible for assigning `aria-pressed` and for updating `selectedKey`.

## Architecture Overview

The module sits at the UI hook boundary of the shared frontend library. A consuming component owns selection state and markup, while the hook owns the DOM measurement and minimal scroll correction.

```mermaid
flowchart LR
    Consumer["React Consumer"] -->|"selectedKey and ref"| Hook["useScrollSelectedIntoView"]
    Hook -->|"useRef"| Line["Scrollable Line"]
    Hook -->|"querySelector"| Selected["Selected Child"]
    Selected -->|"aria-pressed=true"| State["Accessible Selection State"]
    Hook -->|"scrollLeft adjustment"| Line
```

### Component Boundary

The module contains one exported component-level hook:

| Component | Role | Input | Output |
| --- | --- | --- | --- |
| `useScrollSelectedIntoView` | Keeps a selected child visible within a scrollable line | `selectedKey: string | undefined` | A mutable ref for the scrollable element |

The hook is generic over `T extends HTMLElement`, defaulting to `HTMLDivElement`. This lets callers attach the returned ref to an appropriate HTML element while preserving DOM typing.

## Core Component

### `useScrollSelectedIntoView`

Signature:

```typescript
function useScrollSelectedIntoView<T extends HTMLElement = HTMLDivElement>(
  selectedKey: string | undefined,
): React.MutableRefObject<T | null>
```

The implementation creates a ref with `useRef<T>(null)` and runs an effect whenever `selectedKey` changes. Inside the effect, it performs the following checks and calculations:

1. Read the current scroll-line element from the ref.
2. Find the descendant matching `[aria-pressed="true"]`.
3. Return without side effects if either element is absent.
4. Calculate the selected child's start relative to the line using `offsetLeft - line.offsetLeft`.
5. Calculate the selected child's end using its relative start plus `offsetWidth`.
6. Move `scrollLeft` to the selected start if the child begins before the visible window.
7. Otherwise, move `scrollLeft` so the selected end aligns with the visible right edge if the child extends past it.
8. Leave the scroll position unchanged when the selected child is already fully visible.

The effect deliberately depends on `selectedKey`, rather than on every DOM measurement. Selection changes are the hook's synchronization signal.

## Data Flow

Selection state flows into the hook as a change signal. The actual selected element is discovered from the rendered DOM, which means the consumer's accessibility state and the hook's behavior remain aligned.

```mermaid
flowchart TD
    Selection["Consumer Selection State"] -->|"selectedKey changes"| Effect["React Effect Runs"]
    Effect --> Ref["Read lineRef.current"]
    Ref --> Guard["Line and selected child exist?"]
    Guard -->|"No"| NoOp["No Operation"]
    Guard -->|"Yes"| Query["Find aria-pressed=true child"]
    Query --> Measure["Measure offsets and widths"]
    Measure --> Range["Compare selected range with visible range"]
    Range -->|"Before viewport"| StartScroll["Set line.scrollLeft to selected start"]
    Range -->|"After viewport"| EndScroll["Set line.scrollLeft to selected end minus client width"]
    Range -->|"Already visible"| Stable["Keep current scrollLeft"]
```

## Scroll Correction Algorithm

The visible horizontal range of the line is represented by:

- Left boundary: `line.scrollLeft`
- Right boundary: `line.scrollLeft + line.clientWidth`

The selected child's range is represented by:

- Start: `selected.offsetLeft - line.offsetLeft`
- End: `start + selected.offsetWidth`

The correction rules are:

| Condition | Action | Result |
| --- | --- | --- |
| `start < line.scrollLeft` | Set `line.scrollLeft = start` | The selected child's left edge becomes visible. |
| `end > line.scrollLeft + line.clientWidth` | Set `line.scrollLeft = end - line.clientWidth` | The selected child's right edge becomes visible. |
| Neither condition | Do nothing | The selected child remains in the current viewport. |

This is a minimal correction strategy. It does not center the selected item, animate the movement, or modify vertical scrolling.

## Process Flow

```mermaid
flowchart TD
    Start["Render or selection update"] --> Run["Effect runs for selectedKey"]
    Run --> ReadLine["Read scroll-line ref"]
    ReadLine --> FindSelected["Query aria-pressed=true"]
    FindSelected --> Present{{"Both elements present?"}}
    Present -->|"No"| FinishNoOp["Finish without scrolling"]
    Present -->|"Yes"| Compute["Compute selected start and end"]
    Compute --> LeftCheck{{"Selected start is left of viewport?"}}
    LeftCheck -->|"Yes"| ScrollLeft["Scroll line to selected start"]
    LeftCheck -->|"No"| RightCheck{{"Selected end is right of viewport?"}}
    RightCheck -->|"Yes"| ScrollRight["Scroll line to selected end"]
    RightCheck -->|"No"| FinishVisible["Finish with existing scroll position"]
    ScrollLeft --> FinishScrolled["Finish"]
    ScrollRight --> FinishScrolled
```

## Component Interaction

The hook relies on a small contract between the consumer, React, and the browser DOM.

```mermaid
sequenceDiagram
    participant Consumer as React Consumer
    participant Hook as useScrollSelectedIntoView
    participant React as React Effect
    participant DOM as Scrollable DOM Line

    Consumer->>Hook: Pass selectedKey
    Hook-->>Consumer: Return line ref
    Consumer->>DOM: Attach ref and render aria-pressed state
    Consumer->>Hook: Change selectedKey
    Hook->>React: Schedule effect
    React->>DOM: Read current line
    React->>DOM: Query aria-pressed=true child
    DOM-->>React: Return element measurements
    React->>DOM: Update scrollLeft only when needed
```

## Usage Contract

A consuming component should:

1. Render a horizontally scrollable element.
2. Attach the returned ref to that element.
3. Mark the currently selected child with `aria-pressed="true"`.
4. Pass a stable selected identifier as `selectedKey`.
5. Ensure the selected child is a descendant of the referenced line.

Example:

```typescript
function CategoryStrip({ selectedKey }: { selectedKey: string | undefined }) {
  const lineRef = useScrollSelectedIntoView<HTMLDivElement>(selectedKey);

  return (
    <div ref={lineRef} className="category-strip">
      {categories.map((category) => (
        <button
          key={category.id}
          aria-pressed={category.id === selectedKey}
          type="button"
        >
          {category.label}
        </button>
      ))}
    </div>
  );
}
```

The example demonstrates the contract rather than prescribing a specific component or styling implementation. The line must provide a horizontal overflow context for `scrollLeft` changes to have a visible effect.

## Lifecycle And Edge Cases

### Initial Render

The effect runs after the initial render. If the ref is attached and a selected child is present, the hook can correct the initial horizontal position. If either is unavailable at that time, the effect exits without throwing.

### Missing Selected Child

The query may return no element when no child is selected, when the consumer has not yet rendered the selected item, or when the accessibility state is not represented with `aria-pressed="true"`. In all of these cases, the hook performs no scrolling.

### Already Visible Child

When the selected child's complete horizontal range is inside the line's visible range, the hook leaves `scrollLeft` unchanged. This prevents unnecessary DOM writes and avoids disrupting the user's current scroll position.

### Oversized Selected Child

If the selected child is wider than the visible line, the right-edge correction can place the child so its right edge is visible. The hook does not attempt to guarantee that both edges fit when the element cannot fit in the viewport.

### Vertical Scrolling

The algorithm writes only `scrollLeft`. It does not call `scrollIntoView`, so it does not request page-level scrolling or alter vertical scroll position.

### Changes Not Reflected By `selectedKey`

The effect is keyed by `selectedKey`. If the selected DOM child changes without a corresponding `selectedKey` change, the hook does not independently observe that mutation. Consumers should update the key when selection changes.

## Accessibility Considerations

The selected-child selector is based on the semantic state represented by `aria-pressed="true"`. This makes the hook compatible with toggle-style controls such as buttons and avoids coupling the implementation to a CSS class or a specific component library.

The hook does not add or validate accessibility attributes. Consumers must ensure that:

- Only the intended selected child has `aria-pressed="true"` within the line.
- The control's role and keyboard behavior are appropriate for the surrounding UI.
- The visible selection state and the accessibility state are updated together.

## Dependencies And Ownership

| Dependency | Purpose | Ownership |
| --- | --- | --- |
| React `useRef` | Stores the scroll-line DOM reference | React runtime |
| React `useEffect` | Runs scroll correction after `selectedKey` changes | React runtime |
| `HTMLElement` DOM measurements | Supplies offsets, width, and visible client width | Browser runtime |
| `@flamingo-stack/openframe-frontend-core` | Publishes the hook for application use | OpenFrame OSS Library |

The repository ecosystem records the frontend core artifact as consumed from the OpenFrame OSS Library at the pinned prerelease URL `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Testing And Maintenance Guidance

When changing this module, verify the following behavior:

- The returned ref can be attached to the intended `HTMLElement` subtype.
- A selected child before the viewport moves the line to its start.
- A selected child after the viewport moves the line enough to expose its end.
- A fully visible selected child does not change `scrollLeft`.
- A missing line or selected child is a safe no-op.
- Selection changes trigger the effect.
- The page's vertical scroll position is not changed.
- The selector continues to match the consumer's accessibility markup.

The implementation is intentionally DOM-oriented, so tests should provide realistic `offsetLeft`, `offsetWidth`, `scrollLeft`, and `clientWidth` values rather than relying only on default layout values from a non-layout test environment.

## Source Reference

The authoritative implementation is the OpenFrame OSS Library file [use-scroll-selected-into-view.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-scroll-selected-into-view.ts).
