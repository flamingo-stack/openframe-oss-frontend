# Security Story Fix Steps

The Security Story Fix Steps module presents the three-step interaction model for investigating and remediating a security story. It is a client-side React component from the OpenFrame Frontend Core library and is used by applications in this repository through the published frontend artifact.

The component turns a security-story subject and assistant name into a numbered, responsive set of fact cards. Its copy explains that the assistant investigates first and that a person must approve changes before anything is updated, blocked, or restarted.

## Module Scope

Security Story Fix Steps is intentionally a presentation component. It does not fetch security data, execute remediation, or make approval decisions. Instead, it composes copy from the shared security-story copy utility and renders that copy with the shared card, loading-scope, and typography primitives.

The implementation is supplied by the OpenFrame OSS Library:

- [Security Story Fix Steps source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-steps.tsx)

## Responsibilities

The module has four primary responsibilities:

1. Accept the assistant name and security-story subject as input.
2. Generate the canonical three-step explanation through `howAgentFixesSteps`.
3. Render each step as an ordered fact card with a numbered accent marker.
4. Replace title and description content with loading skeletons while the surrounding loading scope is active or the assistant name is unavailable.

The module does not own the surrounding page layout, security-story routing, assistant execution, approval state, or mutation state. Those concerns belong to the security-story page and action components that compose this module.

## Public API

### `SecurityStoryFixSteps`

`SecurityStoryFixSteps` is a client-side component with the following props:

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `agentName` | `string` | Yes | Display name of the assistant that checks the affected computers. An empty value keeps the content in its loading presentation. |
| `subject` | `string` | Yes | Product, vulnerability, or other security-story subject used to form the first question. |

The component returns an ordered list containing three cards. The number of cards is determined by `howAgentFixesSteps`; the component does not accept an arbitrary step collection.

## Architecture Overview

Security Story Fix Steps sits between security-story content utilities and shared presentation primitives. The parent security-story surface supplies contextual props, the copy utility supplies step data, and the UI primitives provide loading and visual treatment.

```mermaid
flowchart TD
    Parent["Security Story Surface"] -->|"agentName and subject"| FixSteps["Security Story Fix Steps"]
    FixSteps -->|"requests step copy"| Copy["Security Story Copy Utility"]
    FixSteps -->|"renders cards"| Card["Card Primitive"]
    FixSteps -->|"reads loading state"| Scope["Loading Scope"]
    FixSteps -->|"renders text and skeletons"| Typography["Typography Primitive"]
```

## Component Relationships

The component participates in a small, deterministic rendering pipeline:

- A parent security-story surface provides `agentName` and `subject`.
- `howAgentFixesSteps(agentName, subject)` returns the step titles and descriptions.
- `SecurityStoryFixSteps` maps that result into an ordered list of cards.
- `Card` supplies the fact-card container and list-item semantics.
- `P` supplies heading, secondary text, accent color, and loading-skeleton presentation.
- `useLoadingScope` supplies shared loading state from the surrounding UI context.
- `SECURITY_STORY_AGENT` identifies the assistant-specific accent color used for step numbers.

The component is therefore a view adapter rather than a stateful workflow engine.

## Step Content

The copy utility currently defines three steps for every subject:

| Order | Title pattern | User-facing meaning |
|------:|---------------|---------------------|
| 1 | `Ask in plain words` | The user can ask whether the organization is affected by the subject or product problem. |
| 2 | The assistant checks every computer | The assistant inventories findings and describes what it would change before making changes. |
| 3 | `A person approves` | No update, block, or restart occurs until a person explicitly says yes. |

For ordinary subjects, the first description is phrased as a question about `the <subject> problem`. The shared copy utility has a special no-product case that preserves its configured no-product wording rather than adding that suffix. This keeps subject-specific phrasing centralized outside the rendering component.

## Rendering Behavior

### Card Structure

The component renders an ordered list with a responsive grid:

- The list uses one column by default.
- At the `content-md` breakpoint, it uses three columns.
- Each step is rendered as a `Card` with `variant="fact"` and list-item semantics.
- Cards use the shared spacing tokens for gaps and padding.
- The step number is rendered as an accent heading and is hidden from assistive technology because the ordered-list semantics already communicate position.
- The title uses heading typography.
- The description uses secondary typography and is constrained to the standard two-line step height.

The two-line constraint is intentional: the module keeps cards visually aligned across responsive widths while preserving the same copy model for all three steps.

### Loading State

Loading is computed as:

```typescript
const loading = useLoadingScope() || !agentName;
```

This creates two loading paths:

1. **Inherited loading:** the surrounding loading scope is active, so the module skeletonizes text with the rest of the page.
2. **Unknown assistant:** `agentName` is empty, so the assistant-dependent title is not displayed prematurely.

The number marker remains visible during loading because it is structural rather than data-dependent. The title and description are passed to the typography primitive with `loading={loading}`. The description also receives `lines={2}`, matching the module's `STEP_TEXT_LINES` constant.

