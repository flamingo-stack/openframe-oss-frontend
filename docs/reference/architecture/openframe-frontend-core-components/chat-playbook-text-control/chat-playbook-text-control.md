# Chat Playbook Text Control

The Chat Playbook Text Control module provides the text-entry control used when a chat playbook asks a user to answer a question in words. It is implemented in the OpenFrame frontend core library and executed by the web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The control is intentionally small: it renders a labeled input, initializes that input from the current playbook value, enforces the wire-format answer limit, and converts user input into the normalized playbook option shape expected by the surrounding playbook field workflow.

## Purpose and Scope

Chat Playbook Text Control is the text-answer implementation for the playbook field family. It is responsible for presentation and local answer normalization, but it does not own playbook state, submit answers to a transport, or decide how a playbook advances.

Its responsibilities are:

- Display the question associated with a playbook field.
- Display the first existing answer as the input's initial value.
- Accept free-form text through the shared input component.
- Prevent input longer than the playbook protocol's answer limit.
- Trim leading and trailing whitespace before producing an answer.
- Represent non-empty text as one `ChatPlaybookOption`.
- Represent empty or whitespace-only text as no selected options.
- Forward the normalized value through the field's `onChange` callback.

Its boundaries are:

- It does not persist answers.
- It does not submit network requests.
- It does not render multi-choice or record-selection behavior.
- It does not define the playbook protocol limit; that limit comes from the chat protocol module.

## Position in the Frontend Architecture

The module is part of the `openframe-frontend-core` component library consumed by the web application. It sits at the boundary between the generic chat playbook field contract and the shared UI input primitive.

```mermaid
flowchart LR
    WebApp["Web Application"] --> FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> TextControl["Chat Playbook Text Control"]
    TextControl --> FieldProps["Playbook Field Props"]
    TextControl --> Protocol["Chat Playbook Protocol"]
    TextControl --> Input["Shared Input Component"]
    FieldProps --> TextControl
    Protocol --> TextControl
    Input --> User["User Text Entry"]
```

The supplied implementation is defined in the OpenFrame OSS Library rather than in this repository. The verified source is [playbook-text-control.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-text-control.tsx).

## Core Component

### PlaybookTextControl

`PlaybookTextControl` is a client-side React component with the following effective contract:

| Input | Role |
|---|---|
| `field` | Supplies the playbook question displayed as the input label. |
| `value` | Supplies the current answer options; the first option initializes the input. |
| `disabled` | Disables editing when the surrounding playbook state does not permit changes. |
| `onChange` | Receives the normalized array of answer options whenever the input changes. |

The component receives these values through `PlaybookFieldProps`, which is imported from the neighboring playbook field contract. The question label is derived with `playbookQuestionOf(field)` rather than by reading a field property directly in the component.

## Rendering Behavior

The rendered control is the shared `Input` component configured with four important behaviors:

1. **Question label** — `playbookQuestionOf(field)` converts the field into the user-facing question.
2. **Initial value** — `value[0]?.label ?? ''` uses the first answer label, or an empty string when no answer exists.
3. **Length enforcement** — `maxLength={PLAYBOOK_WIRE_LIMITS.answer}` keeps the entered answer within the protocol-defined wire limit.
4. **Disabled state** — the incoming `disabled` flag is passed directly to the input.

The implementation uses `defaultValue`, so the current answer is applied as the input's initial uncontrolled value. Subsequent edits are communicated through `onChange`; the component itself does not maintain a separate React state value.

## Answer Normalization

The local `textAnswer` helper converts raw input text into the protocol-facing option array:

```typescript
const textAnswer = (text: string): ChatPlaybookOption[] =>
  text.trim() ? [{ value: text.trim(), label: text.trim() }] : [];
```

The normalization rules are:

| Raw input | Emitted value |
|---|---|
| `"Restart the service"` | One option whose `value` and `label` are `"Restart the service"`. |
| `"  Restart the service  "` | One trimmed option with `value` and `label` set to `"Restart the service"`. |
| `""` | An empty option array. |
| Whitespace-only input | An empty option array. |

Both `value` and `label` intentionally contain the same trimmed text. This allows the text control to use the same option-oriented answer contract as other playbook controls while preserving the user's textual response.

## Input and Output Flow

```mermaid
flowchart TD
    Field["Playbook Field"] --> Question["playbookQuestionOf(field)"]
    Question --> Label["Input Label"]
    Existing["Existing Options"] --> First["First Option Label"]
    First --> Initial["Input Initial Value"]
    User["User Types Text"] --> Trim["Trim Leading and Trailing Whitespace"]
    Trim --> NonEmpty{{"Non-empty Text?"}}
    NonEmpty -->|"Yes"| Option["Create One Chat Playbook Option"]
    NonEmpty -->|"No"| Empty["Create Empty Option Array"]
    Option --> Change["onChange"]
    Empty --> Change
    Limit["PLAYBOOK_WIRE_LIMITS.answer"] --> Input["Shared Input"]
    Label --> Input
    Initial --> Input
    Input --> User
```

The update path is synchronous and local. Each input event is transformed immediately and passed to the parent through `onChange`. Any persistence, validation beyond the maximum length, progression, or submission behavior belongs to the parent playbook flow.

## Component Interaction

The component participates in a broader set of playbook UI concerns represented elsewhere in the module tree:

- The playbook field contract supplies the `field`, `value`, `disabled`, and `onChange` interface.
- The chat playbook protocol supplies `ChatPlaybookOption` and `PLAYBOOK_WIRE_LIMITS.answer`.
- The shared input component supplies the visual field, label rendering, disabled behavior, and browser-level maximum-length behavior.
- The surrounding playbook inputs and step components determine when this control is shown and how its emitted answer is consumed.
- The playbook run and chat state layers remain responsible for liveness, execution, transport, and persistence.

