# Own Click

The Own Click module provides a small, shared predicate for deciding whether a click should be handled by a clickable container, such as a table row or selectable card. It distinguishes a genuine container click from clicks that originate in portalled content, explicitly excluded descendants, or nested controls that have their own behavior.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed by this repository's web application. The source of truth is [`own-click.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/own-click.ts).

## Purpose and Responsibilities

Own Click centralizes the click-bubbling rule used by interactive containers. Its single exported function, `isOwnClick`, answers whether an event target belongs to the container's primary click interaction.

The function returns `true` only when all of the following are true:

- The event target is a DOM `Element`.
- The container exists and physically contains the target.
- The target is not inside an element marked with `data-no-row-click`.
- When control filtering is enabled, the target is not inside a nested link, button, form control, or ARIA control that should handle the click itself.

It returns `false` for targets that are outside the container, including content rendered through a portal. This physical-containment check is important because React event bubbling can follow the React tree even when the DOM target is not inside the clickable container.

## Architecture Overview

Own Click is a dependency-level utility rather than a UI component. It sits between browser event handling and container-specific click actions.

```mermaid
flowchart LR
    Browser["Browser click event"] --> Target["Event target"]
    Target --> OwnClick["Own Click: isOwnClick"]
    Container["Clickable container"] --> OwnClick
    OwnClick --> Decision{{"Container owns click?"}}
    Decision -->|"Yes"| ContainerAction["Run row or card action"]
    Decision -->|"No"| NestedAction["Allow nested or external action"]
```

### Dependency Context

The OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. Own Click is part of that library's utility layer, so application components use its behavior without duplicating DOM traversal and exclusion rules.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame Frontend Core library"]
    CorePackage --> OwnClick["Own Click utility"]
    OwnClick --> DomApi["Element.contains and Element.closest"]
    OwnClick --> EventTargetApi["EventTarget and Element browser APIs"]
```

## Public API

### `isOwnClick`

```typescript
isOwnClick(
  target: EventTarget | null,
  container: Element | null,
  options?: { controls?: boolean },
): boolean
```

#### Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `target` | `EventTarget \| null` | The target obtained from the click event. |
| `container` | `Element \| null` | The DOM element whose primary click behavior is being evaluated. |
| `options.controls` | `boolean` | When `true`, excludes clicks inside nested controls and links. Defaults to `false`. |

#### Return Value

The function returns a boolean:

- `true`: the container may handle the click as its own.
- `false`: the click belongs to another interaction or is not physically inside the container.

The default options object is equivalent to `{ controls: false }`.

## Decision Algorithm

The implementation applies its checks in a deliberate order:

1. **Validate the DOM target and container relationship.** If `target` is not an `Element`, if `container` is `null`, or if the container does not contain the target, return `false`.
2. **Honor explicit opt-out markers.** If the target or one of its ancestors matches `[data-no-row-click]`, return `false`.
3. **Optionally exclude nested controls.** When `controls` is enabled, find the nearest matching control or link. If it is a descendant of the container and is not the container itself, return `false`.
4. **Accept the container click.** If no exclusion applies, return `true`.

```mermaid
flowchart TD
    Start["Receive target, container, and options"] --> Physical{{"Target is an Element inside container?"}}
    Physical -->|"No"| RejectOutside["Return false"]
    Physical -->|"Yes"| Marker{{"Inside data-no-row-click?"}}
    Marker -->|"Yes"| RejectMarker["Return false"]
    Marker -->|"No"| ControlsEnabled{{"controls is enabled?"}}
    ControlsEnabled -->|"No"| Accept["Return true"]
    ControlsEnabled -->|"Yes"| NestedControl{{"Inside a nested control or link?"}}
    NestedControl -->|"Yes"| RejectControl["Return false"]
    NestedControl -->|"No"| Accept
