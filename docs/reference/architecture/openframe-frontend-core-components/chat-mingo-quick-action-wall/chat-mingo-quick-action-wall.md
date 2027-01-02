# Chat Mingo Quick Action Wall

The Chat Mingo Quick Action Wall is the adapter that renders Mingo's suggested actions in the chat empty state and in hosts that place the action row above a composer. It converts the Mingo-specific `MingoQuickAction` model into the shared `QuickActionChip` model, then delegates layout, loading behavior, accessibility, and the optional “All” action list to `QuickActionSet` and `QuickActionRow`.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. See the verified source file in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-quick-action-wall.tsx).

## Purpose And Scope

Chat Mingo Quick Action Wall provides a stable visual surface for contextual actions without owning chat transport or conversation state. Its responsibilities are to:

- Accept Mingo actions in their display order.
- Translate each action into the shared quick-action chip contract.
- Preserve action callbacks through the translation.
- Render the shared quick-action row, including the optional complete action list.
- Keep the row's height stable while actions load or when a host requests a reserved empty row.
- Optionally render the current page address as a topic stamp.
- Render no action row when there are no actions and no layout reservation is requested.

It does not fetch actions, create dialogs, send network requests, or decide which actions are relevant to a page. Those concerns belong to the host and the surrounding Mingo chat orchestration.

## Module Architecture

The module has two layers. `MingoQuickActionWall` is the Mingo-facing adapter. `QuickActionSet` is the layout-facing wrapper that applies page-topic behavior and empty-state reservation before delegating to `QuickActionRow`.

```mermaid
flowchart TD
    Host["Mingo chat host"] --> Wall["MingoQuickActionWall"]
    Wall --> Convert["toChip conversion"]
    Convert --> Set["QuickActionSet"]
    Set --> Topic["usePageTopicStamp and PageTopicLabel"]
    Set --> Row["QuickActionRow"]
    Row --> Chip["QuickActionChip rendering"]
    Row --> All["Optional All action list"]
    Chip --> Callback["Translated onSelect callback"]
    Callback --> Host
```

### Source And Runtime Ownership

The four documented symbols are defined in the OpenFrame Frontend Core library:

| Symbol | Responsibility |
| --- | --- |
| `MingoQuickActionWall` | Public Mingo-facing component and empty-state behavior. |
| `MingoQuickActionWallProps` | Props for Mingo actions, loading, topic display, reservation, and accent. |
| `QuickActionSet` | Shared row wrapper with topic-stamp and layout-stability behavior. |
| `QuickActionSetProps` | Props for normalized chips and row presentation options. |

The frontend application supplies the action data and callbacks. The library supplies the rendering primitives and page-topic context. The module is therefore a presentation adapter rather than an independent feature service.

## Component Responsibilities

### MingoQuickActionWall

`MingoQuickActionWall` is the public entry point for Mingo actions. It accepts `MingoQuickAction` values and maps them with the local `toChip` function:

- `id` remains the stable identifier.
- `label`, `description`, `icon`, and `variant` are copied.
- `onClick` becomes the shared chip's `onSelect` callback.

The component reads the page-topic default from `usePageTopicStamp`. If the action list is empty, loading is false, and `reserve` is false, it returns either a standalone `PageTopicLabel` or `null`. Otherwise, it renders `QuickActionSet`.

This early return is important: a page with no actions does not leave an empty action-row box unless its host explicitly asks for reserved space.

### QuickActionSet

`QuickActionSet` owns the row-level layout policy:

- It resolves `showTopic` from the explicit prop or the `PageTopicsContext` default.
- It computes whether the set is empty only when it is not loading.
- If `reserve` is true for an empty, non-loading set, it renders an invisible, inert loading row to preserve the normal row height.
- If topic display is disabled, it renders the row in a shrink-to-content wrapper.
- If topic display is enabled, it places the row and `PageTopicLabel` on one line.

The topic label is not given its own line. The surrounding flex layout keeps it beside the action row, while the row itself is allowed to shrink through its `min-w-0 flex-1` wrapper.

### QuickActionRow

`QuickActionRow` is the shared rendering primitive from OpenFrame Frontend Core. It handles the one-line action presentation, horizontal overflow, the pinned “All” affordance, loading tags, and the accessible group label. Chat Mingo Quick Action Wall passes through the normalized chips, optional complete action list, loading flag, accent, and label defaults supplied by the shared contract.

The wall does not duplicate chip styling or row interaction logic. Changes to chip variants, icons, themes, or the “All” affordance remain encapsulated in the shared quick-action components.

## Public API

### MingoQuickActionWallProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `quickActions` | `ReadonlyArray<MingoQuickAction>` | Required | Actions shown directly in the row. |
| `all` | `ReadonlyArray<MingoQuickAction>` | The row's own actions when omitted | Complete action set used by the “All” list. |
| `loading` | `boolean` | `false` | Draws the row's loading form while actions are being read. |
| `accent` | `QuickActionAccent` | Shared-row default | Tint for the “All” glyph and related row presentation. |
| `showTopic` | `boolean` | Page-topic context default | Controls whether the page address is shown beside the row. |
| `reserve` | `boolean` | `false` | Keeps the action-row height when there are no actions. |
| `className` | `string` | Not set | Additional class names applied to the set or standalone topic label. |

### QuickActionSetProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `chips` | `ReadonlyArray<QuickActionChip>` | Required | Normalized chips in display order. |
| `all` | `ReadonlyArray<QuickActionChip>` | Not set | Complete normalized set for the “All” list. |
| `theme` | `QuickActionThemeSpec` | Not set | Default chip theme for chips without an individual theme. |
| `accent` | `QuickActionAccent` | Not set | Row accent passed to `QuickActionRow`. |
| `loading` | `boolean` | `false` | Shows loading tags and preserves the row shape. |
| `label` | `string` | `Quick actions` | Accessible name for the action group. |
| `showTopic` | `boolean` | Page-topic context default | Controls the page-topic label. |
| `reserve` | `boolean` | `false` | Preserves row height for an empty set. |
| `className` | `string` | Not set | Additional layout classes. |

## Action Normalization

The Mingo model and the shared chip model intentionally differ at the callback boundary. Mingo actions expose `onClick`, while the row consumes `onSelect`. The conversion is deliberately shallow and preserves the action's presentation data.

```typescript
const toChip = (action: MingoQuickAction): QuickActionChip => ({
  id: action.id,
  label: action.label,
  description: action.description,
  icon: action.icon,
  variant: action.variant,
  onSelect: action.onClick,
});
```

Only fields represented by the wall's conversion are forwarded. In particular, the wall does not derive a prompt, assign a theme, or alter the action order. Any prompt execution behavior is already captured by the callback supplied by the host.

## Rendering And Layout Behavior

### Normal Rendering

When `quickActions` contains one or more actions, the wall maps them to chips and renders a `QuickActionSet`. The set delegates to `QuickActionRow`, which presents the row and uses `all` when supplied for the complete action list.

```mermaid
sequenceDiagram
    participant Host as Chat host
    participant Wall as MingoQuickActionWall
    participant Set as QuickActionSet
    participant Row as QuickActionRow
    Host->>Wall: Provide quickActions and callbacks
    Wall->>Wall: Map MingoQuickAction to QuickActionChip
    Wall->>Set: Pass normalized chips and layout props
    Set->>Set: Resolve topic visibility and reservation
    Set->>Row: Render chips, all, loading, and accent
    Row-->>Host: Display interactive quick-action row
    Host->>Row: User selects a chip
    Row->>Host: Invoke normalized onSelect callback
```

### Loading

When `loading` is true, the wall renders the loading form even if `quickActions` is empty. This allows a host to keep a greeting and composer in stable positions while actions are being read. The row's loading presentation is owned by `QuickActionRow`; the wall only propagates the state.

### Empty Without Reservation

When all of the following are true, `MingoQuickActionWall` does not render a row:

- `quickActions.length === 0`
- `loading === false`
- `reserve === false`

If topic display is enabled, it renders `PageTopicLabel` instead. Otherwise it returns `null`.

### Empty With Reservation

When `reserve` is true and the set is empty, `QuickActionSet` renders an invisible and inert loading row. This row is not exposed to assistive technology and cannot receive interaction, but it occupies the same height as the regular row. The behavior prevents surrounding content from shifting when contextual actions appear or disappear.

```mermaid
flowchart TD
    Start["Receive Mingo quick actions"] --> Loading{{"Loading?"}}
    Loading -->|"Yes"| RenderSet["Render QuickActionSet in loading form"]
    Loading -->|"No"| HasActions{{"Has actions?"}}
    HasActions -->|"Yes"| RenderSet
    HasActions -->|"No"| Reserve{{"Reserve row height?"}}
    Reserve -->|"Yes"| Reserved["Render invisible inert loading row"]
    Reserve -->|"No"| Topic{{"Show topic?"}}
    Topic -->|"Yes"| Stamp["Render PageTopicLabel"]
    Topic -->|"No"| Nothing["Render nothing"]
```

## Page Topic Integration

The component uses two page-topic mechanisms:

1. `usePageTopicStamp()` supplies the default visibility preference from the page-topic context.
2. `PageTopicLabel` reads the current page topic and address and renders the address with a tooltip describing whether the page was tagged under a different topic.

