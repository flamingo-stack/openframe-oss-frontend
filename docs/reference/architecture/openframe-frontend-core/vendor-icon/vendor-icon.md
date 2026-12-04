# Vendor Icon

The Vendor Icon module provides a consistent visual representation of a vendor across comparison tables, dropdowns, cards, and other shared interfaces. It is implemented by `VendorIcon` in the shared `@flamingo-stack/openframe-frontend-core` package and rendered by this repository's web application.

The component resolves a vendor logo from the vendor model, optionally routes the image through the configured image proxy, and delegates presentation to the shared `SquareAvatar` component. When a logo is unavailable, the vendor title supplies the avatar fallback.

## Module At a Glance

| Concern | Implementation |
| --- | --- |
| Public component | `VendorIcon` |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Consumed version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Primary input | A vendor record with title and optional logo data |
| Image handling | Vendor logo resolution followed by configured image proxy resolution |
| Visual primitive | Shared `SquareAvatar` |
| Fallback | Vendor title rendered as avatar initials by the shared avatar primitive |
| Loading behavior | Avatar loading state plus filtered `data-*` attributes for loading scopes |

## Purpose And Responsibilities

Vendor Icon has one focused responsibility: normalize vendor identity into a reusable square visual tile.

It handles the following concerns:

- Selects the best available logo source through `getVendorLogo`.
- Resolves a displayable image URL through `useProxiedImageUrl`.
- Supplies accessible alternative text in the form of the vendor title followed by `logo`.
- Preserves a shared avatar size through the `AvatarSize` scale.
- Supports contained logo rendering so logos do not crop unexpectedly.
- Provides a title-based fallback when no logo is available or the image source cannot be used.
- Applies optional tile backgrounds for dark, light, and white presentation contexts.
- Preserves `data-*` attributes for loading-scope integration without forwarding unrelated props.

Vendor Icon does not fetch vendor data, mutate vendor records, choose vendor classifications, or navigate to vendor pages. It is a presentation component.

## Architecture Overview

Vendor Icon sits at the boundary between vendor data, image URL policy, and the shared avatar system.

```mermaid
flowchart LR
    VendorData["Vendor Record"] --> LogoResolver["getVendorLogo"]
    LogoResolver --> ImageProxy["useProxiedImageUrl"]
    ImageProxy --> Avatar["SquareAvatar"]
    VendorData --> AltText["Vendor Title"]
    AltText --> Avatar
    Avatar --> Tile["Vendor Icon Tile"]
    LoadingProps["Loading Scope Data Attributes"] --> Avatar
```

The component belongs to the shared frontend library rather than defining vendor-specific image, sizing, or skeleton behavior locally. This keeps vendor icons visually aligned with other avatar-based UI.

## Component Contract

The exported component accepts the following conceptual contract:

```typescript
interface VendorIconProps {
  vendor: VendorWithMedia & {
    id?: number;
    title: string;
    slug?: string;
    logo?: string | null;
  };
  size?: AvatarSize;
  className?: string;
  showBackground?: boolean;
  backgroundStyle?: 'dark' | 'light' | 'white';
  loading?: boolean;
}
```

### Vendor Input

The vendor must provide a `title`. The title is used for all of the following:

- Accessible image alternative text: `Vendor Title logo`.
- The fallback value passed to `SquareAvatar`.
- The source text from which the shared avatar can derive initials.

The input also accepts optional identity fields such as `id` and `slug`, plus the legacy `logo` field. Additional logo sources may be supplied through the `VendorWithMedia` shape.

### Size

`size` uses the shared `AvatarSize` scale and defaults to `md`. The selected size controls the avatar tile and the picture area fetched for that tile. Consumers should use the shared size values instead of adding component-specific dimensions.

### Background And Padding

`showBackground` defaults to `true`. When enabled, the logo is padded inside its tile and `backgroundStyle` selects the tile surface:

| Background style | Behavior |
| --- | --- |
| `dark` | Uses the avatar's own surface without adding another background class. |
| `light` | Adds the `bg-ods-card` surface. |
| `white` | Adds a white surface, a light border, and a dark initials color. |

When `showBackground` is `false`, the component removes the border and uses a transparent background. The avatar is also rendered without the padded tile treatment, allowing the logo to fill the available surface.

### Loading

When `loading` is true, the loading state is passed directly to `SquareAvatar`. The component also calls `loadingItemProps` with the remaining props. That helper retains only attributes whose names begin with `data-`, allowing a loading scope to observe the item without leaking arbitrary props into the avatar.

