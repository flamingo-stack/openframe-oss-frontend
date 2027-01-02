# Chat Mingo Suggestions

The Chat Mingo Suggestions module renders the suggested starting points shown beneath the Mingo greeting in a new chat. It presents each `MingoQuickAction` as an accessible, clickable suggestion row and supports two display modes:

- A responsive grid for a small set of suggestions.
- A vertically scrolling marquee for longer, explanatory suggestions.

The module is implemented by the `MingoSuggestions` component in the OpenFrame OSS Library and is consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Source And Scope

- **Component:** `MingoSuggestions`
- **Props type:** `MingoSuggestionsProps`
- **Library source:** [`mingo-suggestions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-suggestions.tsx)
- **Runtime package:** `@flamingo-stack/openframe-frontend-core`
- **Primary parent:** `MingoWelcome`

This module owns suggestion layout, loading placeholders, fixed-height marquee sizing, and the accessibility grouping around the rows. It delegates row rendering and interaction details to `MingoSuggestionRow`.

## Purpose And Responsibilities

`MingoSuggestions` bridges the welcome screen's quick-action data and the rendered suggestion surface.

Its responsibilities are:

1. Combine explicit `loading` state with the ambient loading state from `useLoadingScope`.
2. Render nothing when there are no actions and no loading work to show.
3. Render fixed-size skeleton rows while actions are being loaded.
4. Render normal suggestions in a responsive grid when `marquee` is disabled.
5. Render suggestions in a constrained vertical `MarqueeWall` when `marquee` is enabled.
6. Preserve layout height during loading so the content below the greeting does not jump.
7. Expose the entire suggestion collection as an ARIA group labelled `Suggestions`.

It does not create actions, send prompts, or manage chat state. Those concerns remain with the parent welcome surface and the callback supplied by each action.

## Component Architecture

The component is a small composition layer around shared UI primitives and the Mingo-specific row component.

```mermaid
flowchart TD
    Parent["MingoWelcome"] --> Suggestions["MingoSuggestions"]
    Suggestions --> Scope["useLoadingScope"]
    Suggestions --> Limit["PLAYBOOK_TOLD_CHIPS_LIMIT"]
    Suggestions --> Items["LoadingItems"]
    Suggestions --> Row["MingoSuggestionRow"]
    Suggestions --> Wall["MarqueeWall"]
    Row --> Action["MingoQuickAction"]
    Row --> Callback["Action onClick callback"]
```

### Main Components

| Component | Role in Chat Mingo Suggestions |
| --- | --- |
| `MingoSuggestions` | Chooses the empty, loading, grid, or marquee rendering path. |
| `MingoSuggestionRow` | Renders one action or one loading placeholder, including the action label, optional description, icon, and click handler. |
| `MingoQuickAction` | Defines the action data contract: stable identifier, label, optional icon, prompt or description, and click callback. |
| `LoadingItems` | Repeats a skeleton-row factory a requested number of times. |
| `useLoadingScope` | Supplies an ambient loading signal that can force the suggestion surface into its loading state. |
| `MarqueeWall` | Provides vertical overflow behavior, edge fades, animation, pointer pause, drag scrolling, and wheel scrolling. |
| `PLAYBOOK_TOLD_CHIPS_LIMIT` | Limits the number of non-marquee actions shown in the initial told-suggestion set. |

## Rendering Modes

### Empty State

When `loading` is false and `actions` is empty, `MingoSuggestions` returns `null`. This prevents an empty group or unused layout space from appearing on the welcome surface.

The component considers both loading sources before making this decision:

```text
loading = useLoadingScope() OR loadingProp
```

Consequently, an ambient loading scope can keep the surface visible even when the caller does not pass an explicit loading flag.

### Grid Mode

Grid mode is selected when `marquee` is false. The component renders a responsive grid with a maximum width of `max-w-2xl`. Its column definition uses an automatic fit strategy with a minimum column width of approximately 17 rem, allowing the layout to adapt from a single narrow-panel column to multiple columns.

When loaded, every action becomes one `MingoSuggestionRow`. When loading, the component renders `PLAYBOOK_TOLD_CHIPS_LIMIT` loading rows instead.

```mermaid
flowchart LR
    Actions["MingoQuickAction list"] --> Check["Loading? "]
    Check -->|"Yes"| GridSkeleton["Limited skeleton rows"]
    Check -->|"No"| GridRows["One row per action"]
    GridSkeleton --> Grid["Responsive suggestion grid"]
    GridRows --> Grid
```

The grid is intended for the compact set of actions shown directly under the greeting. The row component keeps each row at a consistent two-line text height, so loading placeholders and loaded content occupy comparable space.

### Marquee Mode

Marquee mode is selected when `marquee` is true. The outer group is constrained to `max-w-md` and receives a calculated fixed height:

```text
MARQUEE_HEIGHT =
  3 * MINGO_SUGGESTION_ROW_HEIGHT
  + 2 * var(--spacing-system-xxs)
```

The value is derived from `MINGO_MARQUEE_SKELETON_ROWS`, which is `3`, and the shared row height. This makes the loading and loaded states use the same viewport height.

While loading, three plain skeleton rows are rendered with the same gap used by the marquee. Once loaded, the actions are passed into `MarqueeWall` with:

- Vertical axis.
- Top and bottom fades.
- A fade size of 24 pixels.
- Automatic motion speed of 16.
- Drag scrolling enabled.
- The same gap between repeated content copies.
- A full-height wall and vertical content column.

```mermaid
flowchart TD
    MarqueeInput["Actions and marquee=true"] --> LoadingCheck["Loading? "]
    LoadingCheck -->|"Yes"| FixedSkeleton["Three fixed-height skeleton rows"]
    LoadingCheck -->|"No"| VerticalWall["Vertical MarqueeWall"]
    VerticalWall --> Overflow["Overflow content"]
    Overflow --> Motion["Automatic vertical drift"]
    Overflow --> Manual["Drag or dominant-axis wheel scroll"]
    VerticalWall --> Fades["Top and bottom edge fades"]
    FixedSkeleton --> Stable["Stable suggestion viewport"]
    Motion --> Stable
    Manual --> Stable
```

`MarqueeWall` decides whether to mount its animated clone based on actual overflow and the user's reduced-motion preference. If motion is disabled or the content fits, it falls back to a static presentation. With drag scrolling enabled, an overflowing reduced-motion wall remains natively scrollable.

## Data Contract

### `MingoSuggestionsProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `actions` | `ReadonlyArray<MingoQuickAction>` | Required | The actions to render. |
| `loading` | `boolean` | `false` | Indicates that action data is still being read. |
| `marquee` | `boolean` | `false` | Selects the vertical marquee presentation instead of the responsive grid. |

### `MingoQuickAction`

The suggestion component consumes the following action fields through `MingoSuggestionRow`:

| Property | Purpose |
| --- | --- |
| `id` | Stable React key for the rendered row. |
| `label` | Short visible action name. |
| `icon` | Optional decorative icon rendered beside the text. |
| `description` | Optional one-line explanation shown below the label. |
| `prompt` | Full prompt or fallback explanation when no description is supplied. |
| `onClick` | Optional callback invoked when the user activates the row. |

`MingoSuggestions` does not interpret or transform the action payload. It forwards each action to `MingoSuggestionRow`, which determines whether the secondary text differs from the label and should be announced as a description.

## Loading Behavior

There are two loading inputs:

1. **Local loading:** the caller passes `loading={true}`.
2. **Scoped loading:** an ancestor provides a true value through `LoadingScopeContext`.

The effective state is the logical OR of those inputs. This allows a parent loading boundary to coordinate the welcome surface without requiring every child to receive a separate prop.

The placeholder count depends on the presentation:

- **Grid:** `PLAYBOOK_TOLD_CHIPS_LIMIT` rows.
- **Marquee:** `MINGO_MARQUEE_SKELETON_ROWS`, currently three rows.

Each placeholder uses `MingoSuggestionRow` with `loading`. The row supplies its own skeleton icon and text lines, disables interaction, sets an accessible loading label, and maintains the same minimum text height as a loaded row.

## Interaction And Accessibility

The module adds `role="group"` and `aria-label="Suggestions"` to both rendering modes. This gives assistive technology a meaningful boundary around the collection without making the layout container itself interactive.

Row-level behavior is implemented by `MingoSuggestionRow`:

- Loaded rows are buttons.
- The action callback is attached to the button's click handler.
- Loading rows are disabled.
- Loading rows expose `aria-label="Loading suggestion"` and `aria-busy`.
- Loaded labels are connected through `aria-labelledby`.
- A distinct description is connected through `aria-describedby`.
- Icons are marked decorative so the accessible name comes from text.

In marquee mode, `dragScroll` lets users manually inspect suggestions that extend beyond the three-row viewport. The underlying marquee implementation pauses or suppresses automated motion during pointer and wheel interaction and suppresses the trailing click after a real drag, preventing accidental activation.

## Parent Integration

`MingoWelcome` selects the action set and presentation based on whether explanatory cards are available:

- If cards exist or are loading, it passes the cards to `MingoSuggestions` with `marquee=true`.
- Otherwise, it passes an initial slice of quick actions, limited by `PLAYBOOK_TOLD_CHIPS_LIMIT`, using grid mode.
- The remaining quick actions are rendered separately by the welcome surface's quick-action wall.

This creates a two-tier welcome experience: a small set of explained suggestions beneath the greeting and the broader quick-action collection near the composer.

```mermaid
sequenceDiagram
    participant Welcome as MingoWelcome
    participant Suggestions as MingoSuggestions
    participant Scope as LoadingScope
    participant Row as MingoSuggestionRow
    participant User as User

    Welcome->>Suggestions: actions, loading, marquee
    Suggestions->>Scope: read ambient loading state
    Scope-->>Suggestions: scoped loading flag
    alt loading is active
        Suggestions->>Row: render fixed skeleton rows
        Row-->>User: stable loading layout
    else actions are available
        Suggestions->>Row: render each action
        Row-->>User: label and optional description
        User->>Row: activate suggestion
        Row->>Welcome: invoke action onClick callback
    end
```

## Layout Stability And Visual Invariants

The implementation deliberately preserves geometry between loading and loaded states:

- Grid rows use the same suggestion-row component in both states.
- Marquee mode always reserves the height of three rows plus two gaps.
- `MingoSuggestionRow` keeps its text area at a minimum two-line height.
- The marquee's loading gap matches the loaded wall's `copyGap` and content gap.

These invariants prevent the welcome screen and composer-adjacent content from shifting as action data arrives.

## Dependency Boundaries

The module has a narrow dependency boundary:

```mermaid
flowchart TD
    Data["MingoQuickAction data"] --> Module["Chat Mingo Suggestions"]
    Protocol["Playbook protocol limit"] --> Module
    Loading["Loading scope"] --> Module
    Module --> RowModule["MingoSuggestionRow"]
    Module --> MarqueeModule["MarqueeWall"]
    Module --> Surface["MingoWelcome layout"]
    RowModule --> Interaction["Action callback"]
    Surface --> Composer["Composer-adjacent welcome experience"]
```

The source component belongs to the OpenFrame OSS Library, while this application consumes the published frontend-core artifact. The module does not directly depend on NATS, GraphQL, or a chat transport. Any remote loading and prompt dispatch happen outside this presentation component.

## Operational Considerations

### Adding Or Reordering Actions

Provide stable, unique `id` values and keep `label` concise. The component uses `id` as the React key, so unstable identifiers can cause incorrect row reuse during updates.

### Long Labels And Descriptions

Rows use truncation styles for both the label and secondary text. Keep the full explanation in `description` or `prompt`; the row exposes the full secondary text through the title attribute while displaying a single-line visual treatment.

### Reduced Motion

The suggestions component delegates motion preferences to `MarqueeWall`. Consumers should not add a second animation layer around this component. The marquee remains inspectable when reduced motion is enabled because the wall can use native scrolling for overflowing content.

### Empty Or Delayed Data

Passing an empty action list with `loading=false` intentionally hides the component. To reserve the suggestion area while data is being fetched, pass `loading=true` or provide an active loading scope.

## Summary

Chat Mingo Suggestions is the welcome-screen presentation layer for Mingo's suggested starting points. It combines stable loading geometry, responsive grid layout, optional vertical marquee behavior, and accessible action rows while leaving data retrieval and chat execution to its parent and callback providers. Its main integration point is `MingoWelcome`, and its primary implementation dependencies are `MingoSuggestionRow`, `MingoQuickAction`, `LoadingItems`, `useLoadingScope`, `MarqueeWall`, and `PLAYBOOK_TOLD_CHIPS_LIMIT`.
