# Ui Actions Menu Trigger

The Ui Actions Menu Trigger module provides the reusable button that opens an actions menu. It standardizes the visual treatment, accessibility label, icon fallback, and trigger behavior used by menu implementations, including menus that load on demand.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The documented implementation is [`actions-menu-trigger.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/actions-menu-trigger.tsx).

## Purpose and Scope

Ui Actions Menu Trigger contains one public React component and its props type:

- `ActionsMenuTriggerButton` is the concrete trigger button.
- `ActionsMenuTriggerProps` extends the shared `ButtonProps` contract while replacing the button children with trigger-specific properties.

The component is intentionally separate from the actions-menu implementation. This lets a regular actions menu and an on-demand actions menu present the same trigger while the menu content is unavailable or still loading.

## Architecture Overview

The trigger is a thin adapter around the shared `Button` component. It accepts normal button properties, applies actions-menu defaults, and supplies either a caller-provided glyph or the generated ellipsis icon.

```mermaid
flowchart LR
    Host["Host component"] --> Trigger["ActionsMenuTriggerButton"]
    Trigger --> Button["Shared Button"]
    Trigger --> Icon["Ellipsis01Icon fallback"]
    Trigger --> Menu["Actions menu trigger slot"]
    Menu --> Regular["Regular menu"]
    Menu --> OnDemand["On-demand menu"]
```

### Component Responsibilities

| Component or type | Responsibility |
| --- | --- |
| `ActionsMenuTriggerButton` | Renders the accessible icon button and forwards its ref. |
| `ActionsMenuTriggerProps` | Describes the trigger glyph, accessible label, custom trigger class, and inherited button options. |
| `Button` | Provides the shared button primitive and receives the final presentation props. |
| `Ellipsis01Icon` | Provides the default more-actions glyph when no custom trigger is supplied. |

## Public API

### `ActionsMenuTriggerButton`

`ActionsMenuTriggerButton` is a `React.forwardRef` component with an `HTMLButtonElement` ref. It accepts `ActionsMenuTriggerProps` and renders a shared `Button` configured as an outline icon button.

The component sets the following defaults:

- `variant`: `outline`
- `size`: `icon`
- `aria-label`: `More actions`, unless `triggerAriaLabel` is supplied
- `leftIcon`: the custom `trigger`, or `Ellipsis01Icon` when no custom glyph is supplied
- `className`: the supplied `triggerClassName`, or the module's standard trigger classes

Because the component forwards the ref and spreads the remaining props onto `Button`, callers can integrate it with menu trigger APIs that use an `asChild` pattern.

### `ActionsMenuTriggerProps`

`ActionsMenuTriggerProps` is defined as an omission-based extension of `ButtonProps`:

```typescript
export interface ActionsMenuTriggerProps extends Omit<ButtonProps, 'children'> {
  trigger?: React.ReactNode;
  triggerAriaLabel?: string;
  triggerClassName?: string;
}
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `React.ReactNode` | Ellipsis icon | Replaces the default glyph rendered inside the button's leading-icon slot. |
| `triggerAriaLabel` | `string` | `More actions` | Accessible name announced for the trigger button. |
| `triggerClassName` | `string` | Standard trigger classes | Replaces the default visual class string. |
| Inherited button properties | `ButtonProps` except `children` | Shared button defaults | Supports the normal button behavior and event properties. |
| `ref` | `React.Ref<HTMLButtonElement>` | None | Forwarded to the underlying button element. |

The `children` property is omitted deliberately. The trigger's visible content is controlled by `trigger` and is passed to the shared button through `leftIcon`.

## Rendering and Data Flow

The component does not maintain local state and does not perform data fetching. Rendering is deterministic from the incoming props.

```mermaid
flowchart TD
    Start["Receive trigger props"] --> Split["Separate trigger-specific props"]
    Split --> Label["Resolve accessible label"]
    Split --> Glyph["Resolve custom or default glyph"]
    Split --> Classes["Resolve custom or default classes"]
    Label --> Compose["Compose shared Button props"]
    Glyph --> Compose
    Classes --> Compose
    Compose --> Render["Render outline icon button"]
    Render --> Ref["Forward HTML button ref"]
```

### Prop Resolution Order

1. The component destructures `trigger`, `triggerAriaLabel`, and `triggerClassName`.
2. `triggerAriaLabel` falls back to `More actions` when it is absent.
3. `triggerClassName` replaces the standard class string when it is truthy; otherwise the standard classes are used.
4. `trigger` is passed as the leading icon when supplied; otherwise an `Ellipsis01Icon` with size `24` and the primary text color class is used.
5. All remaining properties are spread onto `Button`.
6. The forwarded ref is attached to `Button`.

## Component Interaction

The trigger does not open a menu by itself. The host menu system owns open and close state and supplies the trigger with the interaction contract. The trigger's role is to provide the clickable button surface and preserve the ref needed by the menu trigger.

```mermaid
sequenceDiagram
    participant Host as Host menu
    participant Trigger as ActionsMenuTriggerButton
    participant Button as Shared Button
    participant Menu as Actions menu
    Host->>Trigger: Render with menu trigger props
    Trigger->>Button: Apply icon, label, variant, and size
    Button-->>Host: Render button and forwarded ref
    Host->>Button: Receive user click
    Button-->>Menu: Invoke menu trigger interaction
    Menu-->>Host: Open or update menu content
```

## Interaction and Accessibility

The default accessible name is `More actions`, which gives the icon-only control a meaningful name for assistive technology. Consumers should provide `triggerAriaLabel` when the available actions are more specific than the default wording.

The component uses the shared button primitive rather than a raw HTML button. This keeps focus, keyboard interaction, disabled behavior, and other button-level conventions in the shared UI layer. The module only overrides the presentation choices needed for an actions-menu trigger.

The default class string includes:

- Flex alignment and centered content placement.
- The design-system border and card background tokens.
- A hover background token.
- Removal of the visible focus ring through `focus-visible:ring-0`.

The focus-ring override is a deliberate styling choice for this compact trigger. If a host needs a different focus treatment, it should provide an appropriate `triggerClassName` while preserving an accessible focus indication in the surrounding design.

## Styling and Customization

The component supports two levels of customization:

1. General button behavior can be customized through inherited `ButtonProps`. These properties are spread onto the shared `Button`.
2. Trigger-specific appearance and semantics can be customized with `trigger`, `triggerAriaLabel`, and `triggerClassName`.

`triggerClassName` replaces rather than merges with the module's default class string. A caller that supplies it is responsible for including any required layout, border, hover, focus, and color classes.

Similarly, `trigger` replaces the default ellipsis icon entirely. It can be any React node, allowing a host to use a different icon or a compound glyph while retaining the same button and menu integration behavior.

## Usage Pattern

A host can use the component as the trigger surface for a menu while leaving menu state and menu items to the surrounding implementation:

```tsx
<ActionsMenuTriggerButton
  triggerAriaLabel="Device actions"
  onClick={handleOpen}
/>
```

A custom glyph can be supplied when the action context needs a different visual affordance:

```tsx
<ActionsMenuTriggerButton
  trigger={<CustomActionsIcon />}
  triggerAriaLabel="Customer actions"
/>
```

These examples show the public contract only. The menu implementation remains responsible for positioning, item rendering, open state, dismissal, and action execution.

## Process Flow

The lifecycle below describes the expected integration boundary rather than internal state management, because the trigger itself is stateless.

```mermaid
flowchart TD
    Configure["Host configures trigger"] --> Mount["Trigger mounts"]
    Mount --> Accessible["Accessible label is resolved"]
    Accessible --> Visual["Glyph and classes are resolved"]
    Visual --> ButtonMount["Shared button mounts"]
    ButtonMount --> Idle["Button waits for interaction"]
    Idle --> Click["User activates trigger"]
    Click --> MenuOpen["Menu trigger opens actions menu"]
    MenuOpen --> Select["User selects an action"]
    Select --> HostAction["Host handles selected action"]
```

## Error and Edge-Case Considerations

- If `trigger` is omitted, the component always supplies the ellipsis fallback, so the icon-only button is not visually empty.
- If `triggerAriaLabel` is omitted, the component remains accessible through the `More actions` label.
- If `triggerClassName` is an empty or otherwise falsy string, the standard class string is used.
- The component does not validate whether a custom trigger is visually suitable or accessible. The supplied label remains the responsibility of the consumer.
- The component does not own menu state. A click handler or menu trigger wrapper must be supplied by the host integration.
- Since `children` is not part of the props type, callers should use `trigger` rather than attempting to place content between the component's opening and closing tags.

## Testing Considerations

Tests for integrations using Ui Actions Menu Trigger should verify:

- The default accessible name is `More actions`.
- A supplied `triggerAriaLabel` replaces the default accessible name.
- The default ellipsis glyph is rendered when `trigger` is absent.
- A custom `trigger` is passed through when provided.
- A custom `triggerClassName` replaces the standard class string.
- The ref reaches the underlying button element.
- Remaining button properties, including disabled state and event handlers, reach the shared `Button`.
- The trigger works with both regular and on-demand menu wrappers without changing its visual contract.

## Dependencies and System Context

Ui Actions Menu Trigger is a presentation and integration component in the shared frontend library. Its direct implementation dependencies are:

- The shared `Button` component and `ButtonProps` type from the same UI library.
- The generated `Ellipsis01Icon` used as the default glyph.
- React's `forwardRef`, `ReactNode`, and component types.

At runtime, applications consume this implementation through the `@flamingo-stack/openframe-frontend-core` package. The repository ecosystem records that OpenFrame OSS Frontend consumes that package from the OpenFrame OSS Library at the pinned package URL ending in `@0.0.977`.

## Design Rationale

The module exists as a dedicated trigger instead of being embedded in every actions menu for three reasons:

1. **Consistency:** Regular and on-demand menus can use the same icon button, spacing, colors, and accessibility defaults.
2. **Integration:** Ref forwarding and the omission of `children` make the component suitable for menu trigger composition.
3. **Controlled customization:** Hosts can change the glyph, label, or class string without reimplementing the shared button configuration.
