# Utils Own Click

The Utils Own Click module provides a small, DOM-aware predicate for deciding whether a bubbled click belongs to a clickable container. It is designed for container interactions such as selectable table rows and pickable cards, where nested links, controls, portalled content, and explicitly excluded descendants must not accidentally trigger the container action.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application.

## Purpose and Scope

`isOwnClick` answers one focused question: **should the specified container treat this click as its own click?** It does not dispatch an action, stop event propagation, or modify the DOM. Callers use its boolean result to gate row selection, card activation, navigation, or similar container-level behavior.

The predicate recognizes three conditions that make a click not belong to the container:

1. The event target is not a DOM element physically contained by the container. This includes clicks that may appear in the React event tree because content was rendered through a portal.
2. The target is inside an element marked with `data-no-row-click`.
3. When control filtering is enabled, the target is inside a native or ARIA control that should handle its own interaction.

## Module Context

The module is part of the shared utility layer of `openframe-frontend-core`. It has no network, storage, framework state, or application configuration dependencies. Its only runtime inputs are an event target, a container element, and an optional control-filtering flag.

```mermaid
flowchart LR
    App["OpenFrame web application"] --> Core["openframe-frontend-core library"]
    Core --> Utility["Utils Own Click"]
    Utility --> Predicate["isOwnClick"]
    Predicate --> Caller["Clickable row or card handler"]
```

