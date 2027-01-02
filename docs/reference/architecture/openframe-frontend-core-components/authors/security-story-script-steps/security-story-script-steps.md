# Security Story Script Steps

The Security Story Script Steps component presents the human-readable execution plan for a security story. It shows the request the playbook asks the reader to perform, renders each script step in order, and explicitly marks steps that require the reader's approval before continuing.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is defined in [`security-story-script.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-script.tsx).

## Purpose and Scope

Security Story Script Steps is a presentational component. It does not execute a playbook, mutate script state, submit an approval, or contact a backend service. Its responsibility is to turn a `SecurityStoryScript` value into an accessible, ordered visual sequence:

- The script's `asksFor` text appears as the introductory request.
- The script's `steps` array appears as an ordered list.
- Each item receives a one-based number through `StepNumber`.
- Each step displays its instructional text.
- A step with `waitsForOk` set displays a secondary approval note with a lock icon.

The component can therefore be reused wherever a security story needs to explain its AI playbook, including a story page, a home surface, or a fix dialog, as described by the source module's component comment.

## Architecture Overview

The component sits at the boundary between security-story domain data and shared presentation primitives. The host supplies the complete script, while the component delegates numbering and typography to shared UI components.

```mermaid
flowchart LR
    Host["Security Story Host"] -->|"script prop"| ScriptSteps["Security Story Script Steps"]
    ScriptSteps -->|"asksFor"| Intro["Secondary Introduction"]
    ScriptSteps -->|"steps"| OrderedList["Ordered Step List"]
    OrderedList -->|"number"| StepNumber["Step Number"]
    OrderedList -->|"text"| StepText["Step Text"]
    OrderedList -->|"waitsForOk"| Approval["Approval Note"]
    Approval --> Lock["Lock Icon"]
```

The implementation belongs to the shared security-story component family in OpenFrame Frontend Core. This repository consumes that family through the pinned `@flamingo-stack/openframe-frontend-core` package version `0.0.1124`.

## Input Contract

The component accepts one prop:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `script` | `SecurityStoryScript` | Yes | The complete playbook description and ordered step data. |

`SecurityStoryScript` contains the following fields:

| Field | Type | Used By This Component | Description |
| --- | --- | --- | --- |
| `command` | `string` | No | The command a person sends to run the story, such as `/opensec <slug>`. |
| `prompt` | `string` | No | The story prompt. |
| `asksFor` | `string` | Yes | The introductory request shown above the steps. |
| `steps` | `DemoConversationStep[]` | Yes | The ordered instructions rendered by the component. |
| `example` | `string \| null` | No | An optional example associated with the script. |

Each element of `steps` is expected to provide the displayed `text` and the `waitsForOk` flag used by this component. The component does not validate, normalize, reorder, or otherwise transform those values.

## Rendering Structure

The rendered structure has three conceptual layers:

1. A vertically spaced container holds the request and the ordered list.
2. The introductory paragraph renders `script.asksFor` with secondary typography.
3. Every step renders a number, the instruction, and, when applicable, an approval note.

```mermaid
flowchart TD
    Start["Security Story Script Steps"] --> Ask["Render script.asksFor"]
    Ask --> Iterate["Iterate over script.steps"]
    Iterate --> Number["Render one-based StepNumber"]
    Number --> Text["Render step.text"]
    Text --> Decision{{"waitsForOk?"}}
    Decision -->|"No"| Next["Continue to next step"]
    Decision -->|"Yes"| Note["Render lock and Waits for your OK"]
    Note --> Next
    Next --> More{{"More steps?"}}
    More -->|"Yes"| Iterate
    More -->|"No"| Finish["Complete rendered sequence"]
```

### Introductory Request

`script.asksFor` is rendered before the list using `P` with a secondary tone. This separates the requested action from the individual instructions and ensures the component remains useful even when a story has no approval-gated steps.

### Ordered Steps

The implementation maps over `script.steps` and renders an ordered list. The displayed number is calculated as `i + 1`, so numbering is independent of any identifier in the source data and always begins at one.

Each list item uses a key formed from the array index and step text. This gives React a stable key for the rendered collection while preserving the source order.

### Approval-Gated Steps

When `step.waitsForOk` is truthy, the component adds a secondary inline note containing:

- A decorative lock icon from `lucide-react`.
- The literal message `Waits for your OK`.

The icon is marked `aria-hidden`, so assistive technologies receive the text message rather than an unnecessary duplicate icon announcement. The note is informational; this component does not render an approval control or implement the approval action.

## Component Interaction

