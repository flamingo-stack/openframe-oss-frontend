# Chat Activity

The Chat Activity module provides the disclosure primitive used to present a line of work in the chat interface. It renders a compact activity row, optionally followed by an in-place expandable detail region. The component is supplied by the OpenFrame frontend core library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module is intentionally narrow: it does not fetch data, manage activity state, interpret chat messages, or decide how activity details are structured. The caller owns the activity content and expansion state; the module owns the disclosure interaction, visual layout, collapse animation integration, and accessibility attributes.

## Source And Ownership

- **Component:** `ActivityDisclosure`
- **Source package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`activity-disclosure.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/activity-disclosure.tsx)
- **Runtime boundary:** A client-side React component, marked with `'use client'`
- **Local module scope:** One component file, with no child modules listed in the supplied module tree

## Responsibilities

`ActivityDisclosure` has four responsibilities:

1. Render the caller-provided activity line.
2. Determine whether the line is informational or expandable based on whether `children` contains usable content.
3. Toggle the expanded state through the caller-provided `onToggle` callback.
4. Reveal or hide detail content in place while keeping collapsed content out of the tab order and accessibility tree through the `inert` attribute.

Expansion state is controlled rather than stored internally. This makes the component suitable for activity rows whose state is coordinated by a parent conversation, message, run, or activity-list controller.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Chat Activity Parent"] -->|"line, expanded, onToggle, children"| Disclosure["ActivityDisclosure"]
    Disclosure --> Collapsible["useCollapsible Hook"]
    Disclosure --> Button["Row Button"]
    Disclosure --> Detail["In Place Detail Region"]
    Button --> Chevron["Chevron Indicator"]
    Detail --> Content["Caller Provided Activity Details"]
```

The component sits between a chat activity renderer and the lower-level UI primitives supplied by the frontend core library. The parent decides which row is expanded. `ActivityDisclosure` delegates size and transition calculations to `useCollapsible`, while the button and icon provide the interaction affordance.

## Component Contract

The component accepts the following props:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `line` | `ReactNode` | Yes | The activity mark and text rendered in the row. |
| `expanded` | `boolean` | Yes | The current expansion state controlled by the parent. |
| `onToggle` | `() => void` | Yes | Callback invoked when an expandable row is pressed. |
| `children` | `ReactNode` | No | Detail content rendered below the line when supplied. |

The implementation considers a row expandable only when `children` is not `undefined`, `null`, or `false`. An empty string, zero, or another truthy React node is not treated as absent by this check. Callers should therefore omit `children` when a row is intended to be a non-interactive informational line.

## Rendering Modes

### Informational Row

When no usable `children` value is supplied, the component returns a single `div`. It renders `line` with a full-width flex layout and does not render a button, chevron, or collapsible container. `expanded` and `onToggle` have no visible effect in this mode.

This mode is appropriate for activity entries that have a label but no additional detail to reveal.

### Expandable Row

When detail content is supplied, the component renders two coordinated regions:

1. A row-styled button containing the activity line and a chevron.
2. A collapsible detail container containing the caller's children under a left border.

The button exposes `aria-expanded={expanded}` and invokes `onToggle` on activation. The chevron rotates 90 degrees while expanded. The detail container receives the style returned by `useCollapsible` and is marked `inert` while closed.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: onToggle
    Open --> Closed: onToggle
    Closed: aria-expanded false
    Closed: detail inert
    Open: aria-expanded true
    Open: detail interactive
```

## Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Row as ActivityDisclosure
    participant Parent as State Owner
    participant Hook as useCollapsible
    participant DetailContent as Detail Content
    User->>Row: Activate row button
    Row->>Parent: Invoke onToggle()
    Parent-->>Row: Re-render with expanded state
    Row->>Hook: Recalculate container presentation
    alt expanded
        Row-->>User: Show rotated chevron
        Row-->>DetailContent: Remove inert state
        DetailContent-->>User: Expose activity details
    else collapsed
        Row-->>User: Show closed chevron
        Row-->>DetailContent: Apply inert state
        DetailContent-->>User: Hide details from interaction
    end
```

## Layout And Visual Behavior

The component uses utility classes and design tokens from the frontend core styling system:

- Informational rows use a full-width, minimum-width-safe flex layout.
- The activity line and chevron are separated by the extra-small system spacing token.
- Expandable rows use the `row` button variant with the `inline` tone.
- The chevron uses a 200 ms transform transition and disables that transition when reduced motion is requested.
- Expanded details are offset beneath the activity mark, separated by a left border, and arranged as a single-column grid.
- The detail region uses the `containerStyle` returned by `useCollapsible`, allowing the hook to control its open and closed presentation.

The component does not impose a particular visual shape on `line`. The caller can provide a mark, label, status, or compound row content while preserving the shared disclosure behavior.

## Accessibility Behavior

The expandable mode is implemented as a native button, so keyboard activation and button semantics come from the UI button primitive rather than from a custom click target. The component also provides the following behavior:

- `aria-expanded` communicates the current state to assistive technology.
- The chevron is a visual state indicator and is not the source of the interaction.
- Closed detail content is marked `inert`, preventing focus and interaction while collapsed.
- The detail region remains adjacent to its triggering row, preserving the visual and structural relationship between summary and details.
- Reduced-motion users do not receive the chevron transform transition.

The component does not generate an explicit accessible name for the button. The supplied `line` content should therefore be meaningful when read as the button's label.

## Dependency Relationships

```mermaid
flowchart TD
    Activity["ActivityDisclosure"] --> React["ReactNode"]
    Activity --> ClassNames["cn Utility"]
    Activity --> Icon["Chevron02RightIcon"]
    Activity --> ButtonPrimitive["Button Primitive"]
    Activity --> CollapseHook["useCollapsible"]
    Activity --> DesignTokens["ODS Spacing, Border, Color, And Typography Tokens"]
```

### `cn`

The class-name utility combines the base chevron transition classes with the conditional `rotate-90` class. The component does not use it to merge caller-supplied classes because no class-name prop is exposed.

### `Chevron02RightIcon`

The generated icon communicates that the row can open. Its rotation is derived directly from `expanded` and is independent of the detail container's sizing behavior.

### `Button`

The frontend core button primitive supplies the row interaction. `ActivityDisclosure` configures it with `variant="row"`, `data-tone="inline"`, and `type="button"` so it does not accidentally submit a surrounding form.

### `useCollapsible`

The hook supplies `innerRef` and `containerStyle`. The component attaches the ref to the inner detail wrapper and applies the style to the outer wrapper. This separates disclosure layout mechanics from the activity row's content and state ownership.

## Data And State Flow

`ActivityDisclosure` has no internal React state and no network boundary. Its state flow is therefore deliberately simple:

```mermaid
flowchart LR
    State["Parent Expansion State"] --> Props["expanded Prop"]
    User["User Activation"] --> Callback["onToggle Callback"]
    Callback --> State
    Props --> ButtonState["aria-expanded And Chevron Rotation"]
    Props --> CollapseState["useCollapsible Presentation"]
    Children["Caller Detail Content"] --> Detail["In Place Detail Region"]
    CollapseState --> Detail
```

This design avoids duplicated state between the row and its parent. It also permits a parent to coordinate multiple rows, close one activity when another opens, or derive expansion from a larger chat-run state model.

## Integration Guidance

### Use A Controlled Expansion Model

Keep the source of truth for `expanded` in the parent. A typical integration stores an activity identifier or set of identifiers and passes a callback that updates that state. The component should not be wrapped with a second local toggle state unless the parent intentionally delegates control.

### Supply Stable Detail Content

Pass the detail view as `children` only when the row has meaningful content to disclose. If content is conditionally unavailable, omit `children` rather than rendering a placeholder that unintentionally makes the row appear expandable.

### Keep The Summary Self-Contained

Because `line` becomes the button content in expandable mode, it should identify the activity without relying exclusively on the hidden detail region. Include the activity kind and a concise status or label where appropriate.

### Avoid Nested Interactive Controls In The Line

The expandable line is rendered inside a button. Do not place links, buttons, or other interactive controls inside `line`; use the detail region for actions that need their own interaction semantics.

## Failure And Edge Cases

- **No details:** The component renders a non-interactive row and ignores toggling props visually.
- **Collapsed with details:** The summary remains visible, while the detail wrapper is inert and receives the collapsed presentation from `useCollapsible`.
- **Expanded with details:** The button reports an expanded state, the chevron rotates, and the detail content becomes interactive.
- **Falsy child values:** `undefined`, `null`, and `false` explicitly select informational mode. Other React nodes should be chosen deliberately by the caller.
- **Reduced motion:** The chevron transform transition is disabled through the `motion-reduce:transition-none` class. The collapse hook remains responsible for the container presentation.
- **Form placement:** The explicit `type="button"` prevents the disclosure row from acting as a form submit control.

## Testing Considerations

Tests for integrations using this component should verify behavior rather than implementation-specific class strings where possible:

1. A row without details renders its line without a disclosure button.
2. A row with details exposes a button with the correct `aria-expanded` value.
3. Activating the button calls `onToggle` exactly once.
4. The chevron reflects the `expanded` value.
5. Collapsed detail content is inert and expanded content is not inert.
6. Caller-provided detail content is rendered in place and remains associated with the summary row.
7. The button does not submit a surrounding form.

## Operational Boundaries

The module does not define:

- Chat transport or streaming behavior.
- Activity event parsing or grouping.
- Persistence of expansion state.
- Approval, tool-call, reasoning, or playbook semantics.
- Loading, error, or retry handling.
- Routing or navigation for activity details.

Those concerns belong to the parent chat activity or message components and their associated chat state, transport, and message models. `ActivityDisclosure` should remain a reusable presentation and interaction boundary for those higher-level features.

## Summary

Chat Activity standardizes how chat work is summarized and progressively disclosed. Its controlled props keep state ownership with the parent, its `useCollapsible` integration keeps layout behavior reusable, and its native button plus `aria-expanded` and `inert` handling provide a clear accessibility contract. The result is a small component that can present calls, thoughts, playbook steps, or other activity details without coupling the disclosure primitive to any particular chat protocol or data source.
