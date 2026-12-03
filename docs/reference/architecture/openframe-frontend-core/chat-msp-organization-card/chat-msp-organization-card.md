# Chat Msp Organization Card

The Chat Msp Organization Card module provides a reusable React client component for identifying the organization that manages a user's IT experience. It is implemented in the OpenFrame frontend core library and consumed by this repository's web application.

The component supports two presentation modes: a welcome-screen card and a compact footer for the Fae chat layout. It can display an organization logo, organization name, website, an optional website action, and loading placeholders while organization data is being resolved.

## Module Location And Ownership

- **Runtime package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/chat/msp-organization-card.tsx`
- **Used by:** `apps/web` in the OpenFrame OSS Frontend repository
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Verified source:** [Msp Organization Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/msp-organization-card.tsx)

## Purpose And Responsibilities

The Chat Msp Organization Card has four primary responsibilities:

1. Present the organization name in a context-specific layout.
2. Present an optional organization logo, with initials as the fallback identity.
3. Present an optional website and expose it through either an external link or a callback action.
4. Preserve the final layout while data is loading by replacing dynamic content with skeletons and making the action inert.

It does not fetch organization data, validate website URLs, manage navigation state, or own loading requests. Those concerns remain with the parent feature and are expressed through props and the surrounding loading context.

## Architecture Overview

The module is a thin presentation layer assembled from shared frontend-core primitives. The parent supplies organization data and optional interaction behavior; the component selects the visual variant, composes the action, and renders either loaded content or loading content.

```mermaid
flowchart LR
    Parent["Chat Welcome Or Sidebar Parent"] --> Card["Msp Organization Card"]
    Card --> Scope["Loading Scope Context"]
    Card --> Avatar["Square Avatar"]
    Card --> Button["Button"]
    Card --> Link["Runtime Link Adapter"]
    Card --> Skeleton["Text Line Skeleton"]
    Button --> Icon["External Link Icon"]
    Scope --> Card
```

The implementation belongs to the `openframe-oss-lib` repository rather than this application's local source tree. The frontend application receives it through the `@flamingo-stack/openframe-frontend-core` package.

## Component Inventory

### Msp Organization Card

`MspOrganizationCard` is the exported client component. It derives a single effective loading state, chooses the requested variant, builds the optional trailing action, and renders the appropriate layout.

The component is intentionally stateless. It does not use local state or effects. Its output is determined by the supplied props and the current `LoadingScope` context.

### Msp Organization Card Props

`MspOrganizationCardProps` defines the public input contract.

| Prop | Type | Default | Behavior |
|---|---|---|---|
| `name` | `string` | Required | Organization name. It supplies the default card title, avatar alternative text, and initials fallback. |
| `website` | `string \| undefined` | Omitted | Website text shown below the title in the `card` variant. It also improves the action's accessible label when present. |
| `logoUrl` | `string \| undefined` | Omitted | Organization logo URL passed to `SquareAvatar`. If absent, the avatar falls back to initials derived from `name`. |
| `title` | `ReactNode \| undefined` | Omitted | Full title override. The card default is `Your IT is managed by {name}`; the footer default is the organization `name`. |
| `href` | `string \| undefined` | Omitted | Website destination. When present, the action is rendered as an external anchor and takes precedence over `onOpenWebsite`. |
| `onOpenWebsite` | `() => void \| undefined` | Omitted | Callback for the website action when `href` is not supplied. |
| `variant` | `'card' \| 'footer'` | `'card'` | Selects the welcome-screen card or compact footer presentation. |
| `loading` | `boolean` | `false` | Explicitly requests the loading presentation. It is combined with the surrounding loading scope. |
| `className` | `string \| undefined` | Omitted | Additional classes appended to the root element. |

## Rendering Variants

### Card Variant

The default `card` variant is designed for an AI Assistant welcome screen. It renders:

- A large square organization avatar.
- A title using the supplied `title`, or `Your IT is managed by {name}`.
- The website on a secondary text line when `website` is supplied.
- A trailing outline external-link action when `href` or `onOpenWebsite` is supplied.
- Card chrome consisting of a background, rounded corners, padding, and an inset border ring.

The frame uses an inset ring rather than a CSS border. This preserves the intended 80-pixel frame height because the stroke does not increase the element's outer dimensions.

### Footer Variant

The `footer` variant is designed for the compact sidebar footer of the Fae chat v2 layout. It renders:

- A small square organization avatar.
- The static caption `Your IT is managed by`.
- The supplied `title`, or the organization `name` when no title override is supplied.
- A smaller trailing action when a website action is available.
- No website text line and no card border or background treatment.

The footer keeps the caption visible during loading while replacing only the organization name with a skeleton. This allows the compact layout to retain its semantic context without exposing incomplete organization data.

```mermaid
flowchart TD
    Input["Component Props"] --> Variant{"Footer Variant?"}
    Variant -->|"Yes"| Footer["Compact Footer Layout"]
    Variant -->|"No"| Card["Welcome Card Layout"]
    Footer --> Small["Small Square Avatar"]
    Footer --> Caption["Static Caption And Organization Name"]
    Card --> Large["Large Square Avatar"]
    Card --> Title["Title And Optional Website"]
    Small --> Action["Optional Website Action"]
    Caption --> Action
    Large --> Action
    Title --> Action
