# Chat Playbook Inputs Card

The Chat Playbook Inputs Card renders the interactive form for a playbook invocation in the chat interface. It displays the playbook title, presents the inputs that still need user decisions, preserves values already supplied by the command or page, and converts a completed form into both readable chat text and a structured `PlaybookRequest`.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [`playbook-inputs-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-inputs-card.tsx).

## Purpose And Scope

The Chat Playbook Inputs Card is the presentation and submission boundary for a `data-playbook-inputs` chat part. Its responsibilities are deliberately narrow:

- Initialize the form from the fields and any prefilled values in the chat payload.
- Render each field through the shared `PlaybookField` component.
- Track selections locally while the card is editable.
- Prevent submission while required fields are empty.
- Produce the user-facing text and structured request required to start a playbook.
- Become read-only when the host no longer supplies `onStart`, which represents a form whose live action has expired.

It does not execute a playbook, persist answers, manage the chat transport, or decide how a playbook run is displayed after submission. Those concerns remain with the surrounding chat message and playbook execution layers.

## Position In The Chat System

The module belongs to the chat component family in `openframe-frontend-core`. It consumes playbook protocol data and delegates field-specific interaction to `PlaybookField`. The host application supplies the resulting callback and is responsible for forwarding the generated request to the chat/playbook runtime.

```mermaid
flowchart LR
    Protocol["Chat Playbook Protocol"] --> Card["Chat Playbook Inputs Card"]
    Card --> Field["Playbook Field"]
    Card --> Request["Playbook Request"]
    Card --> Text["Readable Chat Text"]
    Request --> Host["Chat Host onStart Callback"]
    Text --> Host
    Host --> Runtime["Playbook or Chat Runtime"]
```

The component is therefore a leaf-level UI adapter between protocol data and a host callback. The imported `commandAbout`, `PLAYBOOK_RECORD_FIELD`, and `PlaybookRequest` definitions come from the chat playbook protocol. Record-link extraction and command normalization support how record-backed inputs are represented and searched.

## Component API

### `PlaybookInputsCardProps`

`PlaybookInputsCardProps` contains the following values:

| Property | Type | Purpose |
| --- | --- | --- |
| `data` | `ChatPlaybookInputsPart['data']` | Playbook title, reference, optional start metadata, and input fields to render. |
| `onStart` | `(text: string, playbook: PlaybookRequest) => void` (optional) | Receives the generated chat text and structured request when the user starts the playbook. Its absence locks the card. |
| `className` | `string` (optional) | Additional styling classes merged with the shared chat block class. |

The callback is optional by design. An editable card has `onStart`; a replayed or otherwise inactive card does not. This makes the component's actionability explicit in its props rather than inferred from timing or external state.

### `PlaybookInputsCard`

`PlaybookInputsCard` is a client component. It creates local answer state, derives missing required fields, renders the form, and handles submission. Its form is labeled by the title paragraph through `aria-labelledby`.

### `playbookStartOf`

`playbookStartOf(data, answers)` is the pure transformation used at submission time. It returns:

```typescript
{
  text: string;
  request: PlaybookRequest;
}
```

The helper is useful independently of rendering because it isolates serialization rules from React state and browser events.

## Data And State Model

The card keeps answers as a read-only mapping from field names to arrays of selected options:

```typescript
type Answers = Readonly<Record<string, readonly ChatPlaybookOption[]>>;
```

`initialAnswers` creates one entry per field. If a field contains an initial `value`, that value becomes its first selected option; otherwise the field starts empty. Each rendered `PlaybookField` receives the current value and updates only its own name in the mapping.

The main derived states are:

- **Missing**: required fields whose selected-option array is empty.
- **Locked**: `true` when `onStart` is absent.
- **Editable**: `true` when `onStart` exists, allowing controls and the Start button to be used.
- **Valid for start**: no required fields are missing.

```mermaid
flowchart TD
    Data["Playbook Input Data"] --> Init["Initialize Answers"]
    Init --> State["Answers by Field Name"]
    State --> Fields["Render Playbook Fields"]
    Fields --> Change["Field Selection Changes"]
    Change --> State
    State --> Required["Check Required Fields"]
    Required --> Valid{{"All Required Fields Filled?"}}
    Valid -->|"No"| Disabled["Disable Start"]
    Valid -->|"Yes"| Enabled["Allow Start"]
    Callback["onStart Present?"] --> Locked{{"Editable?"}}
    Locked -->|"No"| Readonly["Render Read-Only Card"]
    Locked -->|"Yes"| Fields
```

## Rendering Behavior

The rendered structure is a form using the shared `Form` component and the common `CHAT_BLOCK_CLASS` styling. It contains:

1. A title paragraph with a generated React identifier.
2. One `PlaybookField` for each entry in `data.fields`.
3. An editable action row when `onStart` is available.
4. A Start button and status text showing how many required fields remain.

When the card is locked, the action row is omitted and every field receives `disabled={true}`. Existing values remain visible, but no new answers can be selected. When the card is editable, the button is disabled whenever at least one required field is missing.

The form handler also repeats these checks defensively. It prevents the browser's default submission, returns if there is no callback, and returns if required fields are incomplete. This protects the callback even if submission is triggered through a mechanism other than the disabled button.

## Submission And Serialization

On a valid submission, the component calls `playbookStartOf` and passes both returned values to `onStart`:

```mermaid
sequenceDiagram
    participant Person as Person
    participant Card as Chat Playbook Inputs Card
    participant Helper as playbookStartOf
    participant Host as Chat Host
    participant Runtime as Playbook Runtime
    Person->>Card: Choose field values
    Person->>Card: Submit Start
    Card->>Card: Prevent default form submission
    Card->>Card: Check callback and required fields
    Card->>Helper: Convert data and answers
    Helper-->>Card: Readable text and PlaybookRequest
    Card->>Host: onStart(text, request)
    Host->>Runtime: Start playbook
```

### Readable Text

The generated `text` is newline-separated:

1. The playbook title appears first.
2. Each answered field contributes one line containing its question followed by its selected answers.
3. Multiple selections on one field are joined with `, `.

A selected option is represented by its label unless its value contains an extracted record link. For record-linked values, the value itself is used so the chat renderer can preserve the link representation.

Conceptually, the output has this shape:

```text
Playbook title
First question Answer
Second question First choice, Second choice
```

The exact question text and option values come from the protocol payload; the card does not invent or normalize them beyond the separator and record-link rule.

### Structured Request

The generated `request` contains:

- `ref`: produced by `commandAbout(data.ref, record)`, where `record` is the first selected value for the field named by `PLAYBOOK_RECORD_FIELD`.
- `start`: included only when `data.start` is present.
- `inputs`: included only when at least one non-record input is serialized.

The command's record field is special. It is moved into the playbook reference, rather than being placed in `inputs`. Other fields are keyed by their field names. Multiple selected values are joined with `, `.

A prefilled field that the user clears is still emitted as an empty string when it is not the record field. This intentionally communicates that the original value was cleared, allowing the downstream playbook's default behavior to apply again. An initially empty field that remains empty is omitted.

```mermaid
flowchart TD
    FormData["Form Data and Answers"] --> Pick["Pair Each Field With Selections"]
    Pick --> Record["Find Playbook Record Field"]
    Record --> Ref["Build ref With commandAbout"]
    Pick --> Other["Select Non-Record Fields"]
    Other --> Empty["Keep Selected Fields and Cleared Prefilled Fields"]
    Empty --> Inputs["Build inputs by Field Name"]
    FormData --> StartMeta["Read Optional start Metadata"]
    Ref --> Request["Assemble PlaybookRequest"]
    Inputs --> Request
    StartMeta --> Request
    Pick --> Words["Build Title and Answer Lines"]
    Words --> Message["Readable Chat Text"]
```

## Record-Aware Behavior

The card treats the playbook's own record input differently from ordinary fields:

- The record is searched using the command without its record portion. `commandWithoutRecord(data.ref)` removes the record component and the leading slash before passing the command to `PlaybookField`.
- The first selected record value becomes the record argument to `commandAbout`.
- The record field is excluded from the `inputs` object.
- For readable text, record-linked option values are preserved instead of replaced by their labels.

This keeps the record in the playbook address while allowing the rest of the form to travel as named inputs.

## Lifecycle And Read-Only Replay

The card is intended to be live only while the corresponding chat form can start a run. Once the user has continued the conversation, the host can omit `onStart`. The card then becomes a historical view:

```mermaid
stateDiagram-v2
    state "Editable Form" as Editable
    state "Read-Only Replay" as Replay
    state "Playbook Started" as Started
    state "No New Start" as NoStart
    Editable --> Replay: Host removes onStart
    Editable --> Editable: User changes answers
    Editable --> Started: Valid Start submission
    Replay --> Replay: Display existing values
    Replay --> NoStart: Submit unavailable
```

This behavior prevents a replayed thread from starting a second run from an old form. The state transition is controlled by the host contract, while the card enforces it locally by disabling fields, omitting the action row, and checking `onStart` in the submit handler.

## Accessibility And Interaction Details

The module includes several accessibility-oriented details:

- The form references the title through `aria-labelledby`.
- The remaining-required-fields message uses `role="status"`, allowing assistive technology to receive validation progress updates.
- Native form submission semantics are preserved through `onSubmit` and a submit button.
- The Start button is disabled when required input is incomplete, while the handler still validates independently.
- Each field receives a stable React `key` based on its protocol field name.

Field-level accessibility and control behavior are delegated to `PlaybookField`; the card supplies its command, field definition, selected value, disabled state, and change handler.

## Dependency Relationships

The module assembles behavior from the following direct dependencies:

| Dependency | Role |
| --- | --- |
| Chat playbook protocol | Supplies `ChatPlaybookField`, `ChatPlaybookInputsPart`, `ChatPlaybookOption`, `PlaybookRequest`, `commandAbout`, and `PLAYBOOK_RECORD_FIELD`. |
| Record-link protocol | Detects whether an option value contains a record link. |
| `cn` utility | Merges the shared chat block class, caller-provided class, and component styling. |
| `Button` and `Form` UI components | Provide the submit control and form presentation. |
| `CHAT_BLOCK_CLASS` | Applies the standard chat block layout. |
| `PlaybookField` | Renders and edits an individual playbook field. |
| `commandWithoutRecord` | Produces the record-search command used by fields. |

These dependencies are supplied by the `@flamingo-stack/openframe-frontend-core` library and its chat protocol modules. The OpenFrame OSS Frontend application consumes the library component rather than reimplementing its form serialization.

## Operational Flow

At runtime, the surrounding chat message supplies the `data` payload. The card initializes once from that payload and then owns answer changes locally. A host that needs to start a run provides `onStart`; a host rendering historical content omits it.

```mermaid
flowchart LR
    Message["Chat Message With Playbook Inputs"] --> Payload["ChatPlaybookInputsPart Data"]
    Payload --> Render["Render Card"]
    Render --> Edit["Edit Local Answers"]
    Edit --> Validate["Validate Required Fields"]
    Validate -->|"Incomplete"| Wait["Wait for More Input"]
    Validate -->|"Complete"| Serialize["Serialize Text and Request"]
    Serialize --> Callback["Invoke onStart"]
    Callback --> Continue["Host Continues Chat or Run"]
    Payload --> Historical{{"onStart Available?"}}
    Historical -->|"No"| Snapshot["Read-Only Historical Snapshot"]
```

## Edge Cases And Invariants

- A missing `onStart` always makes the card read-only, regardless of whether all required values are already filled.
- A required field is considered answered only when its selected-option array has at least one item.
- The first selected option is used for the playbook record address; additional selections do not become record inputs.
- Non-record multi-select values are serialized in selection order with `, ` between values.
- The `inputs` property is omitted when no non-record input qualifies for serialization.
- Optional `start` metadata is preserved exactly when present and omitted otherwise.
- Record-link detection affects readable text, not the structured option value sent in `inputs`.
- The form does not mutate the incoming `data`; answer changes are held in component state.

## Testing And Maintenance Considerations

The pure `playbookStartOf` helper is the most important serialization seam to test. Coverage should verify:

- Title-only output when no fields are answered.
- Required-field blocking in the component.
- Prefilled values appearing in initial state.
- Record selection moving into `ref` rather than `inputs`.
- Multiple selections using the expected separator.
- Cleared prefilled fields becoming empty named inputs.
- Empty, never-filled optional fields being omitted.
- Optional `start` metadata being preserved.
- Record-linked values using the link value in readable text.
- Missing `onStart` producing a disabled, action-free historical card.

When changing the protocol shape, update the imports and serialization rules together. In particular, changes to the meaning of `PLAYBOOK_RECORD_FIELD`, `commandAbout`, or record-link extraction can alter the request address and should be reviewed alongside the chat runtime that consumes `PlaybookRequest`.

## Source Reference

- [`playbook-inputs-card.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-inputs-card.tsx)
