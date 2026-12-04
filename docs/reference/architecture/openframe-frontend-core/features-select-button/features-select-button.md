# Features Select Button

The Features Select Button module provides a reusable, field-style option control for choosing one item from a set of alternatives. It is implemented by the shared OpenFrame frontend core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` package.

The component combines a title, optional description, icon or image, optional tag, disabled state, and selected-state affordances in a single button. It is presentation-focused: the parent owns the selected value and supplies an `onClick` callback to update that value.

## Module Scope

The module contains two public TypeScript symbols from one library source file:

| Symbol | Role |
| --- | --- |
| `SelectButton` | Forward-ref React component that renders a selectable option. |
| `SelectButtonProps` | Public prop contract for content, state, presentation, and interaction. |

There are no child modules in the supplied module tree. The implementation is located in the shared library source at [select-button.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/select-button.tsx).

## Purpose And Responsibilities

The Features Select Button module is responsible for:

- Rendering a consistent option-shaped control using the shared `Button` primitive.
- Exposing selection through the `aria-selected` state and a visual accent treatment supplied by the field button variant.
- Rendering optional leading content as either an icon or a fixed-size image.
- Presenting a title and, when available at the content breakpoint, a secondary description.
- Rendering an optional `Tag` and a selected-state check-circle icon.
- Forwarding the underlying button reference so parents can manage focus or integrate with a composite selector.
- Passing disabled and click behavior to the underlying button.

It does not own selection state, persist choices, fetch option data, or perform navigation. Those behaviors belong to the parent feature that supplies the props.

## Architecture Overview

The component is a thin composition layer over shared frontend-core primitives. Its own logic is limited to choosing which optional regions to render and applying selected-state styling.

```mermaid
flowchart LR
    Parent["Parent selector"] -->|"props and onClick"| SelectButton["SelectButton"]
    SelectButton --> Button["Button primitive"]
    SelectButton --> Image["Image shim"]
    SelectButton --> Tag["Tag primitive"]
    SelectButton --> Check["Check-circle icon"]
    SelectButton --> Classes["cn utility"]
    Button --> DOM["HTML button"]
```

The source module belongs to `openframe-oss-lib`, while the frontend application uses the resulting package artifact. Consequently, changes to this component are library changes even when the rendered control appears in an application-owned feature.

## Component Contract

### SelectButton Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Primary label. It is rendered with truncation and used as the title tooltip value. |
| `description` | `string` | `undefined` | Secondary label. It is hidden below the content breakpoint and shown on larger content layouts. |
| `selected` | `boolean` | `false` | Marks the option as selected, sets `aria-selected`, changes accent styling, and displays the check icon. |
| `disabled` | `boolean` | `false` | Disables the underlying button and prevents normal button interaction. |
| `icon` | `React.ReactNode` | `undefined` | Optional leading icon. Its color changes between secondary text and the accent color according to selection. |
| `image` | `{ src: string; alt: string }` | `undefined` | Optional leading image. The image is cropped into a fixed square logo slot. |
| `tag` | `string` | `undefined` | Optional trailing tag label. |
| `tagVariant` | `TagProps['variant']` | `'outline'` | Visual variant passed to the `Tag` primitive when `tag` is present. |
| `onClick` | `() => void` | `undefined` | Callback passed to the underlying button. |
| `className` | `string` | `undefined` | Additional classes passed to the underlying button. |

The `icon` and `image` props are independent. If both are supplied, both leading regions render in source order: the icon first, followed by the image. If neither is supplied, the text content begins at the leading edge of the button content area.

### Ref Contract

`SelectButton` is created with `React.forwardRef<HTMLButtonElement, SelectButtonProps>`. A consumer can therefore pass a ref to the actual underlying button element rather than to an intermediate wrapper.

This is useful for:

- Moving focus to an option after opening a selector.
- Measuring or scrolling to an option.
- Integrating the control into a parent-managed keyboard navigation model.

## Rendering Structure

The rendered control follows this order:

1. A shared `Button` with `variant="field"`, `type="button"`, and `role="option"`.
2. An optional icon slot.
3. An optional image slot.
4. A text region containing the required title and optional description.
5. An optional tag.
6. A selected-state check-circle icon.

```mermaid
flowchart TD
    Root["Button field"] --> IconCheck{"Icon supplied?"}
    IconCheck -->|"Yes"| Icon["Icon slot"]
    IconCheck -->|"No"| ImageCheck{"Image supplied?"}
    Icon --> ImageCheck
    ImageCheck -->|"Yes"| Image["Image slot"]
    ImageCheck -->|"No"| Text["Title and description"]
    Image --> Text
    Text --> TagCheck{"Tag supplied?"}
    TagCheck -->|"Yes"| Tag["Tag slot"]
    TagCheck -->|"No"| SelectedCheck{"Selected?"}
    Tag --> SelectedCheck
    SelectedCheck -->|"Yes"| Check["Check-circle icon"]
    SelectedCheck -->|"No"| Rendered["Rendered option"]
    Check --> Rendered
