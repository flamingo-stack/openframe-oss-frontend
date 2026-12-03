# Ui Input

The Ui Input module provides the shared, typed text-entry control used by OpenFrame frontend applications. It is implemented in the OpenFrame Frontend Core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The module centers on `InputProps`, the public prop contract for the exported `Input` component. The component combines native HTML input behavior with OpenFrame field layout, adornments, validation feedback, loading-scope presentation, and a dedicated range-slider mode.

## Module Position

The Ui Input module is a presentation-layer primitive. It does not perform network requests, persist values, or submit forms. Callers own the input value, event handlers, validation decisions, and form lifecycle. The component owns the visual and interaction contract around that native input.

```mermaid
flowchart LR
    Caller["Feature or form caller"] --> Input["Input component"]
    Input --> Native["Native HTML input"]
    Input --> Field["Field wrapper and label"]
    Input --> Feedback["Validation and status feedback"]
    Input --> Loading["Loading scope presentation"]
    Input --> Theme["OpenFrame design tokens"]
```

## Source And Ownership

- **Library:** OpenFrame Frontend Core
- **Source file:** `openframe-frontend-core/src/components/ui/input.tsx`
- **Source:** [Input implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/input.tsx)
- **Public core identity:** `openframe-oss-lib.openframe-frontend-core.src.components.ui.input::InputProps`
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`

The implementation is a client component and uses React's `forwardRef`, allowing callers to retain a reference to the underlying `HTMLInputElement`.

## Public Contract

`InputProps` extends `InputHTMLAttributes<HTMLInputElement>`. Consequently, standard native input properties such as `value`, `defaultValue`, `onChange`, `onBlur`, `name`, `id`, `disabled`, `placeholder`, `type`, and `ref` remain available. The module adds the following presentation and state properties:

| Prop | Type | Purpose |
| --- | --- | --- |
| `invalid` | `boolean` | Forces the invalid border and focus-ring treatment. Defaults to `false`. |
| `startAdornment` | `ReactNode` | Content rendered before the input value. |
| `endAdornment` | `ReactNode` | Content rendered after the input value when no pending action is active. |
| `label` | `string` | Label displayed above the field and used to wrap field feedback. |
| `labelVariant` | `'default' \| 'large'` | Selects the label scale passed to the field wrapper. |
| `error` | `string` | Status or validation message displayed below the input. |
| `errorVariant` | `'error' \| 'warning' \| 'success' \| 'muted'` | Controls the message color. Error and warning variants also participate in invalid styling when a message exists. Defaults to `'error'`. |
| `pending` | `boolean` | Shows an end-position spinner while an action involving the current value is in progress. |
| `loading` | `boolean` | Deprecated alias for `pending`; it is combined with `pending`. |
| `userValue` | `boolean` | Prevents loading-scope value skeleton replacement for values entered by a person, such as search text. |
| `density` | `'field' \| 'cell'` | Chooses the normal form-field presentation or the compact table-cell presentation. Defaults to `'field'`. |
| `className` | `string` | Adds caller classes to the outer field surface. |
| `type` | `string` | Selects native input behavior. The special value `'range'` activates slider rendering. |

## Component Structure

For ordinary input types, the component builds a layered field:

1. `FieldWrapper` provides the optional label and status-message region.
2. `Label` supplies the interactive field surface and focus-within styling.
3. An optional start-adornment wrapper renders caller content before the input.
4. The native input remains the value and event boundary.
5. A loading skeleton can temporarily represent the value while the input remains mounted.
6. A pending spinner or end-adornment wrapper renders after the input.

Keeping the native input mounted during loading is important: it preserves focus, references, and form registration while its visible value area is replaced by a skeleton.

```mermaid
flowchart TD
    Wrapper["FieldWrapper"] --> Label["Label field surface"]
    Label --> Start["Optional start adornment"]
    Label --> Value["Native input value"]
    Label --> EndState{{"Pending action?"}}
    EndState -->|"Yes"| Spinner["Loading spinner"]
    EndState -->|"No"| End["Optional end adornment"]
    Wrapper --> Message["Status message"]
```

## Rendering Modes

### Standard Field Mode

The default `density` is `field`. The field uses the normal input height, horizontal padding, rounded surface, border, and OpenFrame typography. It responds to hover, active, focus, disabled, and invalid states through design-token classes.

### Cell Density

When `density="cell"`, the field is compact enough to sit inside a table row. It uses a 32px height, smaller body typography, reduced padding, transparent default borders and background, and an accent border on focus. The native input behavior remains unchanged.

### Range Mode

When `type="range"`, the component takes a separate rendering path:

- The input is rendered as a clean slider track.
- Custom WebKit and Firefox thumb styling is applied.
- Disabled sliders become non-interactive and semi-transparent.
- Adornments, the field surface, and the normal input border are not rendered.
- If `label` is supplied, the slider is still placed inside `FieldWrapper` so its label and status message remain available.

```mermaid
flowchart TD
    Start["Input receives type"] --> Range{{"type is range?"}}
    Range -->|"Yes"| Slider["Render range slider"]
    Range -->|"No"| Surface["Render labeled field surface"]
    Slider --> LabelCheck{{"Label supplied?"}}
    LabelCheck -->|"Yes"| SliderWrapper["Wrap slider with FieldWrapper"]
    LabelCheck -->|"No"| SliderOnly["Return slider directly"]
    Surface --> FieldOutput["Return FieldWrapper with input surface"]
