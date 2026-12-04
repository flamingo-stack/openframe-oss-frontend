# Ui Dashboard Info Card

The Ui Dashboard Info Card module defines a reusable statistic tile for presenting a title, a primary value, optional supporting information, and an optional circular progress indicator. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application through the pinned preview package.

The module is intentionally presentation-focused. It does not fetch metrics, derive dashboard data, or own navigation state. A caller supplies the already-available value and display options; the component handles formatting, responsive layout, loading placeholders, progress presentation, tooltips, and optional link behavior.

**Library source:** [dashboard-info-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/dashboard-info-card.tsx)

## Module Scope

The module tree identifies one core public type:

- `DashboardInfoCardProps`: the prop contract for the dashboard information card.

The source file also defines the component-specific display types `DashboardInfoCardPercentageDisplay` and `DashboardInfoCardProgressSize`, plus the `DashboardInfoCard` component implementation. The component composes shared library primitives rather than duplicating them:

- `CircularProgress` renders the loaded progress ring.
- `UnifiedSkeleton` and `TextLineSkeleton` preserve the loaded layout while data is being read.
- `Tag` renders semantic percentage states.
- `FloatingTooltip` and `QuestionCircleIcon` provide value-help affordance.
- `useLoadingScope` allows an enclosing loading region to place the card into loading mode.
- The library's Next navigation shim renders linked cards without binding the component to one application router.

## Architectural Position

Ui Dashboard Info Card belongs to the shared UI component layer of OpenFrame Frontend Core. Feature modules such as dashboard screens can provide domain-specific metric values and choose the visual variant without owning the card's layout rules.

```mermaid
flowchart LR
    Consumer["Dashboard or feature consumer"] --> Props["DashboardInfoCardProps"]
    Props --> Card["Ui Dashboard Info Card"]
    Card --> Progress["CircularProgress"]
    Card --> Skeleton["UnifiedSkeleton and TextLineSkeleton"]
    Card --> Feedback["Tag, FloatingTooltip, and QuestionCircleIcon"]
    Card --> Navigation["Next navigation shim"]
    Core["OpenFrame Frontend Core library"] --> Card
```

The frontend repository consumes `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The card therefore executes with the shared library's styling tokens, responsive breakpoint conventions, icon system, loading primitives, and navigation abstraction.

## Responsibilities And Boundaries

### Responsibilities

- Render a compact statistic card with a title, value, optional sub-value, and optional caption.
- Format numeric values with the runtime locale using `toLocaleString()`.
- Render an icon in a responsive bordered square slot.
- Render percentages as neutral text or colored tags according to the configured display mode.
- Render a responsive progress ring, including overflow behavior delegated to `CircularProgress`.
- Preserve the final card geometry with skeletons while values or related content are loading.
- Become a navigable card when `href` is provided and the card is not loading.
- Expose busy state through `aria-busy` while loading.

### Non-Responsibilities

- Loading data from an API or GraphQL query.
- Calculating the metric or percentage.
- Deciding the domain meaning of a warning, error, or success state.
- Managing card collections, dashboard grids, filtering, or refresh behavior.
- Performing authorization or deciding whether a destination is accessible.

## Component Structure

The rendered card has three logical regions: an optional leading icon, a flexible content column, and an optional progress indicator.

```mermaid
flowchart TD
    Root["Card root"] --> Icon["Optional icon slot"]
    Root --> Content["Content section"]
    Root --> Ring["Optional progress ring"]
    Content --> Title["Title and title tag"]
    Content --> Value["Value, sub-value, percentage, and tooltip"]
    Content --> Caption["Optional caption"]