```

## Selection Behavior

Selection is controlled by the parent. The component does not call `setState` and does not toggle `selected` internally.

A typical interaction is:

1. The parent renders one or more options with the current `selected` value.
2. The user activates an enabled option.
3. The underlying button invokes `onClick`.
4. The parent updates its selection model.
5. The parent re-renders the option with `selected={true}` and other options with `selected={false}`.
6. The component reflects the new state through `aria-selected`, accent colors, and the check-circle icon.

```mermaid
sequenceDiagram
    participant User
    participant SelectButton
    participant Parent
    User->>SelectButton: Activate option
    SelectButton->>Parent: onClick()
    Parent->>Parent: Update selected value
    Parent-->>SelectButton: Render selected state
    SelectButton-->>User: Accent styling and check icon
```

Because selection is controlled, a parent that omits `onClick` or does not update `selected` will display a static option. This can be intentional for read-only presentation, but it will not create selection behavior by itself.

## Visual States

### Unselected State

- The selected flag is `false` or omitted.
- The icon, when present, uses the secondary text color.
- The description, when visible, uses the secondary text color.
- The check-circle icon is not rendered.
- The field button retains its unselected presentation.

### Selected State

- The button receives `aria-selected="true"`.
- The field button variant supplies the selected field treatment described in the source comment: an accent border on an accent light fill.
- The icon and description use the accent color.
- The check-circle icon is rendered at the trailing edge.

### Disabled State

- The `disabled` prop is passed to the underlying button.
- Normal button activation is suppressed by the browser and shared button primitive.
- Selection remains parent-controlled; disabling the control does not mutate the selected value.

## Responsive Behavior

The component uses the `content-md` breakpoint for two responsive adjustments:

- Icon size changes from `size-4` to `size-6`.
- The description changes from hidden to a flex item and becomes visible.
- The selected check icon changes from `size-4` to `size-6`.

The title remains truncated at all sizes. The description is also truncated when it is visible, and both title and description expose their full values through the native `title` attribute.

## Image Handling

When `image` is supplied, the component renders the shared image shim with:

- The supplied `src` and `alt` values.
- A fixed square `size-10` container.
- Rounded clipping and `object-cover` sizing.
- `IMAGE_FIXED_PX.logoLg` for the image width and height.
- `unoptimized`, leaving optimization decisions to the shared image integration and its consuming environment.

Consumers should provide meaningful alternative text. If an image is purely decorative, the consumer should decide whether an empty `alt` value is appropriate for its context.

## Accessibility Model

The underlying control is a native button with `type="button"` and `role="option"`. The selected state is exposed through `aria-selected`, allowing a parent option-list pattern to communicate which option is active.

Integration guidance:

- Place the control in a parent selection pattern that provides the appropriate group semantics, such as an option-list container.
- Keep `title` specific enough to identify the option without relying only on the icon or image.
- Supply `image.alt` that communicates the image purpose when the image conveys information.
- Use `disabled` for options that cannot currently be chosen rather than silently ignoring clicks.
- If the parent implements custom keyboard navigation, use the forwarded button ref and preserve the browser-visible focus treatment from the shared button primitive.

The component does not assign an explicit accessible name separate from its visible title. The visible title is therefore the primary naming content for the control.

## Dependency Roles

| Dependency | Role In This Module |
| --- | --- |
| `Button` from the shared UI primitives | Provides the native button, field variant, disabled behavior, and base interaction styling. |
| `Tag` and `TagProps` | Renders the optional trailing label and constrains its variant type. |
| `CheckCircleIcon` | Provides the selected-state affordance. |
| `Image` from the image shim | Provides the environment-compatible image component. |
| `IMAGE_FIXED_PX` | Supplies the fixed logo image dimensions. |
| `cn` | Combines conditional classes for icon and description state styling. |
| React | Supplies `ReactNode`, `forwardRef`, and the component runtime. |

These dependencies are assembled from the shared `openframe-frontend-core` library. The Features Select Button module does not directly call a backend, NATS subject, GraphQL operation, browser storage API, or navigation API.

## Data And Event Flow

```mermaid
flowchart LR
    Data["Parent option data"] --> Props["SelectButtonProps"]
    Props --> Content["Title, description, icon, image, tag"]
    Props --> State["Selected and disabled state"]
    Props --> Handler["onClick callback"]
    Content --> View["Rendered field option"]
    State --> View
    User["User activation"] --> Handler
    Handler --> Parent["Parent selection update"]
    Parent --> Props
