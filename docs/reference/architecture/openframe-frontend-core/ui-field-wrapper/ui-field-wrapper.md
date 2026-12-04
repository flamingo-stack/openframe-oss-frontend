# Ui Field Wrapper

The Ui Field Wrapper module provides the shared presentation and accessibility boundary for form controls in OpenFrame. It conditionally renders a wrapper around a control, optionally adds a label, displays a status message, and exposes a predictable label identifier for controls that need to reference the label with `aria-labelledby`.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed at runtime by this repository's web application. The source file is [`field-wrapper.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/field-wrapper.tsx).

## Purpose and Scope

Ui Field Wrapper centralizes the visual and structural conventions that otherwise tend to diverge between forms:

- A standard form-label scale, with an opt-in larger scale.
- Optional association between a label and its control through `htmlFor`.
- A consistent required-field marker.
- Status messages that are positioned below the control without changing the field's normal height.
- Stable layout when a status message arrives after the first render.
- A pass-through rendering path when no field chrome is required.
- Forwarding of a reference to the outer wrapper when a wrapper exists.

Ui Field Wrapper does not own field values, validation rules, submission, or control state. The child control remains responsible for its own input semantics, including `required` and `aria-required` when applicable.

## Architecture Overview

The module is a small React component in the shared frontend library. It composes the shared `cn` class-name utility, the shared `Label` component, and the shared `RequiredMark` component. The application supplies a child control and optional presentation metadata.

```mermaid
flowchart TD
    App["OpenFrame web application"] --> Wrapper["FieldWrapper"]
    Wrapper --> Control["Child control"]
    Wrapper --> Label["Label"]
    Wrapper --> Required["RequiredMark"]
    Wrapper --> Classes["cn class-name utility"]
    Wrapper --> Status["Positioned status message"]
    Library["openframe-frontend-core library"] --> Wrapper
```

The module is part of the library's `components/ui` layer. It sits beside related UI primitives such as `Field`, `Input`, `Textarea`, and `RequiredMark`; these are separate modules and should be treated as composition points rather than reimplemented inside Ui Field Wrapper.

## Core API

The module exposes one public interface, one helper function, and one React component.

### FieldWrapperProps

`FieldWrapperProps` describes the wrapper's optional field chrome and its required child content.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Text displayed above the child control. |
| `htmlFor` | `string` | — | Identifier of the control named by the label. |
| `error` | `string` | — | One-line status text displayed beneath the control. Despite the property name, it can represent error, warning, success, or muted status. |
| `errorVariant` | `"error" \| "warning" \| "success" \| "muted"` | `"error"` | Selects the status text color. |
| `errorSlot` | `boolean` | `false` | Reserves the status-message wrapper from the first render, even when no message is currently present. |
| `labelVariant` | `"default" \| "large"` | `"default"` | Selects the standard small label scale or the larger field-title scale. |
| `required` | `boolean` | `false` | Adds the visual `RequiredMark` to the label. |
| `className` | `string` | — | Additional classes for the outer wrapper. It also forces a wrapper to exist when no label or status chrome is configured. |
| `children` | `ReactNode` | — | The control or control group rendered by the wrapper. |

The component is declared with `forwardRef<HTMLDivElement, FieldWrapperProps>`. The forwarded reference points to the generated outer `div`; it is not forwarded to the child control.

### fieldLabelId

`fieldLabelId(htmlFor)` returns a deterministic label identifier by appending `-label` to the control identifier.

For example, a control identifier of `customer-name` produces `customer-name-label`. When `htmlFor` is provided, the generated `Label` receives this identifier. This allows a grouped control that cannot be named by a native label association to reference the label through `aria-labelledby`.

```typescript
const labelId = fieldLabelId('customer-name')
// labelId: 'customer-name-label'
```

### FieldWrapper

`FieldWrapper` is the exported React component. It renders one of three structural modes:

