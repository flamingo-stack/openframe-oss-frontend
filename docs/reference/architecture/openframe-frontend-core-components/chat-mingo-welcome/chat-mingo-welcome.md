# Chat Mingo Welcome

The Chat Mingo Welcome module renders the empty-state experience for a new Mingo conversation. It combines the assistant identity, greeting, capability suggestions, and quick-action controls into a responsive panel positioned above the chat composer.

The module is implemented in the OpenFrame frontend core library and is consumed at runtime by this repository's web application. Its source is [mingo-welcome.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-welcome.tsx).

## Purpose And Scope

Chat Mingo Welcome is responsible for the presentation and layout of a fresh chat surface. It does not create conversations, send prompts, fetch actions, or manage chat transport directly. Instead, it accepts already available action data and delegates interaction rendering to the suggestion and quick-action wall components.

Its main responsibilities are:

- Presenting Mingo's mark, greeting title, and subtitle.
- Providing stable loading placeholders while host-provided content is read.
- Displaying a focused set of suggested actions in the welcome panel.
- Displaying the remaining actions in a persistent wall above the composer.
- Preserving the action layout when asynchronous data arrives.
- Providing independently scrollable welcome content with edge fades.

## Runtime Context

The module belongs to the chat component family of `@flamingo-stack/openframe-frontend-core`. The application consumes that package through the pinned package preview version recorded for OpenFrame OSS Frontend. The component itself is a client-side React component, so it can render interactive action controls and use browser-oriented scrolling and loading context.

The surrounding chat system supplies the action callbacks or prompt-handling behavior. In an embeddable chat host, an action's `prompt` can be sent when its chip is clicked; the welcome component only carries that value through its action model.

```mermaid
flowchart LR
    Host["Chat Host"] --> Welcome["MingoWelcome"]
    Welcome --> Suggestions["MingoSuggestions"]
    Welcome --> Wall["MingoQuickActionWall"]
    Welcome --> Identity["AgentMark"]
    Welcome --> Loading["Loading Scope and Skeletons"]
    Suggestions --> Composer["Chat Composer Area"]
    Wall --> Composer
    Host --> Actions["Quick Actions and Cards"]
    Actions --> Welcome
```

## Component API

### MingoWelcomeProps

`MingoWelcomeProps` defines the host customization surface:

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `title` | `ReactNode` | `Hey, I'm Mingo` | Greeting heading. A supplied value also suppresses the title skeleton while the component is loading. |
| `subtitle` | `ReactNode` | `Ready to help with your technical tasks. What can I do for you?` | Supporting greeting line. A supplied value also suppresses the subtitle skeleton while loading. |
| `mark` | `ReactNode` | Mingo `AgentMark` | Assistant identity mark shown above the greeting. |
| `loading` | `boolean` | `false` | Host-controlled loading state for the greeting and action areas. |
| `quickActions` | `ReadonlyArray<MingoQuickAction>` | `[]` | Complete set of actions. The component partitions this set between suggestions and the action wall when no explicit cards are supplied. |
| `quickActionsLoading` | `boolean` | `false` | Indicates that quick actions are still being read. |
| `cards` | `ReadonlyArray<MingoQuickAction>` | `[]` | Explicit capability cards shown below the greeting. Supplying cards changes the action partitioning behavior. |
| `cardsLoading` | `boolean` | `false` | Reserves the capability-card area while explicit cards are being read. |
| `quickActionAccent` | `QuickActionAccent` | unset | Controls the tint used by the action wall's own glyph. |
| `className` | `string` | unset | Additional classes appended to the root element. |

### MingoQuickAction

`MingoQuickAction` extends the playbook `PlaybookChip` model with display and interaction fields:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable React key for the action. |
| `label` | `string` | Short action name shown on a chip or card. |
| `icon` | `ReactNode` | Optional visual icon. |
| `variant` | `'primary' \| 'outline'` | Optional visual treatment. Primary uses an accent chip; outline uses a bordered chip. |
| `onClick` | `() => void` | Optional host callback for direct action handling. |
| `prompt` | `string` | Full prompt associated with the action. When absent, consumers can fall back to `label`. |
| `description` | `string` | One-line explanation shown below the action name. When absent, the prompt can provide the description. |

