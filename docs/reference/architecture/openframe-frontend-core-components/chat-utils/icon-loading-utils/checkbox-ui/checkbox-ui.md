# Checkbox Ui

The Checkbox Ui module provides the shared checkbox control used by OpenFrame frontend applications. It wraps Radix UI's checkbox primitive with the project's visual tokens, loading-state behavior, checkmark icon, ref forwarding, and a boolean-only change-event contract.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository at version `0.0.1124` from the package preview registry. The source of truth for the implementation is [`checkbox.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/checkbox.tsx).

## Module Scope

Checkbox Ui contains two public TypeScript symbols and one exported component constant:

- `CheckboxProps` defines the component contract.
- `booleanCheckedChange` adapts Radix's three-state callback to a boolean callback.
- `Checkbox` renders either the interactive checkbox or its loading placeholder.

The implementation also exports `CHECKBOX_BOX_CLASS`, a shared class string used to keep the checkbox and its loading skeleton aligned.

## Architecture Overview

Checkbox Ui is a thin adapter between application code and Radix UI. Application code supplies standard checkbox props and receives a boolean change event. The adapter owns presentation classes, loading resolution, and indicator rendering.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Props["CheckboxProps"]
    Props --> Checkbox["Checkbox"]
    Checkbox --> Loading["Loading Scope"]
    Loading --> Skeleton["Unified Skeleton"]
    Checkbox --> Radix["Radix Checkbox Root"]
    Radix --> Indicator["Radix Checkbox Indicator"]
    Indicator --> Icon["Checkbox Checkmark Icon"]
    Checkbox --> Styles["Control Size and Class Utility"]
```

### External And Internal Building Blocks

| Building Block | Role in Checkbox Ui |
| --- | --- |
| Radix checkbox primitive | Supplies the accessible checkbox root, state management, ref target, and indicator behavior. |
| `CONTROL_SIZE.checkbox` | Supplies the base checkbox dimensions. |
| `cn` | Merges the base classes, caller overrides, and sizing classes. |
| `CheckboxCheckmarkIcon` | Renders the checked-state mark at a default size of 10. |
| `UnifiedSkeleton` | Represents the checkbox while it is loading. |
| `useLoadingScope` | Provides page or host loading state to the checkbox. |

## Public API

### `CheckboxProps`

`CheckboxProps` extends the props accepted by Radix's checkbox root, except that the native Radix `onCheckedChange` type is replaced with a boolean callback.

| Property | Type | Purpose |
| --- | --- | --- |
| Radix checkbox props | Radix root props | Supports normal checkbox behavior such as `checked`, `defaultChecked`, `disabled`, `name`, `value`, and form-related attributes. |
| `onCheckedChange` | `(checked: boolean) => void` or `undefined` | Receives `true` when checked and `false` for every other Radix state. |
| `boxClassName` | `string` or `undefined` | Adds classes to the checkbox box and to its loading skeleton. Use this for host-provided dimensions, corners, or placement. |
| `indicatorClassName` | `string` or `undefined` | Adds classes to the checkmark icon. Use this to adjust the indicator when the box is customized. |
| `loading` | `boolean` or `undefined` | Forces the checkbox to render a loading skeleton instead of the interactive control. |
| `className` | `string` or `undefined` | Adds classes to the interactive Radix root only. |

### `booleanCheckedChange`

`booleanCheckedChange` accepts an optional boolean callback and returns a callback compatible with Radix's `onCheckedChange` prop.

Radix can report `true`, `false`, or `'indeterminate'`. Checkbox Ui deliberately exposes a plain on/off contract, so the adapter applies this conversion:

- `true` becomes `true`.
- `false` becomes `false`.
- `'indeterminate'` becomes `false`.
- An absent handler becomes `undefined`.

This keeps callers from having to handle Radix's wider state union when the application uses a binary checkbox.

### `Checkbox`

`Checkbox` is a ref-forwarding component whose ref points to the underlying Radix checkbox root whenever the control is rendered. Its display name is inherited from the Radix root for clearer development-tool output.

## Rendering Behavior

The component resolves loading from two sources:

1. `useLoadingScope()` determines whether an enclosing loading scope is active.
2. The `loading` prop lets the host opt into loading for this checkbox directly.

The effective loading state is the logical OR of those values. When loading is active, the component returns `UnifiedSkeleton` immediately and does not render the Radix root or indicator. The skeleton receives `CHECKBOX_BOX_CLASS` and `boxClassName`, ensuring that a customized checkbox retains the same box size while data is being read.

When loading is inactive, the component renders the Radix root with the adapted callback and the checkmark indicator.

```mermaid
flowchart TD
    Start["Render Checkbox"] --> Scope["Read useLoadingScope"]
    Scope --> Combine["Combine Scope And loading Prop"]
    Combine --> Decision{{"Loading Active?"}}
    Decision -->|"Yes"| Skeleton["Render Unified Skeleton"]
    Decision -->|"No"| Root["Render Radix Checkbox Root"]
    Root --> Change["Adapt onCheckedChange"]
    Change --> State["Radix Reports Checkbox State"]
    State --> Boolean["Call Boolean Handler"]
    Root --> Checked["Checked State"]
    Checked --> Mark["Render Checkmark Indicator"]
```

## Styling And Visual States

The shared `CHECKBOX_BOX_CLASS` establishes the structural box styling:

- `CONTROL_SIZE.checkbox` supplies the standard control size.
- `shrink-0` prevents flex layouts from compressing the control.
- `rounded-sm` applies the standard corner treatment.

The interactive root adds the following state and interaction classes:

- Border and card-background tokens for the unchecked state.
- Accent border and background tokens for the checked state.
- A two-pixel accent focus ring with an offset for keyboard focus.
- A not-allowed cursor and reduced opacity when disabled.
- A peer marker for styles in surrounding composition.

The checkmark indicator centers `CheckboxCheckmarkIcon` and uses the on-accent text token. Its default icon size is 10, while `indicatorClassName` can provide additional sizing or presentation classes.

```mermaid
stateDiagram-v2
    [*] --> Unchecked
    Unchecked --> Checked: user or program checks
    Checked --> Unchecked: user or program unchecks
    Unchecked --> Disabled: disabled is true
    Checked --> Disabled: disabled is true
    Disabled --> Unchecked: enabled while unchecked
    Disabled --> Checked: enabled while checked
    Unchecked --> Focused: keyboard focus
    Checked --> Focused: keyboard focus
    Focused --> Unchecked: focus leaves while unchecked
    Focused --> Checked: focus leaves while checked
```

## Component Interaction

The following sequence describes a normal user interaction:

```mermaid
sequenceDiagram
    participant User as User
    participant Checkbox as Checkbox Ui
    participant Radix as Radix Checkbox
    participant Handler as Application Handler

    User->>Checkbox: Activate checkbox
    Checkbox->>Radix: Delegate activation
    Radix-->>Checkbox: Report true, false, or indeterminate
    Checkbox->>Checkbox: Convert state to boolean
    Checkbox-->>Handler: Invoke onCheckedChange(boolean)
    Checkbox-->>User: Update checked visual state
```

Loading follows a separate path. The loading scope or `loading` prop prevents an interactive control from being exposed until the host has finished reading its value. This avoids presenting a checkbox that appears actionable while its checked state is not yet available.

## Data And State Flow

Checkbox Ui does not own persistent application state. It receives the current state through Radix-compatible props and reports changes through the caller's callback.

```mermaid
flowchart TD
    Value["Application Checked Value"] --> Root["Radix Checkbox Root"]
    Root --> Visual["Checked Or Unchecked Presentation"]
    User["User Input"] --> Root
    Root --> RadixValue["Radix Change Value"]
    RadixValue --> Adapter["booleanCheckedChange"]
    Adapter --> Update["Application Boolean Update"]
    Update --> Value
```

The component therefore works in both controlled and uncontrolled usage patterns supported by the Radix root. It does not transform values other than the change callback, and it does not persist state, perform network requests, or coordinate with a form store itself.

## Accessibility And Interaction Guarantees

Accessibility behavior is primarily delegated to Radix UI's checkbox primitive. Checkbox Ui preserves the primitive's root props and ref, allowing hosts to provide labels, disabled state, form attributes, and other supported semantics through the standard API.

The focus-visible classes provide a visible keyboard focus indication. Disabled controls communicate their state through both cursor and opacity styling. Applications should still provide an associated accessible label through the surrounding form composition or the Radix-supported labeling pattern.

## Usage Guidance

Use Checkbox Ui when a binary checkbox is needed in an OpenFrame interface.

- Prefer a controlled `checked` value when the checkbox is part of application state.
- Use `defaultChecked` for an initially selected, otherwise locally managed checkbox.
- Treat the callback argument as the complete boolean state; no indeterminate handling is required at the call site.
- Use `boxClassName` when changing the box dimensions so the loading skeleton matches the control.
- Use `indicatorClassName` when the checkmark needs to scale with a custom box.
- Use `loading` for a local loading condition, or rely on the surrounding loading scope for coordinated page loading.
- Keep `disabled` separate from `loading`: disabled preserves the checkbox and communicates that it cannot be changed, while loading replaces it with a skeleton.

A representative usage shape is:

```tsx
<Checkbox
  checked={enabled}
  disabled={saving}
  loading={isLoading}
  onCheckedChange={setEnabled}
/>
```

For a custom-sized checkbox, keep the box and indicator adjustments explicit:

```tsx
<Checkbox
  boxClassName="h-5 w-5"
  indicatorClassName="h-4 w-4"
  checked={selected}
  onCheckedChange={setSelected}
/>
```

These examples describe the component contract; the exact surrounding label, form, and state-management composition belongs to the consuming application.

## Operational Boundaries

Checkbox Ui is a presentation and interaction adapter. It does not:

- Fetch or persist checkbox values.
- Validate business rules.
- Manage groups of checkboxes.
- Provide a separate indeterminate application API.
- Render a label or error message.
- Decide whether a change should be accepted by the application.

Those responsibilities remain with the host feature. The module's boundary is intentionally small: normalize the event contract, apply shared styling, render the checkmark, and provide a consistent loading representation.

## Maintenance Notes

Changes to the checkbox box dimensions should be made through the shared `CHECKBOX_BOX_CLASS` or the `boxClassName` contract so the interactive and loading states remain aligned. Changes to the checkmark's appearance should preserve the indicator wrapper and use `indicatorClassName` where possible.

When modifying the change handler, retain the explicit `checked === true` conversion. It is the compatibility boundary that prevents Radix's `'indeterminate'` value from escaping into the boolean API exposed by Checkbox Ui.

The component's implementation and upstream dependencies are documented in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/checkbox.tsx).
