# Field Ui

The Field Ui module provides accessible, reusable form-field primitives for the OpenFrame frontend. It comes from the `@flamingo-stack/openframe-frontend-core` package and is consumed by the frontend application through the shared UI component library.

The module has two cooperating primitives:

- `Field` provides a controlled label, hint, generated control identifier, required state, validation state, and render-prop contract.
- `FieldWrapper` provides an optional wrapper around an existing control, including label chrome, required-mark presentation, validation messages, layout behavior, and helper identifiers.

Together, these primitives standardize field geometry and accessibility without coupling the field shell to a particular input, select, textarea, chip group, or custom control.

## Package And Source

| Item | Value |
| --- | --- |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | `apps/web` in OpenFrame OSS Frontend |
| Field implementation | [field.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/field.tsx) |
| Wrapper implementation | [field-wrapper.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/field-wrapper.tsx) |

The frontend pins the package to the package-preview version recorded for the application dependency graph. The implementation documented here is the library code assembled at runtime, rather than a duplicate implementation in this repository.

## Architecture Overview

`Field` is the higher-level form primitive. It owns the control identifier and passes accessibility properties into the caller's control through a required render function. `FieldWrapper` is the compositional shell for controls that either already own their input rendering or need wrapper-specific layout behavior.

```mermaid
flowchart TD
    Consumer["Form Consumer"] --> Field["Field"]
    Consumer --> Wrapper["FieldWrapper"]
    Field --> Label["Label and Required Mark"]
    Field --> Hint["Optional Info Hint"]
    Field --> RenderControl["Render-Prop Control"]
    Field --> InlineError["Inline Alert Error"]
    Wrapper --> WrapperLabel["Optional Label"]
    Wrapper --> WrappedControl["Existing Control"]
    Wrapper --> WrapperError["Positioned Status Message"]
    Field --> Accessibility["Generated Accessibility Props"]
    Wrapper --> HelperIds["Label and Error Helper IDs"]
```

## Responsibilities

### Field

`Field` is intended for controls that can accept props from the field primitive. Its `children` property is a required render function, which prevents a label from pointing to an input identifier that was never applied to a real control.

The component performs the following work:

1. Generates a stable control identifier with React's `useId`.
2. Creates a related error identifier by appending `-error` to the control identifier.
3. Builds `FieldRenderProps` for the control.
4. Renders a single-line label row.
5. Places optional hint, label-extra, and label-end content in that same row.
6. Renders the control beneath the label.
7. Renders a validation message with `role="alert"` when an error exists.

The label row intentionally keeps hints and supplementary content out of the field's vertical flow. This preserves consistent control alignment when fields are arranged in columns or grid rows.

### FieldWrapper

`FieldWrapper` is intended for controls that need a surrounding layout and optional field chrome. It accepts `children` as a `ReactNode`, so it can wrap an existing control without requiring that control to participate in a render-prop contract.

The wrapper decides whether it needs a real layout box:

- With no label, error, error slot, or wrapper class, it returns the child directly in a fragment.
- With field chrome, it renders a relative, full-width, vertical flex container.
- With only a class name, it keeps a `contents` wrapper so the caller can control placement without introducing an unnecessary box.

This distinction avoids accidental spacing and alignment changes for unlabelled controls while preserving a stable box when a caller expects a validation message to appear later.

## Component API

### Field Props

| Prop | Type | Purpose |
| --- | --- | --- |
| `label` | `string` | Visible name for the control. It is rendered through `Label`. |
| `hint` | `ReactNode` | Optional definition or supporting information shown through `InfoHint`. |
| `required` | `boolean` | Adds a visual required mark and passes `aria-required` to the control. |
| `children` | `(props: FieldRenderProps) => ReactNode` | Required render function that receives the control identifier and accessibility props. |
| `error` | `string \| null` | Validation message. When present, the control is marked invalid and the message is announced. |
| `labelExtras` | `ReactNode` | Inline content after the label, such as an AI badge or confidence chip. |
| `labelEnd` | `ReactNode` | Right-aligned label-row content, such as a character counter or keyboard shortcut. |

### Field Render Props

`FieldRenderProps` contains the values that must be applied to the actual interactive control:

| Prop | Condition | Meaning |
| --- | --- | --- |
| `id` | Always | Connects the control to the `Field` label. |
| `aria-required` | `required` is true | Communicates required state to assistive technology. |
| `aria-invalid` | `error` is truthy | Communicates that the current value fails validation. |
| `aria-describedby` | `error` is truthy | Points to the generated error message identifier. |

The `fieldControlProps` helper selects these control-facing values from `FieldControlProps`. It is useful for custom controls that receive a larger props object but need to spread only the field accessibility props onto their underlying input element.

### FieldWrapper Props

| Prop | Type | Purpose |
| --- | --- | --- |
| `label` | `string` | Optional label displayed above the child control. |
| `htmlFor` | `string` | Identifier of the control named by the label. |
| `error` | `string` | Optional status message displayed below the child control. |
| `errorVariant` | `error \| warning \| success \| muted` | Selects the status-message color. Defaults to `error`. |
| `errorSlot` | `boolean` | Reserves wrapper-box behavior before an error arrives, preventing layout shifts. |
| `labelVariant` | `default \| large` | Selects the standard or large label scale. |
| `required` | `boolean` | Adds the shared visual required mark. |
| `className` | `string` | Adds classes to the outer wrapper. |
| `children` | `ReactNode` | Existing control or custom field content. |

## Accessibility Model

The two primitives use different but complementary association strategies.

### Render-Prop Association