1. A fragment containing only `children`.
2. A `display: contents` wrapper when custom classes are needed but no field chrome is present.
3. A positioned, full-width flex column when a label, status slot, or status message is present.

## Rendering Modes

The following decision flow describes how the component chooses its outer structure.

```mermaid
flowchart TD
    Start["Receive FieldWrapper props"] --> Chrome["Compute field chrome"]
    Chrome --> HasChrome{"Label, error, or errorSlot?"}
    HasChrome -->|"No"| HasClass{"className provided?"}
    HasClass -->|"No"| Fragment["Render children in a fragment"]
    HasClass -->|"Yes"| Contents["Render a display: contents wrapper"]
    HasChrome -->|"Yes"| Box["Render relative flex column wrapper"]
    Contents --> Child["Render children"]
    Box --> OptionalLabel{"label provided?"}
    OptionalLabel -->|"Yes"| NamedLabel["Render Label and optional RequiredMark"]
    OptionalLabel -->|"No"| ChildBox["Render children"]
    NamedLabel --> ChildBox
    ChildBox --> OptionalError{"error is non-empty?"}
    OptionalError -->|"Yes"| Message["Render positioned status message"]
    OptionalError -->|"No"| Complete["Finish"]
    Message --> Complete
    Fragment --> Complete
```

### Fragment Mode

When `label`, `error`, and `errorSlot` are all absent and `className` is absent, the component returns `children` directly inside a fragment. This avoids inserting an element between a control and its parent layout container.

This mode is useful when a control already owns its label or when a caller only needs a reusable wrapper API without additional markup.

### Contents Mode

When no field chrome is present but `className` is supplied, the component renders a wrapper with the `contents` display value. This preserves the caller's ability to apply classes or positioning while minimizing the wrapper's effect on layout.

A caller should not use this mode as a substitute for a real layout box when parent spacing depends on the wrapper itself. In particular, margin-based vertical spacing may not behave as expected with `display: contents`.

### Box Mode

When a label, status message, or `errorSlot` is present, the component renders a `relative flex w-full flex-col` wrapper. This establishes the containing block for the absolutely positioned status message and gives the label, child, and status message a predictable vertical relationship.

## Label and Accessibility Behavior

The label is rendered only when `label` is truthy. If `htmlFor` is supplied, the component:

1. Sets the label's `htmlFor` to the supplied control identifier.
2. Sets the label's `id` to `fieldLabelId(htmlFor)`.
3. Allows the associated native control to receive focus when the label is activated.
4. Gives grouped controls a stable identifier to reference with `aria-labelledby`.

If `htmlFor` is omitted, the label is decorative from an association perspective. It remains visible, but it does not name a control through a native `for` relationship. Callers that require an accessible name should provide `htmlFor` for a single control or use an explicitly associated label strategy for a group.

The required marker is visual only. The implementation places `RequiredMark` beside the label text and relies on the control to carry the semantic required state. A caller should therefore set the control's `required` or `aria-required` property independently when the field is required.

```mermaid
sequenceDiagram
    participant Caller as "Form caller"
    participant Wrapper as "FieldWrapper"
    participant Label as "Label"
    participant Control as "Control"
    Caller->>Wrapper: Pass label, htmlFor, required, and children
    Wrapper->>Label: Set id to htmlFor plus -label
    Wrapper->>Label: Set htmlFor to control id
    Wrapper->>Control: Render child control
    Control-->>Label: Native label association names control
    Caller->>Control: Set required or aria-required
    Wrapper->>Label: Render visual RequiredMark
```

## Status Message Behavior

The `error` property supplies the message text, while `errorVariant` controls its semantic presentation color:

- `error` uses `text-ods-error`.
- `warning` uses `text-ods-warning`.
- `success` uses `text-ods-success`.
- `muted` uses `text-ods-text-secondary`.

Although the property is named `error`, the supported variants make it suitable for validation feedback and other field-level status messages.

