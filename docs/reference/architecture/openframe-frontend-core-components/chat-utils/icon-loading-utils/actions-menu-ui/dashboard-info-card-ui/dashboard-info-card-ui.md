# Dashboard Info Card Ui

The Dashboard Info Card Ui module provides a responsive statistic card for dashboard summaries. It presents a title or title slot, an optional icon, a primary value, optional secondary information, percentage state, explanatory tooltip, caption, and circular progress feedback in one reusable surface.

The module is implemented by the `DashboardInfoCard` component in the OpenFrame frontend core library. This repository consumes that library through the pinned `@flamingo-stack/openframe-frontend-core` package version `0.0.1124`.

[View the Dashboard Info Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/dashboard-info-card.tsx)

## Module Scope

The module contains one documented core contract:

- `DashboardInfoCardProps` — the public props interface for configuring the card.

The source file also defines the supporting `DashboardInfoCardPercentageDisplay` and `DashboardInfoCardProgressSize` types, plus the `DashboardInfoCard` rendering function. The component is client-rendered and is designed for use in React dashboard layouts.

## Responsibilities

Dashboard Info Card Ui is responsible for:

- Rendering a compact dashboard metric with responsive spacing and sizing.
- Formatting numeric values with locale-aware thousands separators.
- Showing an optional percentage as neutral text or as a colored tag.
- Showing a circular progress indicator with responsive sizes and loading placeholders.
- Preserving the loaded card's layout while its figure is being fetched.
- Supporting an icon or image slot with a responsive bordered container.
- Rendering the card as navigation when `href` is provided and the card is not loading.
- Exposing accessible busy-state semantics through `aria-busy` while loading.
- Allowing page-level loading state to flow into the card through `useLoadingScope`.

It does not fetch data, calculate dashboard metrics, or decide where a card navigates. Callers provide the value, display state, and destination.

## Architecture Overview

The component is a presentation-layer adapter around a small set of shared UI primitives. It composes loading primitives, progress visualization, tags, tooltips, an icon, and the application's link shim.

```mermaid
flowchart LR
    Caller["Dashboard caller"] --> Props["DashboardInfoCardProps"]
    Props --> Card["DashboardInfoCard"]
    Card --> Content["Card content"]
    Content --> Value["Value and metadata"]
    Content --> Icon["Icon slot"]
    Content --> Caption["Caption"]
    Card --> Progress["Circular progress"]
    Card --> Loading["Loading placeholders"]
    Card --> Navigation["Optional navigation link"]
```

The implementation keeps the card's content assembly in one `cardContent` tree. That tree is placed in either a link or a non-link container, which avoids duplicating the visual structure between navigable and static cards.

## Rendering Structure

The rendered surface has three principal horizontal regions:

1. **Icon region** — an optional square slot on the left.
2. **Content region** — title, primary value, secondary value, percentage, tooltip, and caption.
3. **Progress region** — optional circular progress or its loading skeleton.

```mermaid
flowchart TD
    Card["Dashboard info card"] --> IconRegion["Optional icon region"]
    Card --> ContentRegion["Flexible content region"]
    Card --> ProgressRegion["Optional progress region"]
    ContentRegion --> TitleRow["Title row"]
    ContentRegion --> ValueRow["Value row"]
    ContentRegion --> CaptionRow["Caption row"]
    TitleRow --> Title["Title or title slot"]
    TitleRow --> TitleTag["Optional title tag"]
    ValueRow --> MainValue["Primary value"]
    ValueRow --> SubValue["Optional sub-value"]
    ValueRow --> Percentage["Optional percentage"]
    ValueRow --> Tooltip["Optional tooltip"]
```

The content region uses `min-w-0` and truncation for the primary title and value so that long content does not force the card beyond its available width. Captions use a two-line clamp when present.

## Public Contract