```

### Leading Icon Slot

When `icon` is present, the component places it in a bordered square with a card background. The slot is 32 pixels on mobile and 56 pixels from the `md` breakpoint upward. The icon content is 16 pixels on mobile and 24 pixels at larger sizes. When `iconLoading` is enabled during loading, the complete slot is replaced by a skeleton, even if no icon was supplied.

### Title Row

The title row can contain a string title, a custom `titleSlot`, and a `titleTag`. `titleSlot` takes precedence over `title`; `titleTag` remains available with or without either title form. This supports status labels such as an AI-handling tag or a ticket-status tag without coupling the card to a particular domain.

When the title is still being read, `titleLoading` causes the title line to become a skeleton. An omitted title also receives a loading bar while the card is loading, preserving the title row's height.

### Value Row

The value is the primary visual element. Numeric values are converted with `toLocaleString()`, while string values are rendered unchanged. The default value classes use the shared heading scale, with a larger size from the `md` content breakpoint; `valueClassName` can override those classes.

A `subValue` appears beside the primary value in secondary text. A `tooltip` adds a question-mark icon with a top-positioned floating tooltip. The tooltip content is supplied by the caller and can be any React node.

### Caption

`caption` is rendered below the value as secondary text and is limited to two lines. A caption changes the card from its fixed statistic-tile height to automatic height so the third line is not clipped. During loading, the caption's line space is retained whenever a caption was supplied, allowing the loaded card to replace the skeleton without shifting nearby content.

### Progress Indicator

When `showProgress` is enabled, the card renders a ring beside the content. The ring has no internal label because the percentage is rendered separately. The default responsive sizes are 24 pixels on mobile and 56 pixels from `md` upward. A numeric `progressSize` changes the larger breakpoint size while retaining the 24-pixel mobile ring; an object provides `base`, `md`, and `lg` control.

The stroke width scales proportionally with the selected size. The `progressOverflow` option is forwarded to `CircularProgress`; the default clamp behavior limits the value to the 0-to-100 range, while wrap behavior can represent overage as an overflow arc.

## Percentage Rendering

`percentageDisplay` controls the relationship between the percentage text and the progress ring:

| Mode | Behavior |
| --- | --- |
| `auto` | Uses a colored `Tag` for `warning` and `error` progress variants; otherwise uses neutral `(NN%)` text. This is the default. |
| `plain` | Always renders neutral `(NN%)` text, even when the ring has a warning or error color. |
| `tag` | Always renders a colored `Tag`. |

Tag colors follow the progress variant when possible. Warning and error remain their matching variants, success maps to a success tag, and other tag cases use the grey variant. If `percentage` is absent, no loaded percentage is rendered.

## Loading Behavior

Loading is the combination of the explicit `loading` prop and the nearest loading scope:

```mermaid
flowchart TD
    Explicit["loading prop"] --> Merge["Loading state"]
    Scope["useLoadingScope()"] --> Merge
    Merge --> Replace["Replace data-dependent content with skeletons"]
    Replace --> Preserve["Preserve card geometry and known labels"]
    Preserve --> Loaded["Loaded card replaces the same card"]
```

The component keeps the same card shell while loading rather than rendering a separate placeholder component. This provides stable layout behavior:

- The value becomes a text-line skeleton.
- A progress ring becomes a circular skeleton when `showProgress` is enabled.
- The percentage box is retained when `loadingShowsPercentage` is true. By default, it is retained for progress cards or tag percentages.
- The sub-value box is retained only when `loadingShowsSubValue` is true.
- The title becomes a skeleton when `titleLoading` is true; `titleSlot` and `titleTag` remain supplied by the caller.
- The icon becomes a slot-sized skeleton when `iconLoading` is true.
- The caption reserves two lines whenever a caption exists, whether loaded or loading.

Loading cards are deliberately not links. If `href` is supplied, the component renders a link only after loading ends, preventing an incomplete skeleton from being focusable or navigable. Both linked and non-linked loading cards expose `aria-busy`.

## Interaction And Navigation

With no `href`, the card is a non-interactive `div`. With `href` and a loaded state, the card is rendered through the shared Next navigation shim and receives pointer and hover styling. The hover state changes the border and card background while the card remains visually consistent with the normal card surface.

This design keeps routing out of the metric component while still allowing a caller to make the entire statistic tile a navigation affordance. The destination, authorization, and route semantics remain the consumer's responsibility.

## Responsive Layout And Styling

The card uses shared ODS design tokens and fixed responsive dimensions:

| Property | Mobile | `md` content breakpoint and above |
| --- | --- | --- |
| Padding | `--spacing-system-xsf` | `--spacing-system-m` |
| Gap | `--spacing-system-s` | `--spacing-system-m` |
| Default height | 64 pixels | 104 pixels |
| Icon box | 32 pixels | 56 pixels |
| Progress ring | 24 pixels | 56 pixels by default |
| Corner radius | Shared medium radius | Shared medium radius |

A caption switches the height to automatic at every breakpoint. The card uses `items-center`, which keeps the content centered when a title tag or other optional element changes the natural content height.

Responsive progress rings are emitted as separate static variants rather than dynamically constructed utility class names. This allows the Tailwind JIT scanner to discover the breakpoint classes and ensures only the ring for the active breakpoint is visible.

## Data And Rendering Flow

```mermaid
sequenceDiagram
    participant Consumer as Feature consumer
    participant Card as Ui Dashboard Info Card
    participant Scope as Loading scope
    participant Progress as CircularProgress
    participant NavShim as Navigation shim

    Consumer->>Card: Supply value and display props
    Card->>Scope: Read shared loading state
    Scope-->>Card: Return in-scope loading status
    Card->>Card: Format numeric value and resolve percentage mode
    alt Loading state
        Card->>Card: Render stable skeleton geometry
        Card-->>Consumer: Return busy non-link card
    else Loaded state
        opt Progress enabled
            Card->>Progress: Pass percentage, variant, overflow, and size
            Progress-->>Card: Return responsive progress ring
        end
        opt Destination provided
            Card->>NavShim: Render card as a link
            NavShim-->>Consumer: Return interactive card
        end
        Card-->>Consumer: Return loaded statistic card
    end
