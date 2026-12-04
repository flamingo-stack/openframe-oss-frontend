# Chat Guide Welcome

The Chat Guide Welcome module provides the empty-state experience for guide-mode chat in OpenFrame. It renders an identity mark, configurable greeting copy, optional loading placeholders, a shared scrollable area for onboarding content, and host-provided quick actions pinned above the composer.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application. Its source is [`guide-welcome.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/guide-welcome.tsx).

## Module Scope

Chat Guide Welcome is a presentational composition layer rather than a chat transport. It does not fetch greeting data, derive page topics, send prompts, or manage a chat thread. The host supplies those values and callbacks through `GuideWelcomeProps`; the component translates them into the shared chat visual primitives.

The module has three public components and types:

| Symbol | Role |
| --- | --- |
| `GuideQuickAction` | Describes one caller-provided quick-action chip. |
| `GuideWelcomeProps` | Configures greeting content, identity, loading state, actions, children, and styling. |
| `GuideWelcome` | Renders the guide-mode empty state and delegates chip rendering to `QuickActionSet`. |

## Architecture Overview

```mermaid
flowchart TD
    Host["Chat Host"] --> Welcome["GuideWelcome"]
    Host --> Props["GuideWelcomeProps"]
    Props --> Greeting["Greeting And Identity"]
    Props --> Actions["GuideQuickAction Array"]
    Welcome --> Loading["Loading Scope"]
    Welcome --> Scroll["Shared Scroll Region"]
    Welcome --> QuickSet["QuickActionSet"]
    Greeting --> Entity["EntityIcon Or AgentMark"]
    Greeting --> Skeleton["TextLineSkeleton"]
    Scroll --> Children["Slash Command Onboarding Children"]
    Scroll --> Fade["ScrollFadeOverlay"]
    QuickSet --> Chips["Quick Action Chips"]
    Chips --> Callback["onQuickAction Callback"]
```

The component keeps the greeting and `children` in one vertical scroll region. The quick-action set is outside that region, which keeps it pinned immediately above the composer while the greeting and onboarding list can scroll independently.

## Component Responsibilities

### `GuideQuickAction`

`GuideQuickAction` is the declarative input model for a quick action:

- `id` supplies a stable React key.
- `label` is the text shown on the chip.
- `prompt` is an optional prompt value for hosts that use it when handling the action; `GuideWelcome` itself forwards the complete action object to `onQuickAction`.
- `iconName`, `iconUrl`, and `iconProps` describe the optional icon. An uploaded image URL takes precedence over the icon name in the shared icon renderer.
- `accent` optionally selects the quick-action tint, including agent-specific accents such as Fae pink or Mingo cyan.

There are no built-in quick actions. The quick-action row is omitted when the host supplies neither actions nor an active loading state.

### `GuideWelcomeProps`

The props divide into four functional groups:

| Group | Props | Behavior |
| --- | --- | --- |
| Greeting | `title`, `subtitle`, `subtitleLoading` | Controls the heading, optional sub-line, and subtitle skeleton. |
| Identity | `icon` | Replaces the default Mingo mark when a name or URL is supplied. |
| Quick Actions | `quickActions`, `quickActionsLoading`, `showTopic`, `onQuickAction` | Supplies chips, controls loading and topic labeling, and receives activation events. |
| Layout | `children`, `className` | Adds onboarding content to the scroll region and extends the root class list. |

The default title is `Guide Mode Chat`. Subtitle text has no built-in default: when it is settled but empty, only the title is shown.

### `GuideWelcome`

`GuideWelcome` coordinates the empty state without owning external data. Its main responsibilities are:

1. Resolve loading state from both the surrounding loading scope and explicit host flags.
2. Select the configured identity icon or the default Mingo mark.
3. Render the greeting at the top of the shared scroll region.
4. Render host-provided `children` below the greeting.
5. Track scroll visibility and place top and bottom fade affordances over the region.
6. Adapt `GuideQuickAction` values to the shared `QuickActionSet` shape.
7. Keep the quick-action set pinned below the scroll region.

## Rendering Structure

```mermaid
flowchart LR
    Root["GuideWelcome Root"] --> Region["Relative Scroll Wrapper"]
    Region --> Scroll["Overflow-Y Scroll Region"]
    Scroll --> Greeting["Top-Anchored Greeting"]
    Greeting --> Identity["Configured EntityIcon"]
    Greeting --> Mingo["Fallback AgentMark"]
    Greeting --> Title["Title"]
    Greeting --> Subtitle["Subtitle Or Skeleton"]
    Scroll --> Onboarding["Children"]
    Region --> TopFade["Top Fade"]
    Region --> BottomFade["Bottom Fade"]
    Root --> Pinned["Pinned Quick Actions"]
```

The root uses a flex column with a minimum-height constraint so the scroll region can shrink correctly inside a chat layout. The greeting uses a growing flex block, but its content is top-anchored. This prevents the identity and title from jumping when the height of the onboarding content changes from loading placeholders to the resolved list.

## Greeting And Identity

The identity selection is intentionally explicit:

- If `icon` contains a `name` or `url`, `EntityIcon` renders the supplied identity at 48 pixels.
- Otherwise, `AgentMark` renders the built-in Mingo mark at the same visual size.
- `EntityIcon` handles identity resolution, uploaded images, glyphs, loading-scope skeletons, and icon property precedence.

The title is always rendered. The subtitle follows this state machine:

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Skeleton: "Loading scope or subtitleLoading without subtitle"
    Loading --> Settled: "Subtitle available or loading complete"
    Skeleton --> Settled: "Subtitle settles"
    Settled --> Text: "Subtitle is non-empty"
    Settled --> TitleOnly: "Subtitle is empty"
    Text --> [*]
    TitleOnly --> [*]
```

`subtitleIsLoading` is true when either the surrounding `LoadingScope` is active or `subtitleLoading` is true while no subtitle is available. Once a subtitle is present, the skeleton is suppressed so resolved text wins over the loading flag.

## Shared Scroll Region

The greeting and `children` are rendered inside the same element with vertical overflow enabled. This matters for guide mode because slash-command onboarding content remains part of the empty state rather than becoming a separate, independently scrolling surface.

`useScrollFade` supplies a ref, scroll handler, and visibility flags. The hook updates those flags on:

- User scrolling.
- Container resizing through `ResizeObserver`.
- Content changes through `MutationObserver`.

`ScrollFadeOverlay` then renders non-interactive gradients at the top and bottom edges. Each fade is visible only when content is hidden in that direction, so the empty state does not show decorative fades when the region fits without scrolling.

## Quick Action Flow

```mermaid
sequenceDiagram
    participant Host as Host
    participant Welcome as GuideWelcome
    participant Set as QuickActionSet
    participant User as User
    Host->>Welcome: Provide quickActions and onQuickAction
    Welcome->>Welcome: Map actions with useMemo
    Welcome->>Set: Pass chips, loading, and showTopic
    Set-->>User: Render action chips and optional topic label
    User->>Set: Activate a chip
    Set->>Welcome: Invoke mapped onSelect
    Welcome->>Host: Invoke onQuickAction(action)
    Host->>Host: Send action.prompt or action.label
```

Each source action is mapped into a shared chip item with an `onSelect` closure. The component does not send the prompt itself. This leaves prompt dispatch, chat-thread creation, analytics, and navigation decisions with the host.

### Accent Precedence

The mapped icon accent follows this order:

1. `GuideQuickAction.accent`, when supplied.
2. The color in `icon.props.color`, extracted by `accentFromIdentityIcon(icon)`.
3. The built-in `cyan` fallback.

The shared icon renderer still allows explicit per-action `iconProps.color` to take precedence when the icon is finally rendered. An action-specific icon URL or name is passed as a declarative icon specification to `QuickActionSet`.

### Quick Action Visibility And Loading

The row is rendered when either of these conditions is true:

- `quickActions.length > 0`.
- The chips are still loading under the active loading rules.

`chipsAreLoading` is true when the surrounding loading scope is active, or when `quickActionsLoading` is true and the action array is empty. If loading is complete and the array is empty, the entire `QuickActionSet` is omitted.

When `showTopic` is not explicitly provided, `QuickActionSet` resolves its own page-topic behavior through the page-topic context. When provided, the value is forwarded as the explicit choice.

## Loading Behavior

The module supports two independent loading tracks:

| Track | Condition | Visual Result |
| --- | --- | --- |
| Greeting | Loading scope active, or `subtitleLoading` with no subtitle | One-line `TextLineSkeleton` below the title. |
| Quick actions | Loading scope active, or `quickActionsLoading` with no actions | `QuickActionSet` receives `loading=true`. |

The shared loading scope is an ambient override. It allows a parent surface to place the entire welcome state into a consistent loading presentation without requiring every individual prop to be set.

## Data And Control Flow

```mermaid
flowchart TD
    Input["Host Configuration"] --> Resolve["Resolve Loading And Defaults"]
    Resolve --> IdentityChoice{{"Configured Identity?"}}
    IdentityChoice -->|"Yes"| CustomIcon["Render EntityIcon"]
    IdentityChoice -->|"No"| DefaultIcon["Render Mingo AgentMark"]
    Resolve --> SubtitleChoice{{"Subtitle Loading?"}}
    SubtitleChoice -->|"Yes"| SubtitleSkeleton["Render TextLineSkeleton"]
    SubtitleChoice -->|"No"| SubtitleText["Render Subtitle Or Nothing"]
    Input --> ActionMap["Memoize Chip Mapping"]
    ActionMap --> ActionChoice{{"Actions Or Loading?"}}
    ActionChoice -->|"Yes"| ActionSet["Render QuickActionSet"]
    ActionChoice -->|"No"| Omit["Omit Action Row"]
    ActionSet --> Activation["Host Handles Activation"]
```

## Integration Contract

A host integrating `GuideWelcome` should:

1. Provide stable action IDs and labels.
2. Pass `subtitleLoading` while greeting configuration is being read, unless resolved subtitle content is already available.
3. Pass `quickActionsLoading` while action configuration is being read and keep the action array empty until data is ready.
4. Handle `onQuickAction` and decide whether to use `action.prompt` or fall back to `action.label`.
5. Place slash-command onboarding elements in `children` when they should scroll with the greeting.
6. Pass `showTopic` only when the host needs to override the page-topic context behavior.
7. Use `className` for host-specific layout additions rather than changing the component's internal scroll contract.

A minimal usage shape is:

```tsx
<GuideWelcome
  title="Guide Mode Chat"
  subtitle={greeting}
  subtitleLoading={greetingLoading}
  quickActions={actions}
  quickActionsLoading={actionsLoading}
  onQuickAction={handleQuickAction}
>
  {slashCommandOnboarding}
</GuideWelcome>
```

The host remains responsible for supplying `greeting`, `actions`, `handleQuickAction`, and the onboarding content shown in the example.

## Dependency Relationships

```mermaid
flowchart TD
    Welcome["GuideWelcome"] --> Cn["cn Class Utility"]
    Welcome --> Mark["AgentMark"]
    Welcome --> Icon["EntityIcon"]
    Welcome --> Skeleton["TextLineSkeleton"]
    Welcome --> Scope["useLoadingScope"]
    Welcome --> FadeHook["useScrollFade"]
    Welcome --> FadeView["ScrollFadeOverlay"]
    Welcome --> Set["QuickActionSet"]
    Welcome --> Accent["accentFromIdentityIcon"]
    Set --> Row["Shared Quick Action Row"]
    Icon --> Identity["Agent Identity Resolution"]
    Scope --> LoadingState["Ambient Loading Context"]
```

These dependencies explain why Chat Guide Welcome stays small: icon resolution, loading presentation, scroll observation, topic labeling, and chip styling are delegated to shared primitives in `@flamingo-stack/openframe-frontend-core`.

## Accessibility And Interaction Notes

- Scroll fades are marked as hidden from assistive technology and do not capture pointer events.
- The component does not add an alternative activation path for quick actions; the shared quick-action set owns the interactive chip semantics.
- Icon images use empty alternative text in the shared `EntityIcon` implementation because the icon is decorative within the greeting.
- The callback receives the original `GuideQuickAction` object, preserving the host's metadata for keyboard or pointer activation handling in the shared chip component.

## Maintenance Considerations

When changing this module, preserve these invariants:

- Keep the quick-action set outside the scroll region so it remains pinned above the composer.
- Keep the greeting top-anchored inside its growing block to avoid layout jumps as children resolve.
- Keep loading checks independent for subtitle content and quick actions.
- Preserve the accent precedence chain when adding new icon sources.
- Do not introduce built-in quick actions or subtitle copy without updating the host contract; the current design intentionally makes both configurable.
- Keep source references pointed at the shared library implementation, because this module executes from the version of `@flamingo-stack/openframe-frontend-core` consumed by the web application.