### Dashboard Info Card Props

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `title` | `string` | — | Text displayed in the title row. |
| `titleSlot` | `ReactNode` | — | Custom title content. Takes precedence over `title`. |
| `titleTag` | `ReactNode` | — | Status or context tag rendered after the title. |
| `icon` | `ReactNode` | — | Icon or image rendered in the bordered icon slot. |
| `value` | `string \| number` | required | Primary metric. Numbers are formatted with `toLocaleString()`. |
| `percentage` | `number` | — | Percentage associated with the metric. |
| `showProgress` | `boolean` | `false` | Enables the circular progress indicator. |
| `progressVariant` | `CircularProgressVariant` | — | Controls progress and automatic percentage-tag coloring. |
| `percentageDisplay` | `'auto' \| 'plain' \| 'tag'` | `'auto'` | Selects neutral text, a colored tag, or variant-dependent behavior. |
| `progressOverflow` | `CircularProgressOverflow` | — | Controls behavior for values over 100 and is forwarded to `CircularProgress`. |
| `progressSize` | `number \| { base: number; md?: number; lg?: number }` | `{ base: 24, md: 56 }` | Sets responsive progress-ring dimensions in pixels. |
| `className` | `string` | — | Adds classes to the outer card. |
| `href` | `string` | — | Makes the loaded card a navigation link. |
| `tooltip` | `ReactNode` | — | Content shown by the question-mark tooltip beside the value. |
| `valueClassName` | `string` | — | Overrides the primary value's text classes. |
| `subValue` | `ReactNode` | — | Secondary text or content beside the value. |
| `caption` | `ReactNode` | — | Explanatory text below the value. |
| `loading` | `boolean` | `false` | Places the card into its skeleton state. |
| `loadingShowsPercentage` | `boolean` | derived | Reserves the percentage's layout box while loading. |
| `loadingShowsSubValue` | `boolean` | `false` | Reserves the secondary-value layout box while loading. |
| `titleLoading` | `boolean` | `false` | Replaces an existing title with a title skeleton while loading. |
| `iconLoading` | `boolean` | `false` | Shows the icon-slot skeleton while loading. |

### Percentage Display Modes

The `percentageDisplay` prop is independent from the progress-ring color:

- **`auto`** — uses a colored `Tag` for `warning` and `error`; otherwise renders neutral parenthesized text.
- **`plain`** — always renders neutral parenthesized text.
- **`tag`** — always renders a colored `Tag`. The tag color follows the progress variant when it is a supported semantic variant, and otherwise falls back to grey.

When a card is loading, the component reserves the percentage box when `loadingShowsPercentage` is explicitly enabled. If the prop is omitted, the box is reserved for cards that show a progress ring or would render a percentage tag.

## Responsive Behavior

The card uses two primary layout tiers:

- **Mobile** — 8px-equivalent padding, an 8px-equivalent gap, a 64px fixed height, and a 24px progress ring by default.
- **Tablet and desktop** — 16px-equivalent padding, a 16px-equivalent gap, a 104px fixed height, and a 56px progress ring by default.

The icon slot is 32px on mobile and 56px from the `md` breakpoint upward. Its inner content is 16px on mobile and 24px at larger sizes.

A numeric `progressSize` sets the `md` size while retaining the default 24px mobile ring. The object form provides explicit `base`, `md`, and `lg` values. The implementation renders one ring or skeleton per configured breakpoint and toggles visibility using static responsive class names, ensuring that Tailwind's scanner can discover those classes.

```mermaid
flowchart TD
    SizeInput["progressSize"] --> NumberSize{{"Number or responsive object?"}}
    NumberSize -->|"Number"| NumberMapping["base 24, md supplied size"]
    NumberSize -->|"Object"| ObjectMapping["Use base, md, and lg values"]
    NumberMapping --> Rings["Responsive ring set"]
    ObjectMapping --> Rings
    Rings --> Mobile["Mobile ring"]
    Rings --> Tablet["md ring when configured"]
    Rings --> Desktop["lg ring when configured"]
```

