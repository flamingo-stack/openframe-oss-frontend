# Chat Mingo Quick Action Wall

The Chat Mingo Quick Action Wall is the empty-state and composer-adjacent presentation layer for Mingo's suggested chat actions. It converts Mingo-specific actions into the shared quick-action chip model and delegates layout, interaction, loading presentation, and horizontal overflow behavior to `QuickActionRow`.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications in this repository. Its source is [`mingo-quick-action-wall.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-quick-action-wall.tsx).

## Purpose and Scope

The Chat Mingo Quick Action Wall provides two related components:

- `MingoQuickActionWall` is the Mingo-facing adapter. It accepts `MingoQuickAction` values, converts them to `QuickActionChip` values, and renders a shared action set.
- `QuickActionSet` is the lower-level layout component. It renders chips and optional leading items, preserves the row height while loading or empty, and optionally appends the current page topic stamp.

The module does not fetch actions, send chat messages, or decide which actions belong to a page. Those responsibilities remain with the host and with the callback supplied on each action. A selected action invokes its existing `onClick` callback through the shared chip row.

## Architecture Overview

```mermaid
flowchart TD
    Host["Mingo welcome or composer host"] --> Wall["MingoQuickActionWall"]
    Wall --> Convert["Convert MingoQuickAction to QuickActionChip"]
    Convert --> Set["QuickActionSet"]
    Set --> Row["QuickActionRow"]
    Set --> Topic["PageTopicLabel"]
    Row --> Chip["Quick-action chips and All list"]
    Chip --> Callback["Mingo action onClick"]
    Set --> Topics["Page topics context"]
```

The adapter keeps the Mingo-specific API at the boundary while allowing the visual row to be shared by other chat surfaces. `QuickActionSet` also reads page-topic context so the same topic-stamping policy can be used by every host that renders the set.

## Component Relationships

### MingoQuickActionWall

`MingoQuickActionWall` is the public entry point for Mingo actions. It accepts an array of `MingoQuickAction` values and an optional array of leading Mingo actions. Each action is mapped by `toChip` as follows:

| Mingo action value | Shared chip value |
|---|---|
| `id` | `id` |
| `label` | `label` |
| `icon` | `icon` |
| `variant` | `variant` |
| `onClick` | `onSelect` |

The mapping deliberately preserves the action identity and presentation metadata while adapting the callback name expected by `QuickActionRow`.

When there are no actions, no leading items, no loading state, and `reserve` is disabled, the component avoids creating the row. If topic display is enabled, it renders only `PageTopicLabel`; otherwise it renders nothing. This makes the no-action state visually empty without removing optional page diagnostics.

### QuickActionSet

`QuickActionSet` owns row-level composition and layout policy. It accepts already-adapted `QuickActionChip` values and supports:

- `leading` items that are pinned before regular actions and are not part of the action list.
- A default `theme` and optional `accent` passed to the shared row.
- A loading state passed to the row so its loading form occupies the same visual footprint.
- An accessible group `label`, defaulting to `Quick actions`.
- Optional page-topic stamping through `PageTopicLabel`.
- Optional height reservation when there are no actions.

The component uses `usePageTopicStamp()` as the default for `showTopic`. An explicit `showTopic` value takes precedence. This means a host can configure topic labels globally through the page-topics context while still overriding the behavior for a specific wall.

### QuickActionRow

`QuickActionRow` is the shared rendering primitive. The Chat Mingo Quick Action Wall supplies its chips, leading items, theme, accent, loading state, and accessible label. The row is responsible for presenting the one-line chip surface, horizontal scrolling, the pinned `All` affordance, and invoking each chip's selection callback.

The Chat Mingo Quick Action Wall does not duplicate those behaviors. This separation keeps action conversion and page-aware composition distinct from chip rendering.

### PageTopicLabel and Page Topics Context

