# Chat Playbook Choice Control

The Chat Playbook Choice Control is a client-side React control from the OpenFrame Frontend Core library. It renders the selectable options for a playbook question inside chat and reports the current selection through the shared playbook-field contract.

The control supports both single-choice and multi-choice questions. A single-choice question replaces the current selection when an option is clicked. A multi-choice question toggles individual options while preserving the other selected values.

## Module Scope

The Chat Playbook Choice Control is implemented by `PlaybookChoiceControl` in the OpenFrame OSS Library and is run by the `apps/web` application in this repository. The component is intentionally focused on presentation and selection semantics. It does not fetch options, persist answers, submit a playbook, or communicate with NATS directly.

Source implementation: [OpenFrame OSS Library: playbook-choice-control.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-choice-control.tsx)

## Responsibilities

The component has four primary responsibilities:

- Derive the question label from the supplied playbook field.
- Render the field options as compact filter pills.
- Reflect the selected options in the UI.
- Emit a new ordered option array through `onChange` when the user selects or deselects an option.

The surrounding playbook and chat modules remain responsible for field orchestration, answer storage, validation, submission, and rendering the complete playbook run.

## Architecture Overview

```mermaid
flowchart TD
    ChatPlaybookField["Chat Playbook Field"] -->|"PlaybookFieldProps"| PlaybookChoiceControl["Playbook Choice Control"]
    PlaybookChoiceControl -->|"playbookQuestionOf(field)"| Label["Question Label"]
    PlaybookChoiceControl -->|"field.options"| FilterPill["Filter Pills"]
    FilterPill -->|"Click"| Toggle["Selection Toggle"]
    Toggle -->|"onChange(nextValue)"| ChatPlaybookField
    PlaybookChoiceControl -->|"ChatPlaybookOption"| PlaybookProtocol["Chat Playbook Protocol"]
```

The module sits at the boundary between the chat playbook model and the interactive UI:

- The playbook protocol supplies option values and labels through `ChatPlaybookOption`.
- `PlaybookFieldProps` supplies the field, current value, disabled state, and change callback.
- `playbookQuestionOf` supplies the user-facing question text.
- `FilterPill` provides the option interaction and selected-state presentation.
- `Label` provides the accessible question label.

## Component API

### `PlaybookChoiceControl`

`PlaybookChoiceControl` accepts the shared `PlaybookFieldProps` object:

| Property | Role in the control |
| --- | --- |
| `field` | Provides the question metadata, the `many` selection mode, and the available options. |
| `value` | Contains the currently selected `ChatPlaybookOption` objects. |
| `disabled` | Prevents option interaction when the surrounding playbook UI is not editable. |
| `onChange` | Receives the complete next selection after each user action. |

The component does not mutate `value`. It constructs a new array and passes that array to `onChange`.

### Field And Option Data

The implementation uses the following field information:

- `field.many` determines whether multiple selections are allowed.
- `field.options` supplies the choices. If options are absent, the control renders the question label without option pills.
- `option.value` is the stable identity used for selection matching and the React key.
- `option.label` is the visible text shown in each filter pill.

The current selection is represented as an array of options rather than an array of raw values. Internally, the component creates a set of option values to make selected-state checks straightforward.

## Selection Behavior

### Single-Choice Questions

When `field.many` is false, clicking any option emits an array containing only that option. The previous selection is therefore replaced, even if a different option was already selected.

This gives single-choice questions radio-like replacement semantics while reusing the filter-pill visual control.

### Multi-Choice Questions

When `field.many` is true, clicking an option has toggle semantics:

- A selected option is removed from the next value.
- An unselected option is appended to the next value.
- Existing selections retain their relative order.

The component determines whether an option is selected by comparing its `value` with the values in the current selection.

### Selection Flow

```mermaid
flowchart TD
    Start["User Clicks Option"] --> ReadMode["Read field.many"]
    ReadMode --> ManyQuestion{{"Multiple Selection?"}}
    ManyQuestion -->|"No"| Replace["Create Array With Clicked Option"]
    ManyQuestion -->|"Yes"| IsPicked{{"Option Already Selected?"}}
    IsPicked -->|"Yes"| Remove["Filter Option From Current Value"]
    IsPicked -->|"No"| Append["Append Option To Current Value"]
    Replace --> Emit["Call onChange(nextValue)"]
    Remove --> Emit
    Append --> Emit
    Emit --> Render["Parent Re-renders With New Value"]
```

## Render Structure

The rendered structure has two logical regions:

1. A group container with an accessible relationship to the question label.
2. A flexible option row containing one `FilterPill` per available option.

The group uses a generated identifier from React `useId`. That identifier is assigned to the `Label` and referenced by the group through `aria-labelledby`, so assistive technology can associate the option group with its question.

Each option pill receives:

- A stable key derived from `option.value`.
- The visible `option.label`.
- A selected flag based on the current value.
- The disabled flag passed to the control.
- A click handler that applies the single-choice or multi-choice behavior.

## Data Flow

```mermaid
sequenceDiagram
    participant Parent as Playbook Field Host
    participant Control as Choice Control
    participant Pill as Filter Pill
    Parent->>Control: Render field, value, disabled, onChange
    Control->>Control: Build selected value set
    Control->>Control: Derive question label
    Control-->>Pill: Render options with selected state
    Pill->>Control: User clicks an option
    Control->>Control: Calculate next selection
    Control->>Parent: Call onChange(nextValue)
    Parent->>Control: Render updated value
```

The control is controlled by its parent: the source of truth remains the `value` prop. A click does not update local React state. Instead, the callback informs the parent, and the parent supplies the updated selection on the next render.