`Field` generates the identifier and supplies it to the control. The label uses the same identifier through `htmlFor`. When an error exists, the control receives `aria-invalid` and `aria-describedby`, and the error paragraph uses the referenced identifier.

```mermaid
sequenceDiagram
    participant Form as "Form Consumer"
    participant Field as "Field"
    participant Control as "Interactive Control"
    participant Assistive as "Assistive Technology"

    Form->>Field: Provide label, state, and render function
    Field->>Field: Generate control ID and error ID
    Field->>Control: Pass id and ARIA props
    Field->>Assistive: Render label and validation message
    Assistive->>Control: Resolve label and described-by relationships
```

### Wrapper Association

`FieldWrapper` accepts the control identifier through `htmlFor`. Its helper functions provide predictable identifiers for consumers that need to reference the wrapper's label or error explicitly:

- `fieldLabelId(htmlFor)` returns `<htmlFor>-label`.
- `fieldErrorId(htmlFor)` returns `<htmlFor>-error`.

A custom control that cannot be named by a native label, such as a group of chips, can use the generated label identifier with `aria-labelledby`. A native input can use the generated error identifier with `aria-describedby`.

The required star is presentation only. The control must carry the required semantics through `required` or `aria-required`; the mark itself is hidden from assistive technology by the `RequiredMark` implementation.

## Layout And Error Behavior

### Field Layout

`Field` uses a vertical layout with a compact gap between the label row, control, and error. The label row is a horizontal flex container. `labelEnd` receives automatic left margin so counters and shortcuts remain aligned to the right edge.

The error is in normal flow. This makes the validation message part of the field's height and ensures that screen readers can encounter it in the same structural location as the field.

### FieldWrapper Layout

`FieldWrapper` uses a relative vertical flex box when it has visible chrome. Its error message is absolutely positioned at the bottom and translated below the wrapper. Consequently, the message does not increase the field's height after it appears.

This behavior requires surrounding layout space. A form that stacks wrapper-based fields should leave roughly one line of vertical gap so the message does not overlap the next control. Callers that know an error may arrive later should set `errorSlot` from the first render. Without it, an unlabelled wrapper can change from a non-box arrangement to a box when an error appears, shifting surrounding layout.

## Rendering Flows

### Standard Controlled Field

```mermaid
flowchart TD
    Start["Receive Field Props"] --> Generate["Generate Control and Error IDs"]
    Generate --> Build["Build FieldRenderProps"]
    Build --> LabelRow["Render Label Row"]
    LabelRow --> Invoke["Invoke Render Function"]
    Invoke --> Control["Render Control with Props"]
    Control --> HasError{{"Has Error?"}}
    HasError -->|"Yes"| Error["Render Alert Error"]
    HasError -->|"No"| Done["Finish Field"]
    Error --> Done
```

### Wrapped Existing Control

```mermaid
flowchart TD
    Start["Receive FieldWrapper Props"] --> Chrome{{"Has Label, Error, Slot, or Class?"}}
    Chrome -->|"No"| Direct["Return Child Directly"]
    Chrome -->|"Yes"| Box["Render Relative Field Box"]
    Box --> LabelCheck{{"Has Label?"}}
    LabelCheck -->|"Yes"| Label["Render Label and Required Mark"]
    LabelCheck -->|"No"| Child["Render Child"]
    Label --> Child
    Child --> ErrorCheck{{"Has Error?"}}
    ErrorCheck -->|"Yes"| Status["Render Positioned Status Message"]
    ErrorCheck -->|"No"| Finish["Finish Wrapper"]
    Status --> Finish
    Direct --> Finish
```

## Usage Guidance

Use `Field` when:

- The component can pass `id` and ARIA properties to its actual input element.
- A field needs a generated label association.
- Validation should participate in normal document flow.
- Label hints, badges, or counters need to stay in the label row.

Use `FieldWrapper` when:

- The control already owns its rendering and cannot use a render function.
- The field is a composite control or group that needs explicit label and error IDs.
- The caller needs status variants such as warning, success, or muted.
- The caller needs wrapper-specific placement or stable error-slot geometry.

For either primitive, keep required semantics on the interactive control, not only on the visible mark. For custom controls, apply the received or derived accessibility attributes to the element that actually receives keyboard input and user value changes.

## Relationship To Neighboring UI Primitives

The module composes with shared UI primitives rather than replacing them:

- `Label` supplies label typography and association behavior.
- `RequiredMark` supplies the shared visual required convention.
- `InfoHint` supplies hover-based field definitions without adding a second label line.
- `cn` merges conditional class names.

Those dependencies are implementation details of the shared library. Consumers should treat `Field` and `FieldWrapper` as the public field-level API and should not recreate their label, error, or required-mark conventions independently.

## Operational Considerations

- A render-prop control must spread `FieldRenderProps` onto the real input, select, textarea, or equivalent interactive element.
- A custom component should use `fieldControlProps` when it needs to forward only field-related attributes.
- A `FieldWrapper` label is only a true native association when `htmlFor` matches the child control's identifier.
- `FieldWrapper` error text is truncated to one line and preserves the full message in the native title tooltip.
- Wrapper error messages are positioned out of flow, so parent spacing must account for the hanging message.
- Avoid adding a second label row around `Field`; putting supplementary content beneath the control changes field heights and can misalign grid siblings.

## Summary

Field Ui establishes a consistent contract for accessible labels, validation state, required semantics, and field alignment. `Field` is the preferred render-prop primitive for controls that accept generated accessibility props. `FieldWrapper` is the flexible adapter for existing or composite controls that need optional visual chrome and explicit layout control.