The inherited `PlaybookChip` fields remain part of the action contract. The component uses `PLAYBOOK_TOLD_CHIPS_LIMIT` from the chat protocol to determine how many actions become the initial suggestion set when explicit cards are not supplied.

## Layout Architecture

The root is a vertical flex container. Its upper region grows to fill available space and owns scrolling; its lower region is the quick-action wall that remains visually anchored above the composer. This prevents the action wall from moving when the greeting or cards overflow the short welcome panel.

```mermaid
flowchart TD
    Root["Welcome Root"] --> Panel["Flexible Welcome Panel"]
    Root --> ActionWall["Persistent Quick-Action Wall"]
    Panel --> ScrollRegion["Scrollable Content Region"]
    ScrollRegion --> Center["Centered Greeting Block"]
    Center --> Mark["Assistant Mark"]
    Center --> Greeting["Title and Subtitle"]
    Center --> SuggestionArea["Suggestion Area"]
    ActionWall --> AllActions["All Actions"]
    SuggestionArea --> CardsOrActions["Cards or Initial Actions"]
```

The greeting block uses a flexible child that centers its content when the panel has spare height. The child intentionally remains shrinkable only where required: a short panel can scroll rather than compress the greeting into an unusable layout.

## Action Partitioning

The component supports two presentation modes.

### Implicit Suggestions

When `cards` is empty and `cardsLoading` is false, the first `PLAYBOOK_TOLD_CHIPS_LIMIT` entries from `quickActions` are shown as suggestions. The remaining entries are shown in the quick-action wall. The wall still receives the complete action list through its `all` property so its “All” control can expose every action.

### Explicit Capability Cards

When `cards` contains entries, or while `cardsLoading` reserves that area, the component treats the cards as the capability content under the greeting. In this mode, the suggestion area receives `cards`, while the wall receives every `quickActions` entry rather than only the remainder after the playbook limit.

```mermaid
flowchart TD
    Start["Receive Props"] --> HasCards{{"Cards supplied or loading?"}}
    HasCards -->|"No"| SplitActions["Split quickActions at playbook limit"]
    SplitActions --> SuggestionsA["Initial actions become suggestions"]
    SplitActions --> WallA["Remaining actions become wall actions"]
    HasCards -->|"Yes"| UseCards["Use cards as suggestion content"]
    UseCards --> WallB["All quickActions become wall actions"]
    SuggestionsA --> Render["Render welcome"]
    WallA --> Render
    WallB --> Render
```

This design allows a host to provide a curated capability-card set while still making the full action catalog available in the composer-adjacent wall.

## Loading Behavior

Loading is combined from two sources:

- The local `loading` prop supplied by the host.
- The ambient state returned by `useLoadingScope`.

The effective greeting loading state is true when either source is active. When the host has not supplied a title or subtitle, the component renders `TextLineSkeleton` placeholders with dimensions chosen to approximate the eventual heading and two-line subtitle. Supplied title or subtitle content takes precedence over its corresponding skeleton.

Action loading is deliberately conditional on the corresponding data array being empty. If data has already arrived, the component continues rendering it instead of replacing it with a loading state. This avoids visual regression during a late or overlapping loading-scope update.

For the action wall, loading is based on quick-action loading and the absence of quick actions. For the suggestion area, loading is based on either explicit card loading or quick-action loading, depending on whether the component is in explicit-card mode.

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> GreetingSkeleton: no title or subtitle
    Reading --> GreetingContent: supplied title or subtitle
    Reading --> SuggestionsSkeleton: action content pending and empty
    Reading --> SuggestionsContent: action content available
    GreetingSkeleton --> GreetingContent: loading completes
    SuggestionsSkeleton --> SuggestionsContent: actions or cards arrive
    GreetingContent --> [*]
    SuggestionsContent --> [*]
