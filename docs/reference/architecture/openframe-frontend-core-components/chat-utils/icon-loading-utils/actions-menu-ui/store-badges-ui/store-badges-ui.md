# Store Badges Ui

The Store Badges Ui module provides the canonical mobile-app store presentation for OpenFrame interfaces. It renders official Apple App Store and Google Play badge artwork as accessible SVG components and exposes a link-row component that conditionally connects those badges to the available store listings.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact used by this repository's web applications. Its implementation is in [`store-badges.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/store-badges.tsx).

## Purpose And Responsibilities

Store Badges Ui has three responsibilities:

- Render the official Apple App Store badge without altering its artwork or proportions.
- Render the official Google Play badge without altering its artwork or proportions.
- Compose either or both badges into a responsive link row while handling missing listings, target behavior, and referrer protection.

The module is presentation-only. It does not fetch store metadata, determine whether an application exists in a store, or manage navigation state. The caller supplies the final listing URLs.

## Module Architecture

```mermaid
flowchart TD
    Consumer["OpenFrame Consumer"] --> Links["StoreBadgeLinks"]
    Links --> Availability["Listing Availability"]
    Availability --> AppLink["App Store Link"]
    Availability --> GoogleLink["Google Play Link"]
    AppLink --> AppBadge["AppStoreBadge"]
    GoogleLink --> GoogleBadge["GooglePlayBadge"]
    AppBadge --> AppArtwork["Official Apple SVG Artwork"]
    GoogleBadge --> GoogleArtwork["Official Google SVG Artwork"]
    Links --> Layout["Responsive Flex Row"]
```

`StoreBadgeLinks` is the composition boundary. It decides whether the row exists and which badge links are included. `AppStoreBadge` and `GooglePlayBadge` are independent artwork components and can be rendered directly when a non-linking presentation is required, although the source comments distinguish them from store-link UI and recommend using the official artwork for links.

## Exported Components And Types

### AppStoreBadge

`AppStoreBadge` renders Apple's “Download on the App Store” badge as an inline SVG.

- **Props:** `StoreBadgeProps`.
- **Accessibility:** Uses `role="img"` and the accessible label “Download on the App Store”.
- **Intrinsic view box:** `143.597 × 48.0002`.
- **Sizing:** The optional `className` is applied to the SVG. The implementation expects this to control size and layout, not color, stretching, or artwork reconstruction.
- **Artwork policy:** The badge is embedded as SVG paths and is not implemented as a generic styled button.

### GooglePlayBadge

`GooglePlayBadge` renders Google's “Get it on Google Play” badge as an inline SVG.

- **Props:** `StoreBadgeProps`.
- **Accessibility:** Uses `role="img"` and the accessible label “Get it on Google Play”.
- **Intrinsic view box:** `162 × 48`.
- **Sizing:** The optional `className` controls size and layout while preserving the artwork ratio.
- **Instance-safe definitions:** The SVG contains gradients and a clip path. It calls React's `useId()` and prefixes every internal SVG identifier with the generated ID so multiple badges do not collide on one page.

### StoreBadgeLinks

`StoreBadgeLinks` is the canonical “get our mobile app” row.

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `appStoreUrl` | `string \| null` | — | Renders the Apple badge when truthy. |
| `googlePlayUrl` | `string \| null` | — | Renders the Google badge when truthy. |
| `openInNewTab` | `boolean` | `true` | Adds `_blank` targets when enabled. |
| `className` | `string` | — | Extends the row's layout classes. |

When both listing URLs are absent or falsy, `StoreBadgeLinks` returns `null`. This prevents an empty wrapper from affecting layout or accessibility. When one URL is present, only that store's badge is rendered. When both are present, both badges are rendered at the same height and can wrap on narrow layouts.

### StoreBadgeProps

`StoreBadgeProps` is shared by the two artwork components:

```typescript
interface StoreBadgeProps {
  className?: string;
}
```

The source documentation describes `className` as a size and layout hook. Consumers should preserve the official proportions and avoid using it to recolor, restretch, or recreate either badge.

### StoreBadgeLinksProps

`StoreBadgeLinksProps` contains optional listing URLs, link-target behavior, and a row-level class name:

```typescript
interface StoreBadgeLinksProps {
  appStoreUrl?: string | null;
  googlePlayUrl?: string | null;
  openInNewTab?: boolean;
  className?: string;
}
```

The nullable URL types make it possible for upstream configuration to pass an explicit unavailable value without requiring a separate conditional wrapper.

## Rendering And Data Flow

The component receives already-resolved URLs and converts them into links around the corresponding official artwork. No network request or asynchronous state transition occurs inside the module.

```mermaid
flowchart LR
    Config["Caller Configuration"] --> Props["StoreBadgeLinks Props"]
    Props --> Check["At Least One URL?"]
    Check -->|"No"| Empty["Render Nothing"]
    Check -->|"Yes"| Row["Create Flex Row"]
    Row --> AppCheck["App Store URL Present?"]
    Row --> GoogleCheck["Google Play URL Present?"]
    AppCheck -->|"Yes"| AppAnchor["Link To App Store"]
    AppCheck -->|"No"| SkipApp["Skip Apple Badge"]
    GoogleCheck -->|"Yes"| GoogleAnchor["Link To Google Play"]
    GoogleCheck -->|"No"| SkipGoogle["Skip Google Badge"]
    AppAnchor --> AppSVG["Render AppStoreBadge"]
    GoogleAnchor --> GoogleSVG["Render GooglePlayBadge"]
```

