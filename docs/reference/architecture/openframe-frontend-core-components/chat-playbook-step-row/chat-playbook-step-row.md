# Chat Playbook Step Row

The Chat Playbook Step Row module renders one step in an interactive chat playbook or plan. It combines a state-specific step marker, numbered step text, status labels, failure counts, and an optional disclosure region containing the activity produced by that step.

The component is implemented in the OpenFrame frontend core library and is consumed at runtime by the web application. See the [source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-step-row.tsx) for the authoritative code.

## Purpose and Responsibilities

Chat Playbook Step Row has four primary responsibilities:

- Present the step number and human-readable step description.
- Render a visual marker appropriate to the step state.
- Communicate state details such as waiting, approval, failure, or incomplete execution.
- Expose optional child activity through an expandable disclosure while preserving sensible default expansion behavior.

The component is deliberately focused on row presentation. It does not execute a playbook, fetch activity, mutate a playbook, or determine the step state. Those concerns are supplied by the parent through props and children.

## Module Position

Chat Playbook Step Row belongs to the chat playbook presentation layer of `@flamingo-stack/openframe-frontend-core`. It is a leaf-level row used alongside surrounding playbook controls and cards in the chat interface.

```mermaid
flowchart TD
    Parent["Playbook Parent"] --> Row["Chat Playbook Step Row"]
    Row --> State["Playbook Step State"]
    Row --> Disclosure["Activity Disclosure"]
    Disclosure --> Activity["Optional Step Activity"]
    State --> Marker["Step Marker"]
    State --> Words["Status Words"]
```

## Core Component

### `PlaybookStepRow`

`PlaybookStepRow` is a React function component with the following input shape:

| Prop | Type | Description |
| --- | --- | --- |
| `number` | `number` | One-based or caller-defined display number rendered before the step text. |
| `text` | `string` | Human-readable description of the playbook step. |
| `state` | `DrawnState` | Current visual state used for the marker, status wording, and expansion default. |
| `failed` | `number` | Number of failed operations associated with the step. |
| `children` | `ReactNode` | Optional activity content shown inside the disclosure region. |

The props interface is local to the source file, while the component itself is exported. The component expects the parent to provide a valid `DrawnState` and already-prepared child content.

## Rendering Structure

The row is rendered as a list item. Its visible line contains three logical areas:

1. A fixed-width marker container with `StepMark`.
2. The numbered step text.
3. Optional state and failure annotations.

When child content exists, `ActivityDisclosure` adds the disclosure control and a collapsible activity container. When no child content exists, `ActivityDisclosure` renders only the line, so the row is informational rather than interactive.

```mermaid
flowchart LR
    Input["Row Props"] --> Compute["Derive Display State"]
    Compute --> Line["Build Step Line"]
    Line --> Marker["StepMark"]
    Line --> Annotation["State And Failure Text"]
    Line --> Disclosure["ActivityDisclosure"]
    Disclosure --> Output["List Item Row"]
    Disclosure --> Optional["Optional Child Activity"]
```

## State Presentation

The row uses three related state decisions:

- `active` is true for `doing`, `waiting`, and `approval`. Active rows receive emphasized primary text and `aria-current="step"`.
- `OPEN_STATES` identifies states that open by default when child content is available: `doing`, `waiting`, `approval`, `stopped`, `failed`, and `unfinished`.
- `STEP_WORDS` supplies human-readable annotations for selected states.

The state wording currently supplied by the shared state module is:

| State | Display wording | Tone |
| --- | --- | --- |
| `waiting` | Waits for an answer | Warning |
| `approval` | Waits for approval | Warning |
| `explained` | Explained, not done here | Default |
| `stopped` | Stopped | Default |
| `failed` | Failed | Error |
| `unfinished` | Not finished | Default |

The `doing` and `todo` states do not receive a `STEP_WORDS` annotation in the provided implementation. Their visual treatment comes from `StepMark`, including a spinning loader for `doing` and an outlined circle for `todo`.

If `failed` is greater than zero and the current state is not already `failed`, the row appends an error-colored annotation such as `2 failed`. This prevents a failed-state row from redundantly displaying both the state label and a failure count.

## Expansion Behavior

Expansion is controlled by a local `chosen` state initialized to `null`:

```typescript
const expanded = chosen ?? OPEN_STATES.has(state);
```

This produces a state-aware default without taking control away from the reader:

1. Before interaction, an open state expands by default and all other states remain collapsed.
2. The first toggle stores the opposite of the current expanded value.
3. Subsequent state changes do not override the reader's explicit choice because `chosen` is no longer `null`.

The behavior is local to the mounted row. It is not persisted and is not coordinated with sibling rows.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> ExpandedByState: Open state
    Initial --> CollapsedByState: Other state
    ExpandedByState --> ChosenOpen: Toggle closes then reopens
    CollapsedByState --> ChosenOpen: Toggle opens
    ChosenOpen --> ChosenClosed: Toggle closes
    ChosenClosed --> ChosenOpen: Toggle opens