```

## Scrolling And Edge Fades

The greeting and suggestion region uses `useScrollFade` to track whether content is clipped above or below the viewport. Its `onScroll` handler updates the fade state, and `edgeFadeMask` applies a top or bottom mask using `CHAT_LIST_FADE_PX` when needed.

This produces three useful behaviors:

1. A short welcome remains visually centered.
2. A long set of cards can scroll without moving the action wall.
3. Users receive a visual indication that more content exists beyond the visible panel.

The scroll region uses overscroll containment so scrolling the welcome content does not unintentionally propagate into an outer page or chat surface.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Welcome as MingoWelcome
    participant Scope as Loading Scope
    participant Suggestions as MingoSuggestions
    participant Wall as MingoQuickActionWall

    Host->>Welcome: Provide greeting, cards, and quick actions
    Welcome->>Scope: Read ambient loading state
    Scope-->>Welcome: Return loading scope status
    Welcome->>Welcome: Resolve defaults and partition actions
    Welcome->>Suggestions: Render cards or initial quick actions
    Welcome->>Wall: Render wall actions and complete action list
    Host->>Welcome: Update data or loading flags
    Welcome->>Welcome: Preserve loaded content while pending data is empty
```

## Default Presentation

With no props, the component renders:

- The default Mingo mark.
- The heading `Hey, I'm Mingo`.
- The subtitle `Ready to help with your technical tasks. What can I do for you?`.
- No suggestions or quick-action wall entries.
- No loading placeholders.

The `DEFAULT_ASSISTANT_NAME`, `DEFAULT_TITLE`, and `DEFAULT_SUBTITLE` constants centralize the default copy. A host can replace the heading, subtitle, or mark without changing the component's layout or loading behavior.

## Dependency Responsibilities

The module composes several neighboring frontend-core responsibilities:

- `AgentMark` supplies the default assistant identity visual.
- `MingoSuggestions` renders the cards or initial suggested actions beneath the greeting.
- `MingoQuickActionWall` renders the action row above the composer and its complete-action affordance.
- `useLoadingScope` contributes ambient loading state from the host tree.
- `TextLineSkeleton` maintains the geometry of unread greeting content.
- `useScrollFade` tracks clipped content boundaries.
- `edgeFadeMask` converts those boundaries into the scroll-region visual mask.
- `cn` merges the caller's classes with the module's layout classes.
- The chat protocol's playbook module supplies the action limit and inherited chip shape.

These dependencies keep Chat Mingo Welcome focused on composition and presentation rather than duplicating chat state, protocol parsing, or transport logic.

## Integration Guidance

When integrating the module into a new chat host:

1. Pass a stable `id` for every quick action.
2. Keep `label` concise enough for a chip; place the complete request in `prompt`.
3. Use `cards` when the host has a distinct capability-card presentation to show under the greeting.
4. Set `cardsLoading` or `quickActionsLoading` while the corresponding data is unavailable, especially when preserving layout is important.
5. Prefer controlled `title`, `subtitle`, and `mark` values when the host has tenant- or assistant-specific branding.
6. Supply `onClick` or connect the action's `prompt` to the host's send flow; Chat Mingo Welcome does not send messages itself.
7. Verify that the parent layout provides bounded height so the flexible scroll region can operate as intended.

## Operational Boundaries

Chat Mingo Welcome does not own:

- Conversation creation or dialog persistence.
- Streaming, NATS, SSE, or GraphQL history transport.
- Authentication or authorization.
- Quick-action retrieval.
- Prompt dispatch and message mutation.
- Composer state or attachment handling.

Those concerns belong to the surrounding chat engine, unified chat state, host providers, and transport modules. Chat Mingo Welcome should remain a pure presentation boundary around the data and callbacks supplied by those systems.

## Source And Version Context

The documented implementation is from the OpenFrame OSS Library source revision identified in the source link above. OpenFrame OSS Frontend consumes the frontend-core artifact as a package dependency; changes to this module therefore normally land in the library and are then picked up by the frontend's pinned dependency update process.