```

## Public API Reference

### `DashboardInfoCardProps`

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `title` | `string` | Not set | Text in the title row. |
| `titleSlot` | `ReactNode` | Not set | Custom title content; takes precedence over `title`. |
| `titleTag` | `ReactNode` | Not set | Status or classification tag after the title. |
| `icon` | `ReactNode` | Not set | Icon or image in the leading slot. |
| `value` | `string \| number` | Required | Primary statistic. Numbers are locale-formatted. |
| `percentage` | `number` | Not set | Percentage shown beside the value or represented by the ring. |
| `showProgress` | `boolean` | `false` | Enables the circular progress indicator. |
| `progressVariant` | `CircularProgressVariant` | Not set | Controls progress coloring and automatic tag behavior. |
| `percentageDisplay` | `DashboardInfoCardPercentageDisplay` | `auto` | Selects automatic, plain-text, or tag percentage presentation. |
| `progressOverflow` | `CircularProgressOverflow` | `clamp` in the progress primitive | Controls values above 100. |
| `progressSize` | `number \| DashboardInfoCardProgressSize` | `{ base: 24, md: 56 }` | Controls responsive ring sizes. |
| `className` | `string` | Not set | Additional classes on the card root. |
| `href` | `string` | Not set | Makes the loaded card a navigation link. |
| `tooltip` | `ReactNode` | Not set | Content for the question-mark tooltip. |
| `valueClassName` | `string` | Not set | Overrides the primary value text classes. |
| `subValue` | `ReactNode` | Not set | Secondary text beside the value. |
| `caption` | `ReactNode` | Not set | One explanatory line or short block below the value. |
| `loading` | `boolean` | `false` | Explicitly places the card in loading mode. |
| `loadingShowsPercentage` | `boolean` | Derived | Reserves percentage space during loading. |
| `loadingShowsSubValue` | `boolean` | `false` | Reserves sub-value space during loading. |
| `titleLoading` | `boolean` | `false` | Replaces a supplied title with a title skeleton while loading. |
| `iconLoading` | `boolean` | `false` | Replaces the icon area with a slot-sized skeleton while loading. |

### `DashboardInfoCardPercentageDisplay`

A union of `auto`, `plain`, and `tag`. It changes only the percentage presentation; it does not independently change the progress ring color.

### `DashboardInfoCardProgressSize`

Either a number or an object with a required `base` size and optional `md` and `lg` sizes. A numeric value means 24 pixels on mobile and the supplied value at `md` and above. The object form enables separate mobile, tablet, and large-screen sizes.

## Usage Guidance

Use the component when a metric is compact, card-shaped, and primarily read-only. Supply a stable title and value shape so loading skeletons match the eventual card. Use `caption` when the value needs a short explanation, such as what a count measures. Use `titleTag` for status or ownership context that should remain visually adjacent to the metric title.

For progress metrics, provide `showProgress` and `percentage` together. Choose `percentageDisplay="plain"` when the ring communicates severity but the percentage should remain visually neutral. Choose `progressOverflow="wrap"` only when values above 100 have a meaningful overage interpretation.

For a navigable metric, provide `href`; the component will automatically withhold link behavior during loading. Avoid using a tooltip as the sole place for essential information, because the tooltip is an enhancement to the visible value rather than a replacement for it.

## Accessibility Considerations

- Loading state is exposed through `aria-busy` on the card root.
- Loading cards are not links and therefore are not made focusable before their destination content is ready.
- The question-mark affordance uses a help cursor and a floating tooltip for supplemental context.
- Consumers should provide meaningful visible titles and values, and should ensure that custom `titleSlot`, `titleTag`, and `icon` content has appropriate accessible text when needed.
- Consumers should avoid encoding critical status information only through the progress color; the percentage, title tag, or caption should provide a textual equivalent.

## Testing And Maintenance Notes

When changing this module, verify both loaded and loading states at mobile and larger breakpoints. In particular, test the following combinations:

1. No title, no icon, and no progress indicator.
2. `titleSlot` together with `titleTag`.
3. Numeric values that require locale formatting.
4. Plain, tag, and automatic percentage display modes.
5. Progress sizes using a number and using `base`, `md`, and `lg` overrides.
6. Progress values above 100 with clamp and wrap overflow behavior.
7. Captions with and without loading enabled.
8. Linked cards before and after loading completes.
9. `titleLoading`, `iconLoading`, `loadingShowsPercentage`, and `loadingShowsSubValue` independently.
10. Cards inside and outside a shared loading scope.

The primary implementation source and the types documented here live in the external OpenFrame OSS Library. Changes to the component's prop contract, responsive utility classes, loading primitives, or navigation shim should therefore be reviewed as library changes and validated against every frontend consumer that renders the card.
