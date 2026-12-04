# Logs List

The Logs List module provides a reusable, accessible presentation component for displaying operational log entries in a compact, scrollable timeline. It is published by the OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

The component is intentionally presentation-focused: its host supplies the log entries, loading state, height policy, empty-state copy, and optional selection callback. It does not fetch logs, manage pagination, open a detail view, or mutate log data.

Source implementation: [Logs List in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/logs-list.tsx).

## Purpose And Scope

Logs List turns an array of `LogEntry` values into a vertically arranged list of log cards. Each populated row presents:

- A severity indicator supplied by `LogSeverityDot`.
- The log title.
- A UTC-stable timestamp formatted for the year-month-day and time display.
- An optional tool icon supplied by `ToolIcon`.
- A keyboard- and pointer-activated row callback when the host provides `onLogClick`.

The module also owns the visual states around the list:

- Loading: a framed list with an announced loading region and a configurable number of skeleton rows.
- Empty: a framed message when loading has completed and the supplied log array is empty.
- Populated: a scrollable list of interactive rows, with optional connector lines between rows.

## Architecture Overview

Logs List sits at the boundary between application-owned data and shared presentation primitives. The application owns retrieval and state. Logs List owns layout, formatting, state-specific rendering, and interaction forwarding.

```mermaid
flowchart LR
    Host["Application Host"] -->|"logs and display props"| List["Logs List"]
    List -->|"severity"| Dot["Log Severity Dot"]
    List -->|"tool type"| Icon["Tool Icon"]
    List -->|"loading announcement"| Region["Loading Region"]
    List -->|"skeleton repetition"| Items["Loading Items"]
    List -->|"timestamp"| Format["UTC Date Formatter"]
    List -->|"selected log"| Host
```

The component is implemented in the `openframe-frontend-core` artifact rather than in this repository's application code. The artifact is pinned in this repository's ecosystem metadata at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Component Responsibilities

### Logs List

`LogsList` is a `forwardRef` component whose ref targets the outer frame or empty-state container. It selects one of three rendering branches in this order:

1. `loading === true` renders the loading branch, regardless of whether `logs` contains entries.
2. Otherwise, `logs.length === 0` renders the empty branch.
3. Otherwise, it renders the populated branch.

The component applies a shared frame class to loading and populated states. The empty state uses a simpler centered card style. A caller can append styles through `className`.

### Log Card

Each populated entry is rendered as a row with a stable React key based on `log.id`. The row is a `div` with button-like semantics: it has `role="button"`, `tabIndex={0}`, pointer activation, and keyboard activation for Enter and Space. Space and Enter prevent their default behavior before invoking the optional callback.

The row callback is adapted from the list-level API: when a row is activated, Logs List calls `onLogClick(log)`. If no callback is supplied, the row remains visually interactive but activation has no external effect.

### Log Card Skeleton

The loading branch repeats `LogCardSkeleton` through `LoadingItems`. Each skeleton preserves the populated row's main layout: a loading severity dot, a title bar, and a metadata bar. This keeps the loading surface aligned with the eventual content rather than replacing it with a differently sized spinner.

## Data Model

Logs List accepts `LogEntry` objects with the following fields:

| Field | Type | Use In Logs List |
| --- | --- | --- |
| `id` | `string` | React row key. It should be unique within the supplied array. |
| `ingestDay` | `string` | Part of the shared log model; not rendered directly by this component. |
| `eventType` | `string` | Part of the shared log model; not rendered directly by this component. |
| `severity` | `LogSeverity` | Drives the severity dot and its accessible severity label. |
| `title` | `string` | Primary row text. |
| `timestamp` | `string \| Date` | Formatted as the row's timestamp. |
| `toolType` | `ToolType` | Selects an optional tool icon. |
| `toolIcon` | `string` | Available on the shared model but not read by Logs List. |
| `message` | `string` | Available on the shared model but not rendered by this component. |
| `metadata` | `Record<string, unknown>` | Available on the shared model but not rendered by this component. |

Because message and metadata are not rendered here, hosts that need expanded payloads should use a separate details surface rather than expecting Logs List to expose them.

