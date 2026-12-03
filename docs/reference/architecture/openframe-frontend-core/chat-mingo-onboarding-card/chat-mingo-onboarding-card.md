# Chat Mingo Onboarding Card

The Chat Mingo Onboarding Card module provides the reusable card used in Mingo chat empty states for onboarding entries and slash-command suggestions. It renders a compact title row, an optional command label, an optional description, and either a single card-level interaction or a row of independent action buttons.

The module is supplied by the OpenFrame Frontend Core library and is consumed at runtime by the `apps/web` application in this repository. Its implementation is maintained in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-onboarding-card.tsx).

## Purpose and Scope

Chat Mingo Onboarding Card solves three related presentation problems:

- It gives each onboarding or slash-command entry a consistent card frame.
- It supports either one card-level action or several action-specific buttons.
- It preserves the card structure while command data is loading by replacing known content with deterministic skeleton shapes.

The component is presentational. It does not fetch commands, persist onboarding state, resolve routes, or execute commands itself. Callers provide labels and callbacks through the component properties.

## Architecture Overview

The module has one public React component, one action contract, one property contract, and one loading-row count constant. The component composes shared OpenFrame Frontend Core primitives for buttons, skeletons, loading scopes, and class-name composition.

```mermaid
flowchart TD
    Consumer["Mingo chat empty-state consumer"] --> Card["MingoOnboardingCard"]
    Card --> Frame["Card frame and title layout"]
    Card --> Actions["Card-level or action-button interaction"]
    Card --> Loading["LoadingScope and skeleton primitives"]
    Card --> Tokens["ODS classes and shared title widths"]
    Actions --> Callback["Caller-provided callbacks"]
    Loading --> Scope["useLoadingScope"]
    Loading --> Skeletons["InteractiveSkeleton, MediaSkeleton, TextLineSkeleton"]
```

### Component Relationships

| Component or symbol | Responsibility |
| --- | --- |
| `MingoOnboardingCard` | Renders the loaded or loading card and selects its interaction mode. |
| `MingoOnboardingCardProps` | Defines display content, actions, loading controls, and styling inputs. |
| `MingoOnboardingCardAction` | Defines the stable key, label, and mouse-event callback for an action button. |
| `MINGO_ONBOARDING_SKELETON_ROWS` | Exposes the number of row variants available to a loading list. |
| `ROW_VARIANTS` | Internal repeating pattern for slash-command widths and description-line counts. |
| `SKELETON_TITLE_WIDTHS` | Shared title-width sequence imported from the chat navigation sidebar module. |

## Rendering Model

The component first derives three pieces of state:

1. `loading` is true when either the nearest loading scope is active or the `loading` property is true.
2. `hasActions` is true only when `actions` exists and contains at least one item.
3. `isInteractive` is true only when the card is not loading, has no actions, and has an `onClick` callback.

The resulting rendering modes are:

| Inputs | Root element | Behavior |
| --- | --- | --- |
| Loaded, no actions, no `onClick` | `div` | Static card. |
| Loaded, no actions, with `onClick` | Shared `Button` with `variant="row"` | The whole card is one click target. |
| Loaded, one or more actions | `div` | Each action button owns its own interaction. The card-level `onClick` is ignored for this mode. |
| Loading, no actions supplied | `div` | Displays icon, title, slash-command, description, and three action skeleton chips. |
| Loading, actions supplied | `div` | Displays content skeletons and the supplied action buttons inside an inert loading wrapper. |
| Loading, empty action array | `div` | Displays content skeletons without action chips. |

A card with actions is deliberately not itself interactive. This prevents a parent card click contract from competing with the independent action-button contracts.

## Data Flow

The component does not transform remote data. It receives already-prepared display values and callbacks, then passes action events back to the caller.

```mermaid
flowchart LR
    Input["Caller properties"] --> Derive["Derive loading and interaction mode"]
    Derive --> Loaded["Loaded card content"]
    Derive --> LoadingState["Loading card content"]
    Loaded --> Text["Title, command, description"]
    Loaded --> CardClick["Optional card click"]
    Loaded --> ActionClick["Optional action clicks"]
    LoadingState --> ContentBars["Icon, title, command, description bars"]
    LoadingState --> ActionBars["Known actions inert or three placeholder chips"]
    CardClick --> Caller["Caller behavior"]
    ActionClick --> Caller
```

### Content Flow

