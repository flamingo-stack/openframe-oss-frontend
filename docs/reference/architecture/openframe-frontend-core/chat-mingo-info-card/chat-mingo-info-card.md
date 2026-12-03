# Chat Mingo Info Card

The Chat Mingo Info Card module provides a compact, reusable record card for Mingo chat surfaces. It presents optional media, a title, an optional description, status information, navigation or click behavior, and contextual actions while preserving valid inline markup for cards rendered inside chat paragraphs.

The module is implemented in the published `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through the pinned package artifact. Its source is [`mingo-info-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-info-card.tsx).

## Module Scope

The module exports the card, its action provider, and the public data contracts used to configure presentation and interaction:

- `MingoInfoCard` renders the loaded or loading card.
- `MingoInfoCardActionProvider` supplies one host-specific trailing action through React context.
- `MingoInfoCardAction` describes that host-specific action.
- `MingoInfoCardProps` describes card content, interaction, loading, and styling options.
- `MingoInfoCardAnchorProps` describes navigation properties for the content region.
- `MingoInfoCardStatus` describes the optional status pill.

The module deliberately keeps its rendered tree phrasing-only: its layout uses `span`, `a`, `img`, and `button` elements rather than block containers. This allows an entity card to replace an inline record link without producing invalid markup when the parent message is a paragraph.

## Architecture Overview

`MingoInfoCard` is a presentational boundary. It owns card composition and interaction selection, while shared library primitives provide loading states, buttons, links, action menus, tag styling, image behavior, and text formatting.

```mermaid
flowchart LR
    Host["Chat or Entity Card Host"] --> Provider["MingoInfoCardActionProvider"]
    Host --> Card["MingoInfoCard"]
    Provider --> Card
    Card --> Media["Card Media"]
    Card --> Content["Title and Description"]
    Card --> Status["Status Pill"]
    Card --> Action["Host Action or Overflow Menu"]
    Card --> Loading["Mingo Info Card Skeleton"]
    Media --> Image["Image or Initials Fallback"]
    Action --> SharedActions["Shared Action Menu and Button Primitives"]
```

### Component Relationships

The implementation has four logical layers:

1. **Card shell** — the root `span` establishes the border, background, rounded corners, horizontal layout, and vertical dividers.
2. **Content region** — a link, button, or non-interactive `span` contains media, text, and status. The content region is independent from the trailing action cell.
3. **Trailing action region** — either the provider-supplied action or the configured overflow menu is rendered as a sibling of the content region.
4. **Loading representation** — loading is resolved from both the local `loading` prop and the ambient loading scope, then replaced with a geometry-matched skeleton.

## Rendering Model

The card selects its content-region element using the following precedence:

1. When `loading` is true, or when the surrounding loading scope is active, render the skeleton and no interactive content.
2. When `anchorProps` is supplied, render the content region as a link.
3. Otherwise, when `onClick` is supplied, render the content region as a row-style button.
4. Otherwise, render the content region as a non-interactive `span`.

The trailing control is selected separately:

- A provider action takes precedence over `menuGroups`.
- A configured overflow menu is rendered only when no provider action exists and `menuGroups` contains at least one group.
- When neither is configured, the card has no trailing control.

```mermaid
flowchart TD
    Start["Render Mingo Info Card"] --> LoadingCheck{"Loading active?"}
    LoadingCheck -->|"Yes"| Skeleton["Render Skeleton"]
    LoadingCheck -->|"No"| AnchorCheck{"Anchor properties supplied?"}
    AnchorCheck -->|"Yes"| Anchor["Render Link Content Region"]
    AnchorCheck -->|"No"| ClickCheck{"Click handler supplied?"}
    ClickCheck -->|"Yes"| Button["Render Button Content Region"]
    ClickCheck -->|"No"| Static["Render Static Content Region"]
    Anchor --> Trailing["Resolve Trailing Control"]
    Button --> Trailing
    Static --> Trailing
    Trailing --> ProviderCheck{"Provider action exists?"}
    ProviderCheck -->|"Yes"| HostAction["Render Host Action"]
    ProviderCheck -->|"No"| MenuCheck{"Menu groups are non-empty?"}
    MenuCheck -->|"Yes"| Overflow["Render Overflow Menu"]
    MenuCheck -->|"No"| Complete["Render Without Trailing Control"]
    HostAction --> Complete
    Overflow --> Complete
```

## Public Components And Contracts

### MingoInfoCard

`MingoInfoCard` is the main exported component. It renders a full-width card with a flexible content region and optional trailing action cell.

#### Content Properties