```

The only outbound event from the component is the optional `onClick` callback. Any persistence, validation, server update, or cross-component coordination must be implemented by the parent.

## Usage Pattern

The following example shows the intended controlled usage without assuming a particular application feature or route:

```tsx
import { useState } from 'react';
import { SelectButton } from '@flamingo-stack/openframe-frontend-core';

const options = [
  { id: 'standard', title: 'Standard', description: 'Balanced defaults' },
  { id: 'advanced', title: 'Advanced', description: 'More configuration' },
];

export function ExampleSelector() {
  const [selectedId, setSelectedId] = useState('standard');

  return (
    <div role="listbox" aria-label="Configuration mode">
      {options.map((option) => (
        <SelectButton
          key={option.id}
          title={option.title}
          description={option.description}
          selected={selectedId === option.id}
          onClick={() => setSelectedId(option.id)}
        />
      ))}
    </div>
  );
}
```

The example demonstrates ownership boundaries rather than a required layout. The parent chooses the collection semantics, state container, option identifiers, and update behavior.

## Maintenance Considerations

When modifying this module:

- Preserve `type="button"` so the control does not submit an enclosing form unintentionally.
- Preserve the forwarded ref because consumers may rely on focus management.
- Keep `aria-selected` synchronized with the controlled `selected` prop.
- Ensure new visual states have both an accessible state representation and a visible treatment.
- Keep title and description truncation behavior when adding content regions, so long labels do not destabilize option layouts.
- Prefer shared button, tag, icon, image, and class utilities over local equivalents to maintain design-system consistency.
- Update the public prop contract when adding new presentation or interaction inputs.
- Test combinations of selected, disabled, icon, image, tag, and description states at narrow and `content-md` layouts.

## Testing Scenarios

A focused test suite should cover:

1. Required title rendering.
2. Rendering without optional props.
3. Rendering with an icon only, an image only, and both together.
4. Description visibility behavior at the responsive breakpoint.
5. Selected state, including `aria-selected`, accent classes, and the check icon.
6. Disabled state propagation.
7. `onClick` invocation for an enabled option.
8. Ref forwarding to the underlying button.
9. Tag rendering and custom `tagVariant` propagation.
10. Preservation of the supplied image `src` and `alt` values.

## Operational Boundaries

The Features Select Button module is a reusable UI building block, not a complete selector feature. It should be paired with a parent that defines:

- The set and ordering of options.
- The selected identifier and state transitions.
- Collection-level accessibility semantics.
- Keyboard behavior beyond native button activation.
- Loading, error, authorization, and persistence behavior.
- Any API or analytics side effects.

This separation keeps the component deterministic and makes it suitable for settings forms, filters, setup flows, and other option-selection surfaces without coupling it to a particular domain.
