# Chat Playbook Field Props

The Chat Playbook Field Props module defines the shared contract and label helper used by playbook form controls. It does not render a field or own answer state. Instead, it standardizes the command context, playbook question metadata, current answer, disabled state, and change callback that controls receive.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact, consumed by this repository at the pinned prerelease version `0.0.1124`. Its source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-field-props.ts).

## Purpose and Scope

Chat Playbook Field Props has two responsibilities:

- Define `PlaybookFieldProps`, the props contract shared by playbook input controls.
- Define `playbookQuestionOf`, which converts a field's question into the user-facing label and marks non-required questions as optional.

The module deliberately leaves rendering, answer storage, validation, and submission to neighboring playbook components. This separation lets choice, text, record, and future controls participate in the same form orchestration without duplicating prop definitions or required-field label logic.

## Architecture Overview

The module sits between the chat playbook protocol types and the visual controls that render individual questions. A parent form supplies the props, a field dispatcher forwards them to the control for the field kind, and the control reports immutable answer arrays through `onChange`.

```mermaid
flowchart LR
    Protocol["Chat Playbook Protocol"] --> Props["Playbook Field Props"]
    Props --> Dispatcher["Playbook Field Dispatcher"]
    Dispatcher --> Choice["Choice Control"]
    Dispatcher --> Text["Text Control"]
    Dispatcher --> Record["Record Control"]
    Parent["Playbook Inputs Card"] --> Props
    Choice --> Callback["onChange callback"]
    Text --> Callback
    Record --> Callback
    Callback --> Parent
```

The protocol supplies `ChatPlaybookField` and `ChatPlaybookOption`. The props module imports those types and composes them into the control-facing API. The dispatcher and controls are supplied by the same frontend component library; the props module itself remains a type-and-helper layer.

## Core API

### `PlaybookFieldProps`

`PlaybookFieldProps` is the common props interface for every playbook field control.

| Property | Type | Meaning |
| --- | --- | --- |
| `command` | `string` | The playbook command without its leading slash, such as `devices disk-scan`. It provides command context for controls that list or search records. |
| `field` | `ChatPlaybookField` | The protocol field definition, including its name, question, kind, options, multiplicity, required status, and any prefilled value. |
| `value` | `readonly ChatPlaybookOption[]` | The current answer represented as zero or more options. The readonly boundary prevents a control from mutating parent-owned answer state. |
| `disabled` | `boolean` | Whether the control must prevent user edits. This is used when the playbook form is locked, such as after start or when no start handler is available. |
| `onChange` | `(next: readonly ChatPlaybookOption[]) => void` | Callback for publishing the complete next answer. Controls should send a new array rather than mutate the existing value. |

Although all controls receive the same contract, not every control needs every property. For example, choice controls primarily use `field`, `value`, `disabled`, and `onChange`, while record-oriented controls may use `command` to scope a search.

### `playbookQuestionOf`

`playbookQuestionOf` accepts a `ChatPlaybookField` and returns the label that controls should display:

- Required field: returns `field.question` unchanged.
- Optional field: returns `field.question` followed by ` (optional)`.

This keeps requiredness visible at the point where a user answers the question and ensures all controls use consistent wording.

```typescript
const label = playbookQuestionOf(field)
// Required: "Which device?"
// Optional: "Add a note (optional)"
```

## Protocol Data Used by the Contract

The props interface relies on two playbook protocol structures.

### `ChatPlaybookField`

A field contains the semantic definition of a question:

- `name` identifies the answer slot.
- `question` is the human-readable prompt.
- `kind` selects the control implementation.
- `options` contains available choices or records when applicable.
- `source` identifies the record content type for record selection.
- `many` indicates whether multiple options can be selected.
- `required` controls validation and label decoration.
- `value` can hold an already-known option.
- `from` can identify the origin of a prefilled answer.

The props module does not interpret these values beyond passing the field through and reading `required` in `playbookQuestionOf`. Control-specific behavior remains with the selected control.

### `ChatPlaybookOption`

An option carries a machine-readable `value` and display `label`. It may also contain `takes`, which describes the next record kind and noun when a selected playbook leads into another record-specific step.

Answers use arrays of options even for single-value fields. This gives all controls one callback shape while allowing `many` to determine whether a control replaces the array or adds and removes entries.

## Runtime Data Flow

The parent playbook form initializes and owns answers. For each field, it derives the current array and passes it into a `PlaybookField` dispatcher together with the command and lock state. The dispatcher selects a control by `field.kind`. The control renders the question and emits a complete replacement answer through `onChange`.

```mermaid
sequenceDiagram
    participant Form as Playbook Inputs Card
    participant Field as Playbook Field
    participant Control as Field Control
    participant Helper as Question Label Helper

    Form->>Field: Pass command, field, value, disabled, onChange
    Field->>Control: Forward shared props
    Control->>Helper: Format field question
    Helper-->>Control: Required or optional label
    Control-->>Form: Emit next option array
    Form->>Form: Store answer by field name
```

The data flow is intentionally unidirectional:

1. The form owns the answer map.
2. A field receives its answer slice as `value`.
3. A control creates the next answer array.
4. `onChange` returns that array to the form.
5. The form stores it under the field name and re-renders the control.