| Property | Type | Behavior |
| --- | --- | --- |
| `title` | `ReactNode` | Required primary label. It uses the shared `text-h4` treatment and truncates when space is constrained. |
| `description` | `ReactNode` | Optional secondary line using the shared `text-h6` treatment. It is omitted when absent and truncated when present. |
| `imageSrc` | `string` | Optional leading image. It takes precedence over `icon`. |
| `imageAlt` | `string` | Image alternative text and initials-fallback source. An empty image alternative is used when no value is supplied. |
| `icon` | `ReactNode` | Optional glyph inside a 40-pixel leading box. It is ignored when `imageSrc` is present. |
| `status` | `MingoInfoCardStatus` | Optional status pill rendered after the text column. |
| `className` | `string` | Additional classes appended to the root card, or to the skeleton while loading. |

#### Interaction Properties

| Property | Type | Behavior |
| --- | --- | --- |
| `anchorProps` | `MingoInfoCardAnchorProps` | Makes the content region a link. This takes precedence over `onClick`. |
| `onClick` | `() => void` | Makes the content region a row-style button when `anchorProps` is absent. |
| `menuGroups` | `ReadonlyArray<ActionsMenuGroup>` | Configures the overflow menu. An empty or omitted array hides it. |
| `menuAriaLabel` | `string` | Accessible name for the overflow trigger. Defaults to `More actions`. |
| `loading` | `boolean` | Forces the loading representation. It is combined with the ambient loading scope. |

The content region and trailing control are siblings. This is important for navigation cards: the overflow or host action cannot be nested inside the anchor, so the resulting markup remains valid and each control retains an independent target.

### MingoInfoCardActionProvider

`MingoInfoCardActionProvider` supplies one replacement trailing action through context:

```typescript
interface MingoInfoCardAction {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}
```

The provider accepts an `action` and `children`. It is useful when a host renders a card outside a conversation and needs a record-specific operation, such as detaching an attached record. When the provider is active, `MingoInfoCard` suppresses the configured overflow menu.

The provider is intentionally limited to one action. Hosts that need multiple operations should use `menuGroups` instead of attempting to compose multiple provider actions.

### MingoInfoCardStatus

`MingoInfoCardStatus` contains:

- `label: ReactNode` — the status text or content.
- `variant?: TagProps['variant']` — the shared tag palette variant. The default is `success`.

The label is rendered uppercase with compact tracking, and the pill uses the shared tag variant implementation so status colors remain consistent with the rest of the design system.

### MingoInfoCardAnchorProps

`MingoInfoCardAnchorProps` contains:

- `href: string` — required destination.
- `target?: '_blank'` — optional new-tab target.
- `rel?: string` — optional relationship policy.
- `onClick?: (event: MouseEvent<HTMLAnchorElement>) => void` — optional anchor click handler.

The bundle is passed to the shared link shim. The component adds its own no-underline and interactive styling while preserving the supplied navigation attributes.

## Media And Fallback Behavior

The leading media area has three states:

1. **Image state** — an image is rendered at the shared medium avatar size. The image itself owns the border and radius, and uses `object-cover`.
2. **Image failure state** — initials derived from `imageAlt` remain behind the image. If the image fails, its display is hidden and the fallback becomes visible. If no initials can be derived, the fallback displays `?`.
3. **Icon state** — when there is no image but an `icon` exists, the icon is placed in a bordered 40-pixel box with a 24-pixel inner region.
4. **No-media state** — when neither `imageSrc` nor `icon` is provided, the text column moves into the leading position.

```mermaid
flowchart TD
    MediaStart["Resolve Leading Media"] --> ImageSource{"Image source supplied?"}
    ImageSource -->|"Yes"| ImageLayer["Show Image Over Initials Fallback"]
    ImageLayer --> ImageError{"Image load fails?"}
    ImageError -->|"Yes"| Initials["Hide Image and Reveal Initials"]
    ImageError -->|"No"| ImageReady["Show Image"]
    ImageSource -->|"No"| IconSource{"Icon supplied?"}
    IconSource -->|"Yes"| IconBox["Show Boxed Icon"]
    IconSource -->|"No"| NoMedia["Render Text Without Media"]
```

## Loading Behavior

The component calls the shared loading-scope hook and combines its result with the local `loading` prop. Either source enables loading. In that state, the loaded card is not rendered; instead, `MingoInfoCardSkeleton` renders a span-only placeholder with matching geometry:

- a 40-pixel media placeholder,
- a title line occupying roughly half of the text column,
- a description line occupying roughly three quarters of the text column, and
- a fixed trailing pill placeholder.

This prevents layout shifts when a record transitions from loading to loaded. The skeleton accepts the caller's `className`, so placement-specific sizing or spacing can remain unchanged during the transition.

## Interaction And Accessibility

The module delegates interactive semantics to shared primitives:

- navigation uses the shared link shim;
- click behavior uses a row-style button;
- provider actions use a cell-style button with the provider's `label` as `aria-label`;
- overflow actions use an explicitly labeled cell-style button, defaulting to `More actions`;
- focus-visible styling is applied to the interactive content region;
- the image uses `imageAlt`, while a missing alternative value produces an empty image alternative rather than exposing an implementation detail.

The overflow menu prevents automatic focus restoration on close by calling `preventDefault` in its close handler. This keeps focus behavior under the card's surrounding interaction model instead of forcing focus back to a trigger that may no longer be the appropriate target.

## Layout And Styling Invariants

The following invariants are part of the component's contract:

- The root card is full width, bordered, rounded, and horizontally arranged.
- The content region is flexible and has `min-w-0`, allowing title and description truncation.
- The trailing action cell uses a 56-pixel width on small screens and a 68-pixel width from the medium breakpoint.
- The content region owns the divider before the trailing action through the root's divide utility.
- The card uses design-system color tokens for borders, surfaces, text, hover, active, and focus states.
- Every rendered element is suitable for inline chat placement. No `div` is introduced by the card or its skeleton.

## Data And Event Flow

The card does not fetch records or manage server state. Its host supplies already-resolved display data and callbacks. The only internal state-like behavior is delegated to browser image loading and the surrounding loading scope.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Card as Mingo Info Card
    participant Scope as Loading Scope
    participant User as User
    Host->>Card: Provide title, media, status, and actions
    Card->>Scope: Read ambient loading state
    Scope-->>Card: Loading active or inactive
    alt Loading active
        Card-->>Host: Render geometry-matched skeleton
    else Loaded
        Card-->>Host: Render inline-safe card
        User->>Card: Activate content or trailing control
        Card->>Host: Invoke navigation or callback
    end
```

## Integration Guidance

Use the module when a chat surface needs to represent a record or entity as a compact, actionable summary. Prefer the following patterns:

- Use `anchorProps` for navigation to a record detail surface.
- Use `onClick` when the host opens a drawer, selects a record, or changes local chat context.
- Use `menuGroups` for a standard set of multiple record operations.
- Wrap the card in `MingoInfoCardActionProvider` when exactly one host-specific trailing operation should replace the overflow menu.
- Provide `imageAlt` whenever `imageSrc` is used so the failed-image fallback remains meaningful.
- Provide a status variant explicitly when the status is not success-like.
- Pass `loading` when the host knows that this particular record is unresolved; rely on the loading scope when an enclosing region controls loading for multiple records.

Example configuration:

```tsx
<MingoInfoCard
  title={customer.name}
  description={customer.email}
  imageSrc={customer.avatarUrl}
  imageAlt={customer.name}
  status={{ label: 'Online', variant: 'success' }}
  anchorProps={{ href: customer.href }}
  menuGroups={customerActions}
/>
```

For a single host-specific operation:

```tsx
<MingoInfoCardActionProvider action={detachAction}>
  <MingoInfoCard
    title={record.title}
    description={record.subtitle}
    icon={record.icon}
  />
</MingoInfoCardActionProvider>
```

## Dependency Boundaries

The implementation assembles behavior from the shared frontend core library rather than reimplementing common primitives:

| Dependency area | Role in Chat Mingo Info Card |
| --- | --- |
| Image and link shims | Render image and navigation elements in the host application's runtime. |
| Component size tokens | Supply the shared medium avatar dimensions. |
| Formatting utilities | Derive initials for image fallback content. |
| Unified loading components | Render skeleton geometry and text-line placeholders. |
| Loading scope | Allow parent regions to control card loading consistently. |
| Button and action-menu primitives | Provide row, cell, and overflow interactions. |
| Tag variants | Provide the status pill's design-system colors and shape. |

In this repository, the library dependency is consumed as `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded for the frontend's dependency graph. The card's implementation and its shared dependencies therefore evolve with the published library artifact rather than as local application code.

## Testing And Maintenance Considerations

When changing this module, preserve coverage for the following behavior classes:

- image, icon, and no-media rendering;
- image-load failure and initials fallback;
- status rendering with default and explicit variants;
- anchor precedence over `onClick`;
- independent trailing action behavior;
- provider action precedence over the overflow menu;
- hidden trailing controls when no action configuration exists;
- local and ambient loading behavior;
- truncation and responsive trailing-cell geometry;
- inline-safe markup when rendered within a chat paragraph;
- accessible names for both provider actions and overflow triggers.

Changes to shared button, tag, loading, image, or link primitives can affect this module even when `mingo-info-card.tsx` is unchanged. Review those contracts together when modifying interaction semantics or visual tokens.