`PageTopicLabel` is optional metadata shown at the end of the same line as the action row. `QuickActionSet` obtains the default visibility decision from `usePageTopicStamp()`. The topic label is intentionally kept on the action line rather than placed on a separate line, so it does not add another layout band to the chat surface.

## Data and Control Flow

```mermaid
flowchart LR
    Actions["MingoQuickAction array"] --> Map["toChip mapping"]
    Leading["Leading Mingo actions"] --> MapLeading["toChip mapping"]
    Map --> Chips["QuickActionChip array"]
    MapLeading --> LeadingChips["Leading chip array"]
    Chips --> Set["QuickActionSet"]
    LeadingChips --> Set
    Loading["Loading flag"] --> Set
    TopicOverride["showTopic override"] --> Set
    Context["Page topics context"] --> Set
    Set --> Row["QuickActionRow"]
    Set --> Stamp["PageTopicLabel when enabled"]
    Row --> Select["onSelect callback"]
    Select --> ActionClick["Original Mingo onClick"]
```

The flow is synchronous from the component's perspective. The wall does not await a result from `onClick`; the host decides whether the callback sends a prompt, opens a chat state, or performs another action.

## Layout Behavior

### Normal Action State

When actions or leading items are present, `QuickActionSet` renders `QuickActionRow` directly. If topic display is enabled, the row is placed in a flexible, minimum-width container and `PageTopicLabel` is placed beside it. The topic label remains shrink-resistant while the action row can contract and scroll horizontally.

### Loading State

The `loading` flag is passed to `QuickActionRow`. The row draws its loading form instead of relying on the host to provide a separate skeleton. This preserves the action line's height while actions are being read and prevents content below the row, such as a composer, from shifting when the actions arrive.

### Empty State Without Reservation

If there is no loading state, no regular action, and no leading item, the wall returns early. With topic display disabled, the result is `null`. With topic display enabled, only the topic label is returned.

### Empty State With Reservation

When `reserve` is enabled, `QuickActionSet` renders an invisible, inert loading row when there is nothing to show. The hidden row retains the row's natural height but is not exposed to assistive technology and cannot receive interaction. This allows surrounding content to remain stable even when the current page has no actions.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: actions are being read
    Loading --> Ready: actions arrive
    Ready --> Empty: no actions
    Empty --> Reserved: reserve is enabled
    Empty --> Hidden: reserve is disabled
    Reserved --> Ready: actions become available
    Hidden --> Ready: actions become available
```

## Public Props

### QuickActionSetProps

| Prop | Type | Behavior |
|---|---|---|
| `chips` | `ReadonlyArray<QuickActionChip>` | Regular actions, rendered in the supplied order. |
| `leading` | `ReadonlyArray<QuickActionChip>` | Optional non-action or pinned items shown before regular actions. |
| `theme` | `QuickActionThemeSpec` | Default chip theme for chips without their own theme. |
| `accent` | `QuickActionAccent` | Accent passed to `QuickActionRow`. |
| `loading` | `boolean` | Draws the row's loading presentation. Defaults to `false`. |
| `label` | `string` | Accessible group name. Defaults to `Quick actions`. |
| `showTopic` | `boolean` | Explicitly controls the page topic stamp. If omitted, the page-topics context decides. |
| `reserve` | `boolean` | Keeps the row's height when there are no items. Defaults to `false`. |
| `className` | `string` | Additional class names for the outer wrapper. |

### MingoQuickActionWallProps

| Prop | Type | Behavior |
|---|---|---|
| `quickActions` | `ReadonlyArray<MingoQuickAction>` | Mingo actions converted to shared chips. |
| `leading` | `ReadonlyArray<MingoQuickAction>` | Optional leading Mingo items. Defaults to an empty array. |
| `loading` | `boolean` | Keeps the row in its loading presentation while actions are read. Defaults to `false`. |
| `accent` | `QuickActionAccent` | Accent for the row's own glyph and related row presentation. |
| `showTopic` | `boolean` | Passed through to `QuickActionSet`. |
| `reserve` | `boolean` | Passed through to `QuickActionSet`; defaults to `false`. |
| `className` | `string` | Additional class names for the rendered surface. |

## Rendering and Interaction Process

```mermaid
sequenceDiagram
    participant Host as Host surface
    participant Wall as MingoQuickActionWall
    participant Set as QuickActionSet
    participant Row as QuickActionRow
    participant Action as Mingo action

    Host->>Wall: Provide actions and display options
    Wall->>Wall: Map each action to a QuickActionChip
    Wall->>Set: Provide chips, leading items, and state
    Set->>Set: Resolve showTopic from prop or page context
    Set->>Row: Render normal or loading row
    Row-->>Host: Display chips and All affordance
    Host->>Row: Select a chip
    Row->>Action: Invoke onSelect mapped from onClick
    Action-->>Host: Start the host-defined chat behavior
