# Chat Mingo Onboarding Card

The Chat Mingo Onboarding Card is a reusable React client component for presenting onboarding and slash-command affordances in Mingo's chat empty state. It renders a compact card with an optional icon, title, command label, description, and either a card-level action or a row of independent action buttons.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-onboarding-card.tsx).

## Purpose And Scope

The Chat Mingo Onboarding Card provides a consistent visual and interaction contract for onboarding commands shown when a user is starting or exploring a Mingo chat. It is intentionally presentation-focused:

- It accepts already-prepared display content as React nodes.
- It supports one whole-card action or several independent action buttons.
- It keeps the card's loaded and loading forms in the same component.
- It exposes loading markers for list-level loading coordination.
- It leaves command retrieval, navigation, analytics, and business behavior to the caller.

The component does not fetch data, manage command state, or define the surrounding empty-state layout.

## Module Architecture

The module is a leaf UI component in the shared frontend component library. The application supplies content and callbacks; the card composes shared button, loading, class-name, and skeleton primitives.

```mermaid
flowchart LR
    App["Mingo Chat Empty State"] --> Card["MingoOnboardingCard"]
    Card --> Button["Shared Button"]
    Card --> LoadingScope["Loading Scope"]
    Card --> Skeletons["Unified Skeletons"]
    Card --> Styles["Shared Class Utilities"]
    Card --> Consumer["Caller-Owned Navigation And State"]
```

### Artifact And Runtime Boundaries

The component definition belongs to the OpenFrame OSS Library, while this repository's web application runs the published frontend-core artifact. The module therefore has two relevant boundaries: the library implementation and the application integration point.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Artifact["@flamingo-stack/openframe-frontend-core"]
    Artifact --> Frontend["OpenFrame OSS Frontend Web App"]
    Frontend --> Consumer["Chat Empty-State Consumer"]
    Consumer --> Card["MingoOnboardingCard"]
```

## Public API

### MingoOnboardingCardProps

`MingoOnboardingCardProps` defines the complete rendering and interaction input:

| Property | Type | Behavior |
|---|---|---|
| `icon` | `ReactNode` | Optional leading icon. In the loaded state it is placed in a 16-by-16 icon slot. |
| `title` | `ReactNode` | Required title. The loaded title occupies the flexible portion of the title row and truncates overflow. |
| `slashCommand` | `ReactNode` | Optional right-aligned command label, such as `/roadmap`. |
| `description` | `ReactNode` | Optional secondary text below the title row. |
| `actions` | `ReadonlyArray<MingoOnboardingCardAction>` | Optional independent action buttons. A non-empty array takes precedence over the card-level action mode. |
| `onClick` | `() => void` | Optional whole-card callback. It is used only when `actions` is absent or empty. |
| `loading` | `boolean` | Requests the loading representation. Defaults to `false`. |
| `skeletonIndex` | `number` | Selects deterministic skeleton widths and description line count for a list position. Defaults to `0`. |
| `className` | `string` | Optional classes appended to the root presentation. |

### MingoOnboardingCardAction

Each action has the following contract:

| Property | Type | Behavior |
|---|---|---|
| `id` | `string` | Stable React key for the action button. |
| `label` | `ReactNode` | Button content, rendered as supplied. |
| `onClick` | `(event: MouseEvent<HTMLButtonElement>) => void` | Action callback receiving the original button event. |

The event is passed through so callers can inspect it and rely on the component's propagation boundary. The component stops propagation before invoking the action callback.

## Rendering Modes

The component selects its structure from two independent inputs: whether the card is loading and whether it owns multiple actions.

```mermaid
flowchart TD
    Start["Render Card"] --> LoadingCheck{{"Loading?"}}
    LoadingCheck -->|"Yes"| LoadingView["Render Skeleton Content"]
    LoadingCheck -->|"No"| ActionsCheck{{"Has Non-Empty Actions?"}}
    ActionsCheck -->|"Yes"| ActionCard["Static Card With Action Buttons"]
    ActionsCheck -->|"No"| ClickCheck{{"Has onClick?"}}
    ClickCheck -->|"Yes"| ClickableCard["Interactive Row Button"]
    ClickCheck -->|"No"| StaticCard["Static Card"]
    LoadingView --> ActionsLoading{{"Actions Supplied?"}}
    ActionsLoading -->|"No"| PlaceholderActions["Three Inert Action Skeletons"]
    ActionsLoading -->|"Yes"| KnownActions["Known Buttons Wrapped In Inert State"]
