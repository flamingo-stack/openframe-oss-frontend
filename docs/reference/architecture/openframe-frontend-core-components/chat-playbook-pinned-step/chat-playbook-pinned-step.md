# Chat Playbook Pinned Step

The Chat Playbook Pinned Step module provides an out-of-view navigation affordance for an active playbook step. It renders a compact row beneath a chat thread only when the currently running step has moved outside the thread's scroll viewport. Selecting the row brings the active step back into view without requiring the reader to search through the conversation.

The implementation is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by this repository's web application. The source of truth is [`playbook-pinned-step.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-pinned-step.tsx).

## Purpose And Scope

Chat Playbook Pinned Step coordinates three concerns:

- **Run state selection:** identifies the active step in a `ChatPlaybookStepsPart`.
- **Viewport awareness:** observes the active step inside the supplied scroll container.
- **Return navigation:** offers a button that scrolls the active step into the center of the thread.

The module is intentionally focused on presentation and navigation. It does not execute playbook actions, mutate the playbook run, fetch messages, or own the chat thread. The parent supplies the playbook data, the scroll container reference, approval state, and a callback that runs before navigation.

## Architectural Context

The component sits at the boundary between chat protocol data and the rendered chat thread. Protocol helpers determine which step is active, while the rendered thread exposes the active step through a `data-playbook-run` attribute and an `aria-current="step"` marker.

```mermaid
flowchart LR
    Protocol["Chat Playbook Steps Part"] --> Active["Active Step Helper"]
    Protocol --> Number["Current Step Number Helper"]
    Thread["Rendered Chat Thread"] --> Target["Active Step DOM Target"]
    Active --> Pinned["Chat Playbook Pinned Step"]
    Number --> Pinned
    Target --> Observer["Intersection Observer"]
    Observer --> Pinned
    Pinned --> Button["Show Active Step Button"]
    Button --> Scroll["Thread Scroll Into View"]
```

### Dependency Responsibilities

| Dependency | Responsibility in Chat Playbook Pinned Step |
| --- | --- |
| `ChatPlaybookStepsPart` | Supplies the plan identity, title, and ordered step data. |
| `isActiveStep` | Selects the step currently in progress from the plan's steps. |
| `usePrefersReducedMotion` | Determines whether return navigation should animate. |
| `cn` | Combines the component's structural classes with an optional caller class. |
| `Button` | Provides the row-like, keyboard-accessible interaction surface. |
| `LIVE_PULSE_CLASS` | Adds the live pulse treatment to a currently active step indicator. |
| `STEP_WORDS`, `StepMark`, and `drawnStateOf` | Map execution and approval state to the visual marker and status label. |
| `currentStepNumber` | Converts the ordered step list into the displayed step number. |
| `IntersectionObserver` | Detects whether the active step is outside the supplied scroll viewport. |

The playbook step state, steps card, playbook field, and playbook inputs modules remain separate concerns. This module reuses their state and numbering helpers rather than duplicating those rules.

## Component API

The exported component is `PlaybookPinnedStep`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `plan` | `ChatPlaybookStepsPart` | Required | The playbook plan whose active step should be tracked. The plan identifier is used to locate the matching run in the thread. |
| `scrollRef` | `RefObject<HTMLElement \| null>` | Required | Reference to the scrollable chat-thread element. It is both the `IntersectionObserver` root and the source of the step target during navigation. |
| `awaitsApproval` | `boolean` | `false` | Indicates that an action in the active step is waiting for the reader's approval. This is passed into `drawnStateOf` to alter the displayed state. |
| `onShow` | `() => void` | Required | Callback invoked immediately before the thread is moved. Consumers can stop end-following or update related chat state before scrolling. |
| `className` | `string` | `undefined` | Optional additional class names for the outer row. |

The component returns no DOM when there is no active step or when the active step is visible. Consequently, callers can mount it continuously without separately coordinating visibility state.

## Target Resolution

The local `stepElement` helper resolves the active step from the current thread:

1. It reads the element from `scrollRef.current`.
2. It scopes the search to the playbook run identified by `plan.id` using `[data-playbook-run="..."]`.
3. It selects the descendant marked with `[aria-current="step"]`.
4. It uses `CSS.escape` when interpolating the plan identifier into the selector.

This scoping prevents an active step from another playbook run in the same thread from being observed or scrolled to. If the container, matching run, or current-step marker is unavailable, the component does not create an observer and remains hidden.

```mermaid
flowchart TD
    Start["Render Or Relevant Dependency Change"] --> Active["Find Active Step"]
    Active --> HasActive{{"Active Step Exists?"}}
    HasActive -->|"No"| Hidden["Render Nothing"]
    HasActive -->|"Yes"| Resolve["Resolve Matching Run And Current Step Element"]
    Resolve --> Target{{"Target And Scroll Root Exist?"}}
    Target -->|"No"| Hidden
    Target -->|"Yes"| Observe["Observe Target In Scroll Root"]
    Observe --> Visible{{"Target Intersects Root?"}}
    Visible -->|"Yes"| Hidden
    Visible -->|"No"| Render["Render Pinned Row"]
```

## Visibility Lifecycle

The component tracks `outOfSight` with local state. Its effect is rerun when any of the following changes:

- the plan identifier;
- the current step number;
- whether an active step exists; or
- the scroll reference identity.

On each effect run, the component resolves the current active-step element. When a target exists, it creates an `IntersectionObserver` with the chat thread as its root. The observer sets `outOfSight` to the inverse of `entry.isIntersecting`.

The cleanup function disconnects the observer and resets `outOfSight` to `false`. Resetting during cleanup avoids retaining stale visibility when a run advances and the previous step element is replaced.

The render guard is equivalent to “show only when an active step exists and that step is outside the viewport.” A plan with no active step, an active step that has not yet received its DOM marker, or a visible active step produces no pinned row.

## User Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as "Chat Parent"
    participant Pinned as "Chat Playbook Pinned Step"
    participant Root as "Thread Scroll Root"
    participant Observer as "Intersection Observer"
    participant Step as "Active Step Element"

    Parent->>Pinned: "Provide plan and scroll reference"
    Pinned->>Root: "Resolve matching run and current step"
    Pinned->>Observer: "Observe active step with root"
    Observer-->>Pinned: "Report step outside root"
    Pinned-->>Parent: "Render Show button"
    Parent->>Pinned: "Activate Show button"
    Pinned->>Parent: "Call onShow()"
    Pinned->>Step: "Scroll into view, centered"
    Step-->>Pinned: "Intersection changes"
    Observer-->>Pinned: "Report step visible"
    Pinned-->>Parent: "Remove pinned row"
```

When the reader activates the button, `onShow` runs first. The component then calls `scrollIntoView` on the freshly resolved target with `block: 'center'`. It selects `behavior: 'auto'` when reduced motion is preferred and `behavior: 'smooth'` otherwise. Resolving the target again at click time protects the action from stale element references after a streamed update or step transition.

## Rendering And State Presentation

The row consists of a top border and compact vertical padding, followed by a row-style `Button`. Its content has three areas:

1. **State marker:** a pulsing cyan dot for the `doing` state, or `StepMark` for other states.
2. **Step description:** the plan title is available to screen readers, followed by the current step number, total step count, step text, and any state label from `STEP_WORDS`.
3. **Navigation action:** a visible “Show” label, with “the plan” supplied as screen-reader-only context.

The state is calculated by calling `drawnStateOf(step, 'running', awaitsApproval)`. This keeps execution and approval presentation aligned with the shared playbook state model. The component does not infer approval semantics itself.

The step text is truncated visually to keep the pinned row on one line. The full plan title is not displayed as visible text in the row, but it is included in the accessible name context through the screen-reader-only title prefix.

## Accessibility And Motion

The interaction is implemented with the shared `Button` component and `type="button"`, so it does not submit an enclosing form. The active step is located through `aria-current="step"`, and nonessential state graphics are marked `aria-hidden`.

The button's visible action is concise, while the screen-reader-only text distinguishes “Show” as showing the plan. Reduced-motion preference is respected for the only animated navigation operation. The live pulse is limited to the visual indicator; the status text remains available in the row when a state label exists.

## Data And Control Flow

```mermaid
flowchart TD
    Plan["Chat Playbook Steps Part"] --> Steps["Ordered Steps And Plan ID"]
    Steps --> ActiveStep["Active Step"]
    Steps --> StepNumber["Current Step Number"]
    RootRef["Scroll Ref"] --> Selector["Escaped Run Selector"]
    PlanId["Plan ID"] --> Selector
    Selector --> DomStep["Current Step DOM Element"]
    DomStep --> Visibility["Intersection State"]
    ActiveStep --> Guard["Visibility Guard"]
    Visibility --> Guard
    Guard -->|"Out Of Sight"| State["Drawn Running Or Approval State"]
    State --> Row["Pinned Step Row"]
    Row -->|"Click"| Before["onShow Callback"]
    Before --> Move["Scroll Active Step To Center"]