```

## Data And Control Flow

The component's data flow is one-way. The parent supplies organization identity and action inputs, while the component produces presentational output. No organization data is mutated by the component.

```mermaid
sequenceDiagram
    participant Parent as Parent Feature
    participant Card as Msp Organization Card
    participant Scope as Loading Scope
    participant UI as Rendered UI
    Parent->>Card: Provide organization props
    Card->>Scope: Read loading context
    Scope-->>Card: Return contextual loading state
    Card->>Card: Combine contextual and prop loading
    Card->>Card: Resolve variant and website action
    Card->>UI: Render avatar, text, skeletons, and action
    UI-->>Parent: Invoke callback when callback action is clicked
    UI-->>Parent: Open external destination when href action is activated
```

### Effective Loading State

The component computes loading as:

```text
loading = useLoadingScope() || loadingProp
```

This means a loading scope can force the component into its loading presentation even when the `loading` prop is false. Conversely, a local `loading` value can request loading without a surrounding scope.

The same effective state controls the avatar, text content, and action behavior. This avoids mixed states such as a loaded logo beside loading text.

## Website Action Resolution

The trailing action is optional and is omitted when neither `href` nor `onOpenWebsite` is provided.

Resolution order:

1. If `href` is truthy, render an outline `Button` using `asChild` around the runtime `Link` adapter.
2. If `href` is absent and `onOpenWebsite` exists, render an outline `Button` with the callback as its click handler.
3. Otherwise, render no trailing action.

When both `href` and `onOpenWebsite` are provided, `href` wins and the callback is not used.

External-link behavior is explicit:

- The link opens in a new tab with `target="_blank"`.
- The link uses `rel="noreferrer noopener"`.
- The icon-only control receives an accessible `aria-label`.
- The label is `Open {website}` when website text is available.
- Otherwise, the label is `Open organization website`.

```mermaid
flowchart TD
    Start["Resolve Website Action"] --> HasHref{"Href Provided?"}
    HasHref -->|"Yes"| Anchor["Outline Button As External Anchor"]
    HasHref -->|"No"| HasCallback{"Callback Provided?"}
    HasCallback -->|"Yes"| Callback["Outline Button With Click Callback"]
    HasCallback -->|"No"| None["No Trailing Action"]
    Anchor --> Loading{"Loading?"}
    Callback --> Loading
    None --> Render["Render Variant"]
    Loading -->|"Yes"| Inert["Keep Action Visible And Make It Inert"]
    Loading -->|"No"| Active["Keep Action Active"]
    Inert --> Render
    Active --> Render
```

## Loading Behavior

Loading is deliberately structural rather than a separate loading component. The loaded and loading branches share the same outer frame and preserve the same spatial arrangement.

### Card Loading State

In the `card` variant:

- `SquareAvatar` receives `loading={true}`.
- The title is replaced by an `h3` skeleton with a width of `w-3/5`.
- The website line is replaced by an `h4` skeleton with a width of `w-2/5`.
- The trailing action remains visible if it would exist in the loaded state.
- The action is wrapped in `InertWhileLoading` so it cannot be activated prematurely.

### Footer Loading State

In the `footer` variant:

- `SquareAvatar` receives `loading={true}`.
- The caption `Your IT is managed by` remains real text.
- The organization value is replaced by an `h4` skeleton with a width of `w-3/5`.
- The trailing action follows the same visible-but-inert behavior as the card variant.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    Loaded --> Loading: Context or prop requests loading
    Loading --> Loaded: Both loading sources clear
    Loaded: Real avatar and organization content
    Loading: Skeleton content and inert action
```

## Layout And Styling Contract

The implementation centralizes repeated layout classes in module constants:

- `CARD_FRAME_CLASS` defines the horizontal card frame, spacing, background, rounded corners, padding, and inset border ring.
- `FOOTER_FRAME_CLASS` defines the compact horizontal footer spacing without card chrome.
- `TEXT_STACK_CLASS` keeps text flexible and allows long values to truncate instead of expanding the layout.
- `FOOTER_CAPTION_CLASS` styles and truncates the static footer caption.

