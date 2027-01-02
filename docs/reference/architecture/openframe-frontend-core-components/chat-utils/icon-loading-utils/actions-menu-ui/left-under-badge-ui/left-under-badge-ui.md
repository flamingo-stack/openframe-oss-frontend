# Left Under Badge Ui

The Left Under Badge Ui module provides one positioning helper, `leftUnderBadge`, for hidden-tag popups rendered inside a field. It calculates a horizontal CSS offset that places the popup beneath a `+N` badge while keeping the popup inside the field's visible width.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

## Module Purpose

A tag field can collapse excess tags into a `+N` badge near its right edge. When the user opens the hidden-tags popup, positioning the popup directly at the badge's horizontal coordinate can push the popup beyond the viewport, especially on narrow phone screens. `leftUnderBadge` converts the badge position into a field-relative offset and clamps that offset to the range supported by the field and popup dimensions.

The module is intentionally small and has no state, rendering, event handling, or network responsibilities.

## Source And Ownership

The implementation lives in the OpenFrame OSS Library rather than in this application's local source tree:

- Source file: [`left-under-badge.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/left-under-badge.ts)
- Exported function: `leftUnderBadge`
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned package source version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Architecture Overview

Left Under Badge Ui is a leaf-level layout utility. A tag-field or popup component supplies the popup, badge, and field elements. The helper reads their current geometry, performs a bounded calculation, and returns a CSS pixel value to the caller. It does not mutate any of the elements.

```mermaid
flowchart LR
    TagField["Tag Field Or Popup Owner"] -->|"HTMLElement References"| Helper["leftUnderBadge"]
    Helper -->|"Bounding Rectangles And Dimensions"| Geometry["Layout Calculation"]
    Geometry -->|"Clamped CSS Offset"| TagField
    TagField -->|"Popup Style Position"| Popup["Hidden Tags Popup"]
```

## Public API

### `leftUnderBadge`

```typescript
function leftUnderBadge(
  popup: HTMLElement,
  badge: HTMLElement,
  field: HTMLElement,
): string
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `popup` | `HTMLElement` | The hidden-tags popup whose width determines the maximum safe left offset. |
| `badge` | `HTMLElement` | The `+N` badge used as the popup's preferred horizontal anchor. |
| `field` | `HTMLElement` | The containing field that defines the popup's coordinate space and available width. |

#### Return Value

Returns a CSS pixel string such as `"48px"`. The value is suitable for assigning to a popup's horizontal `left` style or to an equivalent positioning property managed by the caller.

## Positioning Algorithm

The helper performs three steps:

1. Measure the badge's left edge and the field's left edge with `getBoundingClientRect()`.
2. Convert the badge position from viewport coordinates into field-relative coordinates.
3. Clamp that preferred coordinate between zero and the furthest position at which the popup still fits within the field.

The calculation can be expressed as follows:

```text
underBadge = badge.left - field.left
furthest = field.clientWidth - popup.offsetWidth
left = max(0, min(underBadge, furthest))
return left + "px"
```

The source implementation uses the same calculation:

```typescript
export function leftUnderBadge(
  popup: HTMLElement,
  badge: HTMLElement,
  field: HTMLElement,
): string {
  const underBadge = badge.getBoundingClientRect().left - field.getBoundingClientRect().left;
  const furthest = field.clientWidth - popup.offsetWidth;
  return `${Math.max(0, Math.min(underBadge, furthest))}px`;
}
```

## Data Flow

The utility combines two kinds of browser layout information:

- `getBoundingClientRect().left` provides viewport-relative horizontal coordinates for the badge and field.
- `clientWidth` and `offsetWidth` provide the field's inner width and the popup's rendered width.

Subtracting the two rectangle positions removes the field's viewport location from the badge location. The result is therefore appropriate for a popup positioned relative to the field rather than relative to the viewport.

```mermaid
flowchart TD
    BadgeRect["Badge Bounding Rectangle"] --> Subtract["Subtract Field Left Edge"]
    FieldRect["Field Bounding Rectangle"] --> Subtract
    Subtract --> Preferred["Preferred Field Relative Left"]
    FieldWidth["Field Client Width"] --> Furthest["Compute Furthest Safe Left"]
    PopupWidth["Popup Offset Width"] --> Furthest
    Furthest --> Clamp["Clamp Preferred Left"]
    Preferred --> Clamp
    Clamp --> CssValue["Return CSS Pixel String"]
```

## Component Interaction

The helper is designed to sit between a positioning owner and the DOM layout engine. The owner is responsible for deciding when to calculate the offset and where to apply it. The helper is responsible only for the geometry calculation.

```mermaid
sequenceDiagram
    participant Owner as "Popup Owner"
    participant Helper as "leftUnderBadge"
    participant Browser as "Browser Layout"
    Owner->>Helper: "Pass popup, badge, and field elements"
    Helper->>Browser: "Read badge and field bounding rectangles"
    Browser-->>Helper: "Return horizontal coordinates"
    Helper->>Browser: "Read field client width and popup offset width"
    Browser-->>Helper: "Return rendered dimensions"
    Helper-->>Owner: "Return clamped CSS pixel offset"
    Owner->>Browser: "Apply offset to popup positioning"
```

## Process Flow

```mermaid
flowchart TD
    Start["Receive Three Elements"] --> MeasureEdges["Measure Badge And Field Left Edges"]
    MeasureEdges --> Relative["Calculate Badge Position Relative To Field"]
    Relative --> MeasureWidths["Read Field And Popup Widths"]
    MeasureWidths --> Maximum["Calculate Field Width Minus Popup Width"]
    Maximum --> ClampLeft["Clamp At Zero And Maximum"]
    ClampLeft --> Format["Format As Pixel String"]
    Format --> Finish["Return Offset"]
```

## Boundary Behavior

The clamping step handles the important layout boundaries:

| Situation | Result |
| --- | --- |
| The badge is inside the field and the popup fits beneath it | The popup uses the badge-relative position. |
| The badge-relative position is negative | The result is `0px`, preventing the popup from starting outside the field's left edge. |
| The popup would extend beyond the field's right edge | The result is the furthest safe position, `field.clientWidth - popup.offsetWidth`. |
| The popup is wider than the field | The maximum safe position is negative, but the outer clamp still returns `0px`. |
| The field is zero-width or the popup has zero width | The same bounded calculation returns a non-negative pixel value based on the measured dimensions. |

The function assumes that the supplied elements are present and have current layout measurements. It does not query the DOM, wait for rendering, trigger measurement updates, or handle null elements.

## Coordinate System And Layout Assumptions

The calculation relies on a few integration assumptions:

- The popup is positioned in the field's horizontal coordinate space.
- The field's `clientWidth` represents the usable horizontal boundary for the popup.
- The popup's `offsetWidth` represents the width that must fit within that boundary.
- The badge and field are measured during a layout state in which their geometry is meaningful.
- The caller applies the returned value as a horizontal CSS offset rather than as a viewport coordinate.

Because the helper uses live DOM measurements, callers should calculate the value after the popup has a measurable width. If the popup is still hidden in a way that produces a zero `offsetWidth`, the caller may need to recalculate after it becomes measurable.

## Usage Pattern

A caller can use the returned value as the popup's field-relative left position:

```typescript
const left = leftUnderBadge(popupElement, hiddenTagsBadge, tagFieldElement);
popupElement.style.left = left;
```

The helper does not select a positioning mode, set `position`, or manage the popup's vertical placement. Those concerns remain with the component that owns the popup.

## Testing Considerations

Tests for this module should verify the calculation using controlled element geometry rather than relying on a real browser layout. The most useful cases are:

1. A badge position that is safely inside the field.
2. A badge whose relative position is less than zero.
3. A popup that would overflow the field's right edge.
4. A popup wider than the field.
5. Zero-width field and popup dimensions.
6. Fractional or otherwise unusual rectangle values, if the consuming environment can produce them.

The expected result should always be a string ending in `px`, with a non-negative numeric value.

## Performance And Side Effects

`leftUnderBadge` performs a constant amount of work and allocates only the returned string. It has no observable side effects: it does not modify the popup, badge, or field, and it does not retain references to them.

As with other DOM measurement code, repeated calls can participate in browser layout work when mixed with DOM writes. Callers should avoid unnecessary measurement loops and should apply the result at an appropriate point in their popup lifecycle.

## Relationship To The Frontend Platform

This module belongs to the UI component layer of OpenFrame Frontend Core. It complements higher-level tag, dropdown, and field components by isolating a reusable positioning rule. It does not depend on NATS, chat protocol handling, application state, API services, or domain-specific records.

The current module tree lists one core component for Left Under Badge Ui: `leftUnderBadge`. No additional child modules are defined for this module.

## Maintenance Notes

When changing this helper, preserve the distinction between coordinate conversion and boundary clamping:

- Use the badge and field rectangle positions only to derive a field-relative anchor.
- Use the field and popup dimensions only to derive the maximum safe offset.
- Keep the returned value in CSS pixel-string form so existing callers can apply it directly.
- Consider narrow-screen behavior whenever changing the preferred anchor or clamp order.

The authoritative implementation and its surrounding source context are maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/left-under-badge.ts).