- `icon` occupies the leading 16-by-16 slot when the card is loaded. During loading, that slot contains a small media skeleton icon.
- `title` is rendered in the primary text color and truncates within the flexible portion of the title row.
- `slashCommand`, when present, is rendered as a non-wrapping secondary label on the right.
- `description`, when present, is rendered below the title row in the secondary text color.
- `actions` are rendered below the description as small outline buttons.

The component renders `ReactNode` values for the title, icon, command, description, and action labels. This lets callers supply text or compatible presentational content without making the card responsible for content formatting.

## Interaction Contracts

### Card-Level Interaction

When `onClick` is supplied and `actions` is absent or empty, the loaded card becomes a `Button` using the shared row-button styling. The callback receives no event argument because the card-level property is typed as `() => void`.

The card does not become interactive while loading. Loading therefore keeps the visual row shape without exposing a card click target for incomplete content.

### Action-Level Interaction

When `actions` contains one or more entries, the root remains a static `div` and each entry becomes a small outline `Button`:

- The action uses `action.id` as its React key.
- The action label is rendered as supplied.
- The button has `type="button"`.
- The click handler calls `stopPropagation()` before invoking `action.onClick(event)`.
- The original mouse event is passed to the caller.

The event contract is useful when the card is rendered inside another clickable surface. It ensures an action can prevent an ancestor interaction while retaining access to the original button event.

### Loading Interaction

Known action buttons remain visible during loading, but are wrapped by `InertWhileLoading`. This preserves the eventual action layout while preventing interaction until the loading state ends. If actions are not yet known at all, the component draws three small placeholder chips through `LoadingItems`.

## Loading and Skeleton Behavior

Loading is intentionally controlled by two sources:

```mermaid
flowchart TD
    Prop["loading property"] --> Combine["Boolean loading decision"]
    Scope["Nearest LoadingScope"] --> Combine
    Combine --> LoadedBranch{{"Loading?"}}
    LoadedBranch -->|"No"| Real["Render supplied content"]
    LoadedBranch -->|"Yes"| Bars["Render skeleton content"]
    Bars --> Known["Known actions become inert"]
    Bars --> Unknown["Unknown actions become three placeholder chips"]
```

`useLoadingScope()` allows a parent loading boundary to control the card without requiring every consumer to pass `loading`. The explicit property can independently force loading. The effective state is the logical OR of those values.

The loading form keeps the same general card geometry as the loaded form:

- The icon slot uses `MediaSkeleton.Icon` with the small size.
- The title uses an `h6` text skeleton and a shared title-width sequence.
- The slash-command bar uses an index-selected width from `ROW_VARIANTS`.
- The description uses one or two `h6` lines according to the selected row variant.
- Undefined actions produce three placeholder buttons, while known actions retain their labels but are inert.

### Deterministic Row Variants

`ROW_VARIANTS` contains six patterns. `skeletonIndex` selects a pattern using modulo arithmetic, so a list can appear irregular without being random. This makes the loading appearance stable for a given list position and avoids a wall of identical bars.

The exported `MINGO_ONBOARDING_SKELETON_ROWS` constant equals the number of available row variants. A list consumer can use it when deciding how many representative loading rows to show, without duplicating the internal variant count.

## Layout and Styling

The visual frame is built from shared ODS classes and local layout constants:

- The base static card is full width, left-aligned, padded, and separated from the next card by a bottom border.
- The final card removes its bottom border with `last:border-b-0`.
- The body uses a vertical layout with a small gap between the title row, description, and actions.
- The title row is full width and aligns its contents vertically.
- The icon slot is fixed at `size-4`, does not shrink, and uses the secondary text color.
- The action row wraps and uses small gaps between outline buttons.

The component expects consumers to stack multiple cards in a rounded container when they need a grouped visual surface. The component itself supplies the per-card divider and final-row border behavior, but does not create the surrounding container.

Loaded text uses the following semantic roles:

| Content | Semantic styling |
| --- | --- |
| Title | Primary ODS text color and `text-h6`. |
| Slash command | Secondary ODS text color and non-wrapping `text-h6`. |
| Description | Secondary ODS text color and `text-h6`. |
| Icon | Secondary ODS text color in the fixed icon slot. |

The optional `className` is appended to the static-card frame or passed to the interactive row button, depending on the rendered mode. Consumers should therefore use classes that are valid for both a static card and a row button when the same props can switch between modes.

## Accessibility and State Semantics