Both variants use truncation for organization content. This is important because organization names and website values are external data and may be longer than the available chat width.

The avatar configuration differs by variant:

| Variant | Avatar Size | Shape | Purpose |
|---|---|---|---|
| `card` | `lg` | Square | Prominent organization identity on the welcome screen |
| `footer` | `sm` | Square | Compact identity in the sidebar footer |

The action configuration also differs by variant:

| Variant | Button Size |
|---|---|
| `card` | `icon` |
| `footer` | `icon-sm` |

## Accessibility And Interaction

The component follows several accessibility behaviors supplied by its shared primitives:

- The organization logo uses `name` as its alternative text.
- Missing logos use the organization name as the avatar fallback, allowing `SquareAvatar` to derive initials.
- The icon-only website control always receives an `aria-label` when rendered.
- External destinations open in a separate tab with protective `rel` values.
- Loading actions remain visible for layout stability but are made inert through `InertWhileLoading`.
- Text content is truncated rather than allowed to overflow the card's available width.

The component does not add a keyboard handler of its own. Keyboard behavior is delegated to the shared `Button` and link primitives.

## Usage Model

A parent can render the default card with an external destination:

```tsx
<MspOrganizationCard
  name="TechFlow"
  website="www.techflow.com"
  logoUrl="https://assets.example.test/techflow.svg"
  href="https://www.techflow.com"
/>
```

A parent can render a callback-driven action when navigation is handled by the host application:

```tsx
<MspOrganizationCard
  name="TechFlow"
  onOpenWebsite={() => openOrganizationWebsite()}
/>
```

A compact footer can provide a custom display title:

```tsx
<MspOrganizationCard
  name="TechFlow"
  title="TechFlow MSP"
  variant="footer"
  loading={isOrganizationLoading}
/>
```

The URLs in these examples are illustrative values for the component contract, not routes defined by this repository.

## Dependency Roles

The component imports the following frontend-core primitives:

| Dependency | Role In This Module |
|---|---|
| Runtime `Link` adapter | Provides the navigation-compatible link element used when `href` is supplied. |
| `cn` | Merges the variant frame classes with the optional `className`. |
| `ExternalLinkIcon` | Communicates that the trailing action opens an organization website. |
| `TextLineSkeleton` | Preserves text geometry during organization loading. |
| `Button` | Supplies the outline icon-button surface and callback interaction. |
| `InertWhileLoading` | Keeps a loading action visible while preventing interaction. |
| `useLoadingScope` | Reads loading state from the surrounding loading context. |
| `SquareAvatar` | Displays the logo, loading avatar, alternative text, and initials fallback. |

These dependencies are supplied by the `@flamingo-stack/openframe-frontend-core` artifact. The application should consume the public component and prop type rather than duplicating this layout locally.

## Integration Guidance

When integrating the component:

1. Always provide a stable `name`; it is used for visible identity, avatar alternative text, and fallback initials.
2. Provide `website` when the displayed website and accessible action label should be explicit.
3. Use `href` for a direct external destination. Use `onOpenWebsite` when the host must resolve navigation itself.
4. Do not rely on `onOpenWebsite` when `href` is present, because the link takes precedence.
5. Use `variant="footer"` only where the compact sidebar presentation is appropriate.
6. Use the loading prop or a surrounding loading scope while organization data is unresolved.
7. Avoid replacing the shared skeleton or avatar behavior with a separate placeholder, because the component is designed to preserve loaded geometry during loading.

## Boundary Conditions

The implementation has intentionally narrow responsibilities:

- An empty or unusual `name` is passed through to the avatar and text primitives; the component does not validate it.
- `website` is display text and is not converted into a destination automatically.
- `href` is passed to the runtime link adapter; URL validation is outside this module.
- A supplied `title` can be any `ReactNode`, so callers control its content and semantics.
- The component does not render a website line in the footer variant, even when `website` is supplied.
- The card and footer root elements are non-interactive containers; only the optional trailing action is interactive.

## Maintenance Notes

Changes to this module should preserve the following invariants:

- `href` remains higher priority than `onOpenWebsite`.
- Loading keeps the action in the layout but prevents activation.
- The footer caption remains visible while the organization value is loading.
- Card and footer variants retain their distinct avatar sizes, spacing, and chrome.
- External links retain new-tab behavior and `noreferrer noopener` protection.
- Long names and websites continue to truncate within the text stack.

The authoritative implementation and source history are maintained in [the OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/msp-organization-card.tsx).
