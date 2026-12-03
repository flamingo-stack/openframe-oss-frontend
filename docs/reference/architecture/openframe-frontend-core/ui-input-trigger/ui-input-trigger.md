# Ui Input Trigger

The Ui Input Trigger module provides an input-shaped button for opening popups and other interactive controls that are not native select elements. It belongs to the shared `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application through the shared frontend-core artifact.

The module contains one public type, `InputTriggerProps`, and one implementation, `InputTrigger`. The implementation combines the shared field-style button, loading-state value skeleton, and common class-name utility into a reusable trigger surface.

## Module Scope

Ui Input Trigger is a presentation and interaction boundary. It does not own popup state, option filtering, selection state, form validation, or data fetching. A parent component supplies the displayed value and event handlers, while the surrounding popup component supplies the behavior that opens after the trigger is activated.

The source implementation is maintained in the [OpenFrame frontend-core input trigger source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/input-trigger.tsx).

## Architecture Overview

Ui Input Trigger sits between an application-level popup and the shared frontend-core UI primitives. Its public contract is intentionally small: button attributes provide native interaction behavior, while the module-specific props describe the field value, placeholder, icons, and invalid state.

```mermaid
flowchart LR
    App["Application Form or Toolbar"] --> Popup["Popover, Menu, or Calendar"]
    Popup --> Trigger["InputTrigger"]
    Trigger --> Button["Shared Field-Style Button"]
    Trigger --> Loading["Loading Scope"]
    Loading --> Skeleton["Field Value Skeleton"]
    Trigger --> Utility["Class Name Utility"]
```

### Component Responsibilities

| Component or Concern | Responsibility |
| --- | --- |
| `InputTrigger` | Renders the input-shaped trigger, value or placeholder, icons, loading state, and invalid marker. |
| Parent popup | Owns open state, selected value, option content, and selection callbacks. |
| Shared `Button` | Supplies the `field` visual variant and button behavior. |
| `useLoadingScope` | Indicates whether the surrounding page or region is loading. |
| `FieldValueSkeleton` | Replaces the value text with a loading bar while preserving the trigger shell. |
| `cn` | Merges conditional utility classes for the displayed value. |
| `FieldWrapper` | Optional composition layer for labels and error messages, as recommended by the implementation documentation. |

## Public API

### `InputTriggerProps`

`InputTriggerProps` extends the native `ButtonHTMLAttributes<HTMLButtonElement>` type, excluding `children`. Consumers can therefore pass normal button attributes such as `aria-label`, `aria-expanded`, `aria-controls`, `onClick`, `name`, `id`, and `data-*` attributes.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `selectedLabel` | `ReactNode` | `undefined` | The currently selected display value. It may contain text or a rendered node. |
| `placeholder` | `string` | `undefined` | Text shown when `selectedLabel` is absent, `null`, or an empty string. |
| `startIcon` | `ReactNode` | `undefined` | Optional leading icon rendered before the value area. |
| `endIcon` | `ReactNode` | `undefined` | Optional trailing icon rendered after the value area. |
| `invalid` | `boolean` | `undefined` | Adds the `data-invalid` marker when true so field styling can represent an invalid value. |
| `disabled` | `boolean` | `undefined` | Disables the underlying button and changes the value text to the disabled color. |
| `className` | `string` | `undefined` | Additional classes passed to the shared button. |
| Native button attributes | `ButtonHTMLAttributes<HTMLButtonElement>` | Browser or component defaults | Standard button properties and event handlers, except `children`. |

The component sets `type="button"` internally. This prevents an input trigger from unintentionally submitting a surrounding form unless a consumer deliberately replaces the behavior through the component contract, which should generally be avoided.

## Rendering Behavior

### Value And Placeholder Resolution

The component computes a placeholder state when `selectedLabel` is `undefined`, `null`, or an empty string. In that state it renders `placeholder`, applies the secondary text color, and exposes the placeholder as the title. Otherwise, it renders `selectedLabel`; string labels are also exposed as the title to make truncated values discoverable.

```mermaid
flowchart TD
    Start["Render InputTrigger"] --> Check["Is selectedLabel absent or empty?"]
    Check -->|"Yes"| Placeholder["Render placeholder with secondary text"]
    Check -->|"No"| Value["Render selectedLabel with primary text"]
    Placeholder --> Title["Use placeholder as title"]
    Value --> StringCheck["Is selectedLabel a string?"]
    StringCheck -->|"Yes"| ValueTitle["Use selected label as title"]
    StringCheck -->|"No"| NoTitle["Do not synthesize a title"]