A card with a caption switches from the fixed stat-tile height to automatic height so the third line is not clipped. While loading, the caption's space is retained whenever a caption is supplied.

## Loading Model

Loading is determined by two sources:

1. The explicit `loading` prop.
2. The surrounding loading scope returned by `useLoadingScope`.

The effective loading state is true when either source is active. This lets a dashboard coordinate a group of cards without requiring every card to receive an individual loading flag.

```mermaid
flowchart TD
    Explicit["loading prop"] --> Combine["Combine loading sources"]
    Scope["useLoadingScope"] --> Combine
    Combine --> Busy["Effective loading state"]
    Busy --> SkeletonValue["Value skeleton"]
    Busy --> SkeletonTitle["Title skeleton when required"]
    Busy --> SkeletonIcon["Icon-slot skeleton when required"]
    Busy --> SkeletonPercentage["Percentage skeleton when reserved"]
    Busy --> SkeletonProgress["Progress skeleton when enabled"]
    Busy --> BusyCard["aria-busy card"]
```

Loading behavior is intentionally layout-preserving:

- The primary value becomes a text-line skeleton.
- A caption keeps its two-line area when supplied.
- A progress ring becomes a circular skeleton at each configured breakpoint.
- An optional sub-value can reserve a one-line skeleton with `loadingShowsSubValue`.
- A title can become a skeleton with `titleLoading`; an absent title already produces a title-line placeholder while loading.
- An icon can become a skeleton for its complete slot with `iconLoading`.
- A link is not rendered while loading, so a skeleton cannot receive focus or appear navigable.

The outer element receives `aria-busy` while loading. The implementation deliberately does not add a separate announcement to every card, allowing the containing region to communicate the loading state once for a grid of cards.

## Progress Rendering

When `showProgress` is false, no progress region is rendered. When it is true, the progress region is rendered if a percentage exists or while the card is loading. During loading, the component uses a zero percentage only as an internal placeholder value and displays a circular skeleton rather than a progress label.

The progress ring receives:

- `percentage`, defaulting to `0` during loading.
- `progressVariant` for semantic coloring.
- `progressOverflow` for clamping or overflow behavior.
- `showLabel: false`, because the card renders percentage content separately.
- A responsive `size`.
- A stroke width scaled from the default 56px ring, with a minimum of 2px.

This separation allows the visual ring color and the textual percentage treatment to be controlled independently.

## Navigation and Interaction

When `href` is present and the card is not loading, the component uses the application's Next.js link shim. The link receives pointer and hover styling, including an accent border and card background. Without `href`, or while loading, the card is rendered as a non-link container.

```mermaid
flowchart TD
    Inputs["Card inputs"] --> HasHref{{"href provided?"}}
    HasHref -->|"No"| StaticCard["Static card container"]
    HasHref -->|"Yes"| IsLoading{{"Loading?"}}
    IsLoading -->|"Yes"| StaticCard
    IsLoading -->|"No"| LinkCard["Navigable link card"]
    StaticCard --> BusyState["Optional aria-busy"]
    LinkCard --> HoverState["Pointer and hover styling"]
```

The tooltip is opt-in. When `tooltip` is present, the card renders a question-circle icon beside the value and passes the content to `FloatingTooltip` with a top placement. The icon uses a help cursor and secondary text styling.

## State Matrix

| State | Outer element | Value | Progress | Percentage | Link behavior |
| --- | --- | --- | --- | --- | --- |
| Loaded, no `href` | Container | Formatted value | Optional ring | Optional text or tag | Not navigable |
| Loaded, with `href` | Link | Formatted value | Optional ring | Optional text or tag | Pointer and hover styles |
| Loading, no `href` | Busy container | Value skeleton | Circular skeleton when enabled | Reserved skeleton when configured | Not navigable |
| Loading, with `href` | Busy container | Value skeleton | Circular skeleton when enabled | Reserved skeleton when configured | Link suppressed |
| Loaded with caption | Auto-height container or link | Value plus caption | Optional ring | Optional text or tag | Depends on `href` |
| Loading with caption | Auto-height busy container | Value and caption skeletons | Optional skeleton | Optional reserved skeleton | Link suppressed |