## Dependency Relationships

```mermaid
flowchart LR
    Protocol["Chat Playbook Protocol"] --> Option["ChatPlaybookOption"]
    FieldProps["Playbook Field Props"] --> Props["PlaybookFieldProps"]
    FieldProps --> Question["playbookQuestionOf"]
    UI["Shared UI Components"] --> Filter["FilterPill"]
    UI --> LabelComponent["Label"]
    Option --> Choice["Playbook Choice Control"]
    Props --> Choice
    Question --> Choice
    Filter --> Choice
    LabelComponent --> Choice
```

The component's direct dependencies are small and cohesive:

- `ChatPlaybookOption` defines the option shape consumed by the toggle handler.
- `PlaybookFieldProps` defines the shared playbook field interface.
- `playbookQuestionOf` centralizes question-label derivation.
- `FilterPill` supplies the selectable visual affordance.
- `Label` supplies the question text and its accessible identifier.
- React `useId` creates a stable identifier suitable for associating the group and label during client rendering.

## State And Invariants

The component maintains no independent selection state. Its important invariants are:

- The rendered selected state is always derived from `value`.
- Single-choice updates contain exactly the clicked option.
- Multi-choice updates either remove one matching value or append one new option.
- Option identity is based on `option.value`, not on the display label or array position.
- The callback receives a new array rather than a mutation of the incoming `value` array.
- The option order is stable unless the parent supplies a differently ordered value.

These invariants make the control predictable when the parent also performs validation, persistence, optimistic updates, or playbook-run transitions.

## Disabled Behavior

The `disabled` prop is passed to every `FilterPill`. The control itself does not create a separate disabled state or alter the current value when disabled. Interaction availability and visual disabled presentation are delegated to the shared pill component.

The parent should use this property while an answer is unavailable for editing, a playbook step is being submitted, or the enclosing chat state requires read-only rendering.

## Accessibility Considerations

The component establishes a labeled group for the choice controls:

- `useId` generates the label identifier.
- `Label` receives that identifier.
- The outer group references the identifier with `aria-labelledby`.
- The question text is derived through the shared playbook field helper rather than duplicated in this component.

Because the option interaction is implemented by `FilterPill`, keyboard behavior, focus styling, and the exact selected-state semantics for the individual controls are provided by that shared UI primitive. Changes to those behaviors should be reviewed in the `FilterPill` implementation as well as here.

## Integration With Chat Playbooks

The Chat Playbook Choice Control is one of the field-specific controls used by the larger chat playbook experience. A field host can select this control when a playbook question supplies discrete options. Text-entry questions and record-oriented questions can use their corresponding field controls instead.

The typical integration sequence is:

1. The chat playbook protocol describes a question and its options.
2. The playbook field host maps that question to `PlaybookChoiceControl`.
3. The host passes the current selected option objects as `value`.
4. The control renders the question and available pills.
5. The user selects or deselects options.
6. The control invokes `onChange` with the next option array.
7. The host stores or validates the answer and supplies the resulting value back to the control.

```mermaid
flowchart TD
    PlaybookMessage["Playbook Message"] --> FieldHost["Playbook Field Host"]
    FieldHost --> ChoiceControl["Chat Playbook Choice Control"]
    ChoiceControl --> User["User Selection"]
    User --> ChangeCallback["onChange(nextValue)"]
    ChangeCallback --> FieldHost
    FieldHost --> AnswerState["Playbook Answer State"]
    AnswerState --> NextStep["Next Playbook Step"]
```

The control does not decide whether the answer is valid or whether the playbook may advance. Those decisions belong to the field host and playbook execution layer.

## Operational Notes

### Rendering And Performance

The component performs a small amount of derived work on each render:

- It builds a set from the selected option values.
- It maps the available options to filter pills.
- It creates a click closure for each rendered option.

There are no network requests, subscriptions, timers, or effects in the component. Performance is therefore primarily determined by the number of options and the shared `FilterPill` implementation.

### Empty Options

If `field.options` is missing or empty, the component still renders the labeled group but produces no option pills. The parent should determine whether that state represents loading, an invalid playbook definition, or an intentionally unanswered field.

### Duplicate Option Values

Option values are treated as identities. The component assumes that a playbook supplies unique `option.value` values. Duplicate values can cause React key collisions and make selection matching ambiguous, so uniqueness should be enforced by the protocol or the playbook field host.

## Testing Guidance

Tests for this module should concentrate on observable behavior:

- The question label is rendered from the field.
- Every supplied option produces a pill with its label.
- The selected option is reflected in the pill state.
- A single-choice click replaces the previous selection.
- A multi-choice click appends an unselected option.
- A second multi-choice click removes the selected option.
- The disabled state is passed to the rendered pills.
- The group is associated with its label through `aria-labelledby`.
- The incoming value is not mutated by a click.

The component does not require network or transport integration tests because it contains no transport or persistence behavior.

## Maintenance Guidelines

When modifying the Chat Playbook Choice Control:

- Preserve the controlled-component contract and keep `value` as the source of truth.
- Continue to compare options by `value`, since labels are presentation text and may not be unique.
- Keep single-choice replacement separate from multi-choice toggle behavior.
- Preserve the generated label relationship for accessibility.
- Avoid adding persistence or playbook progression logic to this presentation control.
- Update the shared playbook field types if the option or field contract changes rather than introducing a local parallel shape.

For broader playbook orchestration, consult the surrounding chat playbook implementation and its host application documentation. This module's verified source is the OpenFrame OSS Library component linked above.
