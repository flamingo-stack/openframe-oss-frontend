# Ui Field

The Ui Field module provides the shared form-field shell used by OpenFrame frontend applications. It combines a visible label, optional contextual help, required-state presentation, a render-prop control slot, and an accessible inline validation message. The module is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository through the frontend core package.

The central design goal is consistent field geometry and reliable label-to-control accessibility. Controls are supplied through a required render function so the generated accessibility attributes are applied to the actual input, select, or textarea element.

## Module Scope

The Ui Field module contains three public TypeScript definitions from `openframe-frontend-core/src/components/ui/field.tsx`:

| Definition | Role |
| --- | --- |
| `Field` | React client component that renders the complete field layout. |
| `FieldProps` | Configuration contract for labels, hints, validation, and render content. |
| `FieldRenderProps` | Accessibility and identity props that the render function must spread onto the control. |

The implementation also composes the shared `Label`, `InfoHint`, and `RequiredMark` primitives from the same UI component family. Those primitives are implementation dependencies of `Field`, not additional exports from this module.

## Architecture Overview

`Field` is a presentational boundary between form state and a concrete form control. The parent owns the value, event handlers, and validation state. `Field` owns field identity, label association, layout, and announcement metadata.

```mermaid
flowchart TD
    Parent["Form or Feature Component"] --> Field["Field Component"]
    Field --> Label["Label Primitive"]
    Field --> Hint["InfoHint Primitive"]
    Field --> Required["RequiredMark Primitive"]
    Field --> Render["Control Render Function"]
    Render --> Control["Input, Select, or Textarea"]
    Field --> Error["Accessible Error Message"]
    Control --> FormState["Form Value and Validation State"]
    FormState --> Parent
```

The component does not fetch data, submit forms, manage field values, or perform validation. It receives an already-computed error string and presents it in a way that is connected to the control.

## Package And Source Boundary

The application-side module is supplied by the OpenFrame frontend core library. The repository ecosystem records the dependency as the preview package version `0.0.977`:

```text
@flamingo-stack/openframe-frontend-core@https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977
```

The verified implementation source is [field.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/field.tsx).

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Package["Frontend Core Package"]
    Package --> Source["Field Implementation"]
    Source --> Label["Label"]
    Source --> Hint["InfoHint"]
    Source --> Mark["RequiredMark"]
```

The source file is marked as a client module because it uses the React `useId` hook. Consumers should therefore use `Field` within a client-rendered component boundary appropriate for their application framework.

## Public Contracts

### `FieldRenderProps`

The render function receives a small, deliberately constrained contract:

```typescript
interface FieldRenderProps {
  id: string;
  'aria-required'?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}
```

| Property | When present | Consumer responsibility |
| --- | --- | --- |
| `id` | Always | Apply it to the actual form control. This is the value used by the label's `htmlFor`. |
| `aria-required` | When `required` is true | Spread it onto the control so required state is available to assistive technology. |
| `aria-invalid` | When `error` is truthy | Spread it onto the control so the invalid state is announced. |
| `aria-describedby` | When `error` is truthy | Spread it onto the control so it references the rendered error paragraph. |

### `FieldProps`

```typescript
interface FieldProps {
  label: string;
  hint?: ReactNode;
  required?: boolean;
  children: (props: FieldRenderProps) => ReactNode;
  error?: string | null;
  labelExtras?: ReactNode;
  labelEnd?: ReactNode;
}
```

| Property | Meaning | Layout behavior |
| --- | --- | --- |
| `label` | The field's accessible and visible name. | Rendered through `Label`. |
| `hint` | Optional definition or explanatory content. | Rendered inside `InfoHint` beside the label and kept out of normal text flow. |
| `required` | Declares that the control is required. | Renders `RequiredMark` and adds `aria-required` to the control. |
| `children` | Required render function for the concrete control. | Receives `FieldRenderProps`; the result is rendered in the control slot. |
| `error` | Validation message, or `null` when there is no error. | Renders an alert paragraph and adds invalid-state metadata to the control. |
| `labelExtras` | Inline content such as an AI badge or confidence chip. | Stays in the label row to preserve grid alignment. |
| `labelEnd` | Right-aligned content such as a character counter or keyboard shortcut. | Occupies the end of the same label row through an auto margin. |

## Rendered Structure

At runtime, `Field` renders a vertical wrapper with three logical regions:

1. A label row containing the label, required mark, hint, extras, and optional right-aligned content.
2. A control region with a small top padding adjustment.
3. An optional error paragraph with an `id` and `role="alert"`.

```mermaid
flowchart TD
    Wrapper["Field Vertical Wrapper"] --> Row["Label Row"]
    Row --> Label["Label and Required Mark"]
    Row --> Hint["Optional InfoHint"]
    Row --> Extras["Optional Label Extras"]
    Row --> End["Optional Label End"]
    Wrapper --> ControlRegion["Control Region"]
    ControlRegion --> Control["Rendered Form Control"]
    Wrapper --> ErrorRegion["Conditional Error Region"]
    ErrorRegion --> ErrorText["Alert Error Paragraph"]
```

The label row remains a single visual line. In particular, hints are presented through the hover hint primitive instead of adding explanatory text beneath the label. This prevents fields in a grid from acquiring different control baselines.

## Accessibility Flow

The component generates a stable identity for each mounted instance with `useId`. It derives a second identifier by appending `-error` for the validation message.

```mermaid
sequenceDiagram
    participant Consumer as "Consumer"
    participant Field as "Field"
    participant Control as "Form Control"
    participant Assistive as "Assistive Technology"
    Consumer->>Field: "Provide label, state, and render function"
    Field->>Field: "Generate control id and error id"
    Field->>Consumer: "Invoke children with FieldRenderProps"
    Consumer->>Control: "Spread id and ARIA props"
    Field->>Control: "Associate label through htmlFor"
    Field->>Control: "Reference error through aria-describedby"
    Control->>Assistive: "Expose name, required state, and validity"
    Field->>Assistive: "Announce error with role alert"