```

## Validation And Status Behavior

The component computes an effective invalid state from two sources:

- `invalid={true}` always marks the field invalid.
- A truthy `error` marks the field invalid only for `errorVariant="error"` or `errorVariant="warning"`.

`success` and `muted` messages are informational. They can be displayed below the field without painting the field's invalid border.

The presence of the `error` property itself is also tracked. This means callers can intentionally provide an error slot contract even when the current error message is `undefined`; the field wrapper receives that information through `errorSlot`.

```mermaid
flowchart TD
    Explicit["invalid prop"] --> Invalid["Effective invalid state"]
    Message["error message"] --> Variant{{"Error or warning variant?"}}
    Variant -->|"Yes"| Invalid
    Variant -->|"No, success or muted"| Informational["Informational message only"]
    Invalid --> Border["Error or warning border and focus treatment"]
    Informational --> Feedback["Status message below field"]
```

## Loading And Pending States

These states have different meanings and should not be treated as interchangeable.

### Pending Action

`pending` represents an operation involving the value, such as checking what a person typed. While pending:

- A spinner is rendered at the end of the field.
- `endAdornment` is suppressed so the spinner has a single, unambiguous position.
- The input remains a normal interactive input unless native props such as `disabled` say otherwise.

`loading` is retained as a deprecated compatibility prop and is logically ORed with `pending`.

### Loading Scope

A loading scope represents the field's own page or form loading state. When the loading scope is active and `userValue` is false:

- The field surface, label, and adornments remain rendered.
- The visible value area becomes `FieldValueSkeleton`.
- The native input stays mounted but is hidden, avoiding re-registration when loading ends.
- The placeholder is not shown over the skeleton.

When `userValue` is true, the entered value is drawn as-is even inside a loading scope. This is intended for search and filter controls where hiding a person's query would make the interface confusing.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Input as "Input"
    participant Scope as "Loading scope"
    participant Native as "Native input"
    Caller->>Input: Set pending or enter loading scope
    Input->>Scope: Read loading state
    alt Pending action
        Input-->>Caller: Show spinner and hide end adornment
        Input->>Native: Keep value input available
    else Loading scope with no user value
        Input-->>Caller: Show value skeleton
        Input->>Native: Keep mounted and hide visually
    else Loading scope with user value
        Input->>Native: Keep typed value visible
    end
```

## Adornments And Interaction

Adornments are passed through as `ReactNode`, so the caller controls their content and behavior. The component supplies the surrounding layout and baseline visual treatment:

- Start and end adornments do not shrink.
- Adornment text and icons use secondary text styling by default.
- Focus changes adornment emphasis to the accent color.
- Invalid fields change adornment emphasis to the error color.
- The end adornment is replaced by the pending spinner while `pending` or deprecated `loading` is active.
- Disabled-state styling is scoped to direct adornment wrappers and their icons, preventing the field from repainting nested caller-owned content unintentionally.

Because the outer surface is cursor-text and wraps the native input, clicking the field surface directs interaction toward the input. Caller-supplied buttons or controls inside adornments should retain their own event and accessibility behavior.

## Styling And Design-System Integration

The component uses shared OpenFrame classes and helpers rather than embedding independent theme values. Its visual contract is assembled from:

- `cn` for conditional class composition.
- Input height and radius constants from `input-styles`.
- OpenFrame design tokens for borders, surfaces, text, accents, warnings, errors, and disabled states.
- Responsive icon sizing for adornments and the pending spinner.
- Native autofill overrides so browser autofill keeps the OpenFrame text and caret colors.

The `className` prop is applied to the outer field surface for contextual customization. Native input classes are controlled by the component so layout, typography, disabled behavior, touch interaction, and autofill behavior remain consistent.

## Data And Control Flow

The module is intentionally controlled by its caller. A typical flow is:

1. A feature renders `Input` with native input props and optional presentation props.
2. The browser dispatches native events from the underlying input.
3. The caller updates controlled state or reads the submitted form value.
4. The caller decides whether validation, pending work, or loading-scope state should be shown.
5. `Input` derives its visual state and renders the corresponding field surface.

```mermaid
flowchart LR
    State["Caller state"] --> Props["Input props"]
    Props --> Derive["Derive invalid, pending, density, and scope state"]
    Derive --> Render["Render field surface"]
    Render --> Event["Native input event"]
    Event --> State
    Render --> Feedback["Label, adornment, skeleton, spinner, or status message"]
```

## Accessibility And Integration Considerations

The component delegates native input semantics to `HTMLInputElement` and accepts the normal native attributes. Integrators should therefore:

- Provide a meaningful `label` or an accessible name through the surrounding form and native labeling attributes.
- Use `disabled` when the field must not accept interaction; `pending` alone does not disable editing.
- Use `invalid` and `error` consistently with the form's validation model.
- Ensure custom adornments have accessible names when they convey meaning or provide actions.
- Preserve the forwarded ref when a form library, focus manager, or imperative focus action requires the native input element.
- Prefer `pending` over the deprecated `loading` prop for new code.

The range path is also a native input, so callers should provide the appropriate range attributes such as `min`, `max`, `step`, and an accessible label when those values are required by the interaction.

## Maintenance Notes

When modifying the component, preserve these invariants:

- Keep the native input mounted during loading-scope presentation.
- Do not let informational `success` or `muted` messages create invalid borders.
- Keep pending spinner precedence over `endAdornment`.
- Preserve the dedicated range rendering path because range controls do not share the text-field surface contract.
- Keep disabled styling scoped so caller-owned nested adornment content retains its own appearance.
- Maintain compatibility for `loading` until its consumers have migrated to `pending`.

The Ui Input module has one documented core public type, `InputProps`, but its implementation also exports the `Input` component that realizes that contract at runtime.