The message is rendered as a paragraph with these layout characteristics:

- It is absolutely positioned at the bottom of the wrapper.
- It is translated below the wrapper with `translate-y-full`.
- It spans the wrapper's width.
- It is truncated to one line.
- Its complete value remains available through the native `title` attribute.

Because the message is out of normal flow, it does not increase the field's height when it appears. A stacked form must leave enough vertical space below each wrapper so the message does not overlap the next field. The source comments identify approximately 20 pixels of clear space as the intended minimum, such as a spacing token equivalent to `gap-[var(--spacing-system-lf)]`.

The layout also assumes the wrapper is already a box when the message arrives. Without that stable box, a transition from no message to a message can change how parent spacing is applied.

## The errorSlot Layout Contract

`errorSlot` is a layout-stability flag. It should be set when a caller has an `error` prop path, including cases where the current value is `undefined`, and the status message may arrive later.

With `errorSlot` enabled, the wrapper is created on the first render. When the message later changes from empty to non-empty, the wrapper does not switch from no element or `display: contents` to a positioned box. Parent layout therefore remains stable.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> StableBox: errorSlot is true
    Initial --> NoChrome: no label, error, or errorSlot
    NoChrome --> PositionedBox: error becomes non-empty
    PositionedBox --> NoChrome: error becomes empty
    StableBox --> MessageVisible: error becomes non-empty
    MessageVisible --> StableBox: error becomes empty
    StableBox --> StableBox: parent spacing remains attached to box
```

Use `errorSlot` when the control's surrounding layout must not move as validation state changes. Do not enable it merely to make a message visible; a non-empty `error` already renders the message.

## Label Variants and Required State

The default label variant is the converged form-label scale used by the shared `Field` component. The `large` variant is intended for screens whose design calls for body-scale field titles, such as a large creation form.

The component deliberately keeps the default small. Callers should opt into `large` only when the surrounding screen design requires it, rather than using label size as a proxy for validation state or control importance.

The `required` prop changes only the label presentation. It does not validate the child and does not add required semantics to the control.

## Component Interaction

```mermaid
flowchart LR
    Props["FieldWrapperProps"] --> Decision["Rendering decision"]
    Decision --> Layout["Wrapper layout"]
    Props --> LabelProps["Label configuration"]
    LabelProps --> Label["Label"]
    Props --> RequiredState["required flag"]
    RequiredState --> Required["RequiredMark"]
    Props --> StatusState["error and errorVariant"]
    StatusState --> Status["Positioned status paragraph"]
    Children["children"] --> Layout
    Layout --> Output["Rendered field surface"]
    Label --> Output
    Required --> Output
    Status --> Output
```

The child is always rendered exactly as supplied. Ui Field Wrapper does not clone it, inject control props, or intercept events. This keeps the wrapper compatible with native inputs, custom selectors, chip groups, date controls, and other composite controls.

## Typical Usage Pattern

A single control with a native label association can use the following pattern:

```tsx
<FieldWrapper
  label="Display name"
  htmlFor="display-name"
  required
  error={displayNameError}
  errorSlot
>
  <Input id="display-name" required={Boolean(displayNameError)} />
</FieldWrapper>
```

For a grouped control, point the group at the generated label identifier:

```tsx
<FieldWrapper label="Platforms" htmlFor="platforms" errorSlot>
  <div aria-labelledby={fieldLabelId('platforms')}>
    {/* Grouped options */}
  </div>