## Data Flow

```mermaid
flowchart LR
    Inputs["agentName and subject"] --> Generator["howAgentFixesSteps"]
    Generator --> Steps["title and text records"]
    Steps --> Map["map each record with index"]
    Map --> Number["ordered step number"]
    Map --> Title["title paragraph"]
    Map --> Text["description paragraph"]
    Loading["loading scope or missing agent"] --> Skeleton["loading presentation"]
    Skeleton --> Title
    Skeleton --> Text
```

The data flow has no side effects. The same input values produce the same rendered step copy, and loading only changes whether text is shown or represented by skeletons.

## Interaction Flow

Security Story Fix Steps explains an interaction sequence that is completed by surrounding application capabilities rather than by this component itself:

```mermaid
sequenceDiagram
    participant User as User
    participant Story as Security Story Surface
    participant Steps as Security Story Fix Steps
    participant Agent as Security Assistant
    participant Person as Approver
    User->>Story: Ask whether the subject affects the organization
    Story->>Steps: Provide agent name and subject
    Steps-->>User: Show the three investigation and approval steps
    Story->>Agent: Request a check of computers
    Agent-->>Story: Return findings and proposed changes
    Story->>Person: Request approval
    Person-->>Story: Approve or decline the proposal
    Story-->>User: Apply or withhold the proposed changes
```

The sequence diagram describes the product workflow documented by the cards. The module itself only renders the explanatory portion and does not call the assistant or process the approval response.

## Process States

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Ready: agentName available and scope inactive
    Loading --> Loading: scope active or agentName empty
    Ready --> Rendered: step copy generated
    Rendered --> Ready: props change
```

The loading state can persist while a parent scope is active even when an assistant name has already been supplied. When loading ends, the component renders the generated step title and text without maintaining local state.

## Accessibility and Semantics

- The outer element is an ordered list, preserving the sequence for assistive technologies and non-visual consumers.
- Each card is rendered as a list item.
- The visible number is marked `aria-hidden` because the ordered-list structure already conveys ordering.
- The component does not introduce buttons, links, focus management, or keyboard handlers.
- Loading is delegated to the shared typography primitive, allowing the application-wide skeleton treatment to remain consistent.

## Styling and Layout Contract

The module relies on shared design-system primitives rather than local style definitions:

- `grid`, `gap`, and responsive column classes establish the layout.
- `variant="fact"` identifies the card presentation.
- Spacing tokens control inter-card gaps and card padding.
- `tone="accent"` plus `data-accent={SECURITY_STORY_AGENT}` gives the number the assistant's configured color.
- `tone="secondary"` differentiates explanatory copy from the title.
- The fixed two-line description skeleton supports stable card heights while content loads.

Consumers should provide the component inside the intended security-story layout and should not duplicate the three-step copy in page-level code.

## Integration Guidance

When integrating Security Story Fix Steps:

1. Pass the assistant's display name once it is known.
2. Pass the security-story subject used by the surrounding story page.
3. Place the component within the parent loading scope if it should skeletonize with neighboring story content.
4. Keep remediation execution and approval handling in the surrounding story or action components.
5. Treat the step order and approval language as shared product copy, not as an application-specific workflow implementation.

A missing assistant name is supported and is intentionally treated as loading. A consumer should not replace it with a guessed label merely to avoid skeleton rendering.

## Failure Boundaries

Security Story Fix Steps has no explicit error state or recovery UI. If the parent supplies an unusual subject, the copy utility still produces a deterministic question. If the surrounding loading context is unavailable, `useLoadingScope` reads the default context behavior supplied by the shared UI system. Data-fetching and execution failures must be surfaced by the parent security-story flow.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation details:

- Three fact cards are rendered for normal inputs.
- The first step uses the supplied subject.
- The second step includes the supplied assistant name.
- The third step communicates human approval before changes.
- An empty assistant name causes title and description loading presentation.
- An active loading scope causes title and description loading presentation.
- The outer structure is an ordered list and each card is a list item.
- The visible number is not redundantly exposed to assistive technology.
- The descriptions use the two-line loading contract.

## Dependency Summary

| Dependency | Role |
|------------|------|
| `howAgentFixesSteps` | Produces the canonical titles and descriptions for the three cards. |
| `SECURITY_STORY_AGENT` | Selects the assistant accent identity for the step number. |
| `useLoadingScope` | Reads the inherited loading state. |
| `Card` | Provides fact-card styling and list-item rendering. |
| `P` | Provides typography and optional skeleton rendering. |

## Summary

Security Story Fix Steps is a focused, deterministic explanation component for the security-story remediation journey. It converts two contextual inputs into three responsive fact cards, makes the assistant's inspection behavior explicit, and reinforces that human approval precedes changes. Its loading behavior protects the assistant-dependent copy while the surrounding story is initializing, and its lack of workflow side effects keeps execution and approval responsibilities in the parent application flow.