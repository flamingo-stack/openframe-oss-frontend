# Chat Playbook Record Control

The Chat Playbook Record Control module renders a playbook field that represents one or more records. It chooses between a searchable record picker and a text input at runtime, allowing the same playbook form to work in hosts that can resolve records and hosts that cannot.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application. The primary source is [`playbook-record-control.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-record-control.tsx).

## Purpose and Responsibilities

Chat Playbook Record Control has a deliberately narrow responsibility:

- Accept the shared playbook-field contract.
- Determine whether the field has a record source and whether the current runtime can pick records from it.
- Render a `RecordField` when record lookup is available.
- Fall back to `PlaybookTextControl` when lookup is unavailable.
- Preserve the caller's controlled value and report changes through `onChange`.
- Add the playbook question as the visible field label, including the optional marker when the field is not required.

It does not fetch records directly, manage record-picker host configuration, or own playbook submission. Those concerns remain in the record-picker and playbook form layers supplied by the frontend core package.

## Position in the Chat Playbook Flow

The module sits between a playbook form and two input strategies. The form supplies a `PlaybookFieldProps` object. The control examines `field.source` and the record-picker capability, then delegates rendering to the appropriate child control.

```mermaid
flowchart TD
    PlaybookForm["Playbook Form"] --> RecordControl["Chat Playbook Record Control"]
    RecordControl --> CapabilityCheck["Check Record-Picker Capability"]
    CapabilityCheck -->|"Available"| RecordField["Record Field"]
    CapabilityCheck -->|"Unavailable"| TextControl["Playbook Text Control"]
    RecordField --> ValueChange["onChange with Selected Options"]
    TextControl --> ValueChange
    ValueChange --> PlaybookForm
```

The control is part of the chat component family in `@flamingo-stack/openframe-frontend-core`. Its record-aware branch relies on the shared record picker, while its fallback branch uses the same text control used when a playbook answer cannot be resolved against a list.

## Component Contract

`PlaybookRecordControl` accepts the shared `PlaybookFieldProps` contract:

| Property | Type | Role |
| --- | --- | --- |
| `command` | `string` | The playbook command without its slash. It is passed to the record field so record queries can be associated with the playbook command. |
| `field` | `ChatPlaybookField` | Describes the question, source, field name, options, and whether multiple records may be selected. |
| `value` | `readonly ChatPlaybookOption[]` | The controlled answer currently held by the playbook form. |
| `disabled` | `boolean` | Prevents editing in either rendering branch. |
| `onChange` | `(next: readonly ChatPlaybookOption[]) => void` | Receives the next normalized answer from the selected child control. |

The component does not create a second value model. Both branches receive the same `value`, `disabled`, and `onChange` references from the parent.

## Rendering Decision

The decision is made by `useCanPickRecords(field.source)` and the presence of `field.source`:

1. If `field.source` is absent, the component renders `PlaybookTextControl`.
2. If a source exists but `useCanPickRecords` returns `false`, the component renders `PlaybookTextControl`.
3. If a source exists and `useCanPickRecords` returns `true`, the component renders `RecordField`.

This means a source alone is not sufficient to render a picker. The active runtime must also expose the capability required for that source.

```mermaid
flowchart TD
    Start["Receive Playbook Field"] --> HasSource{{"Has a record source?"}}
    HasSource -->|"No"| TextFallback["Render Playbook Text Control"]
    HasSource -->|"Yes"| CanPick{{"Can the runtime pick records?"}}
    CanPick -->|"No"| TextFallback
    CanPick -->|"Yes"| Picker["Render Record Field"]
    TextFallback --> EndState["Return Control"]
    Picker --> EndState
```

## Record-Picker Branch

When record selection is supported, `Chat Playbook Record Control` renders `RecordField` with these mappings:

| `RecordField` input | Value supplied by `Chat Playbook Record Control` | Meaning |
| --- | --- | --- |
| `label` | `playbookQuestionOf(field)` | The required or optional playbook question. |
| `command` | `command` | The current playbook command. |
| `source` | `field.source` | The record source used to obtain candidates. |
| `input` | `undefined` when `field.name === PLAYBOOK_RECORD_FIELD`, otherwise `field.name` | Uses the canonical playbook record field without an explicit input name, while preserving custom field names. |
| `offered` | `field.options` | Any options already offered by the playbook. |
| `value` | `value` | The currently selected option set. |
| `many` | `field.many` | Selects single-value or multiple-value picker behavior. |
| `disabled` | `disabled` | Disables the picker when the parent form is disabled. |
| `onChange` | `onChange` | Returns the selected options to the parent form. |

`PLAYBOOK_RECORD_FIELD` is therefore significant only to the `input` mapping. The canonical record question omits the explicit `input` prop; named record questions retain their field name.

## Text Fallback Branch

When the record picker cannot be used, the component renders `PlaybookTextControl` with the current field, value, disabled state, and change handler. The fallback is not a separate answer path: it still emits `readonly ChatPlaybookOption[]` through the same `onChange` callback.

The text control displays the first value's label as its default text, applies the playbook wire answer limit, and converts text edits into a playbook option. Consequently, a record answer can still be entered manually when no list can be presented.

```mermaid
sequenceDiagram
    participant Form as Playbook Form
    participant Control as Chat Playbook Record Control
    participant Runtime as Record Picker Runtime
    participant Input as Selected Input Control

    Form->>Control: Provide field, value, and onChange
    Control->>Runtime: Check source capability
    alt Record picking is available
        Runtime-->>Control: Capability available
        Control->>Input: Render Record Field
        Input-->>Form: Return selected options
    else Record picking is unavailable
        Runtime-->>Control: Capability unavailable
        Control->>Input: Render Playbook Text Control
        Input-->>Form: Return typed option
    end
```

## Capability Resolution

`useCanPickRecords` determines whether a source can be resolved in the current environment:

- With no source, it returns `false`.
- For an OpenFrame record kind, it requires a non-null `RecordPickerHostContext`.
- For other sources, it requires a non-null chat runtime.

`Chat Playbook Record Control` intentionally delegates this distinction rather than inspecting host or runtime state itself. This keeps the component focused on selecting the UI and lets the shared record-picker implementation evolve its capability rules independently.

## Value and Label Flow

The component uses `playbookQuestionOf(field)` for both branches. A required question is displayed as provided. An optional question receives the suffix `(optional)`.

```mermaid
flowchart LR
    Field["Chat Playbook Field"] --> Question["playbookQuestionOf"]
    Question --> RequiredLabel["Required Question Label"]
    Question --> OptionalLabel["Optional Question Label"]
    Field --> CurrentValue["Current Option Value"]
    CurrentValue --> RecordInput["Record Field"]
    CurrentValue --> TextInput["Playbook Text Control"]
    RecordInput --> ChangeHandler["Shared onChange"]
    TextInput --> ChangeHandler
```

The value remains controlled by the parent. `Chat Playbook Record Control` does not maintain local selection or text state, so changing the selected branch or disabling the field does not introduce a second source of truth.

## Multiple-Selection Behavior

The `field.many` flag is forwarded only to `RecordField` because the record picker is responsible for rendering single- or multiple-selection behavior. The fallback text control remains a text entry with one displayed label, even when a record list is unavailable.

This distinction is important for integrators:

- A picker-capable environment can enforce the record field's `many` behavior through the autocomplete control.
- A non-picker environment receives the manual text fallback and must rely on the parent playbook flow to interpret the resulting option representation.

## Lifecycle and State Ownership

`Chat Playbook Record Control` is a pure routing component from the perspective of form state:

1. It receives props during render.
2. It evaluates record-picking capability for the current source.
3. It returns one child control.
4. The child invokes the shared `onChange` callback.
5. The parent updates `value` and re-renders the control.

The component owns no effects, asynchronous requests, selection state, or error state. In the picker branch, record searching, debouncing, loading, errors, and option reconciliation belong to `RecordField` and its record-picker dependencies.

## Integration Notes

### For Playbook Form Authors

Provide a complete `PlaybookFieldProps` object and treat `value` as controlled. Keep the `onChange` implementation compatible with option arrays because either the picker or text fallback may be selected at runtime.

### For Runtime Hosts

Register the appropriate record-picker host or chat runtime before rendering record-backed playbook fields. If the capability is missing, the component intentionally falls back to text instead of rendering an unusable picker.

### For Record Sources

Set `field.source` when the answer should be associated with a record source. A source does not guarantee picker rendering: the host capability must also be present.

### For Disabled Forms

Pass `disabled` from the form state. The flag is forwarded to both branches, ensuring that fallback and record selection have consistent editability semantics.

## Failure and Fallback Behavior

| Condition | Result |
| --- | --- |
| No `field.source` | Manual text control. |
| Source exists, but no suitable host or runtime is available | Manual text control. |
| Source exists and capability is available | Searchable record field. |
| Record search fails after the picker is selected | The record-field layer owns its error and retry presentation; this module does not intercept it. |
| Parent disables the field | The selected control is disabled. |

The fallback is a compatibility behavior, not an error state. It allows playbook completion in environments that do not expose record-list infrastructure.

## Dependency Map

```mermaid
flowchart TD
    PlaybookProtocol["Chat Playbook Protocol"] --> RecordConstant["PLAYBOOK_RECORD_FIELD"]
    FieldContract["Playbook Field Props"] --> RecordControl["Chat Playbook Record Control"]
    RecordConstant --> RecordControl
    FieldContract --> TextControl["Playbook Text Control"]
    QuestionHelper["playbookQuestionOf"] --> TextControl
    QuestionHelper --> RecordControl
    CapabilityHook["useCanPickRecords"] --> RecordControl
    RecordField["Record Field"] --> RecordControl
    RecordControl --> ChatForm["Chat Playbook Form"]
```

The component is published as part of the frontend core artifact consumed by OpenFrame OSS Frontend. The dependency boundary is therefore package-level: the application receives the control and its supporting chat components from `@flamingo-stack/openframe-frontend-core`, while the control's behavior is defined in the library source linked above.

## Testing Considerations

Tests for this module should verify the branch contract rather than implementation details:

- A field without a source renders the text fallback.
- A source with unavailable picker capability renders the text fallback.
- A source with available capability renders the record field.
- The optional label is produced through `playbookQuestionOf`.
- The canonical `PLAYBOOK_RECORD_FIELD` omits the `input` prop.
- A custom field name is forwarded as `input`.
- `field.options`, `field.many`, `value`, `disabled`, and `onChange` are forwarded unchanged.

The most important invariant is that both branches preserve the parent's controlled value and callback contract.

## Summary

Chat Playbook Record Control is the adaptive input boundary for record-backed playbook questions. It does not own record retrieval or form state. Instead, it selects `RecordField` when the current host can resolve records and selects `PlaybookTextControl` otherwise, while preserving the same label, value, disabled state, and change callback semantics across both paths.