```

### Static Card

When there is no usable `onClick`, or when the card has its own action list, the root is a `div`. The default frame uses:

- A full-width flex layout.
- A bottom border as a divider between stacked cards.
- The `ods-card` background and system spacing tokens.
- A final-item border override so the bottom card does not draw an unnecessary divider.

A card with multiple actions remains static because each button owns a separate interaction contract.

### Interactive Row Card

When `onClick` is present and `actions` is empty or undefined, the loaded card is rendered through the shared row button primitive. This gives the entire card one keyboard-accessible click target and applies row-level hover and focus affordances.

The component computes `isInteractive` as true only when the card is not loading, has no actions, and has an `onClick` callback. Consequently, a loading card never exposes its loading shell as an active click target.

### Action Card

When `actions` contains one or more entries, the card renders an outline, small button for each entry below the description. Each button:

1. Uses the action's stable `id` as its React key.
2. Stops propagation.
3. Calls the action's `onClick` with the original mouse event.

This mode deliberately ignores a supplied card-level `onClick`, preventing ambiguous nested interaction ownership.

## Loading Behavior

Loading is determined by either the component's `loading` prop or the surrounding loading scope:

```text
loading = useLoadingScope() || loadingProp
```

This means a parent `LoadingScope` can put the card into its loading form without requiring every consumer to change its own props.

The loaded and loading forms retain the same overall card geometry. In loading mode:

- The icon slot contains an icon media skeleton.
- The title uses a heading-sized text skeleton.
- The slash-command area uses a second heading-sized skeleton with a deterministic width.
- The description uses one or two heading-sized lines based on the selected row variant.
- Known action buttons remain present but inert.
- When the action list has not arrived at all (`actions === undefined`), three action-button skeletons are shown as placeholders.

`loadingItemProps(props)` contributes the list-loading markers to both loaded and loading cards. The root also receives `aria-hidden` while loading so the skeleton content is not treated as interactive application content by assistive technology.

### Deterministic Skeleton Variation

The `skeletonIndex` selects values from a six-entry `ROW_VARIANTS` array using modulo arithmetic. Each variant controls the slash-command width and whether the description has one or two lines. The title width is selected from the shared `SKELETON_TITLE_WIDTHS` sequence used by chat list UI.

This produces irregular-looking loading rows while ensuring that the same list position renders the same shape on every render.

```mermaid
flowchart LR
    Index["skeletonIndex"] --> Modulo["Modulo Available Widths"]
    Modulo --> TitleWidth["Shared Title Width"]
    Modulo --> RowVariant["Slash Width And Description Lines"]
    TitleWidth --> SkeletonRow["Stable Loading Row"]
    RowVariant --> SkeletonRow
```

## Data And Event Flow

The card does not own remote data. Its caller resolves onboarding commands and converts them into props and callbacks. User events travel back to the caller through either the card callback or an action callback.

```mermaid
sequenceDiagram
    participant Consumer as Chat Consumer
    participant Card as MingoOnboardingCard
    participant Button as Shared Button
    participant Handler as Consumer Handler
    Consumer->>Card: Provide title, command, description, and callbacks
    Card->>Button: Render row or action button
    Button-->>Card: Receive user click
    alt Whole-card mode
        Card->>Handler: Invoke onClick()
    else Action-list mode
        Card->>Card: Stop event propagation
        Card->>Handler: Invoke action.onClick(event)
    end
    Handler-->>Consumer: Navigate, submit command, or update state
