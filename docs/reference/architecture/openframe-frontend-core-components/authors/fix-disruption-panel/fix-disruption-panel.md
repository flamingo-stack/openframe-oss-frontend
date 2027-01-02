# Fix Disruption Panel

The Fix Disruption Panel is a shared, client-rendered React component from the OpenFrame Frontend Core library. It explains the operational impact of applying a fix before the fix is run. The panel presents a disruption-level badge, a plain-language explanation of that level, and five labelled facts covering restart requirements, downtime, possible changes, undo availability, and recommended timing.

The module is consumed by applications such as `apps/web` in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the OpenFrame OSS Library:

- [Fix Disruption Panel source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/fix-disruption/fix-disruption-panel.tsx)

## Purpose and Responsibilities

The Fix Disruption Panel provides one consistent presentation for disruption information regardless of where a fix originates. A security story, chat card, OpenFrame patch, or script can supply the same `FixDisruption` value and receive the same user interface.

The module is responsible for:

- Translating a disruption level into a text label, icon, color scheme, and explanation.
- Rendering a reusable `DisruptionBadge` that does not depend on color alone to communicate severity.
- Converting structured fix-disruption data into the five display rows used by the panel.
- Showing loading placeholders while data is unavailable or a loading scope is active.
- Keeping the layout responsive by switching fact rows from a stacked layout to a two-column layout at the `content-md` breakpoint.

The module is not responsible for discovering disruption data, executing a fix, deciding whether a fix is safe, or attributing evidence references. It is a presentation component that renders the supplied assessment.

## Module Architecture

The module is implemented in `fix-disruption-panel.tsx` and assembles shared types, copy utilities, icon loading, loading primitives, status styling, and typography primitives.

```mermaid
flowchart TD
    Consumer["Fix Consumer"] --> Panel["FixDisruptionPanel"]
    Panel --> Badge["DisruptionBadge"]
    Panel --> Facts["fixDisruptionFacts"]
    Panel --> Loading["useLoadingScope and Loading Props"]
    Badge --> Copy["Disruption Copy and Badge Mapping"]
    Badge --> Icons["NamedIcon"]
    Panel --> Rows["Five Fact Rows"]
    Rows --> Typography["Typography and TextLineSkeleton"]
    Badge --> Status["StatusBadge"]
```

### Component Responsibilities

#### `FixDisruptionPanel`

`FixDisruptionPanel` is the primary exported component. It accepts a disruption object or `null`, determines whether the view is loading, renders the level summary, and maps the normalized facts into definition-list rows.

Its behavior is intentionally independent of the source of the fix. The component receives a complete disruption assessment and does not call an API, subscribe to NATS, mutate state, or launch an action.

#### `DisruptionBadge`

`DisruptionBadge` is the secondary exported component. It renders a `StatusBadge` with three coordinated signals:

1. Text in the form `Disruption: <Level>`.
2. A level-specific Lucide icon.
3. A level-specific status color scheme.

The icon and text ensure that the meaning remains available when color cannot be perceived.

## Data Model

The panel consumes the `FixDisruption` interface from the frontend core types. The supplied model contains the following fields:

| Field | Meaning | Rendering behavior |
|---|---|---|
| `level` | Overall disruption classification | Selects badge text, icon, color, and explanation |
| `restart` | Whether the fix requires a restart | Converted through the restart-label mapping |
| `downtime` | Plain-language duration of service interruption | Rendered as the downtime fact value |
| `mayStopWorking` | Known functionality that may stop working or change | Rendered as the impact fact value |
| `undo` | Whether and how the fix can be reversed | Converted through the undo-label mapping |
| `bestTime` | Recommended time to apply the fix | Rendered as the timing fact value |
| `refs` | One-based evidence positions supporting values | Carried by the data model but not rendered directly by this panel |

The component code uses the following disruption levels:

- `low`
- `medium`
- `high`

The `level` value is normalized defensively for the loading state. If `disruption` is `null`, the panel uses `low` as the temporary badge level while displaying loading placeholders.

## Severity Presentation

Each disruption level has a consistent presentation across the badge and explanatory text.