```mermaid
sequenceDiagram
    participant Host as Security Story Host
    participant View as Security Story Script Steps
    participant Number as Step Number
    participant Type as Typography Primitives
    participant Icon as Lock Icon
    Host->>View: Provide SecurityStoryScript
    View->>Type: Render asksFor with secondary tone
    loop For each script step
        View->>Number: Render i plus 1
        View->>Type: Render step text
        alt Step waits for approval
            View->>Icon: Render decorative lock
            View->>Type: Render approval note with secondary tone
        else Step does not wait
            View->>View: Omit approval note
        end
    end
    View-->>Host: Rendered ordered playbook
```

The direct dependencies are intentionally small:

- `SecurityStoryScript` supplies the domain contract.
- `StepNumber` provides consistent numbered-step styling.
- `P` and `Span` provide shared typography and tone handling.
- `Lock` provides the approval-state visual cue.
- Utility-first class names define layout, spacing, sizing, and alignment.

## Layout and Styling

The implementation uses a vertical flex layout for the outer container and the ordered list. Spacing is expressed through design-system CSS variables:

- `--spacing-system-sf` separates the introduction from the list and separates list items.
- `--spacing-system-xsf` separates the number from the step content.
- `--spacing-system-xxs` separates instruction text from the approval note.

The step row aligns its contents at the start, allowing multi-line instructions to remain aligned with the top of the number marker. The text wrapper uses `min-w-0`, which allows long content to shrink and wrap within constrained layouts.

`StepNumber` renders the numbered marker with the shared numbered-step styling. This component does not set the marker's `current` state or accent color, so the default non-current presentation is used.

## Data and Control Flow

Security Story Script Steps is read-only from the perspective of application state. Its data flow is one-way:

```mermaid
flowchart TD
    Data["SecurityStoryScript"] --> Request["asksFor"]
    Data --> Collection["steps[]"]
    Request --> RequestView["Secondary Request Text"]
    Collection --> Mapping["Array Mapping"]
    Mapping --> Position["Array Position plus One"]
    Mapping --> Content["Step Text"]
    Mapping --> Gate["Approval Flag"]
    Position --> Marker["Numbered Marker"]
    Content --> Instruction["Instruction Text"]
    Gate -->|"True"| ApprovalText["Approval Note"]
    Gate -->|"False"| Omit["No Approval Note"]
```

There are no callbacks, local state hooks, effects, asynchronous operations, or navigation responsibilities. Any action taken after a reader reviews or approves a step belongs to the host surface or the playbook system outside this component.

## Accessibility Behavior

The component uses semantic list elements for the sequence of instructions:

- The ordered list communicates that step order matters.
- Each instruction is contained in a list item.
- Numbering is visible through `StepNumber` while the list semantics provide structural context.
- Approval status is expressed as text, not only through the lock icon.
- The lock icon uses `aria-hidden="true"` because it is decorative beside the visible status message.

The component does not create a button, link, checkbox, or dialog control. The phrase `Waits for your OK` should therefore be understood as a status or instruction for the containing experience, not as an interactive approval affordance.

## Runtime Scenarios

### Script With Multiple Steps

The component renders the request followed by every element in `script.steps`, preserving source order and assigning consecutive numbers beginning at one.

### Script With Approval Gates

A step whose `waitsForOk` flag is enabled receives an additional secondary line. Subsequent steps are still rendered immediately as part of the description; execution control is owned by the surrounding playbook experience.

### Script Without Approval Gates

When no step has `waitsForOk` enabled, the component renders only the request and numbered instructions. No empty status area is added.

### Empty Step Collection

The implementation still renders `script.asksFor` when `script.steps` is empty. The ordered list is present but contains no items. Any requirement that a story contain at least one executable step must be enforced by the producer or host, not by this renderer.

## Extension and Maintenance Guidance

When changing this component, preserve the separation between presentation and execution:

- Keep playbook execution and approval mutations in the host or service layer.
- Reuse `StepNumber`, `P`, and `Span` rather than duplicating their visual behavior.
- Keep approval state understandable in text as well as iconography.
- Preserve one-based numbering and source ordering unless the `SecurityStoryScript` contract changes.
- Treat unused fields such as `command`, `prompt`, and `example` as inputs for other security-story surfaces rather than adding unrelated rendering here.
- If step identity becomes available in the domain model, prefer that stable identity for list keys over a position-plus-text key.

## Source and Ownership

The implementation is maintained in the OpenFrame Frontend Core library and consumed by this frontend application through the published package artifact. For the authoritative implementation, see [`Security Story Script Steps source`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-script.tsx).
