# Ui Badge

The Ui Badge module provides a compact, reusable label for short pieces of status, category, or contextual information. It is implemented in the shared OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module contains one public prop type, `BadgeProps`, and one component, `Badge`. It also exports `badgeVariants`, the class-variance-authority configuration used to derive the badge's visual classes.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source file is [badge.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/badge.tsx).

The module is a presentational UI primitive. It does not fetch data, call an API, maintain external state, or publish an artifact of its own. Its behavior is determined by props and the ambient loading-scope context.

## Responsibilities

Ui Badge is responsible for:

- Rendering a rounded, inline-flex label with consistent spacing, typography, focus styling, and transition behavior.
- Selecting one of five supported visual variants: `default`, `secondary`, `destructive`, `outline`, or `success`.
- Replacing the label with a badge-shaped loading skeleton when the explicit `loading` prop is enabled.
- Replacing the label with the same loading skeleton when an enclosing loading scope reports that content is loading.
- Merging caller-provided classes with the generated variant classes through `cn`.
- Passing standard `HTMLDivElement` attributes through to the rendered badge when it is not loading.

It intentionally does not interpret the badge's text, manage interactions, or decide which business state a variant represents.

## Architecture Overview

The component is a thin presentation layer around three shared mechanisms: class variants, class-name merging, and loading presentation.

```mermaid
flowchart TD
    Consumer["Application Consumer"] --> Badge["Badge Component"]
    Badge --> Scope["Loading Scope Context"]
    Badge --> Variants["badgeVariants Configuration"]
    Badge --> Merge["cn Class Merger"]
    Badge --> Skeleton["BadgeSkeleton"]
    Skeleton --> Unified["UnifiedSkeleton"]
    Variants --> Merge
    Merge --> Surface["Badge Surface"]
    Scope --> Decision{"Loading Active?"}
    Decision -->|"No"| Surface
    Decision -->|"Yes"| Skeleton
```

### Component Boundaries

| Element | Responsibility | Behavior |
| --- | --- | --- |
| `BadgeProps` | Public contract | Extends `HTMLAttributes<HTMLDivElement>` and class-variance-authority variant props; adds `loading`. |
| `badgeVariants` | Style contract | Maps the supported `variant` values to Tailwind-style class strings and defines the default variant. |
| `Badge` | Public renderer | Chooses the normal badge or loading representation. |
| `BadgeSkeleton` | Internal loading renderer | Renders one `UnifiedSkeleton` with the badge's frame, padding, and approximate text width. |
| `useLoadingScope` | Ambient loading signal | Allows a parent loading scope to switch the badge into its loading representation. |
| `UnifiedSkeleton` | Shared loading surface | Supplies the skeleton rendering used by the loading state. |

## Public API

### `BadgeProps`

`BadgeProps` is the module's public type:

```typescript
interface BadgeProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {
  loading?: boolean;
}
```

The inherited HTML attributes include normal `div` attributes such as `id`, `title`, `aria-*` attributes, event handlers, and `children`. The `className` attribute is merged with the generated badge classes in the normal rendering path.

The optional `variant` property accepts the variants defined by `badgeVariants`:

| Variant | Visual intent in the implementation |
| --- | --- |
| `default` | Primary filled badge with primary foreground text. |
| `secondary` | Secondary filled badge with secondary foreground text. |
| `destructive` | Destructive or attention-oriented filled badge. |
| `outline` | Foreground text without a filled background or transparent border override. |
| `success` | Success-colored filled badge using ODS success tokens. |

If `variant` is omitted, class-variance-authority applies `default`.

### `Badge`

`Badge` accepts `BadgeProps` and normally renders a `div`. Its base presentation includes:

- `inline-flex` alignment for compact content.
- Centered items with a full rounded shape.
- Horizontal padding and a small vertical padding step.
- Extra-small text with semibold weight driven by the ODS font-weight token.
- Color transitions on variant surfaces.
- A two-pixel focus ring and focus offset for keyboard-visible focus states.

The component is not itself a link or button. If a badge needs to be interactive, the consuming component should provide an appropriate interactive parent or use a purpose-built interactive control rather than relying on the badge's styling.

### `badgeVariants`

`badgeVariants` is exported for callers that need the same class-generation contract when composing related UI. It is a class-variance-authority configuration with a single `variant` axis and a default of `default`.

The normal class composition is conceptually:

```typescript
const classes = cn(badgeVariants({ variant }), className);
```

The exact generated classes remain owned by the shared library so that consumers do not need to duplicate design-token mappings.

## Rendering Flow

The rendering decision is made before the normal badge surface is created. The explicit `loading` prop and the ambient loading scope are equivalent triggers for the loading representation.

```mermaid
flowchart TD
    Start["Render Badge"] --> Read["Read loading Prop"]
    Read --> Scope["Read Loading Scope"]
    Scope --> Check{"Explicit Or Ambient Loading?"}
    Check -->|"Yes"| Skeleton["Render Badge Skeleton"]
    Check -->|"No"| Classes["Resolve Variant Classes"]
    Classes --> Merge["Merge className"]
    Merge --> Div["Render Badge div With Props"]
    Skeleton --> Unified["Render Unified Skeleton As span"]
```

In the normal path, `variant`, `className`, and all remaining props are used to create the badge. In the loading path, the component returns `BadgeSkeleton` immediately. Consequently, normal children and other HTML attributes are not spread onto the skeleton representation.

## Loading Behavior

Ui Badge treats loading as a visual replacement rather than an overlay:

1. `Badge` calls `useLoadingScope()` to read the ambient loading state.
2. If the loading scope is active, or if `loading` is truthy, `Badge` returns `BadgeSkeleton`.
3. `BadgeSkeleton` renders `UnifiedSkeleton` with `as="span"`.
4. The skeleton reuses the badge's base frame, padding, and typography classes by calling `badgeVariants({ variant: null })`.
5. It adds `box-content`, a one-line height, a transparent border, and a default width of `w-10`.
6. A supplied `className` is merged last, allowing the caller to override the approximate text width or other skeleton sizing details.

Using `variant: null` for the skeleton is deliberate: loading preserves the badge's shape without exposing a potentially misleading semantic color while the label is unavailable.

```mermaid
sequenceDiagram
    participant Parent as "Parent View"
    participant Badge as "Badge"
    participant Scope as "Loading Scope"
    participant Skeleton as "Unified Skeleton"
    Parent->>Badge: "Render with label and props"
    Badge->>Scope: "Read loading state"
    alt "Loading is active"
        Scope-->>Badge: "Active"
        Badge->>Skeleton: "Render badge-shaped skeleton"
        Skeleton-->>Parent: "Display placeholder span"
    else "Loading is inactive"
        Scope-->>Badge: "Inactive"
        Badge-->>Parent: "Display styled badge div"
    end
```

### Explicit And Ambient Loading

Use the explicit `loading` prop when the component itself knows that its label is not ready. Use an enclosing loading scope when several related fields should transition together. Both mechanisms produce the same badge-shaped placeholder.

```tsx
<Badge loading>Pending label</Badge>
```

When loading is active, the text is not rendered as the badge's visible content. Consumers should therefore avoid depending on the loading badge's children being available to users or assistive technology during that state.

## Styling And Design Tokens

The base style establishes the badge's geometry and typography. Variant classes then provide semantic surface colors:

- Filled variants use transparent borders and paired foreground/background tokens.
- The success variant uses `bg-ods-success`, `text-ods-text-on-accent`, and `bg-ods-success-hover`.
- The outline variant leaves the surface unfilled and uses `text-foreground`.
- Hover classes are included for filled variants even though the component itself is not interactive; an interactive parent or composed surface may expose those states.
- The font size remains `text-xs` rather than the larger heading composite. The source comment identifies this as an intentional ODS sizing decision for compact badge stamps.

The module does not define a separate theme or color palette. It consumes the design tokens already available to the application.

## Data And Dependency Flow

Because Ui Badge is a pure UI primitive, its data flow is local and synchronous. The only contextual input outside its props is the loading signal supplied by `useLoadingScope`.

```mermaid
flowchart LR
    Props["Badge Props"] --> Decision["Render Decision"]
    Context["Loading Scope Context"] --> Decision
    Decision --> Normal["Variant And Class Composition"]
    Decision --> Placeholder["Skeleton Composition"]
    Normal --> Output["Badge Surface"]
    Placeholder --> Output
```

There is no network boundary, persistence layer, GraphQL operation, NATS subscription, or store update in this module.

## Usage Guidance

### Normal Badge

```tsx
<Badge variant="success">Connected</Badge>
```

### HTML Attributes And Custom Classes

```tsx
<Badge
  variant="outline"
  className="max-w-full truncate"
  aria-label="Device status: awaiting approval"
  title="Awaiting approval"
>
  Awaiting approval
</Badge>
```

### Choosing A Variant

Choose a variant based on the meaning of the label rather than its source data:

- Use `default` for the primary or ordinary state.
- Use `secondary` for supporting metadata.
- Use `success` for a confirmed or healthy state.
- Use `destructive` for an error, blocked state, or action requiring attention.
- Use `outline` when a neutral, low-emphasis label is appropriate.

The module does not validate whether a chosen variant matches the label. That semantic mapping belongs to the consuming feature.

## Accessibility Considerations

Ui Badge inherits standard `div` semantics and does not add a role automatically. For a purely informational label, this avoids presenting an interactive control that does not exist. Consumers should:

- Provide meaningful visible text whenever the badge is not loading.
- Add an accessible name only when the visible label is insufficient, for example with `aria-label` or a surrounding labelled context.
- Avoid using a badge as the sole indication of meaning when color is the only difference between states.
- Preserve keyboard and screen-reader semantics by placing interactive behavior on an appropriate control rather than adding click behavior to the badge.
- Consider how the loading replacement affects announcements when a parent scope swaps many labels at once.

The focus-ring classes are available for composed or focusable usage, but the badge itself does not become focusable without a consumer-provided mechanism.

## Testing And Maintenance Notes

The most important behavioral cases for this module are:

1. The default variant is used when `variant` is omitted.
2. Each supported variant produces its intended semantic class group.
3. `className` is merged with the generated classes.
4. Standard HTML attributes and children reach the normal `div` output.
5. Explicit `loading` renders the skeleton instead of the normal badge.
6. An active loading scope renders the skeleton even when `loading` is omitted.
7. The skeleton uses a `span`, retains the badge frame, and allows `className` to override its width or sizing.
8. The loading representation does not accidentally expose the normal variant's semantic color.

When changing the component, keep the public `BadgeProps` contract and the loading-scope behavior stable unless all consumers are migrated together. Prefer design tokens and the shared `cn` utility over duplicating class strings in feature modules.

## Operational Context

Ui Badge is part of the shared frontend component layer rather than a route-level feature. It can be embedded in pages, cards, tables, navigation surfaces, and status summaries without introducing a service dependency. Runtime behavior is therefore governed by the host application's styling configuration, React rendering environment, and the version of `@flamingo-stack/openframe-frontend-core` consumed by the application.

For implementation details, use the [verified source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/badge.tsx) as the authoritative reference.