The source implementation is available in the upstream library at [`own-click.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/own-click.ts).

## Core API

### `isOwnClick`

```typescript
function isOwnClick(
  target: EventTarget | null,
  container: Element | null,
  options?: { controls?: boolean },
): boolean
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `target` | `EventTarget \| null` | The target from the bubbled click event. |
| `container` | `Element \| null` | The clickable element whose ownership is being tested. |
| `options.controls` | `boolean` | When `true`, excludes clicks inside controls and links. Defaults to `false`. |

#### Return Value

Returns `true` only when the target is an `Element` physically contained by `container`, is not inside a `data-no-row-click` element, and, when requested, is not inside another control or link.

Returns `false` for null targets, non-element targets, null containers, targets outside the container, explicitly excluded descendants, and nested controls excluded by the `controls` option.

## Decision Flow

The checks are intentionally ordered from broad containment to specific exclusions. This ensures that a portalled descendant is rejected before selector-based checks are considered.

```mermaid
flowchart TD
    Start["Receive event target and container"] --> ElementCheck{"Target is an Element?"}
    ElementCheck -->|"No"| Reject["Return false"]
    ElementCheck -->|"Yes"| ContainerCheck{"Container contains target?"}
    ContainerCheck -->|"No"| Reject
    ContainerCheck -->|"Yes"| ExclusionCheck{"Target is inside data-no-row-click?"}
    ExclusionCheck -->|"Yes"| Reject
    ExclusionCheck -->|"No"| ControlsCheck{"controls is enabled?"}
    ControlsCheck -->|"No"| Accept["Return true"]
    ControlsCheck -->|"Yes"| ControlCheck{"Target is inside another control or link?"}
    ControlCheck -->|"Yes"| Reject
    ControlCheck -->|"No"| Accept
```

## Containment and Portal Safety

The first guard requires both of the following:

- `target` must be an `Element`, rather than `null`, a text-like event target, or another non-element value.
- `container.contains(target)` must be true.

This is a physical DOM containment test. React bubbling alone is not sufficient because a tooltip, dropdown, or other portalled descendant can participate in React's event tree while living elsewhere in the DOM. Such a target returns `false`, preventing the container from claiming an interaction it does not physically own.

```mermaid
flowchart LR
    Event["Bubbled click event"] --> Target["event.target"]
    Target --> Physical["DOM containment check"]
    Physical -->|"Inside container"| Continue["Apply exclusions"]
    Physical -->|"Outside container or portalled"| Ignore["Container ignores click"]
```

## Explicit Exclusion with `data-no-row-click`

After physical containment succeeds, the implementation checks the nearest matching ancestor with:

```typescript
const NO_ROW_CLICK_SELECTOR = '[data-no-row-click]';
```

If `target.closest('[data-no-row-click]')` returns an element, the result is `false`. This gives component authors a declarative escape hatch for descendants that should never activate the row or card, including custom widgets and interactive regions that are not covered by the standard control selector.

The marker may be placed on the clicked element or on any ancestor between the target and the container. Because `closest` searches upward, the exclusion applies to the entire marked subtree.

## Optional Control Filtering

The default behavior treats any physically contained, non-excluded target as owned by the container. Callers can opt into stricter behavior with `{ controls: true }`.

With control filtering enabled, the module searches for the nearest ancestor matching:

```typescript
const CONTROL_SELECTOR = 'a, button, input, select, textarea, label, [role="button"], [role="link"]';
```

A matching element causes `false` when it is a descendant of the container and is not the container itself. This protects nested links, buttons, form fields, labels, and elements exposing button or link semantics from also triggering the container action.

The `control !== container` check matters for callers that make the container itself a control. The container remains eligible to own its own click; only another control inside it is excluded.

## Component Interaction

```mermaid
sequenceDiagram
    participant User as "User"
    participant Browser as "Browser DOM"
    participant Handler as "Container click handler"
    participant Predicate as "isOwnClick"
    participant Action as "Container action"
    User->>Browser: "Click descendant"
    Browser->>Handler: "Bubble click event"
    Handler->>Predicate: "Pass target, container, and options"
    Predicate-->>Handler: "Return true or false"
    alt "Predicate returns true"
        Handler->>Action: "Run row or card action"
    else "Predicate returns false"
        Handler-->>Browser: "Leave descendant interaction to its owner"
    end
```

## Behavioral Examples

| Situation | `controls` | Result | Reason |
| --- | ---: | ---: | --- |
| A plain text node's containing element inside the row is clicked | `false` | `true` | The target element is physically inside the container and has no exclusion marker. |
| A tooltip rendered through a portal bubbles through the React tree | either | `false` | The target is not physically contained by the container. |
| A descendant marked `data-no-row-click` is clicked | either | `false` | The explicit exclusion takes precedence. |
| A nested button is clicked | `false` | `true` | Control filtering is disabled, so containment and explicit exclusions are the only checks. |
| A nested button is clicked | `true` | `false` | The button is another control inside the container. |
| The container itself is a button and is clicked | `true` | `true` | The matching control is the container, not another descendant control. |
| A nested element with `role="link"` is clicked | `true` | `false` | ARIA link controls are included in the control selector. |
| `target` or `container` is `null` | either | `false` | The required DOM relationship cannot be established. |

## Typical Integration Pattern

A container handler should use the predicate as a guard before performing its own action. The predicate does not replace the nested control's handler; it prevents the container handler from acting when the nested control owns the interaction.

```typescript
function onRowClick(event: MouseEvent) {
  if (!isOwnClick(event.target, event.currentTarget as Element, { controls: true })) {
    return;
  }

  selectRow();
}
```

When the container is not intended to exclude nested controls, omit the option or pass `controls: false`:

```typescript
function onCardClick(event: MouseEvent) {
  if (!isOwnClick(event.target, event.currentTarget as Element)) {
    return;
  }

  openCard();
}
```

Use `data-no-row-click` for custom descendants whose semantics are not represented by the built-in selector:

```typescript
const markup = '...';
```

The final example is intentionally schematic: the marker belongs on the actual descendant element in the component's markup, while the predicate remains independent of the component framework.

## Invariants and Edge Cases

- **No side effects:** The function only reads the target and container relationship and returns a boolean.
- **Physical containment wins:** React ownership or event bubbling does not make a portalled target an owned click.
- **Explicit exclusion wins:** `data-no-row-click` is honored regardless of whether control filtering is enabled.
- **Control filtering is opt-in:** Existing callers that need nested controls to activate the container can use the default behavior.
- **The container is allowed:** A control selector match on the container itself does not invalidate the click.
- **Nearest matching ancestor is sufficient:** `closest` makes nested marked regions and nested controls predictable without walking the DOM manually.
- **Element-based API:** The function relies on the browser `Element` type and is intended for event handling in a DOM environment.

## Testing Guidance

Tests should exercise both the positive path and every rejection branch:

1. Pass an element inside the container and verify `true`.
2. Pass an element outside the container and verify `false`.
3. Pass `null` or a non-element target and verify `false`.
4. Place `data-no-row-click` on the target and on an ancestor, then verify `false`.
5. With `controls: true`, verify rejection for links, buttons, form controls, labels, and ARIA button or link roles.
6. Verify that the container itself remains valid when it matches the control selector.
7. Model a portalled element outside the container and verify that the physical containment guard rejects it.

## Dependencies and Ownership

| Dependency or artifact | Role |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core` | Publishes `isOwnClick` as part of the shared frontend utility library. |
| OpenFrame OSS Frontend web application | Runtime consumer of the library artifact. |
| Browser DOM `Element` API | Supplies `contains` and `closest`, which implement the containment and ancestor checks. |

There are no documented child modules for Utils Own Click, and the provided module tree identifies one core component only: `isOwnClick`.

## Summary

Utils Own Click centralizes the rules for container-owned click detection. By combining physical DOM containment, the `data-no-row-click` escape hatch, and optional nested-control filtering, `isOwnClick` lets row and card handlers remain small while avoiding accidental activation from portalled content or interactive descendants.