```

The association works as follows:

- `controlId` is assigned to the control through `FieldRenderProps.id`.
- The `Label` receives `htmlFor={controlId}`, so activating the label focuses the control.
- A required field receives `aria-required={true}`. The visible required mark is not relied on as the only indicator because a symbol alone carries no semantic meaning for assistive technology.
- A field with an error receives `aria-invalid={true}` and `aria-describedby={errorId}`.
- The error paragraph uses the matching `errorId` and `role="alert"`, allowing both the reference and the live announcement to identify the validation message.

## Data And State Flow

`Field` has no internal form-value state. Its only generated state is the control identifier. All business state flows into the component through props, while control behavior flows out through the render function.

```mermaid
flowchart LR
    Form["Form State"] --> Values["Value, Handlers, and Error"]
    Values --> Props["Field Props"]
    Props --> Field["Field"]
    Field --> Metadata["Generated Id and ARIA Metadata"]
    Metadata --> Control["Concrete Control"]
    Control --> Events["User Events"]
    Events --> Form
```

This separation lets the same field shell support different control implementations without coupling the shell to a form library. A consumer can pass a native input, a custom select, or another control as long as it accepts and applies the render props.

## Typical Usage Pattern

The required render function is the intended usage pattern. It prevents a label from pointing to an element that does not exist and makes accessibility propagation explicit.

```tsx
<Field label="Display name" required error={nameError}>
  {(field) => <Input {...field} value={name} onChange={setName} />}
</Field>
```

For a control with supporting label content, keep that content in the label row:

```tsx
<Field
  label="Summary"
  labelExtras={<AIGeneratedBadge />}
  labelEnd={<span>{characterCount}</span>}
>
  {(field) => <Textarea {...field} value={summary} onChange={setSummary} />}
</Field>
```

The exact control component and form-state API are supplied by the consuming feature. The important invariant is that `field` is spread onto the actual control rather than onto a wrapper.

## Validation And Error Handling

The `error` prop is presentation-oriented:

- `undefined`, `null`, or an empty value produces no error region and no invalid ARIA attributes.
- A truthy string produces one error paragraph.
- The control points to that paragraph through `aria-describedby`.
- The paragraph is announced with `role="alert"` and uses the design-system error text classes.

`Field` does not decide whether a value is valid and does not transform error messages. Validation should remain in the parent form or feature layer, which then passes the resulting message to `Field`.

## Layout Invariants

The implementation deliberately protects alignment in multi-column forms:

- The field wrapper uses a vertical flex layout with the system extra-extra-small gap.
- The label row uses horizontal flex alignment and a fixed inter-item gap.
- The control region uses top padding rather than an additional label or spacer row.
- `labelExtras` is rendered beside the label, not below the control.
- `labelEnd` is pushed to the right with `margin-left: auto` and cannot shrink.
- The component does not stretch the field to the height of a neighboring field and does not use bottom alignment to compensate for another field's error text.

These rules ensure that a field with a hint, badge, or counter keeps the same control baseline as a neighboring field without those additions.

## Component Interaction Process

```mermaid
flowchart TD
    Start["Receive Field Props"] --> Generate["Generate Control Id"]
    Generate --> Build["Build Render Props"]
    Build --> RenderLabel["Render Label Row"]
    RenderLabel --> RenderControl["Invoke Render Function"]
    RenderControl --> Apply["Consumer Applies Props to Control"]
    Apply --> HasError{{"Error Present?"}}
    HasError -->|"No"| Finish["Complete Field"]
    HasError -->|"Yes"| RenderError["Render Linked Alert Message"]
    RenderError --> Finish
```

## Integration Guidance

Use the Ui Field module when a feature needs a labeled form control with consistent spacing and accessibility behavior. Prefer it over hand-built label rows when the control participates in a grid or shared form layout.

When extending or consuming the module:

1. Keep `children` as a render function and spread every received prop onto the real control.
2. Do not replace the generated `id` unless the field contract is intentionally redesigned.
3. Treat `required` and `error` as semantic state, not merely visual decoration.
4. Put badges, confidence indicators, and character counters in `labelExtras` or `labelEnd` so they do not change control positioning.
5. Keep validation and form state outside `Field`.
6. Reuse the existing label and hint primitives rather than duplicating their presentation in feature code.

## Boundaries And Non-Responsibilities

The Ui Field module does not provide:

- Form submission or persistence.
- Value management or event normalization.
- Schema validation.
- Async validation or server requests.
- Choice lists, date selection, or text editing behavior.
- Error aggregation across multiple fields.
- Application-specific navigation or routing.

Those concerns belong to the consuming feature and its form or data layer. The module's responsibility ends at rendering a consistent, accessible field boundary around the supplied control.

## Maintenance Notes

Changes to this module can affect every form that consumes the frontend core package. In particular, preserve these compatibility points when modifying it:

- Maintain the render-prop contract and its accessibility properties.
- Keep the generated label and error identifiers paired.
- Preserve the single-row label geometry.
- Ensure errors remain both referenced by the control and announced to assistive technology.
- Avoid introducing layout behavior that depends on the height of sibling fields.
- Update the frontend core package version in consuming applications when the published contract changes.
