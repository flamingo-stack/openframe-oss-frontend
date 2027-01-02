# Chat Activity Row

The Chat Activity Row module provides the compact, thread-oriented presentation for a unit of assistant work. It renders a label, an execution state, optional status text, elapsed time, and—when detail content exists—a disclosure control for nested arguments or output.

The implementation is supplied by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application. The source of truth is [`activity-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/activity-row.tsx).

## Purpose

Chat Activity Row is the visual unit for work shown inside a chat thread, such as a thought, command, lookup, or grouped sequence of operations. Its design keeps operational detail subordinate to the answer:

- A row is text-first rather than a bordered card.
- Running work receives a pulsing cyan indicator.
- Failed work receives an error icon and error-colored note text.
- Completed work can display a caller-provided icon.
- Optional children are presented as expandable detail beneath the row.
- An elapsed-time readout appears when a valid start time is available and is hidden from assistive technology because it can update every second.

The component does not fetch data, execute work, or determine business status. Callers supply the label, state, timestamps, icon, note, and detail content.

## Architecture Overview

Chat Activity Row is a small composition layer around two library primitives: `ActivityDisclosure` owns the expandable row behavior, while `useElapsed` derives and refreshes the duration display. Styling is assembled with the shared `cn` utility, the generated failure icon, and the shared live-pulse class.

```mermaid
flowchart TD
    Caller["Chat thread or message renderer"] --> ActivityRow["ActivityRow"]
    ActivityRow --> ActivityDisclosure["ActivityDisclosure"]
    ActivityRow --> UseElapsed["useElapsed"]
    ActivityRow --> SharedStyles["cn and LIVE_PULSE_CLASS"]
    ActivityRow --> FailureIcon["XmarkCircleIcon"]
    ActivityDisclosure --> DisclosureContent["Nested activity detail"]
```

### Component Responsibilities

| Component or symbol | Responsibility |
| --- | --- |
| `ActivityRow` | Owns expansion state, constructs the visible line, selects state-specific indicators, and composes disclosure behavior. |
| `ActivityRowProps` | Defines the caller-facing inputs for content, state, timing, detail, and styling. |
| `ActivityDisclosure` | Renders a static line when there is no detail, or a button and collapsible detail region when children exist. |
| `useElapsed` | Computes elapsed duration and refreshes running rows once per second while the document is visible. |
| `ACTIVITY_DETAIL_CLASS` | Provides the standard raised, borderless surface class for a row's detail content. |
| `ActivityState` | Restricts the row state to `running`, `done`, or `failed`. |

## Rendering Model

The component first derives the elapsed value and builds a reusable `line`. The line contains an indicator slot, label and note text, and an optional duration. That line is passed to `ActivityDisclosure`, which determines whether the row is interactive based on the presence of `children`.

```mermaid
flowchart TD
    Input["ActivityRow props"] --> State["Resolve state, default done"]
    State --> Indicator["Choose running dot, failure icon, or caller icon"]
    State --> Duration["Compute elapsed duration"]
    Input --> Line["Build activity line"]
    Indicator --> Line
    Duration --> Line
    Line --> HasDetails{{"Detail children present?"}}
    HasDetails -->|"No"| Static["Render non-interactive activity line"]
    HasDetails -->|"Yes"| Toggle["Render row button and chevron"]
    Toggle --> Expanded{{"Expanded?"}}
    Expanded -->|"No"| Closed["Keep detail collapsed and inert"]
    Expanded -->|"Yes"| Open["Show detail on a left rail"]
```

## Public API

### `ActivityRowProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `ReactNode` | Required | Main description of the work. It may contain formatted or composed React content. |
| `state` | `ActivityState` | `done` | Controls the indicator and running text treatment. |
| `icon` | `ReactNode` | None | Completion indicator supplied by the caller. It is used only when the state is `done`. |
| `note` | `ReactNode` | None | Short status text appended after the label, such as a failure count. |
| `startedAt` | `string` | None | Start timestamp consumed by `useElapsed`. |
| `endedAt` | `string` | None | End timestamp consumed for non-running work. |
| `children` | `ReactNode` | None | Detail content such as arguments or output. Its presence makes the row expandable. |
| `className` | `string` | None | Additional classes applied to the outer full-width wrapper. |

### `ActivityState`

The state union contains three values:

- `running`: shows a pulsing cyan dot and applies primary text to the label.
- `done`: shows the supplied `icon`, if any, and represents finished work.
- `failed`: shows `XmarkCircleIcon` with the error color and keeps the label's optional note error-colored.

The default state is `done`. A completed row does not imply that the activity is absent; it means the named work has finished and remains visible in the thread.

### `ACTIVITY_DETAIL_CLASS`

`ACTIVITY_DETAIL_CLASS` is the shared class string for detail surfaces:

- full width with minimum-width protection,
- rounded corners,
- card background,
- system spacing padding,
- primary text color, and
- the `text-h6` typography scale.

The constant does not render anything by itself. Callers apply it to the content passed as `children` when they want the standard detail appearance.

## State And Indicator Behavior

The indicator slot has a fixed width and line-height-sized container, which keeps labels aligned even when different indicator types are used.

```mermaid
stateDiagram-v2
    [*] --> Done
    Done --> Running: "state changes to running"
    Running --> Done: "work completes"
    Running --> Failed: "work fails"
    Done --> Failed: "completion is reported as failure"
    Failed --> Running: "a new activity starts"
```

| State | Indicator | Label styling | Note styling | Duration |
| --- | --- | --- | --- | --- |
| `running` | Pulsing cyan dot with an accessible `Working on it` label | Primary text color | Error color if a note exists | Live duration when `startedAt` is present |
| `done` | Caller-provided `icon` | Secondary text color unless overridden by surrounding content | Error color if a note exists | Fixed duration when both timestamps are present |
| `failed` | `XmarkCircleIcon` with an accessible `Failed` label | Secondary text color | Error color | Fixed duration when both timestamps are present |

The component does not synthesize a completed icon. If a done row should have a visual mark, the caller must provide `icon`.

## Disclosure And Detail Layout

When `children` is absent, `ActivityDisclosure` renders the line as a non-interactive `div`; there is no chevron and nothing to press. When meaningful children are present, it renders the line inside a row-style button with `aria-expanded` and a rotating chevron.

Expanded detail is placed below the line inside a left border rail. Closed detail receives `inert`, keeping collapsed content out of the tab order and preventing it from being read as active content by assistive technology.

```mermaid
flowchart LR
    ActivityLine["Activity line"] -->|"No children"| PlainLine["Secondary text row"]
    ActivityLine -->|"Children exist"| DisclosureButton["Button with aria-expanded"]
    DisclosureButton -->|"Collapsed"| InertPanel["Hidden from interaction"]
    DisclosureButton -->|"Expanded"| Rail["Bordered detail rail"]
    Rail --> Detail["Arguments or output"]
```

The detail region is intended for supporting information, not for the primary answer or a separate approval surface. The component itself does not impose a detail schema; any React content can be supplied.

## Elapsed-Time Behavior

`useElapsed` accepts `startedAt`, `endedAt`, and a boolean derived from `state === 'running'`.

- A running row with `startedAt` sets up a one-second interval.
- The hook immediately refreshes the time when tracking begins rather than waiting for the first interval tick.
- The interval pauses while the document is hidden and resumes after `visibilitychange`.
- A non-running row uses `endedAt` as its endpoint and does not tick.
- If the required time range is incomplete, the hook returns `null` and the duration is omitted.
- The duration span is marked `aria-hidden` so screen readers do not repeatedly announce changing text.

```mermaid
sequenceDiagram
    participant Row as ActivityRow
    participant Hook as useElapsed
    participant Clock as Browser clock
    participant Document as Document visibility
    Row->>Hook: "startedAt, endedAt, running"
    Hook->>Clock: "Read current time"
    Hook-->>Row: "Formatted elapsed value"
    alt running and document visible
        Hook->>Clock: "Read time every second"
        Clock-->>Row: "Updated elapsed value"
    else document hidden
        Document-->>Hook: "visibilitychange"
        Hook-->>Row: "Stop interval while hidden"
    end
```

Timestamp strings are passed to `Date.parse`. Callers should provide consistently parseable timestamp values and should avoid omitting `endedAt` for non-running rows when a duration is expected.

## Accessibility And Interaction

Chat Activity Row includes several accessibility behaviors directly in its implementation:

- The running dot has `role="img"` and the label `Working on it`.
- The failure icon has `role="img"` and the label `Failed`.
- Expandable rows use a button and expose the current state with `aria-expanded`.
- Static rows remain non-interactive when there is no detail to open.
- The live elapsed value is hidden from screen readers to avoid repeated announcements.
- Collapsed detail is inert, so hidden controls do not participate in keyboard navigation.
- The disclosure chevron disables its transition when reduced motion is preferred.

The component does not add a custom click handler to the outer wrapper. Expansion is controlled by the disclosure button and local React state.

## Layout And Styling

The outer wrapper is full width and uses `min-w-0` to allow long labels to wrap within flex layouts. The visible line uses a compact gap and vertical padding from the design-system spacing tokens. Labels use `overflow-wrap: anywhere` and are clamped to two lines while collapsed. Expanding the row removes the clamp so the full label can be read.

The duration uses tabular numerals and does not shrink. This keeps changing values visually stable while preserving the row's layout. The failure note is appended with a middle dot separator and uses the error text token.

`className` is merged onto the outer wrapper with `cn`; callers can add layout or test-specific classes without replacing the component's base classes.

## Data And Control Flow In A Chat Thread

Chat Activity Row is a presentational endpoint in the larger chat rendering pipeline. A chat engine or message-part renderer determines what work occurred, maps that work to a label and state, and optionally supplies detail. Chat Activity Row then manages only local disclosure state and elapsed-time refresh.

```mermaid
flowchart TD
    ChatState["Chat state or message data"] --> Mapper["Thread activity mapper"]
    Mapper --> Props["ActivityRowProps"]
    Props --> Row["ActivityRow"]
    Row --> Status["Indicator, label, note, duration"]
    Row --> Disclosure["Optional ActivityDisclosure"]
    Disclosure --> Details["Arguments and output"]
    Status --> Reader["Chat reader"]
    Details --> Reader
```

This separation keeps transport, persistence, and activity semantics outside the component. It also allows the same row primitive to represent a single operation or a fold of multiple operations without changing the row's public contract.

## Usage Pattern

The following example shows the intended composition. The example uses the exported detail class for nested output and supplies explicit timestamps for elapsed-time rendering.

```tsx
import {
  ACTIVITY_DETAIL_CLASS,
  ActivityRow,
} from '@flamingo-stack/openframe-frontend-core/components/chat/activity-row';

<ActivityRow
  label="Inspecting the device"
  state="running"
  startedAt={startedAt}
>
  <div className={ACTIVITY_DETAIL_CLASS}>
    Checking the latest device status.
  </div>
</ActivityRow>
```

For completed or failed work, provide `endedAt` and, when appropriate, a caller-owned completion icon or a short note.

```tsx
<ActivityRow
  label="Run remediation command"
  state="failed"
  note="2 failed"
  startedAt={startedAt}
  endedAt={endedAt}
>
  <div className={ACTIVITY_DETAIL_CLASS}>
    The command output is available here.
  </div>
</ActivityRow>
```

These snippets describe the component contract; the exact import path should follow the consuming application's package exports.

## Operational Considerations

- Use `running` only while work is active so the interval and pulsing indicator are not retained unnecessarily.
- Supply `startedAt` for meaningful live timing. Without it, a running row has no elapsed readout.
- Supply both timestamps for a stable completed or failed duration.
- Keep `note` concise because it shares the label line and is intentionally secondary.
- Use `children` only when there is useful detail to disclose. A row with empty detail should remain a static line.
- Apply `ACTIVITY_DETAIL_CLASS` to detail content when consistency with the design-system surface is desired.
- Avoid putting the primary answer inside the detail region; the row is designed to keep the answer visually prominent.

## Testing Guidance

Tests for integrations using Chat Activity Row should verify behavior rather than internal class names alone:

1. A default row renders as done and does not expose a disclosure control without children.
2. A running row shows the accessible working indicator and updates elapsed time when a start timestamp is present.
3. A failed row shows the accessible failure indicator and renders its note with error styling.
4. A row with children exposes a button, toggles `aria-expanded`, and reveals the detail rail when expanded.
5. Collapsed detail is not keyboard-interactive.
6. Missing or incomplete timestamps omit elapsed time rather than displaying an invalid duration.
7. Long labels remain readable when collapsed and are fully available after expansion.

## Source Reference

The implementation and related chat primitives come from the OpenFrame OSS Library:

- [`activity-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/activity-row.tsx)

The module is consumed through the pinned `@flamingo-stack/openframe-frontend-core` dependency used by OpenFrame OSS Frontend. No additional local source file is required for the row's rendering logic.