The availability check is intentionally simple: `StoreBadgeLinks` tests each URL for truthiness. A caller that needs URL validation, tenant-specific policy, analytics, or feature gating must perform that work before rendering the component.

## Link Behavior And Security

Each available listing is wrapped by the library's `Link` abstraction from the frontend embed shims. The link receives the supplied URL directly.

- With `openInNewTab={true}`, the link gets `target="_blank"`.
- With `openInNewTab={false}`, no target is supplied, so the link uses normal same-window navigation.
- Both branches always receive `rel="noopener noreferrer"`.
- `noopener` protects the opener relationship when a new tab is used.
- `noreferrer` prevents the tenant hostname from being sent as a referrer to Apple or Google, including the same-window branch.

```mermaid
sequenceDiagram
    participant Caller as "Consumer"
    participant BadgeLinks as "StoreBadgeLinks"
    participant Router as "Link Abstraction"
    participant StorePlatform as "App Store Or Google Play"
    Caller->>BadgeLinks: Provide listing URL and target preference
    BadgeLinks->>BadgeLinks: Check URL availability
    BadgeLinks->>Router: Create link with rel protection
    Router-->>Caller: Render official badge artwork
    Caller->>Router: Activate badge
    Router->>StorePlatform: Navigate to listing
```

## Layout And Sizing

The row uses a flex layout with wrapping and centered alignment. Its base classes are equivalent to:

```text
flex flex-wrap items-center gap-[var(--spacing-system-lf)]
```

Each rendered badge receives `h-12 w-auto`, which gives both badges a 48-pixel rendered height while allowing their widths to follow their distinct official proportions:

- Apple: approximately 143.597 pixels wide at 48 pixels high.
- Google: 162 pixels wide at 48 pixels high.

The artwork itself includes the store-required clear space. The row therefore does not add badge-specific padding; it only supplies the inter-badge gap. On smaller widths, `flex-wrap` allows the badges to move onto additional lines rather than being compressed or distorted.

## SVG And Accessibility Details

Both badge components use inline SVG with `role="img"` and a store-specific `aria-label`. This makes the visual artwork identifiable to assistive technology even though the SVG contains path data rather than ordinary text nodes.

Google Play's SVG includes four gradients and a clip path in `defs`. React's `useId()` generates a per-instance identifier that is incorporated into each `url(#...)` reference. This is important when several `GooglePlayBadge` instances appear in the same document: each instance resolves its fills and clip path to its own definitions instead of competing with duplicate IDs.

The Apple SVG does not require generated definitions and therefore does not call `useId()`.

## Typical Usage

A consumer generally provides listing URLs from its application configuration:

```tsx
<StoreBadgeLinks
  appStoreUrl={appStoreUrl}
  googlePlayUrl={googlePlayUrl}
  openInNewTab
  className="justify-center"
/>
```

The component handles the common availability cases:

```text
Both URLs present   -> Two equal-height linked badges
Only Apple present  -> One linked Apple badge
Only Google present -> One linked Google badge
Neither present     -> No rendered row
```

The example assumes the consumer has already resolved `appStoreUrl` and `googlePlayUrl`. The module does not define where those values come from.

## Process Flows

### Initial Render

1. The consumer renders `StoreBadgeLinks` with optional URLs.
2. The component returns `null` if neither URL is truthy.
3. Otherwise, it creates the flex-wrap row and applies the optional row `className`.
4. Each truthy URL produces one link and one corresponding SVG badge.
5. Google Play badge instances create unique SVG definition IDs during rendering.

### Badge Activation

1. A user activates the visible badge link.
2. The link abstraction navigates to the supplied store URL.
3. The default behavior opens a new tab because `openInNewTab` defaults to `true`.
4. `noopener noreferrer` remains attached to the link regardless of target mode.

### Configuration Change

When a parent changes a URL from a truthy value to `null`, `undefined`, or another falsy value, the associated badge is removed on the next render. If both values become unavailable, the entire row disappears. There is no stale placeholder or loading state in this module.

## Design Constraints

The module intentionally encodes store-branding constraints rather than exposing arbitrary badge styling:

- Use the official artwork supplied by the module.
- Preserve each badge's aspect ratio.
- Render badges at equal heights when displayed together.
- Do not recolor, restretch, or rebuild the artwork through CSS or alternate markup.
- Use the badge artwork for store links, rather than substituting a small monochrome store icon.
- Keep the supplied link security attributes intact.

These constraints are especially relevant when placing the row in footers, onboarding surfaces, mobile-app promotion panels, or other responsive layouts.

## Dependencies And Boundaries

Store Badges Ui depends on three frontend primitives visible in the source:

- React's `useId`, used only by `GooglePlayBadge` for collision-safe SVG IDs.
- The frontend embed-shim `Link`, used to create navigation links without coupling the component directly to one routing implementation.
- The shared `cn` utility, used to merge the base row classes with the optional `className`.

The module does not depend on API hooks, data stores, NATS messaging, or mobile-app discovery services. Its runtime boundary is the DOM and the routing behavior supplied by the embed-shim link component.

## Maintenance Notes

When modifying Store Badges Ui, verify the following:

- The SVG `viewBox` remains aligned with the official artwork dimensions.
- Google Play gradient and clip-path references remain prefixed with the instance ID.
- Both badges retain their accessible image role and store-specific label.
- `rel="noopener noreferrer"` remains present on both link branches.
- The no-listing case continues to render no wrapper.
- The equal-height treatment remains intact when both badges are displayed.
- The source artwork and its brand-guideline references remain current.

For the complete implementation and official source comments, consult [`store-badges.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/store-badges.tsx).