## Public Props

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `logs` | `LogEntry[]` | Required | Entries to render in the populated branch. |
| `maxHeight` | `string \| number` | `'400px'` | Sets the outer container's `maxHeight` and a `minHeight` of `200px`, except when set to `'100%'`. |
| `showConnector` | `boolean` | `true` | Shows vertical connector lines between adjacent rows. |
| `onLogClick` | `(log: LogEntry) => void` | Not set | Receives the activated log entry. |
| `loading` | `boolean` | `false` | Selects the loading branch before empty or populated rendering. |
| `skeletonRows` | `number` | `6` | Number of skeleton rows in the loading branch. Hosts can match this to a page size or query limit. |
| `emptyMessage` | `string` | `'No logs to display'` | Message shown when loading is false and no entries exist. |
| `className` | `string` | Not set | Additional classes on the outer rendered container. |

The ref type is `HTMLDivElement`. It is forwarded to the outer container in every rendering branch, which lets a host retain a stable reference while the branch changes.

## Rendering States

### Loading State

When `loading` is true, Logs List renders a bordered card containing a scrollable loading region. The region is labeled `Loading logs` for assistive technology. The number of rows is controlled by `skeletonRows`, with six rows as the typical fallback.

The loading rows use the same spacing constants as populated rows. Their severity dot is explicitly in loading mode, and their text is represented by `TextLineSkeleton` elements. The list does not display supplied log entries while loading.

### Empty State

When loading is false and the array is empty, Logs List renders `emptyMessage` centered inside a bordered card. The empty branch has no row skeletons, connector, click handling, or scroll wrapper.

### Populated State

When entries are available, Logs List renders a scrollable area inside a bordered card. The scroll area uses the configured height policy and horizontal and vertical padding. Every row receives a severity dot and timestamp; a tool icon is rendered only when `toolType` is present.

The connector is rendered only when all of the following are true:

- `showConnector` is true.
- The current row is not the final row.
- The connector is associated with the current row's wrapper.

The final row never receives a connector, avoiding a line that extends beyond the timeline.

```mermaid
flowchart TD
    Start["Render Logs List"] --> Loading{{"Loading?"}}
    Loading -->|"Yes"| LoadingView["Loading Frame And Skeleton Rows"]
    Loading -->|"No"| HasLogs{{"Has Log Entries?"}}
    HasLogs -->|"No"| EmptyView["Empty Message Card"]
    HasLogs -->|"Yes"| PopulatedView["Scrollable Log Frame"]
    PopulatedView --> Row["Render Log Row"]
    Row --> Connector{{"Connector Enabled And Not Last?"}}
    Connector -->|"Yes"| DrawConnector["Draw Connector"]
    Connector -->|"No"| Finish["Finish Row"]
    DrawConnector --> Finish
```

## Timestamp Consistency

Logs List delegates timestamp rendering to `formatDateTimeYmd` with a null timezone argument and a comma separator. The local `formatTimestamp` wrapper deliberately centralizes this choice so the server and clients agree on the rendered value during hydration. It accepts either a string or a `Date` and avoids hand-built UTC component formatting.

This means the host should provide timestamps that are parseable by the shared formatter. Logs List does not validate, normalize, or repair malformed timestamps.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant List as Logs List
    participant Host as Application Host
    User->>List: Activate a log row
    alt Enter or Space activation
        List->>List: Prevent default keyboard behavior
    else Pointer activation
        List->>List: Resolve row callback
    end
    List->>Host: Call onLogClick with LogEntry
    Host-->>List: Update detail view or navigation state