```

The diagram describes the user-facing states; the implementation stores the explicit choice as `boolean | null` and derives the initial value from the current `DrawnState`.

## Accessibility Behavior

The component includes several accessibility-oriented details:

- The outer element is an `li`, making the row suitable for a list of playbook steps.
- Active states set `aria-current="step"`, identifying the current step to assistive technology.
- Decorative separators and the numeric punctuation are marked `aria-hidden` so they do not add unnecessary announcements.
- `StepMark` exposes a label when a state has meaningful icon text and hides purely decorative marks otherwise.
- When children are present, `ActivityDisclosure` uses a button with `aria-expanded` to expose the current disclosure state.
- Collapsed activity is marked inert by `ActivityDisclosure`, keeping closed content out of the tab order and accessibility reading order.

The row does not add an accessible name of its own; the step text and state wording form the readable content of the line.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as Playbook Parent
    participant Row as Chat Playbook Step Row
    participant Disclosure as Activity Disclosure
    participant Reader as Reader

    Parent->>Row: Provide number, text, state, failed, and children
    Row->>Row: Derive active and default expanded values
    Row->>Disclosure: Provide line, expanded, and onToggle
    Disclosure-->>Reader: Render step line and optional control
    Reader->>Disclosure: Toggle the row
    Disclosure->>Row: Invoke onToggle
    Row->>Row: Store explicit chosen value
    Row->>Disclosure: Re-render with explicit expansion
```

## Styling and Layout

The component uses utility classes and design-system tokens rather than local stylesheet definitions:

- The row is `min-w-0` so long step text can wrap inside constrained chat layouts.
- Step text uses `break-words` to avoid overflowing the row.
- The number uses tabular numerals for alignment across rows.
- Active text uses bold primary text, while failure text uses the design-system error color.
- The marker occupies a fixed-width flex container and is vertically aligned with the first text line.
- Disclosure activity receives an indented left border from `ActivityDisclosure`, visually associating nested content with its step.

## Data and Control Boundaries

Chat Playbook Step Row is presentational and receives all runtime data from its parent. The boundary can be summarized as follows:

| Boundary | Responsibility |
| --- | --- |
| Parent playbook view | Supplies the step model, state, failure count, and activity children. |
| `PlaybookStepRow` | Derives emphasis, status wording, default expansion, and row structure. |
| `StepMark` | Maps the state to an icon, loader, or todo marker. |
| `ActivityDisclosure` | Handles optional activity rendering, toggle semantics, and collapse behavior. |
| Child activity | Displays the execution details supplied by the parent. |

No network, storage, timer, or playbook mutation API is used directly by this module.

## Typical Usage Pattern

The source component accepts arbitrary React children, allowing a parent to compose the activity view appropriate for a step. The following example illustrates the shape without prescribing a particular activity implementation:

```tsx
<PlaybookStepRow number={1} text="Collect device details" state="doing" failed={0}>
  {/* Step activity supplied by the parent */}
</PlaybookStepRow>
```

When the parent has no activity to show, it can omit `children`. The row then renders as a non-disclosing line.

## Edge Cases and Maintenance Notes

- A nonzero `failed` count is displayed only when the state is not `failed`.
- Children equal to `undefined`, `null`, or `false` do not create a disclosure control because `ActivityDisclosure` treats them as absent.
- Empty strings and other renderable nodes are governed by React rendering and the disclosure component's child-presence check.
- The reader's explicit expansion choice remains in effect for the lifetime of the mounted component, even if the parent later supplies a different state.
- The component assumes its caller supplies a valid `DrawnState`; it does not validate or normalize state values.
- The row uses a local toggle, so coordinating “only one expanded row at a time” must be implemented by a higher-level parent if required.

## Testing Considerations

Tests for Chat Playbook Step Row should verify behavior rather than implementation details:

- The number and text are rendered in the expected order.
- Active states receive `aria-current="step"` and emphasized text.
- Each status in `STEP_WORDS` renders its expected label.
- Failure counts render for non-failed states and are suppressed when the state is `failed`.
- Open states expand by default when children are present.
- Non-open states remain collapsed until toggled.
- Toggling changes `aria-expanded` and the visibility or inertness of child content.
- Rows without children do not render an interactive disclosure control.
- Reduced-motion styling is respected by the state marker and disclosure chevron classes.

## Runtime Dependencies

At runtime, the module assembles the following library components:

- `cn` from the OpenFrame frontend core utilities, used to conditionally compose the active text class.
- `ActivityDisclosure`, which owns the optional activity disclosure interaction.
- `StepMark` and `STEP_WORDS`, which provide state-specific visual and textual presentation.
- React's `useState`, used only for the reader's local expansion choice.

The repository ecosystem records `@flamingo-stack/openframe-frontend-core` as an upstream npm dependency of this application. The module itself does not publish a separate artifact or define an application route.

## Summary

Chat Playbook Step Row is the row-level rendering primitive for playbook progress in chat. It keeps the state model and activity content outside the component, while providing a consistent visual contract for numbering, state communication, failure reporting, accessibility, and optional expansion. Its local `chosen` state gives readers control after their first interaction without losing useful state-based defaults on initial render.