```

## Integration Guidance

Use `MingoQuickActionWall` when the caller owns Mingo actions. This is the preferred integration because it preserves the Mingo action shape and centralizes the conversion to `QuickActionChip`.

Use `QuickActionSet` when the caller already has shared `QuickActionChip` values or needs to compose a row independently of the Mingo action type. In that case, the caller is responsible for producing chip callbacks and presentation metadata.

A host that fetches actions should set `loading` during the read and keep the same `reserve` policy before and after the request. This avoids a layout jump both while data is pending and when the result is empty. A host that needs page diagnostics should omit `showTopic` and configure the page-topics provider; a host that needs a local override should pass `showTopic` explicitly.

## Accessibility and Stability Considerations

- The row receives an accessible label through `label`, with `Quick actions` as the default.
- Empty reserved content is marked `aria-hidden` and `inert`, preventing hidden placeholder controls from entering the accessibility tree or interaction order.
- The topic stamp is kept on the same line as the row, avoiding an extra visual region.
- The row's loading form and reserved empty form maintain stable vertical geometry for surrounding chat content.
- Action selection is delegated to the action callback supplied by the host, so the wall does not introduce a second interaction path or duplicate side effects.

## Dependency Boundaries

```mermaid
flowchart TD
    Mingo["MingoQuickAction"] --> Adapter["MingoQuickActionWall"]
    Adapter --> Shared["QuickActionSet"]
    Shared --> ChipTypes["QuickActionChip and theme types"]
    Shared --> Row["QuickActionRow"]
    Shared --> TopicHook["usePageTopicStamp"]
    Shared --> TopicLabel["PageTopicLabel"]
    Row --> UI["Chip row, horizontal overflow, and All affordance"]
```

The direct runtime dependencies visible in the module are the page-topics context, class-name utility, page topic label, Mingo action type, shared quick-action types, and shared quick-action row. The module does not directly depend on a network client, chat transport, NATS subscription, or persistence layer.

## Testing and Maintenance Notes

Changes to this module should preserve the following observable contracts:

1. Mingo action identifiers, labels, icons, and variants remain unchanged during adaptation.
2. `onClick` is exposed to the shared row as `onSelect` without being invoked during rendering.
3. Explicit `showTopic` overrides the page-topics context decision.
4. The no-action early return remains empty unless topic display is enabled.
5. `reserve` keeps a row-sized footprint without exposing an interactive placeholder.
6. Loading and settled states use the same row-level layout policy.
7. Leading items remain separate from the regular action array and appear before it.

The source component does not contain a data-fetching effect or local action state, so tests should focus on rendered structure, prop forwarding, early-return behavior, topic visibility, loading behavior, and callback wiring. Shared row behavior belongs with `QuickActionRow` rather than being reimplemented in this module.

## Source and Ownership

The implementation is supplied by the OpenFrame frontend core library rather than defined directly in the application repository. The pinned upstream artifact for this repository is `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. Consult the linked source file when changing adapter behavior, and coordinate shared row changes with the library component that owns `QuickActionRow`.