```

### Action Precedence

The action precedence rules are important for consumers:

1. A non-empty `actions` array selects action-list mode.
2. In action-list mode, `onClick` is ignored.
3. An empty array behaves like no actions.
4. With no actions and a supplied `onClick`, the loaded card is a single interactive row.
5. With neither actions nor `onClick`, the card is informational and static.

## Layout And Styling

The implementation centralizes the primary layout classes in constants:

- `CARD_BASE_CLASS` defines the static card frame.
- `CARD_BODY_CLASS` creates the vertical content column.
- `CARD_TITLE_ROW_CLASS` aligns the icon, title, and command label.
- `CARD_ICON_CLASS` fixes the icon slot and applies secondary text color.
- `CARD_ACTIONS_CLASS` lays out action chips with wrapping and compact spacing.

The loaded title uses the `text-h6` typography token and primary text color. The slash-command label and description use the same text size with secondary text color. The title is flexible and truncates; the slash command is non-wrapping and does not shrink.

The component accepts arbitrary React nodes for content, allowing callers to provide text, localized content, or richer inline presentation. Consumers should keep those nodes compact because the title row is designed for a single-line command summary.

## Integration Guidance

### Single Card Action

Use `onClick` when the entire onboarding row represents one destination or command. Do not provide a non-empty `actions` array in this mode.

### Multiple Actions

Use `actions` when one onboarding item exposes several choices, such as Recent, Search, and Find. Give every action a stable `id` and keep the callback behavior specific to that action.

### Loading Lists

Pass a distinct `skeletonIndex` for each position in a list. Set `loading` while commands are being resolved, and pass the known action array as soon as it is available. If the action array is still undefined, the component displays its standard three-chip loading placeholder.

A surrounding loading scope may be used when a parent controls loading for multiple cards. The scope state takes effect even if an individual card's `loading` prop is false.

### Composition

The consumer should place multiple cards in a column and provide the surrounding container treatment, including any desired rounded corners. The component's `last:border-b-0` behavior is intended for stacked cards and does not create the outer container itself.

## Accessibility And Interaction Contract

- Whole-card mode uses a button primitive rather than making a non-semantic container clickable.
- Action-list mode uses separate button elements so each action is independently keyboard reachable.
- Loading cards are not interactive.
- Action clicks stop at the action button boundary, avoiding accidental activation of a surrounding card handler.
- The title is visually truncated when space is constrained.
- Consumers remain responsible for meaningful labels, localization, navigation semantics, and any additional accessible descriptions.

## Dependencies

The module's direct implementation dependencies are:

| Dependency | Role |
|---|---|
| `cn` from the shared utilities | Merges the root and variant class names. |
| `InteractiveSkeleton`, `MediaSkeleton`, and `TextLineSkeleton` | Draw loading placeholders for controls, icons, titles, commands, and descriptions. |
| `Button` and `BUTTON_KIND_CLASS` | Provide semantic buttons, row styling, outline action styling, and button sizing. |
| `InertWhileLoading`, `LoadingItems`, `loadingItemProps`, and `useLoadingScope` | Coordinate loading state, inert known controls, create placeholder action items, and mark list items. |
| `SKELETON_TITLE_WIDTHS` from the chat navigation sidebar | Keep title skeleton widths consistent with related chat list surfaces. |
| React `MouseEvent` and `ReactNode` types | Define callback event and renderable content contracts. |

The component does not directly depend on NATS, chat transport, GraphQL, or onboarding APIs. Those concerns belong to the caller and the surrounding Mingo chat architecture.

## Operational Considerations

- Treat `id` as a stable identity, not a display label, to avoid unstable React keys during command refreshes.
- Avoid passing both a meaningful card-level `onClick` and a non-empty action list; the action list intentionally wins.
- Keep `actions` as `undefined` during the initial command fetch if the standard three-chip placeholder is desired. An empty array means that the component knows there are no actions and therefore renders no action placeholders.
- Preserve `skeletonIndex` by list position when possible so loading shapes do not change unnecessarily during re-renders.
- Keep action callbacks idempotent where repeated user activation is possible; the card does not debounce or serialize them.

## Summary

The Chat Mingo Onboarding Card is a small, composable boundary between Mingo chat presentation and application behavior. It standardizes card layout, semantic interaction modes, event propagation, and deterministic loading states while leaving command retrieval and navigation to its consumer. Its primary integration decisions are whether a row has one whole-card action, several independent actions, or no action, and whether the surrounding command list is still loading.
