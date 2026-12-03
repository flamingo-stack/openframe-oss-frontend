# Navigation Unread Dot

The Navigation Unread Dot module provides the shared visual indicators used to show unread activity in OpenFrame navigation surfaces. It contains two presentational React components: `UnreadDot`, which communicates that something new exists, and `UnreadCountBadge`, which communicates how many unread items exist.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

**Source:** [OpenFrame Frontend Core unread-dot.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/unread-dot.tsx)

## Purpose And Scope

Navigation Unread Dot centralizes the small, reusable indicators that previously had duplicated implementations in navigation controls. The module is intentionally narrow:

- It renders an unread dot with responsive or fixed sizing.
- It renders a numeric unread badge when the supplied count is positive.
- It applies the shared OpenFrame design-system utility classes.
- It does not fetch unread data, own state, subscribe to events, or perform navigation.

The parent navigation component remains responsible for determining whether activity is unread and, for the count variant, supplying the count.

## Architecture Overview

The module sits at the presentation edge of the frontend. Application-level navigation components provide props, the shared library renders the indicator, and the browser displays the resulting positioned element.

```mermaid
flowchart LR
    App["OpenFrame Web App"] --> Nav["Navigation Consumers"]
    Nav --> Core["OpenFrame Frontend Core"]
    Core --> Dot["UnreadDot"]
    Core --> Count["UnreadCountBadge"]
    Dot --> Browser["Browser UI"]
    Count --> Browser
    Core --> Classes["cn Class Utility"]
```

The source file is part of the `@flamingo-stack/openframe-frontend-core` artifact. The repository ecosystem records this artifact as an npm dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Component Relationships

`UnreadDot` and `UnreadCountBadge` belong to the same indicator family but represent different levels of information:

- `UnreadDot` means “there is new activity.”
- `UnreadCountBadge` means “there are N new items.”
- The count badge is not rendered for zero or negative counts.
- The source comments distinguish this compact count badge from the larger expanded sidebar-row pill, which remains a separate treatment.

```mermaid
flowchart TD
    Input["Navigation State"] --> Decision{{"Count Available?"}}
    Decision -->|"No"| DotChoice["UnreadDot"]
    Decision -->|"Yes"| CountChoice["UnreadCountBadge"]
    CountChoice --> Positive{{"Count > 0?"}}
    Positive -->|"No"| Hidden["Render Nothing"]
    Positive -->|"Yes"| Pill["Render Count Pill"]
    DotChoice --> Positioned["Positioned Indicator"]
    Pill --> Positioned
```

## Public API

### UnreadDotProps

`UnreadDotProps` controls the appearance of `UnreadDot`.

| Property | Type | Default | Description |
|---|---|---:|---|
| `size` | `'responsive' \| 'fixed'` | `'responsive'` | Selects the sizing behavior for the dot. |
| `className` | `string` | Not set | Adds caller-provided classes through the shared class-name utility. |

### UnreadDot

`UnreadDot` returns one `span` element with the following behavior:

- It is absolutely positioned at the top-right of its containing context.
- It uses a circular shape through `rounded-full`.
- It uses the warning design token through `bg-ods-warning`.
- The `responsive` size is `h-1.5 w-1.5 md:h-2 md:w-2`.
- The `fixed` size is `h-2 w-2`.

The containing navigation control should provide the positioning context, normally with a relative wrapper around the icon. The component itself does not create that wrapper.

### UnreadCountBadgeProps

`UnreadCountBadgeProps` defines the count variant.

| Property | Type | Description |
|---|---|---|
| `count` | `number` | Controls visibility and the displayed value. |
| `className` | `string` | Adds caller-provided classes through the shared class-name utility. |

### UnreadCountBadge

`UnreadCountBadge` returns `null` when `count <= 0`. For positive counts it renders one absolutely positioned `span` with these characteristics:

- It is anchored above and to the right using `-right-1.5 -top-1.5`.
- It has a compact pill footprint: `h-4 min-w-4`, with horizontal padding from `px-1`.
- It uses a circular shape through `rounded-full`.
- It uses the accent design token through `bg-ods-accent`.
- It centers the label with flex alignment and `justify-center`.
- It uses `text-ods-text-on-accent` and `text-badge` for contrast and typography.
- Values greater than `9` are displayed as `9+`.

## Rendering And Data Flow

The module is a pure rendering boundary. A consumer decides which indicator to show and supplies either a size variant or a count. The components then map those inputs to a stable visual treatment.

```mermaid
sequenceDiagram
    participant Consumer as Navigation Consumer
    participant Indicator as Unread Indicator
    participant DOM as Browser DOM
    Consumer->>Indicator: Provide props
    alt Dot indicator
        Indicator-->>DOM: Render positioned warning dot
    else Count indicator
        Indicator->>Indicator: Check whether count is positive
        alt Count is zero or negative
            Indicator-->>DOM: Render nothing
        else Count is positive
            Indicator->>Indicator: Clamp display value above 9 to 9+
            Indicator-->>DOM: Render positioned accent pill
        end
    end
```

The components do not transform or validate an external unread model. Any conversion from tickets, notifications, approvals, or another domain into a boolean or number occurs before rendering.

