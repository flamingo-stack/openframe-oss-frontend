# Input Ui

The Input Ui module provides the shared text-entry control used by OpenFrame frontend surfaces. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and combines a native input element with labels, validation messaging, adornments, loading behavior, density variants, and a specialized range-slider presentation.

The module exposes one documented core contract, `InputProps`, while the runtime implementation is the `Input` React component. Its design keeps the native input mounted and forwards standard `InputHTMLAttributes<HTMLInputElement>` so consumers can use familiar browser behavior, form integration, keyboard interaction, and accessibility attributes.

## Module Context

Input Ui belongs to the frontend component library consumed by OpenFrame OSS Frontend. It does not own application state, network requests, validation rules, or form submission. Instead, it presents state supplied by a parent and reports native input events through the standard React input API.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Input["Input component"]
    Input --> Native["Native input element"]
    Input --> FieldWrapper["FieldWrapper"]
    Input --> Label["Label surface"]
    Input --> LoadingScope["Loading scope"]
    Input --> Styles["Input style tokens"]
```

The implementation is supplied by the OpenFrame OSS Library source file [`input.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/input.tsx). The frontend application consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package version recorded in the repository ecosystem metadata.

## Responsibilities

Input Ui is responsible for:

- Rendering a controlled or uncontrolled native HTML input.
- Providing an optional label and status message through `FieldWrapper`.
- Applying consistent OpenFrame visual tokens for field and cell densities.
- Showing leading and trailing React content as adornments.
- Representing invalid, warning, success, and muted status messages.
- Showing an action spinner while a field-level operation is pending.
- Replacing the visible value with a skeleton during a loading scope while keeping the input mounted.
- Rendering range inputs as clean sliders without the normal field chrome.
- Preserving standard input behavior by forwarding native input attributes and the ref.

It is not responsible for deciding whether a value is valid, persisting a value, fetching suggestions, or coordinating a form. Those concerns remain with the consuming component or form system.

## Public Contract

### InputProps

`InputProps` extends `InputHTMLAttributes<HTMLInputElement>`. Consequently, standard properties such as `name`, `value`, `defaultValue`, `onChange`, `onBlur`, `placeholder`, `disabled`, `required`, `readOnly`, `min`, `max`, `step`, `autoComplete`, and `aria-*` attributes can be supplied and are passed to the underlying input.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `invalid` | `boolean` | `false` | Forces the invalid border and focus-ring treatment. |
| `startAdornment` | `ReactNode` | Not rendered | Content placed before the input value, such as an icon or compact control. |
| `endAdornment` | `ReactNode` | Not rendered | Content placed after the input value. It is suppressed while `pending` is active. |
| `label` | `string` | Not rendered | Label text displayed above the field. |
| `labelVariant` | `'default' \| 'large'` | Component default | Label scale forwarded to `FieldWrapper`. |
| `error` | `string` | Not rendered | Status text displayed below the field. Despite the name, it can also contain warning, success, or muted information. |
| `errorVariant` | `'error' \| 'warning' \| 'success' \| 'muted'` | `'error'` | Controls the status-message color. Only `error` and `warning` create invalid-border styling when a message is present. |
| `pending` | `boolean` | `false` | Shows a spinner at the end of the field while an action is in progress. |
| `loading` | `boolean` | `false` | Deprecated alias for `pending`. It is combined with `pending` for compatibility. |
| `userValue` | `boolean` | `false` | Prevents loading-scope masking so user-entered search or filter text remains visible. |
| `density` | `'field' \| 'cell'` | `'field'` | Selects the normal form-field presentation or the compact table-cell presentation. |
| `type` | Native input type | Browser default | `range` activates the specialized slider branch; all other types use the field presentation. |
| `className` | `string` | Not rendered | Additional classes merged onto the field surface or range input. |
| `ref` | `Ref<HTMLInputElement>` | Not rendered | Forwarded to the underlying native input. |

The implementation destructures the module-specific properties and spreads the remaining native properties onto the input. This makes the component suitable for both controlled and uncontrolled usage without introducing a second value-management abstraction.

## Rendering Modes

### Standard Field Mode

For input types other than `range`, the component renders a `Label` surface containing the optional adornments, a native input, and either a pending spinner or the end adornment. The surface is then passed into `FieldWrapper`, which supplies the label and status-message layout.

