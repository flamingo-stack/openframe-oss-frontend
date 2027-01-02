# Switch Block Ui

The Switch Block Ui module provides a reusable, bordered settings row for an on-or-off option. It combines a switch control, an accessible label, an optional description, and an optional icon into one horizontally aligned block. The component is published by the OpenFrame Frontend Core library and consumed by applications in this repository through that library.

Implementation source: [switch-block.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/switch-block.tsx)

## Module Scope

Switch Block Ui contains two public definitions:

| Definition | Role |
| --- | --- |
| `SwitchBlock` | React client component that renders the complete settings row. |
| `SwitchBlockProps` | TypeScript contract for content, state, events, accessibility, and presentation. |

The module is intentionally presentational. It does not fetch data, persist settings, or decide what a setting means. The parent owns the boolean state and receives state changes through `onCheckedChange`.

## Architecture Overview

Switch Block Ui sits above the shared `Switch` control and the shared `cn` class-name utility. The component itself supplies the row layout, label association, optional descriptive text, and loading or disabled state forwarding.

```mermaid
flowchart LR
    Parent["Parent Settings View"] -->|"checked and callback"| SwitchBlock["SwitchBlock"]
    SwitchBlock -->|"class composition"| Cn["cn utility"]
    SwitchBlock -->|"control props"| Switch["Switch control"]
    SwitchBlock -->|"label association"| Label["Label and description"]
    Switch -->|"checked change"| Parent
```

The `SwitchBlock` implementation comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. This repository consumes that artifact at the pinned package reference recorded for the frontend application.

## Component Contract

### Switch Block Props

`SwitchBlockProps` defines the following inputs:

| Prop | Type | Required | Description |
| --- | --- | ---: | --- |
| `label` | `ReactNode` | Yes | Visible name of the setting. |
| `description` | `ReactNode` | No | Supporting line displayed below the label. |
| `icon` | `ReactNode` | No | Optional visual mark displayed between the switch and text. |
| `checked` | `boolean` | Yes | Current on or off state. |
| `onCheckedChange` | `(checked: boolean) => void` | Yes | Callback invoked by the switch when its state changes. |
| `disabled` | `boolean` | No | Disables the switch and changes the label cursor. Defaults to `false`. |
| `loading` | `boolean` | No | Forwards loading state to the switch. Defaults to `false`. |
| `id` | `string` | No | Explicit control identifier. If omitted, an identifier is generated with React `useId`. |
| `className` | `string` | No | Additional classes applied to the outer row. |

`label`, `description`, and `icon` accept `ReactNode`, so callers can supply plain text or composed React content. The component does not transform or sanitize those values.

## Rendered Structure

The component renders a full-width container with a border, panel background, rounded corners, and horizontal alignment. Its conceptual structure is:

```text
SwitchBlock
├── Switch
├── optional icon
└── text column
    ├── label
    └── optional description
```

The outer container uses a flex row with a gap and a flexible text column. The text column has `min-w-0`, allowing its contents to participate in constrained layouts without forcing the row wider than its parent.

## State and Event Flow

Switch Block Ui is controlled: the displayed state comes from `checked`, while state changes are sent upward through `onCheckedChange`. It does not maintain a second local checked state.

```mermaid
sequenceDiagram
    participant Parent as Parent Settings View
    participant Block as SwitchBlock
    participant Control as Switch Control
    Parent->>Block: Render checked value and callback
    Block->>Control: Forward checked, disabled, and loading
    Control-->>Block: User changes switch
    Block-->>Parent: onCheckedChange(nextChecked)
    Parent->>Block: Re-render with new checked value
```

This flow keeps the parent as the source of truth and allows the parent to connect the component to a form, settings store, mutation, or other application-specific state mechanism.

## Accessibility Behavior

The implementation creates one control identifier for the switch:

1. If `id` is supplied, it is used directly.
2. Otherwise, `useId()` generates a stable React identifier for the rendered component.
3. The same identifier is passed to the `Switch` as `id`.
4. The label receives `htmlFor={switchId}`, associating the visible label with the switch.
5. When `description` exists, the component creates `${switchId}-description` and passes it to the switch through `aria-describedby`.

```mermaid
flowchart TD
    Start["Render SwitchBlock"] --> HasId{{"Explicit id supplied?"}}
    HasId -->|"Yes"| Explicit["Use supplied id"]
    HasId -->|"No"| Generated["Generate id with useId"]
    Explicit --> Associate["Assign id to Switch and htmlFor to label"]
    Generated --> Associate
    Associate --> HasDescription{{"Description exists?"}}
    HasDescription -->|"Yes"| Describe["Create description id and set aria-describedby"]
    HasDescription -->|"No"| Complete["Render accessible switch row"]
    Describe --> Complete
```

The description is not treated as a label. It is supplementary content referenced through `aria-describedby`, preserving the distinction between the setting name and its explanatory text.

## Layout and Styling

The outer `div` combines fixed component styling with the optional caller-provided `className` through `cn`:

- `flex w-full items-center`: creates a full-width horizontal row with vertically centered content.
- `gap-[var(--spacing-system-sf)]`: separates the switch, icon, and text column using the design-system spacing token.
- `rounded-md border border-ods-border bg-ods-panel`: presents the setting as a bordered panel row.
- `px-[var(--spacing-system-sf)] py-[var(--spacing-system-xsf)]`: applies horizontal and vertical design-system spacing.

The optional icon is wrapped in a non-shrinking flex span. The text area uses `flex-1` and `min-w-0`, so it occupies remaining width while remaining compatible with long labels and descriptions.

The label uses the primary text and heading styles. Its cursor communicates interactivity when enabled and uses `cursor-not-allowed` when disabled. The description uses secondary text styling and a smaller text size.

## Loading and Disabled States

`disabled` and `loading` are independent inputs:

- `disabled` is forwarded to the underlying `Switch` and changes the label cursor to indicate that interaction is unavailable.
- `loading` is forwarded to the underlying `Switch`, allowing the switch control to present its loading representation while the label and description remain rendered.
- The component does not alter `checked` while loading and does not implement asynchronous completion logic.

A parent that performs a remote update should decide whether to keep the previous value, disable the setting, or display loading while the update is in flight.

## Interaction Boundaries

The visible text is a native `label` associated with the switch through the shared identifier. Clicking the label therefore targets the switch according to the behavior implemented by the underlying `Switch` control. The `SwitchBlock` component does not add a separate click handler to the outer container, so clicks on empty row space are not independently interpreted by this module.

The module also does not define persistence, error messaging, optimistic updates, authorization, or business rules. Those responsibilities belong to the consuming view or application layer.

## Integration Pattern

A consumer supplies the current state and a state-change handler:

```tsx
<SwitchBlock
  label="Automatic updates"
  description="Install approved updates when they become available."
  checked={automaticUpdates}
  onCheckedChange={setAutomaticUpdates}
/>
```

For an application-managed update, the callback can instead dispatch an action or start a mutation. The important integration rule is that the consumer eventually renders the resulting boolean through `checked`.

When an icon is appropriate, provide it as a React node:

```tsx
<SwitchBlock
  icon={<ProductMark />}
  label="Product integration"
  description="Enable the integration for this workspace."
  checked={integrationEnabled}
  onCheckedChange={setIntegrationEnabled}
/>
```

The examples show the component contract; the concrete `ProductMark` implementation and state-management strategy are owned by the consuming application.

## Data and Dependency Flow

```mermaid
flowchart TD
    Input["Consumer props"] --> Values["label, description, icon, checked"]
    Input --> Behavior["onCheckedChange, disabled, loading, id"]
    Values --> Row["Styled SwitchBlock row"]
    Behavior --> Row
    Row --> Control["Shared Switch control"]
    Row --> Text["Associated label and description"]
    Control --> Event["Boolean change event"]
    Event --> Callback["Consumer callback"]
    Callback --> State["Consumer state or mutation"]
    State --> Input
```

There is no module-local network or storage edge. Any external operation is initiated by the callback supplied by the consumer.

## Design Considerations

### Controlled State

Use `checked` as the authoritative value. Avoid treating `SwitchBlock` as an uncontrolled input because it has no `defaultChecked` prop and no local state for the checked value.

### Stable Identification

Prefer an explicit `id` when the surrounding form or test suite requires a known identifier. Otherwise, the generated identifier avoids collisions between multiple instances rendered in the same tree.

### Optional Content

The component conditionally renders the icon and description. If either is absent, the corresponding layout element and, for the description, the corresponding accessibility reference are omitted.

### Class Extension

Use `className` for consumer-specific presentation changes. The value is merged with the component's base classes on the outer container; it does not replace classes on the switch, label, icon wrapper, or description.

## Testing Guidance

Tests for a consumer or for the shared component should verify behavior rather than implementation details:

- The supplied label is visible and associated with the switch.
- The description is rendered only when provided.
- The switch references the description through `aria-describedby` when applicable.
- The optional icon appears without changing the control contract.
- `checked` is forwarded and the callback receives the new boolean value.
- `disabled` prevents interaction through the underlying switch and produces the disabled label cursor.
- `loading` is forwarded to the underlying switch.
- Multiple instances receive distinct generated identifiers when no explicit ids are supplied.
- A supplied `className` is present on the outer row.

The exact visual loading behavior, keyboard interaction, and switch semantics are implemented by the shared `Switch` component and should be tested at that component's own boundary as well.

## Operational Summary

Switch Block Ui is a small composition component with a clear boundary:

1. The consumer owns state and business behavior.
2. `SwitchBlock` composes the switch, optional icon, label, and description.
3. The shared switch receives state, interaction, disabled, loading, and accessibility props.
4. The consumer receives boolean changes and decides how to apply them.

This design makes the module suitable for consistent settings rows across OpenFrame interfaces without coupling the presentation to a particular data source or persistence mechanism.