An explicit `showTopic` prop takes precedence over the context default. This gives hosts a consistent global default while allowing a particular wall to opt in or out.

When a topic is requested, the label is rendered on the same line as the action row. When the action set is empty, the wall can render the label alone, which gives page-topic tooling a visible marker even on pages that have no quick actions yet.

## Data And Interaction Flow

```mermaid
flowchart LR
    Actions["MingoQuickAction array"] --> Normalize["Map fields and callback"]
    Normalize --> Visible["Visible chip array"]
    Complete["Optional all action array"] --> NormalizeAll["Map complete set"]
    NormalizeAll --> Menu["All action list"]
    Visible --> Row["QuickActionRow"]
    Menu --> Row
    LoadingState["Loading state"] --> Row
    TopicContext["Page topic context"] --> TopicDecision["Resolve showTopic"]
    TopicDecision --> TopicLabel["PageTopicLabel"]
    Row --> UserAction["User selects action"]
    UserAction --> Callback["Mingo onClick callback"]
```

The wall is synchronous from a rendering perspective. It performs no asynchronous work and has no internal state. Its observable behavior is determined by current props and the page-topic context.

## Accessibility And Interaction

- `QuickActionSet` defaults the group label to `Quick actions` when no label is supplied to the shared row.
- Stable action identifiers are preserved as chip identifiers and menu-item keys.
- Loading reservation markup is `aria-hidden` and inert, so it does not create a false interactive surface.
- The row's keyboard and pointer behavior is delegated to `QuickActionRow` and `QuickActionChip`.
- The page-topic label is informational and includes a title describing the page-topic relationship.

Hosts should provide stable `id` values and callbacks that remain valid for the lifetime of the rendered action. They should also avoid using `reserve` as a substitute for loading state: `loading` communicates that action data is still being read, while `reserve` only controls layout preservation for an empty result.

## Integration Guidance

Use `MingoQuickActionWall` when the source data is already expressed as `MingoQuickAction` values, such as a Mingo welcome or empty-state surface. Supply `all` when the visible row intentionally contains only a subset of available actions.

Typical host decisions are:

- Set `loading` while the host resolves contextual actions.
- Set `reserve` when the surrounding composer or greeting must not move even after an empty result.
- Omit `showTopic` to follow the page-topic provider's shared default.
- Set `showTopic` explicitly when a surface has different instrumentation or presentation needs.
- Supply `accent` when the host needs a specific tint for the row's “All” glyph.

The wall should not be used to implement action fetching, prompt construction, dialog creation, or transport subscriptions. Those responsibilities belong to the Mingo chat host and the broader chat engine.

## Invariants And Edge Cases

| Situation | Result |
| --- | --- |
| Actions exist and loading is false | A normal quick-action row is rendered. |
| Actions are empty and loading is true | A loading row is rendered. |
| Actions are empty, loading is false, and reserve is false | No row is rendered, with an optional standalone topic label. |
| Actions are empty, loading is false, and reserve is true | An invisible inert row preserves the row height. |
| `showTopic` is omitted | The page-topic context decides visibility. |
| `showTopic` is explicitly `false` | The page-topic label is suppressed. |
| `all` is omitted | The shared row can use its visible chips as the complete action set. |
| `all` is supplied | The shared row receives a separate complete action set for its “All” list. |
| An action has no `onClick` | The resulting chip has no `onSelect` callback and remains non-selecting according to shared chip behavior. |

## Testing Considerations

Tests for this module should focus on observable prop combinations rather than implementation details:

1. Confirm that action fields and the callback are mapped from `MingoQuickAction` to `QuickActionChip`.
2. Confirm that an action-bearing wall renders the shared row.
3. Confirm that loading renders the loading form with an empty action list.
4. Confirm that an empty, non-loading, non-reserved wall returns no row.
5. Confirm that an empty reserved wall keeps the row height without exposing an interactive loading row.
6. Confirm that explicit `showTopic` overrides the page-topic context default.
7. Confirm that a topic label can render by itself when no actions exist.
8. Confirm that `all` is normalized independently from the visible action list.

Because the implementation has no internal state or asynchronous effects, tests do not need timers, network mocks, or transport fixtures. The main integration seam is the page-topic context and the shared row's rendering contract.

## Related Implementation Boundaries

- The Mingo-facing action type comes from the `mingo-welcome` component family.
- The normalized chip contract and chip presentation come from `quick-action-chip`.
- Row layout, loading visuals, and the “All” interaction come from `quick-action-row`.
- Page address and topic rendering come from the page-topic context and `PageTopicLabel`.
- Chat transport, dialog lifecycle, and action acquisition are outside this module.

This separation keeps Chat Mingo Quick Action Wall small: it is the bridge between Mingo action data and the reusable chat quick-action presentation system.