## Data and Formatting Flow

The component accepts already-resolved presentation data. Its only value transformation is locale-aware formatting for numeric primary values. String values pass through unchanged, and React nodes such as `subValue`, `caption`, `titleSlot`, and `titleTag` are rendered as supplied.

```mermaid
sequenceDiagram
    participant Caller as Dashboard caller
    participant Card as DashboardInfoCard
    participant Scope as Loading scope
    participant UI as Rendered card
    Caller->>Card: Provide props
    Card->>Scope: Read page loading state
    Scope-->>Card: Scope loading status
    Card->>Card: Combine loading sources
    Card->>Card: Format numeric value
    Card->>UI: Render content and state
    UI-->>Caller: Display metric or skeleton
```

## Usage Guidance

Use Dashboard Info Card Ui when a dashboard needs a compact, consistent metric tile with optional progress context. Prefer the following patterns:

- Provide `title` for ordinary text labels and `titleSlot` when the title requires custom composition.
- Use `titleTag` for a status or classification that belongs in the title row.
- Use `caption` to explain what the number counts; the card will grow to accommodate it.
- Set `loadingShowsSubValue` when the loaded card always includes a secondary value.
- Set `titleLoading` or `iconLoading` when those elements depend on the fetched figure rather than being known page metadata.
- Use `progressOverflow="wrap"` when values above 100 carry meaningful overage semantics; otherwise retain the default clamping behavior of the progress primitive.
- Use `valueClassName` sparingly for metric-specific typography adjustments while preserving the card's responsive defaults.
- Supply `href` only for a card that represents a meaningful navigation target. Loading cards intentionally remain non-interactive.

## Accessibility Considerations

The implementation supports accessibility through several design choices:

- Loading cards expose `aria-busy` on the outer region.
- Loading cards do not render as links, preventing keyboard users from focusing an unavailable destination.
- Tooltip content is associated with a visible question-mark affordance.
- Progress labels are not duplicated inside the ring; the percentage is rendered as separate text or a tag when configured.
- Truncation prevents overflowing titles and values from damaging the surrounding layout.
- The card preserves a stable structure during loading, reducing layout movement for users and assistive technology.

Callers should ensure that the surrounding region has an appropriate accessible label and that link destinations are meaningful in context.

## Dependency Relationships

The implementation assembles the following library primitives from the same OpenFrame frontend core artifact:

- The application link shim for navigable cards.
- `cn` for conditional class composition.
- `QuestionCircleIcon` for tooltip affordances.
- `TextLineSkeleton` and `UnifiedSkeleton` for layout-preserving loading states.
- `CircularProgress` and its progress types for metric visualization.
- `FloatingTooltip` for explanatory content.
- `useLoadingScope` for inherited loading state.
- `Tag` for semantic percentage and title treatments.

These dependencies are implementation details of the shared library. Dashboard callers should configure the documented card props rather than couple themselves to the card's internal class names or primitive composition.

## Maintenance Notes

When changing this module, preserve the following invariants:

- Keep responsive Tailwind class names as static literals so the generated styles include every breakpoint variant.
- Keep the loading and loaded card structures dimensionally compatible.
- Do not make loading cards focusable links.
- Preserve the distinction between progress-ring semantics and percentage-display semantics.
- Update the skeleton reservation rules whenever a new optional loaded-state element is introduced.
- Maintain the mobile and larger-breakpoint defaults unless the corresponding design specification changes.
- Keep source-level prop documentation synchronized with the public interface.

## Source Reference

The authoritative implementation and prop documentation are maintained in the OpenFrame OSS Library:

- [Dashboard Info Card implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/dashboard-info-card.tsx)