```mermaid
flowchart TD
    Start["Input receives props"] --> Mode{"Input type is range?"}
    Mode -->|"No"| Status["Resolve status and loading flags"]
    Status --> Surface["Build labelled field surface"]
    Surface --> StartAdornment["Render start adornment when supplied"]
    StartAdornment --> Mask["Render loading skeleton when active"]
    Mask --> NativeInput["Render native input"]
    NativeInput --> Pending{"Pending action?"}
    Pending -->|"Yes"| Spinner["Render spinner"]
    Pending -->|"No"| EndAdornment["Render end adornment when supplied"]
    Spinner --> Wrapper["Wrap with FieldWrapper"]
    EndAdornment --> Wrapper
```

The native input remains in the DOM during loading. When the loading scope is active, the input is hidden and `FieldValueSkeleton` occupies its visual position. Keeping the input mounted avoids unregistering it from form systems and avoids losing focus or event wiring when loading ends.

### Range Mode

When `type` is `range`, Input Ui uses a separate rendering path. The range input receives slider-specific classes and does not receive the normal border, adornments, or field surface. If a label or status message is supplied, the slider is placed inside `FieldWrapper`.

```mermaid
flowchart TD
    RangeStart["type equals range"] --> RangeInput["Build native range input"]
    RangeInput --> RangeLabel{"Label supplied?"}
    RangeLabel -->|"Yes"| RangeWrapper["Wrap slider with FieldWrapper"]
    RangeLabel -->|"No"| RangeOutput["Return slider directly"]
    RangeWrapper --> RangeOutput
```

The slider styles include a full-width track, a circular thumb, browser-specific WebKit and Firefox selectors, pointer behavior, and reduced opacity with a not-allowed cursor when disabled.

## State and Status Resolution

Input Ui distinguishes between an input being invalid and a status message merely being informative.

1. `invalid` directly forces invalid styling.
2. If `error` is present, only `errorVariant="error"` or `errorVariant="warning"` makes the field invalid.
3. `success` and `muted` messages remain informational and do not paint the invalid border.
4. The component detects whether the `error` property was supplied at all, including when it is `undefined`. This enables `FieldWrapper` to reserve an error slot when a caller intentionally wires a message area.
5. `pending` and deprecated `loading` are ORed together, so either flag displays the spinner.

```mermaid
flowchart TD
    Props["Input props"] --> ExplicitInvalid{"invalid is true?"}
    ExplicitInvalid -->|"Yes"| Invalid["Invalid field styling"]
    ExplicitInvalid -->|"No"| HasMessage{"Error message is present?"}
    HasMessage -->|"No"| Normal["Normal field styling"]
    HasMessage -->|"Yes"| Variant{"Variant is error or warning?"}
    Variant -->|"Yes"| Invalid
    Variant -->|"No"| Informational["Informational message styling"]
```

The invalid state is also exposed on the field surface through `data-invalid`. Adornments use that state to transition their icon or text color toward the error palette.

## Loading Behavior

Loading has two separate meanings:

- **Field loading scope:** `useLoadingScope()` indicates that the surrounding page or field is loading. Unless `userValue` is true, the visible input value is replaced by `FieldValueSkeleton`. The label and adornments remain real, and the input remains mounted but hidden.
- **Pending action:** `pending` indicates an operation involving the typed value, such as checking or validating it. The component leaves the value visible and replaces the end adornment with an animated `Loader2` spinner.

The deprecated `loading` property is treated as a pending-action flag, not as the loading-scope state. New consumers should use `pending` for action progress and the loading-scope mechanism for page or field loading.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Input as Input Ui
    participant Scope as Loading scope
    participant Browser as Native input
    Consumer->>Input: Provide value and loading props
    Input->>Scope: Read loading-scope state
    alt Field loading and userValue is false
        Input->>Browser: Keep input mounted and hide it
        Input-->>Consumer: Show FieldValueSkeleton
    else User value or no field loading
        Input->>Browser: Keep input visible
    end
    alt pending or deprecated loading is true
        Input-->>Consumer: Show action spinner
    else No pending action
        Input-->>Consumer: Show end adornment when supplied
    end