```

The protocol and DOM are deliberately joined by the plan identifier and the current-step accessibility marker. The plan data determines what should be shown; the DOM determines whether the corresponding step is currently visible.

## Integration Guidance

Mount `PlaybookPinnedStep` in the chat layout that owns the playbook thread and its scroll container. The parent should:

- pass the same `HTMLElement` reference that contains the rendered playbook run;
- ensure rendered runs expose `data-playbook-run` with the plan identifier;
- ensure the active step exposes `aria-current="step"`;
- provide an `onShow` handler that pauses or adjusts any automatic end-follow behavior before navigation; and
- pass `awaitsApproval` when the current action requires reader confirmation.

The component is compatible with streamed playbook updates because it re-resolves the target when the current step number or active-step presence changes. The parent remains responsible for rendering the playbook run and for ensuring the DOM markers are kept in sync with protocol state.

## Edge Cases And Failure Behavior

| Situation | Behavior |
| --- | --- |
| The plan has no active step | The component returns `null`. |
| The active step has not been rendered yet | No observer is created and the row stays hidden. |
| The active step is inside the scroll root | The row stays hidden. |
| The active step leaves the scroll root | The row appears. |
| The step changes while observed | The effect cleans up the old observer and tracks the new target. |
| The target disappears before a click | The callback still runs, but no scroll occurs because the target lookup returns no element. |
| Reduced motion is preferred | Navigation uses instant scrolling. |
| The plan identifier contains selector-special characters | `CSS.escape` protects selector construction. |

## Testing Considerations

Tests for this module should focus on observable behavior rather than implementation details:

- no row is rendered when the plan has no active step;
- no row is rendered while the active step intersects the scroll root;
- an intersection change to non-intersecting renders the step number, text, and state label;
- the row is scoped to the correct `data-playbook-run` plan identifier;
- activating the button calls `onShow` before scrolling;
- reduced-motion preference selects `auto`, while the default selects `smooth`;
- observer cleanup occurs when the plan advances or the component unmounts; and
- a missing target does not throw during initial render or click handling.

A test environment should provide compatible `IntersectionObserver`, `CSS.escape`, and `scrollIntoView` stubs because these are browser APIs used by the component.

## Runtime And Ownership

Chat Playbook Pinned Step is not a separately published artifact in this repository. It is a component supplied by the OpenFrame OSS Library dependency and executed by the web application that consumes the frontend core package. The repository ecosystem records the frontend core package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`; the component source link above identifies the exact library revision documented here.

The component depends on browser viewport APIs and React client rendering. It therefore belongs in the client-side chat presentation layer, alongside the playbook step state, steps card, and chat message components that render the run itself.

## Summary

Chat Playbook Pinned Step keeps an active playbook step discoverable without forcing the reader to scroll manually. It observes the rendered step within the chat viewport, renders a compact status row only when that step is out of sight, preserves shared playbook state semantics, and returns the reader to the step with motion-aware scrolling.