| Level | Badge label | Icon | Color scheme | Meaning |
|---|---|---|---|---|
| Low | `Disruption: Low` | `gauge` | `default` | Little or no interruption; people keep working. |
| Medium | `Disruption: Medium` | `circle-pause` | `orangeSoft` | A restart or a short break; plan when to do it. |
| High | `Disruption: High` | `octagon-alert` | `error` | Systems go down, something important may stop working, or it cannot be undone. |

The color mapping deliberately uses `orangeSoft` for medium disruption rather than a warning-yellow treatment. This preserves yellow for the product's call-to-action semantics.

## Fact Transformation and Rendering

The `fixDisruptionFacts` utility converts the structured model into an ordered array of labelled values. The panel then pairs each label with the corresponding value by index.

```mermaid
flowchart LR
    Input["FixDisruption"] --> Transform["fixDisruptionFacts"]
    Transform --> Ordered["Ordered Fact Array"]
    Labels["FIX_DISRUPTION_FACT_LABELS"] --> Rows["Definition List Rows"]
    Ordered --> Rows
    Rows --> View["Rendered Panel"]
```

The five rows are emitted in the order defined by `FIX_DISRUPTION_FACT_LABELS` and receive values in this order:

1. Restart requirement, using the configured restart-label mapping.
2. Downtime, using `disruption.downtime`.
3. Potentially unavailable or changed functionality, using `disruption.mayStopWorking`.
4. Undo behavior, using the configured undo-label mapping.
5. Best time, using `disruption.bestTime`.

The implementation uses a definition list. Each row contains a definition term for the label and a definition description for the value. On narrow content areas, the label appears above the value. At `content-md`, the label occupies one fraction of the row and the value occupies two fractions.

## Loading Behavior

Loading is derived from three conditions:

```text
loading = loading scope is active OR loading prop is true OR disruption is null
```

When loading is active:

- `DisruptionBadge` remains present with the fallback `low` level and receives `loading`.
- The level meaning is replaced with a `TextLineSkeleton` sized as an `h6` line.
- Every fact value is replaced with a `TextLineSkeleton`.
- The fact labels remain visible, preserving the final layout and preventing content from shifting when data arrives.

The panel intentionally keeps the same row structure while loading and after loading. This provides a stable loading experience and makes the component suitable for use inside a shared loading scope.

```mermaid
flowchart TD
    Start["Render Panel"] --> Scope["Check Loading Scope"]
    Scope --> Prop["Check Loading Prop"]
    Prop --> Data["Check Disruption Value"]
    Data --> Decision{{"Any Loading Condition?"}}
    Decision -->|"Yes"| Skeleton["Fallback Level and Skeleton Values"]
    Decision -->|"No"| Loaded["Level Meaning and Fact Values"]
    Skeleton --> Stable["Stable Panel Layout"]
    Loaded --> Stable
```

## Interaction and Data Flow

The panel has no user interaction handlers. Its data flow is one-way: a parent supplies a disruption assessment, and the panel derives display-only values.

```mermaid
sequenceDiagram
    participant Consumer as Fix Consumer
    participant Panel as FixDisruptionPanel
    participant Copy as Copy Utilities
    participant View as Rendered View
    Consumer->>Panel: Provide disruption and loading state
    Panel->>Copy: Resolve level labels and fact values
    Copy-->>Panel: Return presentation strings
    Panel->>View: Render badge, meaning, and fact rows
    Consumer->>Panel: Update disruption assessment
    Panel->>View: Re-render the same structure with new values
```

Because there are no callbacks or action props, applying a fix remains the responsibility of the surrounding feature. A parent can place an action button beside or below the panel without coupling that action to the panel's implementation.

## Public API

### `DisruptionBadge`

```typescript
function DisruptionBadge(props: {
  level: DisruptionLevel;
  loading?: boolean;
}): JSX.Element
```

#### Props

- `level`: Required disruption level. The supported values are `low`, `medium`, and `high`.
- `loading`: Optional loading flag forwarded to `StatusBadge`.

Use `DisruptionBadge` when a consumer needs only the severity indicator and not the detailed fact rows.