## Control Interaction Patterns

### Single-Choice and Multi-Choice Controls

A choice control derives selected values from `value`. When `field.many` is false, selecting an option replaces the answer with a one-item array. When `field.many` is true, selecting toggles membership and produces a new array containing the selected options.

The control uses `playbookQuestionOf(field)` for its accessible group label and disables its option buttons when `disabled` is true.

### Text Controls

A text control uses the first option's `label` as its initial displayed value. On edit, it converts the text into the shared option-array representation and calls `onChange`. The control also applies the playbook wire answer limit defined by the chat protocol layer.

### Record-Oriented Controls

Record controls can use `command` together with field metadata to search or list records. The command is intentionally normalized without its slash by the parent form. The props module does not perform the search or decide how records are presented; it only makes the command available through the common contract.

## Form Lifecycle and Disabled State

`PlaybookFieldProps` supports a form lifecycle without coupling controls to the parent form's state machine:

```mermaid
stateDiagram-v2
    [*] --> Editing
    Editing --> Editing: User changes answer
    Editing --> Ready: All required answers exist
    Ready --> Started: Form submitted
    Editing --> Locked: Start unavailable
    Started --> Locked
    Locked --> [*]
```

In editing mode, controls call `onChange`. The parent can disable the entire field set when the form is locked. The interface does not prescribe why a field is disabled, so the same contract can support submission locks, read-only displays, loading states, or host-specific restrictions.

## Validation Responsibilities

The module does not validate answers. Required-field validation belongs to the parent playbook form, which can determine whether each required field has at least one answer before allowing the playbook to start. Individual controls are responsible for presenting and editing values, while submission logic converts the collected answer map into the playbook start request.

This division avoids inconsistent validation rules across controls:

```mermaid
flowchart TD
    Fields["Playbook fields"] --> Answers["Answer arrays by field name"]
    Answers --> RequiredCheck["Check required fields"]
    RequiredCheck -->|"Missing answers"| Block["Keep Start disabled"]
    RequiredCheck -->|"Complete"| Start["Build playbook start request"]
```

## Immutability and Update Contract

Consumers should treat `value` as parent-owned state:

- Do not mutate the incoming readonly array.
- Produce a new array for every update.
- Preserve the option objects unless a control intentionally transforms the answer.
- Return the full next answer, not only the changed option.
- Use an empty array to represent no answer.

These rules make updates predictable for React rendering and allow the parent to replace one field's answer without controls sharing mutable state.

## Accessibility Considerations

The props module itself has no DOM output, but its helper and contract support accessible controls:

- `playbookQuestionOf` provides a consistent human-readable label.
- Choice controls can associate the formatted question with their option group.
- Disabled state is propagated to the actual interactive control.
- The shared answer representation lets each control preserve its semantics while using the same parent orchestration.

Controls remain responsible for applying the appropriate label, group, input, and disabled attributes in their rendered output.

## Dependencies and Ownership

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Artifact["OpenFrame Frontend Core"]
    Artifact --> Module["Chat Playbook Field Props"]
    Module --> FieldType["ChatPlaybookField"]
    Module --> OptionType["ChatPlaybookOption"]
    Module --> Consumers["Playbook Field Controls"]
```

- **Consumed by:** OpenFrame OSS Frontend applications through `@flamingo-stack/openframe-frontend-core`.
- **Defined in:** OpenFrame OSS Library, under the chat component source tree.
- **Direct source dependencies:** `ChatPlaybookField` and `ChatPlaybookOption` from the chat protocol playbook module.
- **Runtime role:** TypeScript interface and pure label helper; no network access, persistence, side effects, or component-local state.

## Extension Guidance

When adding a new playbook control:

1. Accept `PlaybookFieldProps` rather than introducing a control-specific duplicate contract.
2. Use `playbookQuestionOf(field)` for the visible question label.
3. Read and write answers through the option-array shape.
4. Respect `field.many` when the control supports selection.
5. Respect `disabled` for every interactive affordance.
6. Use `command` only for command-scoped behavior, such as record lookup.
7. Keep answer changes immutable and call `onChange` with the complete next value.
8. Leave required-field submission validation to the parent form.

## Failure Modes and Debugging

| Symptom | Likely cause | Investigation |
| --- | --- | --- |
| An optional question appears required | The control renders `field.question` directly | Replace the label source with `playbookQuestionOf(field)`. |
| A selection disappears unexpectedly | A multi-value control replaces rather than toggles the answer array | Check `field.many` and ensure updates preserve existing options. |
| A field cannot be edited | `disabled` is true or not forwarded to the native control | Trace the value from the parent form through the dispatcher into the control. |
| A record search is too broad | The control ignores `command` or receives a slash-prefixed command | Verify the parent passes the normalized command expected by the record control. |
| Start remains unavailable | A required field has an empty answer array | Inspect the answer stored under `field.name`, not only the rendered input. |

## Source Reference

The authoritative implementation is the `playbook-field-props.ts` file in the OpenFrame OSS Library:

- [Chat Playbook Field Props source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-field-props.ts)

This documentation describes the interface and helper together with their observed control and form integration. Rendering details belong to the consuming playbook field controls and the parent playbook form.