## Logo Resolution

The logo lookup is delegated to `getVendorLogo`. Its precedence is deterministic:

1. `vendor.logo_url`, when present.
2. `vendor.logo`, for legacy vendor records.
3. The first entry in `vendor.vendor_media` whose `media_type` is `logo` and whose `media_url` is present.
4. `null` when no usable logo is available.

The selected URL is normalized by the shared Supabase storage URL fixer before it reaches Vendor Icon. This allows lightweight and detailed vendor API shapes to use the same presentation component.

```mermaid
flowchart TD
    Start["Receive Vendor Record"] --> Direct["Check logo_url"]
    Direct -->|"Found"| Normalize["Normalize Storage URL"]
    Direct -->|"Missing"| Legacy["Check logo"]
    Legacy -->|"Found"| Normalize
    Legacy -->|"Missing"| Media["Search vendor_media for logo"]
    Media -->|"Found"| Normalize
    Media -->|"Missing"| Fallback["Use Title Fallback"]
    Normalize --> Proxy["Resolve Proxied Image URL"]
    Proxy --> Render["Render Contained Logo"]
    Fallback --> RenderFallback["Render Avatar Fallback"]
```

## Image Proxy Integration

Vendor Icon calls `useProxiedImageUrl` with the resolved logo URL and `{ directHttps: false }`.

This has two important effects:

- A missing logo becomes an empty URL and is converted to `undefined` for `SquareAvatar`, which activates the avatar fallback path.
- A present logo is resolved against the chat runtime's image proxy configuration unless a custom proxy function is supplied by the hook's options. The hook can use the runtime's proxy prefix and skip-domain configuration.

Vendor Icon itself does not perform network requests. URL policy is owned by the shared image-proxy hook, while image loading and failure presentation are owned by `SquareAvatar`.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Icon as VendorIcon
    participant Resolver as getVendorLogo
    participant Proxy as useProxiedImageUrl
    participant Avatar as SquareAvatar
    Consumer->>Icon: Provide vendor and display options
    Icon->>Resolver: Resolve preferred vendor logo
    Resolver-->>Icon: Logo URL or null
    Icon->>Proxy: Resolve image URL with direct HTTPS disabled
    Proxy-->>Icon: Proxied URL or empty string
    Icon->>Avatar: Provide source, title, size, fit, padding, and loading state
    Avatar-->>Consumer: Render logo or title-based fallback
```

## Shared Avatar Composition

Vendor Icon configures `SquareAvatar` with the following fixed presentation choices:

- `fit="contain"`, preserving the complete vendor logo inside the tile.
- `padded={showBackground}`, linking logo padding to tile-background behavior.
- `alt={`${vendor.title} logo`}`, providing a meaningful accessible label.
- `fallback={vendor.title}`, enabling a recognizable no-logo state.
- `initialsClassName="uppercase text-h6"`, standardizing fallback initials styling.
- A rounded tile through the `rounded-lg` class.

Consumer-provided `className` values are merged with the component's classes through `cn`. The consumer can therefore extend or override styling according to the surrounding layout without replacing the shared avatar primitive.

## Data And State Boundaries

```mermaid
flowchart TD
    Record["Vendor API Record"] --> Selection["Logo Source Selection"]
    Selection --> UrlPolicy["Image URL Policy"]
    UrlPolicy --> VisualState["Image or Fallback State"]
    Loading["Loading Boolean and data Attributes"] --> VisualState
    VisualState --> Presentation["Square Avatar Presentation"]
    Presentation --> Consumer["Table, Dropdown, Card, or Comparison View"]
```

The boundaries are intentionally narrow:

- **Record boundary:** Vendor Icon reads identity and media fields only.
- **URL boundary:** Shared utilities normalize storage URLs and apply proxy policy.
- **Presentation boundary:** `SquareAvatar` owns the final image, fallback, sizing, and loading rendering.
- **Layout boundary:** The parent decides where the icon appears and may add a `className`.

## Usage Pattern

A consumer typically passes a vendor object and selects only the presentation options needed by its context.

```tsx
<VendorIcon
  vendor={vendor}
  size="sm"
  backgroundStyle="white"
  className="shrink-0"
/>
```

For an unpadded logo that should sit directly on a parent surface, disable the background treatment:

```tsx
<VendorIcon
  vendor={vendor}
  showBackground={false}
  size="lg"