</FieldWrapper>
```

The examples illustrate the contract rather than prescribing a particular form library. The caller remains responsible for choosing the control identifier, managing validation state, and applying semantic attributes to the control.

## Data and Layout Flow

```mermaid
flowchart TD
    Input["Caller props and child control"] --> Normalize["Apply defaults"]
    Normalize --> ChromeCheck["Determine hasChrome"]
    ChromeCheck --> WrapperShape["Choose fragment, contents, or box"]
    WrapperShape --> LabelStep["Optionally create labelled Label"]
    LabelStep --> ChildStep["Render unchanged children"]
    ChildStep --> StatusCheck["Check error text"]
    StatusCheck -->|"Empty"| FieldOutput["Field output without message"]
    StatusCheck -->|"Present"| StatusStep["Add truncated positioned message"]
    StatusStep --> FieldOutput
```

No network request, context lookup, persistence operation, or asynchronous effect occurs in this module. Its behavior is deterministic for a given set of props and child content.

## Styling and Layout Contracts

The implementation relies on shared design-system classes and primitives:

- `cn` combines the conditional layout and status classes with caller-provided classes.
- `relative` establishes the positioning context for the status paragraph.
- `flex w-full flex-col` creates the normal field box.
- `mb-1` separates the label from the child control.
- `truncate` limits the status message to one line.
- The `text-ods-*` classes select design-system status colors.

Callers should account for the out-of-flow message when stacking multiple fields. The wrapper does not reserve the message height itself. If a form has no gap below the wrapper, the message can overlap the following control.

## Integration Boundaries

Ui Field Wrapper is intentionally narrow. Its integration boundaries are:

- **Shared library boundary:** The implementation comes from `@flamingo-stack/openframe-frontend-core`, pinned in this application through the library artifact recorded for the frontend.
- **Control boundary:** The child owns input behavior, values, validation semantics, focus management, and control-specific accessibility.
- **Label boundary:** The shared `Label` primitive owns label rendering and label variant behavior.
- **Required-state boundary:** `RequiredMark` owns the visual required indicator; the child owns the semantic required state.
- **Layout boundary:** The parent form owns inter-field spacing and must provide room for out-of-flow status text.

## Usage Guidance

### Recommended Practices

- Supply `htmlFor` whenever the label should name one native control.
- Use `fieldLabelId` for composite or grouped controls that need `aria-labelledby`.
- Pass `errorSlot` when the error prop can change after the initial render and parent layout must remain stable.
- Set the child control's semantic required state separately from the wrapper's visual `required` prop.
- Provide enough vertical spacing below each wrapper for the status message.
- Use `labelVariant="large"` only when the screen design calls for the larger scale.
- Keep status messages concise because they are intentionally displayed on one line.

### Practices to Avoid

- Do not expect `required` on the wrapper to validate or modify the child control.
- Do not omit `htmlFor` when the visible label is intended to name a single control.
- Do not rely on the status message to expand the layout box.
- Do not place adjacent fields with no vertical clearance when errors may appear.
- Do not use `errorSlot` as a replacement for supplying the actual `error` text.
- Do not assume the forwarded ref points to the input; it points to the wrapper `div` when one is rendered.

## Testing Considerations

Tests for Ui Field Wrapper should verify observable rendering and accessibility contracts rather than implementation details:

1. Children render without a wrapper when no chrome or class name is supplied.
2. A custom class name creates a `display: contents` wrapper in the no-chrome case.
3. A label is rendered only when label text is supplied.
4. `htmlFor` is applied to the label and the generated `-label` identifier is stable.
5. `errorVariant` selects each supported status color class.
6. An error message is truncated and exposes its full text through `title`.
7. `errorSlot` creates a stable box before an error message appears.
8. `required` renders the visual marker without changing child control props.
9. `labelVariant="large"` reaches the shared label primitive.
10. The forwarded reference resolves to the generated wrapper when box or contents mode is active.

## Summary

Ui Field Wrapper is the shared field-chrome primitive for OpenFrame forms. It standardizes label presentation, label-to-control naming, required-field visuals, and non-disruptive status feedback while leaving control behavior to the child. Its most important layout contract is that status messages are positioned outside normal flow, and its most important stability feature is `errorSlot`, which preserves the wrapper box before delayed validation feedback appears.