## Layout Contract

Both indicators use absolute positioning. Consumers should place them inside a wrapper that establishes the intended coordinate system and provides the associated icon or navigation control. The source implementation does not add `relative` to the wrapper because it does not render the wrapper itself.

Recommended composition conceptually follows this structure:

```text
relative navigation control
├── navigation icon
└── unread indicator positioned at the top-right
```

The count badge intentionally uses negative offsets so that the pill overlaps the icon boundary rather than occupying a separate layout slot. The dot uses zero offsets and therefore sits directly at the wrapper's top-right corner.

## Size Variants And Visual Invariants

The size variants preserve the two established dot treatments:

| Variant | Intended Surface | Classes | Result |
|---|---|---|---|
| `responsive` | Header cells and similarly responsive controls | `h-1.5 w-1.5 md:h-2 md:w-2` | Smaller on narrow viewports, larger from the medium breakpoint. |
| `fixed` | Collapsed sidebar icon | `h-2 w-2` | Constant two-by-two utility sizing. |

The count badge is a separate compact treatment and does not share the dot's size prop. This keeps the count label large enough to remain legible while preserving a small navigation footprint.

## Styling And Design Tokens

The implementation uses `cn` from the library's shared class-name utility. This allows the built-in classes and an optional caller-supplied `className` to be composed consistently.

The visual tokens communicate the semantic distinction between the variants:

- `bg-ods-warning` marks the presence of unread activity without a quantity.
- `bg-ods-accent` marks a count-bearing indicator.
- `text-ods-text-on-accent` provides text contrast on the count pill.
- `text-badge` applies the compact badge typography.

No inline styles, local CSS module, animation, or JavaScript layout measurement is used by this module.

## Consumer Integration

The source comments identify these navigation surfaces as consumers of the shared dot implementation:

- Notifications header button.
- Navigation sidebar item button.
- Ticket alerts button.

These consumers decide whether to render a dot or count badge based on their own unread state. Navigation-specific behavior such as fetching notifications, subscribing to ticket changes, marking records as read, or routing to a destination remains outside this module.

```mermaid
flowchart TD
    State["Unread Domain State"] --> Notifications["Notifications Header Button"]
    State --> Sidebar["Navigation Sidebar Item Button"]
    State --> Tickets["Ticket Alerts Button"]
    Notifications --> Dot["UnreadDot or UnreadCountBadge"]
    Sidebar --> Dot
    Tickets --> Dot
    Dot --> Surface["Navigation Surface"]
```

## Accessibility Considerations

The supplied components render visual `span` elements and do not add accessible names, roles, or screen-reader text themselves. Consumers should therefore preserve the accessible name and action semantics of the surrounding navigation control. If the unread state conveys information that is not otherwise available to assistive technology, the consumer should provide an appropriate accessible description or equivalent text at the control level.

The count value is rendered as visible text for positive counts. The dot alone has no textual content, so it should not be treated as the sole accessible indication of an important state.

## Edge Cases

### Zero And Negative Counts

`UnreadCountBadge` returns `null` for zero and negative values. This prevents an empty or misleading badge from taking part in layout.

### Large Counts

Every positive count greater than `9` is displayed as `9+`. The underlying number is not mutated; only its visible representation is clamped.

### Missing Size

When `size` is omitted from `UnreadDot`, the component uses the `responsive` variant.

### Custom Classes

Both components accept an optional `className`. Consumers can extend or override the visual treatment, but should avoid changing the positioning contract unless they also control the containing wrapper.

## Testing And Maintenance Guidance

When changing this module, preserve the following observable behaviors:

1. `UnreadDot` defaults to the responsive size.
2. The responsive dot changes from `h-1.5 w-1.5` to `md:h-2 md:w-2`.
3. The fixed dot remains `h-2 w-2`.
4. Both indicators remain absolutely positioned and top-right anchored.
5. `UnreadCountBadge` renders nothing for `count <= 0`.
6. Positive counts from `1` through `9` display their numeric value.
7. Counts above `9` display `9+`.
8. Caller-provided classes continue to be composed through `cn`.

Changes to spacing, breakpoint behavior, design tokens, or badge clamping can affect several navigation surfaces because the component is shared by multiple controls. Validate both header and sidebar compositions when making visual changes.

## Dependency And Ownership Boundaries

| Concern | Owner |
|---|---|
| Indicator markup and utility classes | Navigation Unread Dot in OpenFrame Frontend Core |
| Class-name composition | Shared `cn` utility in OpenFrame Frontend Core |
| Unread state calculation | Navigation consumer or its upstream feature |
| Data fetching and subscriptions | Notifications, tickets, or another domain module |
| Navigation and routing | The surrounding navigation control |
| Accessible name and control semantics | The surrounding navigation control |

This separation keeps the module reusable and prevents presentation details from becoming coupled to a particular unread-data source.

## Related Library Context

Navigation Unread Dot is one of the navigation primitives in the OpenFrame Frontend Core library. It complements the library's broader navigation controls, notification indicators, and navigation item components, but it does not duplicate their interaction or routing responsibilities.

For implementation details, use the verified [source file in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/unread-dot.tsx).
