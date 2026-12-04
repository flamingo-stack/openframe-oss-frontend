# Ui Checkbox

The Ui Checkbox module provides the shared checkbox control used by applications built on OpenFrame Frontend Core. It wraps Radix UI's checkbox primitive with the project's sizing, color, focus, loading, and icon conventions while exposing a boolean-only change callback.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's `apps/web` application.

## Purpose and Scope

Ui Checkbox has three responsibilities:

- Provide a ref-forwarding checkbox component with the semantics and interaction behavior of `@radix-ui/react-checkbox`.
- Normalize Radix's `true`, `false`, and `indeterminate` callback values to the application's boolean contract.
- Render a same-sized loading skeleton when the control is explicitly loading or when its surrounding loading scope is active.

The module contains one exported component, `Checkbox`, one exported prop interface, `CheckboxProps`, one exported callback adapter, `booleanCheckedChange`, and the shared box class constant `CHECKBOX_BOX_CLASS`.

## Architecture Overview

Ui Checkbox is a thin presentation and behavior adapter. Radix owns checkbox interaction semantics, while OpenFrame Frontend Core supplies styling utilities, design tokens, the checkmark icon, and loading presentation.

```mermaid
flowchart LR
    Consumer["Application Consumer"] --> Checkbox["Checkbox"]
    Checkbox --> Radix["Radix Checkbox Root"]
    Checkbox --> Scope["Loading Scope"]
    Checkbox --> Skeleton["Unified Skeleton"]
    Checkbox --> Icon["Checkbox Checkmark Icon"]
    Checkbox --> Styles["Control Size and Class Utility"]
    Radix --> Browser["Browser Interaction"]
```

### Package Ownership

The source file belongs to the OpenFrame OSS Library repository rather than this application's repository:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source file: [`checkbox.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/checkbox.tsx)
- Runtime consumer: this repository's `apps/web` application

## Public API

### Checkbox

`Checkbox` is a React component created with `forwardRef`. Its ref targets the underlying Radix checkbox root, allowing a host component to retain access to the primitive element.

The component accepts all Radix checkbox root properties except Radix's original `onCheckedChange` type. The exported `CheckboxProps` interface replaces that callback with a boolean-only form and adds OpenFrame-specific presentation and loading options.

### Checkbox Props

| Prop | Type | Purpose |
| --- | --- | --- |
| `onCheckedChange` | `(checked: boolean) => void` | Receives `true` when checked and `false` for every other Radix state, including `indeterminate`. |
| `boxClassName` | `string` | Adds classes to the checkbox box, including the same sizing and corner classes used by its loading skeleton. |
| `indicatorClassName` | `string` | Adds classes to the checkmark indicator. |
| `loading` | `boolean` | Replaces the interactive checkbox with a skeleton when true. |
| Radix root props | Radix checkbox props | Supplies standard control behavior such as checked state, disabled state, accessibility attributes, and event handling. |

`className` remains available through the inherited Radix props. It styles the interactive root only; `boxClassName` is the sizing-oriented extension shared by both the live control and its skeleton.

### booleanCheckedChange

`booleanCheckedChange` adapts the callback shape expected by Radix to the boolean callback expected by Ui Checkbox.

```typescript
function booleanCheckedChange(
  handler: ((checked: boolean) => void) | undefined,
): CheckboxPrimitiveProps['onCheckedChange'];
```

The adapter follows this rule:

- Radix value `true` becomes `true`.
- Radix value `false` becomes `false`.
- Radix value `indeterminate` becomes `false`.
- An absent handler remains absent.

This keeps the wider Radix state out of callers because Ui Checkbox is defined as a plain on/off control.

### CHECKBOX_BOX_CLASS

`CHECKBOX_BOX_CLASS` is the shared base class for the checkbox box and its loading skeleton:

```typescript
const CHECKBOX_BOX_CLASS = `${CONTROL_SIZE.checkbox} shrink-0 rounded-sm`;
```

It centralizes the control size, prevents flex shrinking, and applies the box corner treatment. Hosts that change the box size should use `boxClassName` so the loading state preserves the same dimensions.

## Rendering and State Flow

The component combines two loading sources into one decision. The loading scope has precedence as a boolean condition, and the explicit `loading` prop can independently activate the same fallback.

```mermaid
flowchart TD
    Start["Render Checkbox"] --> Read["Read Loading Scope and loading Prop"]
    Read --> Decide{"Loading Active?"}
    Decide -->|"Yes"| Skeleton["Render Unified Skeleton"]
    Decide -->|"No"| Root["Render Radix Checkbox Root"]
    Root --> Indicator["Render Checkbox Indicator"]
    Indicator --> Mark["Render Checkmark Icon"]
```

The loading branch returns before the Radix root is created. Consequently, while loading, the component presents a visual placeholder rather than an interactive checkbox and does not render the indicator.

## Interaction Flow