```

The value container uses a flexible layout and truncation. This lets the icons retain their size while long labels consume the remaining space and remain aligned to the left.

### Loading Scope

`useLoadingScope` provides the loading signal. While the trigger is inside a loading scope:

- `aria-busy` is set to true.
- The trigger's field shell remains visible.
- Leading and trailing icons remain visible.
- The value or placeholder is replaced by `FieldValueSkeleton`.
- The component does not render the selected label or placeholder as the field value.

This design avoids layout shifts and preserves the affordance that the control will eventually open a popup.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: Loading scope becomes active
    Loading --> Ready: Loading scope ends
    Ready: Value or placeholder is visible
    Ready: aria-busy is absent
    Loading: Field value skeleton is visible
    Loading: aria-busy is true
```

### Invalid And Disabled States

The `invalid` prop is represented as `data-invalid` on the underlying button rather than by changing the component's JavaScript behavior. This allows the shared styling system or an application-level stylesheet to target the state consistently.

The `disabled` prop is forwarded to the shared button. A disabled trigger uses disabled text styling, cannot be activated by normal button interaction, and still preserves the field layout and icon placement.

## Component Interaction

Ui Input Trigger is designed to be the trigger child of a popup primitive. Because it forwards its ref with `forwardRef`, a popup implementation can attach focus management and trigger behavior to the actual button element. The component also supports the `asChild` trigger pattern described by the source implementation when used with compatible Radix trigger components.

```mermaid
sequenceDiagram
    participant User
    participant Trigger as InputTrigger
    participant Popup as Popup Controller
    participant Options as Popup Content

    User->>Trigger: Click or keyboard activation
    Trigger->>Popup: Forward native trigger event
    Popup->>Options: Open popup content
    User->>Options: Choose or edit a value
    Options-->>Popup: Report selection
    Popup-->>Trigger: Re-render selectedLabel
```

### Recommended Composition

Use Ui Input Trigger with:

- A popover containing a custom picker.
- An actions menu that presents field-like choices.
- A calendar or date-range surface.
- A custom searchable or multi-step selection surface.
- A field wrapper that provides a label and validation message.

Do not use it for:

- A simple flat single-value list where `Select` or `Autocomplete` is the appropriate control.
- Page-level calls to action where the standard `Button` component communicates hierarchy more clearly.
- Popup state or option rendering. Those concerns belong to the parent control.

## Usage Pattern

The following pattern shows the intended division of responsibility. The parent owns the selected value and popup state; Ui Input Trigger only presents the current value and opens the surrounding control through the supplied handler.

```tsx
<InputTrigger
  aria-expanded={isOpen}
  aria-haspopup="dialog"
  aria-label="Choose a customer"
  endIcon={<ChevronDownIcon />}
  onClick={() => setIsOpen(true)}
  placeholder="Choose a customer"
  selectedLabel={selectedCustomer?.name}
/>
```

A loading-aware usage pattern can render the same trigger while the surrounding loading scope is active:

```tsx
<InputTrigger
  aria-label="Choose a device"
  disabled={isLoading}
  endIcon={<ChevronDownIcon />}
  placeholder="Choose a device"
  selectedLabel={selectedDevice?.name}
/>
```

The loading scope itself is supplied by the surrounding application composition. Ui Input Trigger observes that scope through `useLoadingScope`; it does not initiate or resolve the underlying request.

## Layout And Styling Model

The rendered structure is conceptually:

```text
Button[field variant]
├── Leading icon slot, when startIcon is provided
├── Value area
│   ├── FieldValueSkeleton, when the loading scope is active
│   └── Truncated value or placeholder, otherwise
└── Trailing icon slot, when endIcon is provided
```