```

The component does not navigate by itself. A host can use the callback to open a log detail drawer, update route state, or coordinate another view. The callback receives the original object from the `logs` array, including fields that Logs List does not display.

## Layout And Height Behavior

The default outer style is a card-like vertical frame with hidden overflow. For any `maxHeight` other than `'100%'`, the component applies:

- `maxHeight`: the caller's value.
- `minHeight`: `200px`.
- A scrollable inner region in loading and populated states.

When `maxHeight` is exactly `'100%'`, the outer container receives `h-full` instead and no inline height styles are returned. This is useful when the parent controls the available height. The exact-string comparison means equivalent values such as `100` or `'100vh'` follow the normal max-height branch.

The `containerRef` used internally points to the populated scroll element. In the current implementation it is not exposed or used for additional behavior; the public ref remains attached to the outer `div`.

## Accessibility Characteristics

Logs List includes several accessibility-oriented behaviors:

- Loading content is wrapped in `LoadingRegion` with the label `Loading logs`.
- Skeleton rows are marked as loading items and hidden from ordinary row interaction.
- Severity dots expose labels such as the configured severity followed by `severity`.
- Populated rows are keyboard focusable through `tabIndex={0}`.
- Enter and Space activate a focused row.
- Connector lines are decorative and hidden with `aria-hidden`.

The row is implemented as a `div` with button semantics rather than a native button. Hosts should preserve the component's keyboard behavior when styling or wrapping it, and should avoid placing another interactive control inside a row without reviewing event propagation and focus behavior.

## Dependency Relationships

```mermaid
flowchart TD
    LogsList["Logs List"] --> Types["LogEntry And LogsListProps"]
    LogsList --> Severity["Log Severity Dot"]
    LogsList --> Tool["Tool Icon"]
    LogsList --> DateFormat["formatDateTimeYmd"]
    LogsList --> LoadingRegion["Loading Region"]
    LogsList --> Skeleton["Text Line Skeleton"]
    LogsList --> LoadingItems["Loading Items"]
    LogsList --> ClassNames["cn Class Name Utility"]
    Severity --> SeverityTypes["Severity Labels And Colors"]
    Tool --> ToolTypes["Tool Type Registry"]
```

All of these dependencies come from OpenFrame Frontend Core. Logs List only uses the shared `LogEntry` and `LogsListProps` contracts from the logs types module; it does not define a second log model locally.

## Usage Guidance

A host integrating Logs List should:

1. Fetch and transform backend records into `LogEntry` values before rendering.
2. Set `loading` while the query is in flight, and choose `skeletonRows` to approximate the expected result count.
3. Provide stable unique `id` values for all entries.
4. Provide a parsed `timestamp` string or `Date` compatible with the shared formatter.
5. Use `onLogClick` to connect row activation to a verified detail surface.
6. Use `showConnector={false}` when the list is not presented as a chronological or causal sequence.
7. Use `maxHeight="100%"` only when the parent establishes a usable height.
8. Pass a domain-specific `emptyMessage` when an empty result needs additional context.

A minimal integration shape is:

```tsx
<LogsList
  logs={logs}
  loading={isLoading}
  skeletonRows={pageSize}
  onLogClick={openLogDetails}
/>
```

The snippet shows the component contract only; data retrieval and `openLogDetails` remain application responsibilities.

## Operational Considerations

### Loading And Empty Precedence

Loading takes precedence over both populated and empty data. If stale logs remain in memory while a refresh is in progress, the user sees skeleton rows until `loading` becomes false. Hosts that want stale-while-revalidate behavior must implement that policy outside Logs List.

### Rendering Performance

The component maps every supplied entry on each render and does not virtualize rows. Hosts displaying very large result sets should page or limit data before passing it to Logs List. The scroll container constrains the visual surface but does not reduce the number of React rows created.

### Error Handling

Logs List has no error prop and does not catch callback, formatting, or rendering errors. Query errors and retry UX belong to the host page. A host can render an error surface instead of Logs List or provide an empty message only when an error is intentionally represented as an empty result.

### Unused Log Fields

`ingestDay`, `eventType`, `toolIcon`, `message`, and `metadata` remain available in the shared model for other log surfaces, but the current list does not render them. Do not infer from their presence that they are visible in this component.

## Testing Considerations

Tests for an application integration should cover:

- Loading precedence when `logs` is non-empty.
- The configured number of skeleton rows.
- Empty rendering and custom `emptyMessage`.
- Default and custom height behavior, including the exact `'100%'` branch.
- Severity and tool icon rendering.
- Connector visibility on intermediate rows and absence on the final row.
- Pointer activation and Enter or Space keyboard activation.
- Forwarded ref behavior across loading, empty, and populated branches.
- Passing the original `LogEntry` object to `onLogClick`.

The shared source file is the authoritative implementation reference for details such as class names, spacing, and formatter options.