When the control is interactive, user actions are handled by the Radix root. The wrapper passes the resulting state through `booleanCheckedChange` before calling the consumer callback.

```mermaid
sequenceDiagram
    participant User as User
    participant Root as Radix Checkbox Root
    participant Adapter as booleanCheckedChange
    participant Consumer as Consumer Handler
    User->>Root: Toggle checkbox
    Root->>Adapter: Emit true, false, or indeterminate
    Adapter->>Consumer: Call with boolean value
    Consumer->>Consumer: Update application state
```

The wrapper does not maintain its own checked state. Controlled or uncontrolled state remains the responsibility of the consumer through the inherited Radix props.

## Visual Behavior

The interactive root composes the following styling layers:

1. `CHECKBOX_BOX_CLASS` supplies the base size, shrink behavior, and rounded corners.
2. `boxClassName` allows the host to align the box with a surrounding layout.
3. Border, card, focus, disabled, and checked-state classes apply the OpenFrame design tokens.
4. `className` provides final root-level customization.
5. The indicator centers the checkmark and applies the on-accent text color.
6. `indicatorClassName` customizes the checkmark icon classes.

Important visual states include:

- Unchecked: bordered box with card background.
- Checked: accent border and accent background.
- Keyboard focus: visible two-pixel accent ring with an offset.
- Disabled: not-allowed cursor and reduced opacity.
- Loading: skeleton using the checkbox's calculated box size.

The checkmark icon is rendered at size `10` inside the indicator. The indicator is only present in the interactive Radix branch.

## Accessibility and Platform Behavior

Ui Checkbox delegates core checkbox semantics and keyboard behavior to `@radix-ui/react-checkbox`. Consumers should continue to provide the accessible labeling and state-related props expected by the Radix primitive. The wrapper preserves inherited props such as disabled state and ARIA attributes.

The focus styling is implemented with `focus-visible`, so keyboard focus receives a visible accent ring without forcing the same treatment on every pointer interaction.

Because the loading branch renders a skeleton instead of the Radix root, consumers should use `loading` while the checked value is not yet reliable. This prevents an unavailable value from being presented as an actionable control.

## Integration Guidance

### Controlled Usage

Use the boolean callback with a controlled checked value when application state owns the selection.

```tsx
<Checkbox
  checked={enabled}
  onCheckedChange={setEnabled}
  aria-label="Enable feature"
/>
```

### Uncontrolled Usage

Use the inherited Radix default value when the consumer does not need to control every render.

```tsx
<Checkbox
  defaultChecked={false}
  onCheckedChange={handleCheckedChange}
  aria-label="Include archived records"
/>
```

### Loading Usage

Set `loading` while the checked value is being read. If a host applies custom sizing, put those sizing classes in `boxClassName` so the skeleton and live box remain aligned.

```tsx
<Checkbox
  loading={isReadingValue}
  boxClassName="h-5 w-5"
  aria-label="Enable synchronization"
/>
```

### Indeterminate Inputs

The public callback intentionally does not expose an indeterminate value. If a consumer needs to display a tri-state selection model, it must translate that model at the application boundary and decide how an indeterminate input maps to the boolean callback contract. The adapter itself maps indeterminate to `false`.

## Dependency Relationships

```mermaid
flowchart TD
    Props["Checkbox Props"] --> Component["Checkbox Component"]
    Component --> Primitive["@radix-ui/react-checkbox"]
    Component --> LoadingScope["useLoadingScope"]
    Component --> UnifiedSkeleton["UnifiedSkeleton"]
    Component --> Checkmark["Checkbox Checkmark Icon"]
    Component --> ControlSize["CONTROL_SIZE.checkbox"]
    Component --> ClassNames["cn Utility"]
    Primitive --> Tokens["OpenFrame Design Token Classes"]
```

The module has no data-fetching or persistence responsibilities. It reports user intent through the supplied callback; any API mutation, form integration, filtering, or state storage belongs to the consuming module.

## Maintenance Considerations

When changing Ui Checkbox, preserve these contracts:

- Keep `onCheckedChange` boolean-only for consumers.
- Treat every value other than Radix `true` as off in `booleanCheckedChange`.
- Keep the skeleton's box classes synchronized with the live checkbox through `CHECKBOX_BOX_CLASS` and `boxClassName`.
- Preserve ref forwarding to the Radix root in the interactive branch.
- Keep loading behavior non-interactive until the checked value is available.
- Preserve design-token-based focus, disabled, checked, and contrast behavior.

Changes to the Radix primitive, loading scope, skeleton, or checkmark icon should be reviewed together because they define the module's interaction, loading, and visual contracts.

## Summary

Ui Checkbox is a small shared control with a deliberately narrow API. It combines Radix checkbox behavior with OpenFrame styling and loading conventions, normalizes tri-state callback values to booleans, and keeps sizing consistent between the live and loading presentations. Applications should supply labeling, state ownership, and any persistence or business behavior around this reusable control.
