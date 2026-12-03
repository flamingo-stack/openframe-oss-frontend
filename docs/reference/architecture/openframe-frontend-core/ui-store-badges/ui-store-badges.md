# Ui Store Badges

The Ui Store Badges module provides the canonical mobile-application download surface for OpenFrame frontends. It contains official Apple App Store and Google Play artwork, plus a link-row component that conditionally renders the listings supplied by an application.

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. The source file is [store-badges.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/store-badges.tsx).

## Purpose And Scope

Ui Store Badges separates three concerns:

- `AppStoreBadge` renders Apple's official badge artwork as an accessible inline SVG.
- `GooglePlayBadge` renders Google's official badge artwork as an accessible inline SVG.
- `StoreBadgeLinks` turns the artwork into links, omits stores without a listing, and lays out the available badges as a responsive row.

The module is presentation-only. It does not fetch store metadata, validate listing URLs, detect the visitor's platform, or decide which listing should be shown. The consuming application supplies the URLs through `StoreBadgeLinksProps`.

## Module Architecture

The module has a small, one-directional composition model. `StoreBadgeProps` controls artwork sizing and layout through `className`; `StoreBadgeLinksProps` controls listing presence, navigation behavior, and row styling.

```mermaid
flowchart TD
    Consumer["Application Consumer"] --> Links["StoreBadgeLinks"]
    Links --> AppleLink["App Store Link"]
    Links --> GoogleLink["Google Play Link"]
    AppleLink --> AppleBadge["AppStoreBadge SVG"]
    GoogleLink --> GoogleBadge["GooglePlayBadge SVG"]
    Links --> Layout["Responsive Flex Row"]
    Links --> Navigation["Link Shim"]
```

### Component Inventory

| Component | Role | Inputs | Output |
|---|---|---|---|
| `StoreBadgeProps` | Shared badge props contract | Optional `className` | Size and layout styling hook |
| `AppStoreBadge` | Official Apple badge artwork | `StoreBadgeProps` | Accessible inline SVG with a 143.597 by 48 view box |
| `GooglePlayBadge` | Official Google badge artwork | `StoreBadgeProps` | Accessible inline SVG with a 162 by 48 view box |
| `StoreBadgeLinksProps` | Link-row configuration contract | Optional store URLs, `openInNewTab`, and `className` | Configuration for conditional rendering |
| `StoreBadgeLinks` | Canonical download row | `StoreBadgeLinksProps` | A row of linked badges or `null` |

## Badge Artwork

### App Store Badge

`AppStoreBadge` embeds Apple's published “Download on the App Store” artwork directly in the component. Its SVG has a fixed internal view box and an accessible image role with the label “Download on the App Store.”

The component deliberately does not expose color, text, or shape controls. The supplied `className` is intended for sizing and placement only. The source comments specifically distinguish this artwork from a small monochrome App Store icon: a link to the store must use the official badge rather than a generic icon.

The default link-row usage applies `h-12 w-auto`, which preserves the artwork's proportions and produces the design height of 48 pixels.

### Google Play Badge

`GooglePlayBadge` embeds Google's published “Get it on Google Play” artwork. Its SVG has a 162 by 48 view box and the accessible image label “Get it on Google Play.” Like the Apple badge, it accepts styling only through `className` and is not intended to be recolored, restretched, or rebuilt.

The Google artwork includes gradients, a clip path, and several gradient fills. These definitions use IDs derived from React's `useId` hook so multiple Google badges can safely appear on the same page.

### Artwork Invariants

The badges share an intended rendered height even though their natural widths differ. This preserves each platform's official proportions and allows the internal clear space in each artwork to provide the required visual separation.

```mermaid
flowchart LR
    Height["Shared Rendered Height: 48px"] --> AppleSize["Apple Width Follows View Box"]
    Height --> GoogleSize["Google Width Follows View Box"]
    AppleSize --> Alignment["Equal-Height Visual Alignment"]
    GoogleSize --> Alignment
    Alignment --> Official["Preserve Official Artwork"]
```

## Link Composition

`StoreBadgeLinks` is the module's integration component. It performs the following steps:

1. It checks whether either `appStoreUrl` or `googlePlayUrl` is truthy.
2. If neither URL is supplied, it returns `null`, so no empty wrapper occupies layout space.
3. If at least one URL exists, it renders a flex container with wrapping, centered items, and the system spacing token `--spacing-system-lf`.
4. It renders an Apple link only when `appStoreUrl` is truthy.
5. It renders a Google link only when `googlePlayUrl` is truthy.
6. It applies the same navigation and security attributes to both links.

```mermaid
flowchart TD
    Start["Receive StoreBadgeLinksProps"] --> HasListing{{"At Least One URL?"}}
    HasListing -->|"No"| Empty["Return null"]
    HasListing -->|"Yes"| Row["Create Wrapping Flex Row"]
    Row --> AppleCheck{{"App Store URL?"}}
    AppleCheck -->|"Yes"| Apple["Link AppStoreBadge"]
    AppleCheck -->|"No"| GoogleCheck{{"Google Play URL?"}}
    Apple --> GoogleCheck
    GoogleCheck -->|"Yes"| Google["Link GooglePlayBadge"]
    GoogleCheck -->|"No"| Done["Return Available Badges"]
    Google --> Done
```

### Conditional Rendering Matrix

| App Store URL | Google Play URL | Result |
|---|---|---|
| Missing or empty | Missing or empty | `null`; no row is rendered |
| Present | Missing or empty | One linked App Store badge |
| Missing or empty | Present | One linked Google Play badge |
| Present | Present | Two linked badges in one wrapping row |