```

## Layout and Styling

The normal field surface is a flex container with a border, rounded corners, touch-friendly spacing, and focus-within styling. Its visual behavior includes:

- `field` density uses the shared input height and radius tokens, horizontal padding, and larger field typography.
- `cell` density uses a compact 32-pixel height, smaller typography, transparent default borders, and an accent border on focus.
- Normal fields use the card and border palette, with hover and active palette changes when enabled.
- Disabled fields use a flat background and disabled text colors. Direct adornment wrappers and their SVG icons are dimmed without repainting arbitrary content nested inside an adornment.
- Focus changes the border to the accent palette and changes adornment color to match.
- Invalid and warning variants override the normal border behavior with their respective status colors.
- The input itself is borderless, transparent, flexible, and allowed to shrink so adornments remain visible.
- Autofill styling keeps the field aligned with the OpenFrame text and caret palette.

`className` is merged onto the outer field surface in standard mode and onto the range input in range mode. Consumers should therefore account for the selected `type` when applying layout overrides.

## Component Interaction

The component assembles several library primitives rather than duplicating their responsibilities:

| Collaborator | Role in Input Ui |
| --- | --- |
| `FieldWrapper` | Places the label and status message around the field and handles the configured label scale and status variant. |
| `Label` | Provides the interactive field surface and focus-within interaction model. |
| `FieldValueSkeleton` | Represents the hidden value during a loading scope. |
| `useLoadingScope` | Supplies the surrounding loading state. |
| `Loader2` | Supplies the pending-action spinner. |
| `cn` | Merges conditional and consumer-provided class names. |
| Input style tokens | Provide the shared height and radius for normal fields. |

These collaborators are implementation dependencies of the frontend-core artifact. Input Ui only coordinates them; it does not redefine their general-purpose behavior.

## Usage Pattern

A consumer can use standard React input props alongside Input Ui-specific presentation props. The example below demonstrates a labelled, controlled field with validation feedback and an end adornment.

```tsx
import { Input } from '@flamingo-stack/openframe-frontend-core';

<Input
  label="Workspace name"
  value={workspaceName}
  onChange={(event) => setWorkspaceName(event.target.value)}
  error={workspaceNameError}
  errorVariant="error"
  endAdornment={<WorkspaceStatusIcon />}
  aria-describedby="workspace-name-status"
/>
```

For a compact table editor, select cell density. For a slider, use `type="range"`; the component automatically chooses the slider presentation.

```tsx
<Input
  type="range"
  min={0}
  max={100}
  step={1}
  value={volume}
  onChange={(event) => setVolume(Number(event.target.value))}
  label="Volume"
/>
```

The examples assume that the surrounding application supplies the referenced state and components. Input Ui does not create those values or event handlers.

## Accessibility and Form Behavior

Because the implementation uses a native input and forwards native attributes, consumers should provide the semantics required by their form:

- Supply a meaningful `label` for the visible field title.
- Use `required`, `aria-invalid`, `aria-describedby`, and related attributes when the surrounding form needs explicit semantics.
- Keep the input `name` stable when integrating with a form library.
- Use `disabled` for unavailable fields and `readOnly` when the value should remain focusable but not editable.
- Provide text alternatives or accessible labels for interactive adornments supplied by the caller.
- Do not rely on the visual `error` message alone to communicate validation state to assistive technology.

`forwardRef` exposes the actual input element, allowing form libraries and consumers to focus it, read its value, or attach imperative behavior without an intermediate wrapper ref.

## Integration Guidance

- Prefer `pending` over the deprecated `loading` property for action-level progress.
- Use `userValue` for search and filter fields whose text must not be masked by a loading scope.
- Use `errorVariant="success"` or `errorVariant="muted"` for non-error status messages so the field does not receive invalid styling.
- Use `invalid` when the field must be marked invalid independently of whether a message is currently available.
- Use `density="cell"` only where the compact height and transparent default surface fit the surrounding row.
- Avoid putting essential interaction controls in `endAdornment` while `pending` is true because the adornment is replaced by the spinner.
- Remember that `type="range"` changes the rendering branch and therefore does not render start or end adornments.
- Keep consumer class overrides compatible with the component's `has-[:focus]`, disabled, and invalid state selectors.

## Boundaries and Failure Modes

Input Ui has no internal asynchronous operation and cannot determine whether a pending action succeeded. A parent must clear `pending` after the operation completes. Similarly, a parent must update `error`, `errorVariant`, and `invalid` as validation state changes.

If a loading scope is active and `userValue` is false, the native input is hidden visually. This is intentional. Set `userValue` for a field whose typed text must remain visible during surrounding loading activity.

If a consumer passes `type="range"`, normal field styling is intentionally bypassed. Labels and messages still use `FieldWrapper` when supplied, but adornments, field borders, and the normal input layout do not apply.

## Summary

Input Ui is a presentation-focused, native-input wrapper from the OpenFrame frontend component library. Its central contract, `InputProps`, adds consistent OpenFrame field styling and state visualization while preserving standard HTML input behavior. The most important implementation distinctions are normal versus range rendering, field loading versus pending action feedback, and invalid status versus informational status messaging.