```

## Click Classification Rules

### Physical Containment

The first check uses `container.contains(target)`. This is a DOM relationship check, not a React ownership check. It prevents a parent row or card from handling clicks that only bubble through React's component tree from a portal, dropdown, or tooltip mounted elsewhere in the document.

Because `EventTarget` can be `null` or a non-element object, the implementation first checks `target instanceof Element`. This avoids calling DOM methods on unsupported event targets.

### Explicit Exclusion with `data-no-row-click`

Any descendant of an element carrying `data-no-row-click` is excluded. The check uses `closest`, so the marker can be placed on a wrapper around a larger interactive region rather than repeated on every child.

This mechanism is useful for content that is physically inside a row or card but must not activate the container, such as an action rail, an embedded preview, or a custom interaction surface.

### Nested Controls and Links

When `controls` is `true`, the function excludes targets inside these selectors:

- `a`
- `button`
- `input`
- `select`
- `textarea`
- `label`
- `[role="button"]`
- `[role="link"]`

The nearest matching element is located with `closest`. The function then verifies that the control is inside the container and is not the container itself. This allows a container to remain clickable while ensuring that nested controls retain their own click, focus, submission, or navigation behavior.

When `controls` is `false`, nested controls are not treated specially. A caller should therefore enable the option whenever a clickable container includes independent controls.

## Interaction Examples

The following examples describe the resulting behavior without depending on a particular framework component:

| Situation | `controls` | Result | Reason |
| --- | ---: | --- | --- |
| Text directly inside a row | `false` | `true` | The target is physically inside the row and has no exclusion marker. |
| Click on a tooltip rendered outside the row | Either | `false` | The target is not contained by the row in the DOM. |
| Click inside a child marked `data-no-row-click` | Either | `false` | The explicit opt-out marker wins. |
| Click on a nested button | `true` | `false` | The button is an independent control inside the row. |
| Click on a nested button | `false` | `true` | Control filtering was not requested. |
| Click on a non-control icon inside a row | `true` | `true` | The icon is not itself a matching control and is not excluded. |
| Click where `target` is `null` | Either | `false` | There is no valid DOM element to classify. |

## Component Interaction Flow

A typical consumer evaluates Own Click inside its event handler before invoking the container action.

```mermaid
sequenceDiagram
    participant User as User
    participant Container as Clickable container
    participant Utility as Own Click
    participant Child as Nested control
    User->>Container: Click descendant
    Container->>Utility: isOwnClick(target, container, options)
    Utility->>Utility: Check physical containment
    Utility->>Utility: Check exclusion marker
    Utility->>Utility: Optionally inspect nested controls
    alt Container owns click
        Utility-->>Container: true
        Container->>Container: Run primary action
    else Another interaction owns click
        Utility-->>Container: false
        Container->>Child: Preserve child or external behavior
    end
```

## Integration Guidance

Use Own Click at the boundary where a container converts a bubbling click into a row, card, or selection action. Keep the utility call close to that decision so the behavior is visible and consistent.

A representative integration pattern is:

```typescript
function handleContainerClick(event: MouseEvent) {
  if (!isOwnClick(event.target, event.currentTarget, { controls: true })) {
    return;
  }

  openSelectedRecord();
}
```

The example assumes the event's current target is an `Element`. In a component framework, pass the actual container element rather than a logical component object.

### Choosing the `controls` Option

Set `controls: true` when the container includes any child that should perform an independent action, including navigation links, buttons, form fields, or elements using button or link ARIA roles. Leave it disabled only when the container intentionally treats clicks on those descendants as part of the container interaction.

### Using Explicit Opt-Out Markers

Use `data-no-row-click` for descendants that are not standard controls but must still suppress the container action. The marker is an implementation contract between the markup and the click handler; document it when adding a new interactive region so future changes do not accidentally remove the protection.

## Edge Cases and Invariants

- **Null container:** Always produces `false`; there is no container to own the click.
- **Null or non-element target:** Produces `false`; the utility does not coerce arbitrary event targets into DOM elements.
- **Container as a matched control:** A container itself is not rejected by the control check because the implementation requires `control !== container`.
- **Nested control outside the container:** It cannot pass the initial containment check, so the result is `false` regardless of the `controls` option.
- **Nested descendants of a marked region:** `closest('[data-no-row-click]')` rejects them even when the clicked node itself does not carry the attribute.
- **Portalled descendants:** React-level bubbling does not override the physical DOM containment requirement.
- **Shadow DOM or custom event targets:** The function relies on the target being an `Element` and on standard `closest` and `contains` behavior. Callers should validate behavior if they introduce a nonstandard event boundary.

## Testing Strategy

Tests for consumers of Own Click should cover both the predicate and the action boundary:

1. A direct descendant returns `true`.
2. A target outside the container returns `false`.
3. A `null` target and a `null` container return `false`.
4. A descendant of `data-no-row-click` returns `false`.
5. A nested button or link returns `false` when `controls` is enabled.
6. The same nested control remains eligible when `controls` is disabled, if that is the intended caller behavior.
7. A container that matches a control selector is not rejected merely because `controls` is enabled.
8. A portalled element that participates in framework-level bubbling does not trigger the container action.

Consumer tests should assert that the primary row or card callback is not invoked when Own Click returns `false`, rather than testing only the boolean result. This verifies that the utility is wired to the interaction boundary correctly.

## Ownership and Maintenance

Own Click is maintained in the OpenFrame OSS Library, not in the application repository. Changes to its semantics affect every consumer of the shared frontend-core artifact. In particular, changes to the control selector or `data-no-row-click` contract should be reviewed for accessibility, keyboard interaction, and nested navigation behavior.

The OpenFrame OSS Frontend consumes the OpenFrame Frontend Core package through its pinned package reference. When updating the utility, keep the library source and the consuming application behavior aligned, and verify both direct unit tests and representative container interactions.