The implementation treats empty strings as absent because it uses truthiness checks. Non-empty strings are passed directly to the link shim; URL validation remains the responsibility of the consuming application.

## Navigation And Security Behavior

`StoreBadgeLinks` uses the shared `next-link` embed shim rather than a raw anchor implementation. Each supplied listing URL is passed as the link destination.

The `openInNewTab` prop defaults to `true`:

- When `true`, each link receives `target="_blank"`.
- When `false`, `target` is omitted and navigation stays in the current browsing context.
- Both modes receive `rel="noopener noreferrer"`.

Keeping `noreferrer` in the same-window branch is intentional. It prevents the tenant hostname from being sent as a referrer to Apple or Google. `noopener` remains harmless when there is no new-tab target and protects the new-window case from opener access.

```mermaid
sequenceDiagram
    participant Consumer as "Application"
    participant BadgeLinks as "Store Badge Links"
    participant Shim as "Link Shim"
    participant Store as "App Store or Google Play"
    Consumer->>BadgeLinks: Provide listing URL and openInNewTab
    BadgeLinks->>BadgeLinks: Omit unavailable listings
    BadgeLinks->>Shim: Render URL with target and rel
    Shim->>Store: Navigate to listing
    Store-->>Shim: Display official store page
```

## Accessibility And Semantics

Both artwork components expose meaningful SVG semantics:

- `role="img"` identifies the SVG as an image rather than a generic drawing.
- `aria-label` states the action represented by the badge.
- The surrounding link makes the badge actionable when rendered through `StoreBadgeLinks`.

The module does not add visible text outside the official artwork. Consumers should therefore avoid hiding the SVG from assistive technologies or replacing the accessible labels without a specific product requirement.

## Stable SVG Identifier Handling

The Google badge contains SVG references such as clip paths and gradients. Those references are assembled with a per-instance prefix from React's `useId`:

- A generated identifier is stored in `uid`.
- The clip path becomes an identifier based on `uid`.
- Each gradient receives a separate identifier based on `uid`.
- The SVG references use the same generated identifiers through `url(#...)` and fill attributes.

This prevents collisions when two or more Google badges are mounted in the same document. Without per-instance IDs, one badge could resolve a reference to definitions belonging to another badge.

The Apple badge has no generated SVG definitions and therefore does not require the same identifier strategy.

## Integration Example

A consumer can provide either listing or both listings. The module handles the conditional row behavior without requiring the consumer to branch its own markup.

```tsx
import { StoreBadgeLinks } from '@flamingo-stack/openframe-frontend-core';

export function MobileAppDownloadLinks() {
  return (
    <StoreBadgeLinks
      appStoreUrl="https://apps.apple.com/"
      googlePlayUrl="https://play.google.com/"
      openInNewTab
      className="justify-center"
    />
  );
}
```

The URLs in this example illustrate the prop shape only. Production consumers should provide the verified listing URLs for the application being promoted.

For a single badge used outside the canonical row, consumers can render the artwork component directly and provide their own verified link behavior. The direct badge components do not create links by themselves.

## Dependency Relationships

The module has three direct implementation dependencies:

| Dependency | Use |
|---|---|
| React `useId` | Generates unique SVG definition IDs for each Google badge instance |
| `../../embed-shims/next-link` | Provides the shared link abstraction used by store listings |
| `../../utils/cn` | Combines the row's base layout classes with the consumer's `className` |

No network client, store API, application state, or platform-detection hook is used. Listing availability is entirely represented by the props supplied at render time.

```mermaid
flowchart LR
    Module["Ui Store Badges"] --> React["React useId"]
    Module --> Link["Next Link Embed Shim"]
    Module --> ClassNames["cn Utility"]
    Module --> SVG["Inline Official Artwork"]
    Module --> ConsumerData["Consumer-Provided Listing URLs"]
```

## Runtime And Layout Characteristics

- **Rendering:** Synchronous React rendering; no asynchronous work is performed.
- **State:** Stateless except for React's generated identifier value inside each Google badge instance.
- **Responsive behavior:** The link row uses flex wrapping, so badges can move to another line when the available width is insufficient.
- **Sizing:** Both linked badges receive `h-12 w-auto` from `StoreBadgeLinks`; width follows each SVG view box.
- **Spacing:** The row uses `gap-[var(--spacing-system-lf)]` and combines it with any consumer class names through `cn`.
- **Empty state:** No URL produces `null`, avoiding an empty container and unnecessary accessibility surface.
- **External navigation:** Listing destinations are external URLs supplied by the caller and are not transformed by the module.

## Maintenance Guidance

When changing this module, preserve the following contracts:

1. Keep official artwork proportions intact. Do not stretch, recolor, or reconstruct the badge paths.
2. Keep `className` focused on sizing and layout rather than artwork customization.
3. Preserve the 48-pixel design height for both badges when changing the row layout.
4. Keep Google SVG definition IDs instance-safe by retaining `useId` or an equivalent collision-resistant strategy.
5. Preserve `rel="noopener noreferrer"` on every store link in both target modes.
6. Retain the `null` result when neither listing exists.
7. Preserve the accessible image role and platform-specific labels.
8. Keep URL acquisition and validation outside this presentation module unless the public contract is intentionally expanded.

## Source And Ownership

The implementation documented here is assembled from the `openframe-oss-lib` repository and consumed through the `@flamingo-stack/openframe-frontend-core` package. Refer to the verified [store-badges.tsx source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/store-badges.tsx) when reviewing official artwork paths, SVG definitions, or exact implementation details.
