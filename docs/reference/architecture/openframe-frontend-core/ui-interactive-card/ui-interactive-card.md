# Ui Interactive Card

The Ui Interactive Card module provides a reusable React card surface for content that may respond to pointer interaction. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the OpenFrame OSS Frontend application through the shared UI component layer.

The component combines three concerns:

- A card container that accepts normal `HTMLDivElement` attributes and arbitrary React children.
- Optional click behavior with automatic activation when an `onClick` handler is supplied.
- A hover treatment that changes the card border and selected text to an accent color while preserving button text styling.

The implementation is presentation-oriented. It does not fetch data, perform navigation, manage application state, or define a domain-specific card model. The parent feature supplies the content and decides what a click should do.

## Module Location And Ownership

The implementation is defined in the OpenFrame OSS Library rather than in the application repository:

- **Source file:** `openframe-frontend-core/src/components/ui/interactive-card.tsx`
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed by:** OpenFrame OSS Frontend `apps/web`
- **Source reference:** [Interactive Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/interactive-card.tsx)

The frontend consumes the pinned preview package version recorded for this repository: `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Architecture Overview

Ui Interactive Card is a leaf-level UI primitive. Application screens compose it with headings, values, descriptions, and controls, while the component itself only coordinates DOM events, classes, and hover styling.

```mermaid
flowchart TD
    Parent["Application Feature"] --> Card["InteractiveCard"]
    Card --> Content["Child Content"]
    Card --> Events["Pointer And Click Events"]
    Card --> Styling["Tailwind Classes Or Inline Accent"]
    Events --> Callback["Parent onClick Callback"]
```

## Core Components

### InteractiveCard

`InteractiveCard` is a client-side, ref-forwarding React component rendered as a `div`. It accepts children and forwards a ref to the card element. It also forwards remaining HTML attributes, allowing callers to provide attributes such as `id`, `aria-*`, `data-*`, and other `div` properties.

The component sets `InteractiveCard` as its React display name, which improves component inspection in React tooling.

### InteractiveCardProps

`InteractiveCardProps` extends `React.HTMLAttributes<HTMLDivElement>` and adds the following component-specific properties:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Content rendered inside the card. |
| `onClick` | `(event: React.MouseEvent<HTMLDivElement>) => void` | `undefined` | Callback invoked for an eligible card click. |
| `clickable` | `boolean` | Derived | Explicitly enables or disables click and hover behavior. |
| `hoverAccentColor` | `string` | `undefined` | Custom color applied to the border and selected text while hovering. |
| `className` | `string` | `undefined` | Additional CSS classes merged with the component classes. |

Because the props extend standard div attributes, callers may also provide a `style` prop. When `hoverAccentColor` is set, the component supplies its own style object containing the `--hover-accent` custom property; callers should account for that when composing styles.

## Clickability Resolution

The component resolves its effective clickability once per render using this rule:

1. If `clickable` is explicitly supplied, its value wins.
2. Otherwise, the card is clickable when `onClick` is present.
3. A click is forwarded only when the resolved value is true and an `onClick` callback exists.

This means a callback alone enables the interactive presentation, while `clickable={false}` can deliberately suppress it without removing the callback from props.

```mermaid
flowchart TD
    Start["Render Card"] --> Explicit{"clickable Provided?"}
    Explicit -->|"Yes"| UseValue["Use clickable Value"]
    Explicit -->|"No"| HasHandler{"onClick Provided?"}
    HasHandler -->|"Yes"| Enabled["Interactive"]
    HasHandler -->|"No"| Disabled["Static"]
    UseValue --> Decision{"Resolved Value True?"}
    Decision -->|"Yes"| Enabled
    Decision -->|"No"| Disabled
```

## Hover Behavior

### Default Accent Behavior

When the card is interactive and `hoverAccentColor` is not provided, the component relies on utility classes:

- `cursor-pointer` indicates that the surface can be clicked.
- `group` enables descendant group-hover selectors.
- `hover:border-ods-accent` changes the border to the standard ODS accent color.
- The first `h3` descendant changes to `text-ods-accent` on hover.
- Descendants with `text-ods-text-primary` change to the accent color unless they are buttons or inside buttons.
- `transition-all` provides the base transition behavior.

The title and primary-text selectors are intentionally narrow. They do not recolor all card content, and button labels are excluded so action controls retain their own visual semantics.

### Custom Accent Behavior

When `hoverAccentColor` is provided, the component does not add the default accent utility selectors. Instead, mouse-enter and mouse-leave handlers directly update the current card element:

- The card border receives the supplied color on mouse enter.
- The first `h3` descendant receives the supplied color.
- Every matching `.text-ods-text-primary` element outside buttons receives the supplied color.
- On mouse leave, each inline color is cleared and the border color is reset.

The component also places the supplied value in the `--hover-accent` CSS custom property. The current implementation uses direct inline updates for the hover state; the custom property is available for styling integrations and remains present while the component is rendered.

```mermaid
sequenceDiagram
    participant User as User
    participant Card as InteractiveCard
    participant DOM as Card DOM
    User->>Card: Pointer enters
    Card->>DOM: Apply border and text accent
    User->>Card: Pointer leaves
    Card->>DOM: Clear inline accent styles
    User->>Card: Clicks card
    Card->>Card: Check resolved clickability
    Card-->>User: Invoke parent callback when enabled