```mermaid
sequenceDiagram
    participant Parent as Playbook Field Parent
    participant Control as Playbook Text Control
    participant Input as Shared Input
    participant User as User
    Parent->>Control: Provide field, value, disabled, and onChange
    Control->>Control: Derive question and initial text
    Control->>Input: Render label, initial value, disabled, and max length
    User->>Input: Enter text
    Input->>Control: Emit input change event
    Control->>Control: Trim text and build option array
    Control->>Parent: Call onChange with normalized options
```

## State and Lifecycle Characteristics

### Initialization

On render, the control reads only the first option in `value`. If an answer exists, its `label` becomes the input's initial text. If no answer exists, the input starts empty.

### Editing

The input is enabled unless the parent passes `disabled`. The browser and shared input enforce the protocol answer length through `maxLength`.

### Clearing

When the user deletes the answer or enters only whitespace, `textAnswer` returns `[]`. This gives the parent an explicit empty selection rather than an option containing an empty string.

### Parent Updates

Because the control uses `defaultValue`, `value[0]?.label` is used for initialization rather than as a continuously controlled `value` prop. A parent that needs to replace the displayed text after initial mount must account for this uncontrolled-input behavior, typically by managing the component lifecycle or remounting it when appropriate.

## Validation and Data Integrity

The module provides lightweight client-side integrity guarantees:

- Whitespace-only responses cannot become valid options.
- Stored option labels and values are trimmed consistently.
- Responses are bounded by the protocol's configured answer limit.
- Empty state is represented by an empty array, matching the option-array contract.

It does not perform semantic validation. For example, it does not determine whether the text is a valid hostname, ticket identifier, command, or business answer. Such validation, if required, must occur in the consuming playbook or service layer.

## Error and Edge-Case Behavior

| Case | Behavior |
|---|---|
| Missing first option | The input initializes to an empty string. |
| Empty string input | `onChange` receives `[]`. |
| Whitespace-only input | `onChange` receives `[]`. |
| Surrounding whitespace | It is removed before both `value` and `label` are emitted. |
| Input at the protocol limit | It is accepted by the input component. |
| Input beyond the limit | The shared input's `maxLength` prevents additional characters through normal browser input behavior. |
| Disabled control | The input is non-editable, and no user edit event is expected. |

## Process Flow

```mermaid
flowchart TD
    Start["Render Text Question"] --> ReadField["Read Playbook Field"]
    ReadField --> DeriveQuestion["Derive Question Label"]
    ReadField --> ReadValue["Read First Existing Option"]
    DeriveQuestion --> Render["Render Shared Input"]
    ReadValue --> Render
    Render --> Disabled{{"Disabled?"}}
    Disabled -->|"Yes"| Wait["Wait for Parent State Change"]
    Disabled -->|"No"| Edit["Accept User Edit"]
    Edit --> Normalize["Normalize Text"]
    Normalize --> Emit["Emit Options Through onChange"]
    Emit --> Parent["Parent Updates Playbook State"]
    Parent --> Render
```

## Dependencies

### Chat Playbook Protocol

The component imports `ChatPlaybookOption` and `PLAYBOOK_WIRE_LIMITS` from the chat protocol playbook module. The option type defines the emitted answer shape, while the wire limits define the maximum permitted answer length. Keeping the limit in the protocol layer prevents the UI from inventing a separate answer size.

### Playbook Field Props

The component consumes `PlaybookFieldProps` and `playbookQuestionOf` from the playbook field contract. This keeps question derivation and event ownership consistent across playbook field controls.

### Shared Input

The shared `Input` component provides the actual text-entry UI. Chat Playbook Text Control configures it but does not duplicate its rendering, accessibility, or disabled-state implementation.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

- The question returned by the field contract is rendered as the input label.
- An existing first option initializes the input with its label.
- No existing option initializes the input empty.
- Normal text produces one option with matching trimmed `value` and `label`.
- Leading and trailing whitespace is removed.
- Empty and whitespace-only values produce an empty array.
- The input receives `PLAYBOOK_WIRE_LIMITS.answer` as its maximum length.
- The disabled prop is forwarded to the input.
- The parent callback is invoked with the normalized option array after edits.

A useful test matrix is:

| Scenario | Expected callback payload |
|---|---|
| `"Need a reboot"` | `[{ value: "Need a reboot", label: "Need a reboot" }]` |
| `"  Need a reboot  "` | `[{ value: "Need a reboot", label: "Need a reboot" }]` |
| `"   "` | `[]` |
| `""` | `[]` |

## Maintenance Guidance

When modifying Chat Playbook Text Control:

1. Preserve the `PlaybookFieldProps` callback contract unless all playbook field consumers are updated together.
2. Continue sourcing the answer limit from `PLAYBOOK_WIRE_LIMITS` rather than duplicating a numeric constant.
3. Keep `value` and `label` synchronized for text answers unless the protocol explicitly changes its option semantics.
4. Treat whitespace normalization as part of the component's public behavior.
5. Be deliberate before changing `defaultValue` to a controlled `value`; that change affects how parent updates and user edits interact.
6. Keep transport, persistence, and playbook progression outside this presentation component.

## Summary

Chat Playbook Text Control is the text-input adapter for chat playbook questions. It translates a user's trimmed text into the shared `ChatPlaybookOption[]` representation, applies the protocol-defined answer length, and delegates state ownership to its parent. Its narrow design keeps UI concerns, playbook field contracts, and chat protocol rules cleanly separated while allowing it to participate in the larger OpenFrame chat and playbook execution architecture.