The component uses native button elements for interactive cards and action controls, which gives keyboard users standard button semantics. Action buttons explicitly declare their button type so they do not accidentally submit a surrounding form.

While loading, the static root receives `aria-hidden`. This hides the visual placeholder card from assistive technology while its content is incomplete. Loading action controls are also made inert through the shared loading-scope primitive when known actions are present.

The title truncates visually through the flexible title slot. Callers should provide concise labels or ensure that the surrounding layout gives the title enough width for the intended accessible presentation.

## Integration Guidance

A typical integration should:

1. Build an entry object with a stable action identifier, display label, and callback.
2. Pass the entry title, optional command, description, and icon to `MingoOnboardingCard`.
3. Choose exactly one interaction model: a card-level `onClick`, or one or more `actions`.
4. Pass a stable `skeletonIndex` when rendering a list so loading shapes remain consistent between renders.
5. Let a parent `LoadingScope` coordinate loading across the empty-state list, or pass `loading` directly when the card is managed independently.

The card should not be used to embed data fetching or navigation logic. Those concerns belong to the consumer, which can call its own command dispatcher, router, analytics handler, or state transition from the supplied callback.

## Edge Cases and Invariants

- `actions` takes precedence over `onClick`. A non-empty action list always makes the card static, even if `onClick` is also provided.
- An empty `actions` array is treated as no actions. It does not produce placeholder action chips during loading because the component distinguishes an empty known list from an undefined not-yet-known list.
- A missing `icon` removes the loaded icon slot rather than rendering an empty placeholder.
- A missing `slashCommand` removes the right-side command label.
- A missing `description` removes the description row in the loaded state.
- `skeletonIndex` values outside the variant range are safe because both variant sequences use modulo indexing.
- `action.id` must be stable and unique within the action list to preserve React list identity.
- The component does not itself catch errors from `onClick` or `action.onClick`; callback error handling remains the caller's responsibility.

## Public API Summary

### `MingoOnboardingCardAction`

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable React key for the action. |
| `label` | `ReactNode` | Button content, rendered as supplied. |
| `onClick` | `(event: MouseEvent<HTMLButtonElement>) => void` | Receives the original mouse event after propagation is stopped by the card. |

### `MingoOnboardingCardProps`

| Property | Type | Description |
| --- | --- | --- |
| `icon` | `ReactNode` | Optional leading icon. |
| `title` | `ReactNode` | Card title. |
| `slashCommand` | `ReactNode` | Optional right-aligned slash-command label. |
| `description` | `ReactNode` | Optional description below the title. |
| `actions` | `ReadonlyArray<MingoOnboardingCardAction>` | Optional independent action buttons. |
| `onClick` | `() => void` | Optional card-level click callback when no actions exist. |
| `loading` | `boolean` | Explicitly requests the loading form; defaults to false. |
| `skeletonIndex` | `number` | Selects the deterministic loading-row variant; defaults to zero. |
| `className` | `string` | Optional classes appended to the root element. |

### `MINGO_ONBOARDING_SKELETON_ROWS`

A number equal to the six internal loading-row variants. It provides a public indication of the component's representative skeleton-row count without exposing the variant definitions.

## Runtime Dependencies

The module comes from the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. Its direct implementation dependencies are shared library primitives:

- `cn` for conditional class-name composition.
- `InteractiveSkeleton`, `MediaSkeleton`, and `TextLineSkeleton` for loading visuals.
- `Button` and `BUTTON_KIND_CLASS` for row and outline button presentation.
- `InertWhileLoading`, `LoadingItems`, `loadingItemProps`, and `useLoadingScope` for loading coordination, markers, and inert controls.
- `SKELETON_TITLE_WIDTHS` from the chat navigation sidebar implementation for consistent title skeleton widths.

The component has no direct network, storage, GraphQL, NATS, or routing dependency. Any such behavior is introduced by the consumer callbacks or by the surrounding Mingo chat surface.

## Maintenance Notes

When changing this module:

- Preserve the distinction between an undefined action list and an empty action list; it controls whether loading draws placeholder chips.
- Keep `actions` and `onClick` mutually exclusive at runtime even though both properties are accepted by the type.
- Preserve event propagation control for action buttons so nested card compositions remain safe.
- Update `MINGO_ONBOARDING_SKELETON_ROWS` if the number of row variants changes.
- Keep loading and loaded layouts structurally aligned to avoid layout shifts when command data arrives.
- Maintain the external source link and package ownership reference when documenting or reviewing changes to the library implementation.