```

## Rendering And Event Flow

The render path is intentionally small:

1. React receives the component props and a forwarded ref.
2. The component derives `isClickable` from `clickable` and `onClick`.
3. It merges transition, interactivity, hover, and caller-provided classes through the shared `cn` utility from the library.
4. It attaches click, mouse-enter, and mouse-leave handlers to the outer `div`.
5. It renders `children` without transforming or cloning them.

The `cn` utility is an implementation dependency from the same OpenFrame frontend-core artifact. No network, storage, router, or global context dependency is introduced by Ui Interactive Card.

## Usage Patterns

### Basic Clickable Card

```tsx
<InteractiveCard onClick={() => navigate('/details')}>
  <h3>Device Details</h3>
  <p>Open the selected device.</p>
</InteractiveCard>
```

Providing `onClick` automatically enables the pointer cursor, group behavior, and default accent hover treatment.

### Custom Accent Color

```tsx
<InteractiveCard
  onClick={handleClick}
  hoverAccentColor="#00D4AA"
>
  <h3>Custom Accent</h3>
  <p className="text-ods-text-primary">Primary content changes on hover.</p>
</InteractiveCard>
```

Use a custom accent when the surrounding feature has a context-specific visual identity. Ensure the selected color remains readable against the card surface.

### Static Card

```tsx
<InteractiveCard clickable={false}>
  <h3>Static Content</h3>
  <p>This card does not expose click or hover behavior.</p>
</InteractiveCard>
```

This is useful when a shared card layout is needed for both interactive and informational states.

### Forwarded Attributes And Ref

```tsx
const cardRef = React.useRef<HTMLDivElement>(null);

<InteractiveCard
  ref={cardRef}
  aria-label="Open customer record"
  data-testid="customer-card"
>
  <h3>Customer</h3>
</InteractiveCard>
```

The ref resolves to the outer card `div`, and ordinary div attributes are forwarded to that same element.

## Accessibility And Interaction Considerations

Ui Interactive Card renders a `div`, not a native button or link. Consequently, the primitive does not automatically provide keyboard activation, a button role, focus styling, or link semantics. Callers should select the appropriate semantic element when the card represents a primary action or navigation target.

For a div-based integration that must remain a card surface, the parent should provide the required semantics and keyboard handling, for example an appropriate role, focusability, accessible name, and handling for keyboard activation. Prefer a native button or link when the interaction naturally maps to one of those controls.

The component does not stop propagation or prevent default browser behavior. Parent event handlers and nested controls therefore retain responsibility for deciding how event bubbling should work.

## Styling Contract

The component assumes the application design system provides the following utility classes or equivalent generated styles:

- `transition-all`
- `cursor-pointer`
- `group`
- `hover:border-ods-accent`
- `text-ods-accent`
- `text-ods-text-primary`

The custom text selector intentionally excludes `button` elements and descendants of buttons. This prevents a card hover from overriding button-specific foreground colors.

Callers can add classes through `className`. Since the component merges caller classes with its own classes, callers should verify the resulting CSS precedence when overriding border, cursor, transition, or text styles.

## State And Data Boundaries

Ui Interactive Card has no internal React state. Its interaction model is derived from props and transient DOM style changes:

| Concern | Owner |
| --- | --- |
| Card content | Parent through `children` |
| Click destination or action | Parent through `onClick` |
| Whether the card is interactive | Component, unless overridden by `clickable` |
| Default hover accent | Component classes and ODS design tokens |
| Custom hover accent | Parent through `hoverAccentColor` |
| Domain data loading and error handling | Parent feature or service layer |
| Navigation | Parent callback or surrounding application |

## Operational Flow

The module runs entirely in the browser after the client component is loaded. It has no API endpoint, environment variable, persistence key, subscription, or background process of its own.

```mermaid
flowchart LR
    Props["Props And Children"] --> Resolve["Resolve Interactivity"]
    Resolve --> Render["Render Div And Classes"]
    Render --> Hover["Handle Pointer Hover"]
    Render --> Click["Handle Click"]
    Hover --> Surface["Update Card Surface"]
    Click --> Parent["Notify Parent Callback"]
```

## Testing Guidance

Tests for consumers should focus on the contract visible at the application boundary:

- A card with `onClick` invokes the callback when clicked.
- `clickable={false}` prevents the callback from being invoked by the component handler.
- A card without `onClick` remains non-clickable by default.
- The custom accent path updates and clears the border and selected text on pointer entry and exit.
- Button text remains excluded from custom primary-text recoloring.
- A forwarded ref points to the outer `div`.
- Standard div attributes and caller classes reach the rendered card.

For visual regression coverage, include default-accent, custom-accent, static, nested-button, and keyboard-accessible consumer variants. The module itself does not provide a dedicated test component or fixture in the supplied core component set.

## Maintenance Notes

When changing Ui Interactive Card, preserve the distinction between the two hover paths:

- Default accent behavior is expressed through generated utility classes.
- Custom accent behavior is expressed through mouse event handlers and inline styles.

Changes to the selectors should be reviewed carefully because the first `h3` and all eligible `.text-ods-text-primary` descendants have different scopes. Changes to clickability should also preserve the explicit-`clickable` override so static cards can continue to accept an unused callback without becoming interactive.