### `FixDisruptionPanel`

```typescript
function FixDisruptionPanel(props: {
  disruption: FixDisruption | null;
  loading?: boolean;
}): JSX.Element
```

#### Props

- `disruption`: A complete `FixDisruption` assessment, or `null` while the assessment is unavailable.
- `loading`: Optional explicit loading override. Loading is also inherited from `useLoadingScope`.

The component does not expose event callbacks, customization slots, or a mechanism for overriding copy. Shared copy and visual consistency are part of the component's contract.

## Styling and Design-System Integration

The component composes existing design-system primitives rather than defining local visual controls:

- `StatusBadge` provides badge layout, color treatment, and loading presentation.
- `NamedIcon` resolves the configured icon reference for the current disruption level.
- `TextLineSkeleton` provides loading placeholders for the summary and fact values.
- `useLoadingScope` allows the panel to follow an ancestor-controlled loading state.
- `Span` applies secondary tone to the level meaning.
- `typographyClass` applies primary and secondary heading typography to fact labels and values.

The layout uses design-token-based spacing variables, the shared `ods-border` border token, and the `content-md` responsive breakpoint. Consumers should therefore avoid wrapping the component in styling that changes the meaning of these tokens or hides the fact rows.

## Accessibility and Content Design

The module supports comprehension through redundant severity signals and semantic structure:

- The badge exposes the word `Low`, `Medium`, or `High` instead of relying on color alone.
- Each level has a distinct icon that reinforces the text label.
- Fact labels use definition-list semantics through `dt` and `dd` elements.
- Loading preserves labels and replaces only unavailable values, so users can understand the panel's structure while data is pending.
- Values are written as plain-language strings supplied by the disruption model, rather than requiring users to interpret internal status codes.

Consumers should provide concise, user-facing values for `downtime`, `mayStopWorking`, and `bestTime`. These fields are rendered as content, not transformed into technical explanations by the panel.

## Integration Guidance

Use the Fix Disruption Panel when a feature is about to present or apply a change that may affect service availability, user workflow, or reversibility.

A typical integration flow is:

1. Obtain or construct a `FixDisruption` assessment in the feature that owns the fix.
2. Render `FixDisruptionPanel` with `disruption={null}` or `loading={true}` while the assessment is pending.
3. Supply the completed assessment once available.
4. Render the feature's apply, schedule, or cancel controls separately.
5. Keep evidence references and fix execution logic in the owning feature; the panel only presents the assessment fields.

Do not use the panel as a decision engine. The component displays the supplied classification and does not validate whether the level agrees with the individual fact values.

## Operational Boundaries

The module has the following boundaries:

- **No data fetching:** It does not call an API or subscribe to a message bus.
- **No mutation:** It does not apply, schedule, or undo a fix.
- **No validation:** It assumes the supplied `FixDisruption` object is already meaningful and internally consistent.
- **No evidence rendering:** The `refs` field is available in the model but is not displayed by this panel.
- **No source-specific behavior:** The same rendering is used regardless of whether the fix comes from a security story, chat, patch, or script.

These boundaries keep the component reusable and make the feature that owns the fix responsible for operational decisions.

## Testing Considerations

Tests for consumers or the shared component should cover:

- Each disruption level selects the expected label, icon, color scheme, and meaning.
- All five fact rows appear in the configured order.
- Restart and undo enum values use their configured human-readable labels.
- `null` disruption renders the fallback badge and skeleton values.
- An explicit `loading` prop enables loading even when a disruption object exists.
- An active loading scope enables loading without an explicit prop.
- Loaded values replace skeletons without changing the row structure.
- Fact labels remain available while values are loading.
- The component accepts long plain-language values without requiring feature-specific layout logic.

## Summary

The Fix Disruption Panel is a presentation boundary for communicating the consequences of a proposed fix. `DisruptionBadge` communicates severity with text, icon, and color, while `FixDisruptionPanel` adds a stable five-row explanation and loading-safe layout. The component deliberately leaves assessment, evidence, and fix execution to its consumers, allowing the same operational-impact language to be reused throughout OpenFrame.