/>
```

The exact accepted size literals are defined by the shared `AvatarSize` type in the library. Consumers should rely on the library type and existing editor or compiler feedback rather than duplicating that scale locally.

## Loading And Fallback Behavior

The component has two independent but compatible states:

1. **Loading state:** `loading` is passed to the shared avatar, which can render its skeleton treatment. `data-*` attributes are preserved for an enclosing loading scope.
2. **No-logo state:** when logo resolution returns `null`, no image source is supplied and the avatar uses the vendor title fallback.

This means a missing logo is not treated as a loading error. It is a valid display state with a stable identity fallback.

## Accessibility Considerations

Vendor Icon supplies descriptive alternative text based on the vendor title. The title fallback also keeps the vendor identifiable when no image is available. Consumers should therefore provide a meaningful, user-facing `title` rather than an internal identifier or empty string.

The component does not make the tile interactive. If a vendor icon is placed inside a link, button, or selectable row, the parent component remains responsible for the interactive semantics, focus behavior, and accessible name of that larger control.

## Styling And Extension Guidance

When extending Vendor Icon styling:

- Prefer `size` for scale changes instead of fixed width and height classes.
- Use `backgroundStyle` for the supported tile surfaces.
- Use `showBackground={false}` when the surrounding component owns the surface.
- Add layout-specific classes through `className`.
- Keep `fit="contain"` unless the product requirement explicitly changes logo cropping behavior.
- Do not duplicate logo lookup or proxy logic in consuming components.

The `dark`, `light`, and `white` background modes are part of the component's visual contract. New surfaces should be introduced deliberately because they can affect initials contrast and logo readability.

## Failure Modes And Diagnostics

| Situation | Result | Diagnostic focus |
| --- | --- | --- |
| No logo fields are present | Title fallback is rendered | Verify the vendor record contains one of the supported logo sources. |
| A legacy `logo` field is used | Legacy logo is accepted | Confirm the URL is valid and storage URL normalization succeeds. |
| A detailed media record has no logo entry | Title fallback is rendered | Check `vendor_media` media types and URLs. |
| Image proxy configuration is unavailable | The hook can return the original URL according to shared policy | Check chat runtime endpoint configuration and proxy skip-domain settings. |
| `loading` is true | Shared avatar loading treatment is shown | Inspect the loading scope and retained `data-*` attributes. |
| Logo appears cropped | This is unexpected for the component defaults | Confirm `fit="contain"` has not been replaced by a wrapper or overriding CSS. |

## Testing Considerations

Tests for Vendor Icon should verify observable behavior rather than implementation details:

- The default size is `md`.
- A direct `logo_url` takes precedence over legacy and media-array sources.
- A legacy `logo` is used when `logo_url` is absent.
- A logo media entry is used when direct fields are absent.
- No source produces the vendor-title fallback.
- The accessible alternative text contains the vendor title and `logo`.
- `showBackground` changes both padding behavior and surface classes.
- `backgroundStyle="light"` and `backgroundStyle="white"` apply their expected surface classes.
- Consumer classes are retained.
- Loading state and `data-*` attributes reach the shared avatar boundary.
- The image hook receives the resolved URL with direct HTTPS disabled.

## Dependency And Ownership Map

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Package["openframe-frontend-core"]
    Package --> VendorIcon["VendorIcon"]
    VendorIcon --> VendorMedia["vendor-media utilities"]
    VendorIcon --> ProxyHook["proxied image hook"]
    VendorIcon --> Avatar["SquareAvatar"]
    VendorMedia --> Storage["Supabase storage URL normalization"]
    ProxyHook --> Runtime["Chat runtime image proxy configuration"]
```

Vendor Icon is consumed from the `@flamingo-stack/openframe-frontend-core` artifact at the pinned package preview version recorded for this application. Its implementation source is maintained in the OpenFrame OSS library:

[Vendor Icon source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/vendor-icon.tsx)

## Maintenance Notes

Changes to Vendor Icon should be evaluated against the shared avatar contract and the vendor data shapes used by both lightweight and detailed APIs. In particular:

- Preserve the logo-source precedence unless API compatibility requirements change.
- Keep URL normalization and proxy policy in their shared utilities.
- Preserve title-based fallback behavior so vendor identity remains visible without media.
- Check dark and light theme contrast when changing background classes.
- Verify loading-scope behavior when adding component props.
- Update consumers only when the public presentation contract changes.