The leading and trailing slots are non-growing flex items. The value area is flexible, left-aligned, and truncated. This keeps the control usable in narrow table columns, drawers, and responsive form layouts.

The component uses shared design tokens for secondary, disabled, and value text. Consumers should prefer the `variant`, state props, and surrounding design-system composition over replacing the field styling with ad hoc markup.

## Accessibility Considerations

Ui Input Trigger renders a real button and should be treated as an interactive control, not as a text input. Consumers should:

1. Provide an accessible name through visible context, `aria-label`, or an associated field label.
2. Set `aria-expanded` when the parent popup has an open state.
3. Set `aria-controls` when the popup exposes a stable controlled element identifier.
4. Use an appropriate `aria-haspopup` value for the popup content.
5. Keep the trigger disabled while activation would be unsafe or unavailable.
6. Pair `invalid` with an accessible validation message through the surrounding field composition.
7. Avoid placing interactive elements inside `selectedLabel`, because nested interactive content inside a button is not valid interaction design.

The component's forwarded ref is important for focus restoration and keyboard interaction managed by popup primitives. Consumers should not replace the actual button with a separate visual element when the trigger needs managed focus.

## State And Data Flow

Ui Input Trigger has no internal selection store. Its rendered value is derived entirely from props and loading context.

```mermaid
flowchart TD
    State["Parent Selection State"] --> Label["selectedLabel"]
    PlaceholderInput["Parent Empty-State Copy"] --> Placeholder["placeholder"]
    Icons["Parent Icon Choices"] --> Slots["startIcon and endIcon"]
    Validation["Parent Validation State"] --> Invalid["invalid"]
    LoadingState["Page or Region Loading State"] --> Scope["useLoadingScope"]
    Label --> Trigger["InputTrigger"]
    Placeholder --> Trigger
    Slots --> Trigger
    Invalid --> Trigger
    Scope --> Trigger
    Trigger --> Surface["Field-Style Button Surface"]
```

This one-way flow makes the component predictable: changing a selected item, validation result, disabled state, or loading scope causes the trigger to re-render without requiring synchronization between an internal value and the parent.

## Integration With The Frontend Core Artifact

The implementation is assembled from shared frontend-core modules:

- `Button` supplies the field-style button surface.
- `FieldValueSkeleton` supplies the loading value representation.
- `useLoadingScope` connects the trigger to page or region loading state.
- `cn` composes conditional value classes.

In this repository, the module is available through the pinned `@flamingo-stack/openframe-frontend-core` dependency from the OpenFrame OSS Library. The dependency version recorded for this application is `0.0.977` from the package preview registry. The module itself is therefore maintained upstream, while the consuming application supplies context, popup behavior, and product-specific data.

## Testing Guidance

Tests for consumers should focus on integration behavior rather than duplicating the shared component's implementation details. Useful cases include:

- The placeholder is shown when no selected value exists.
- A selected string is shown and truncates correctly in a constrained layout.
- A non-string selected node renders without an automatically generated title.
- Leading and trailing icons remain visible in normal and loading states.
- `aria-busy` is present only while the loading scope is active.
- `data-invalid` is present when `invalid` is true.
- Disabled triggers do not activate the popup and use disabled presentation.
- Ref forwarding works with the chosen popup trigger primitive.
- `aria-expanded`, `aria-controls`, and `aria-haspopup` reflect the parent popup state.

The shared source file is the authoritative reference for implementation behavior and should be consulted when updating these expectations: [input-trigger.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/input-trigger.tsx).

## Maintenance Notes

When extending Ui Input Trigger, preserve the following invariants:

- Keep it a button-based trigger rather than turning it into a second select implementation.
- Keep popup state and selected-value ownership in the parent.
- Preserve ref forwarding for managed focus and `asChild` integrations.
- Preserve the loading shell and icon layout to avoid layout shifts.
- Continue excluding `children` from the public props so the displayed value has one clear source of truth.
- Prefer shared design-system primitives and tokens over module-specific visual copies.
