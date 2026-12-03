# Social Icon Row

The Social Icon Row module provides a reusable React presentation component for rendering social, contact, feed, and sharing links as accessible icon buttons. It belongs to the `@flamingo-stack/openframe-frontend-core` library consumed by the OpenFrame OSS Frontend application.

The module keeps link data separate from visual concerns: callers provide `SocialIconLink` values, while the component normalizes platform names, selects the appropriate icon, applies the requested button treatment, and optionally separates external and internal destinations.

The implementation is maintained in the [Social Icon Row source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/social-icon-row.tsx).

## Purpose and Scope

Social Icon Row is intended for compact groups of links such as:

- A person's social profiles.
- Site-level social links in a header or footer.
- Page identity and sharing metadata.
- Site feeds and copy actions represented as social-style controls.
- Internal and external link groups that need a visual divider.

It is a presentation component. It does not fetch links, decide whether a link is authorized, or perform server-side visibility filtering. The caller owns data retrieval and access control.

## Architecture Overview

The module is a thin composition layer over navigation types, social-platform normalization, icon loading, and the shared Button component.

```mermaid
flowchart LR
    Caller["Page, card, header, or footer"] --> Links["SocialIconLink[]"]
    Nav["NavLink[]"] --> Adapter["siteNavSocialLinks"]
    Adapter --> Links
    Links --> Row["SocialIconRow"]
    Row --> Normalize["normalizeSocialPlatform"]
    Normalize --> Registry["Social icon registry"]
    Registry --> Loader["iconOf"]
    Loader --> Icon["Platform icon component"]
    Row --> Button["Shared Button"]
    Button --> Browser["Accessible link or button"]
```

The current library artifact is consumed from the OpenFrame OSS Library package. The frontend package graph records `@flamingo-stack/openframe-frontend-core` at `0.0.977` through the package preview dependency used by this application.

## Core Components

### SocialIconRow

`SocialIconRow` renders one wrapper `div` containing one Button per link. It supports both navigation and action links:

- If a link has `onClick`, the component renders a button with `type="button"`.
- Otherwise, the component passes `href` and `openInNewTab` to Button, allowing Button to render the anchor behavior without nested anchor elements.
- Every control receives an accessible `aria-label` from `link.label`, falling back to `link.platform`.
- The selected icon receives the shared `h-5 w-5` size classes.
- The row appends the optional caller-supplied `className` to its computed layout class.

The component does not expose a separate loading state. When `listItems` is enabled, each rendered control receives `data-loading-item`, allowing the surrounding loading system to identify the controls as list items.

### siteNavSocialLinks

`siteNavSocialLinks` adapts navigation configuration into social-link data. For every `NavLink`, it creates an object with:

- `platform`: `link.iconName` when present, otherwise `link.id`.
- `href`: the navigation link destination.
- `label`: the navigation label.

This lets site navigation and social rows use the same configured source. The adapter does not infer visibility, rewrite URLs, or add click handlers.

### socialIcon

`socialIcon` resolves a normalized registry key to an icon component. It returns `undefined` when the registry has no art for the requested key.

The registry intentionally uses an open string-keyed record rather than a closed platform union. New platform names supplied by the `channel_platforms` data can therefore render without requiring a TypeScript change. Until dedicated art is registered, the row falls back to the website globe.

### socialIconRowClass

`socialIconRowClass` is shared by the row and by callers that need to build matching skeleton states:

- Non-compact: `flex flex-row items-center gap-3 w-full`.
- Compact: `flex flex-row items-center gap-2 w-fit`.

Keeping this calculation public prevents loading placeholders from changing the row's geometry.

### socialIconButtonProps

`socialIconButtonProps` provides the button sizing contract used by both the row and matching skeleton controls:

- Non-compact: `size: "icon"` and `className: "flex-1"`.
- Compact: `size: "icon-sm"` with no additional class.

Non-compact controls therefore stretch across the available row width, while compact controls remain approximately 32px icon buttons.

## Platform Resolution

The component normalizes each platform before lookup. Normalization lowercases and trims the value, then applies aliases from the shared social-platform utility. Empty values normalize to `null`, which causes the renderer to use the website fallback.

The supported icon registry entries are:

| Platform key | Icon source | Notes |
| --- | --- | --- |
| `github` | `GithubClassicIcon` | GitHub mark |
| `twitter` | `XLogoIcon` | X mark |
| `reddit` | `RedditIcon` | Uses the themed primary foreground |
| `linkedin` | `LinkedinClassicIcon` | LinkedIn mark |
| `luma` | `LumaIcon` | Luma mark |
| `whatsapp` | `WhatsappIcon` | WhatsApp mark |
| `email` | Lucide `mail` | Mail action |
| `website` | `GlobeIcon` | Website and fallback mark |
| `slack` | `SlackMonoIcon` | Uses the themed primary foreground |
| `discord` | `MessageCircleIcon` | Discord-style message mark |
| `telegram` | `TelegramIcon` | Telegram mark |
| `youtube` | `YoutubeClassicIcon` | YouTube mark |
| `instagram` | `InstagramIcon` | Uses the themed primary foreground |
| `facebook` | `FacebookIcon` | Uses the themed primary foreground |
| `tiktok` | Lucide `music` | Music-note fallback for TikTok |
| `rss` | `RssIcon` | Site feed mark |
| `copy` | `CopyIcon` | Copy/share action mark |

The registry is data-driven at render time: `iconOf` resolves only the icon reference needed for the current link. This avoids constructing a separate icon component in Social Icon Row and allows the icon-loading system to cache resolved references.

## Layout Variants

### Non-Compact Mode

Non-compact mode is the default and preserves the original card and footer behavior:

- Full-width row.
- Three-unit horizontal gap.
- `icon` button size.
- Each control receives `flex-1` and shares the available width.
- The default Button variant is `outline`.

This mode is appropriate when the row is a prominent action group or when each destination should occupy a consistent portion of a card.

### Compact Mode

Compact mode is intended for metadata and identity surfaces:

- Fit-content row.
- Two-unit horizontal gap.
- `icon-sm` controls.
- Transparent buttons by default.
- Fixed platform marks remain visible while hover styling comes from the Button variant's state layer.

An explicit `variant` always overrides the compact default. For example, a caller can use compact sizing with an outline treatment when the row must read as a set of chips.

## Grouping by Visibility

When `groupByVisibility` is false, the component renders the supplied links as one flat row in input order.

When `groupByVisibility` is true, it partitions links into:

1. External links, where `visibility` is not `internal`.
2. Internal links, where `visibility` is exactly `internal`.

A thin divider is inserted only when both groups contain at least one item. If either group is empty, the component returns a flat row and does not render a stray divider.

```mermaid
flowchart TD
    Start["Receive links"] --> GroupCheck{"groupByVisibility enabled?"}
    GroupCheck -->|"No"| Flat["Render one flat row"]
    GroupCheck -->|"Yes"| Partition["Partition external and internal links"]
    Partition --> Both{"Both groups non-empty?"}
    Both -->|"No"| Flat
    Both -->|"Yes"| External["Render external buttons"]
    External --> Divider["Render thin divider"]
    Divider --> Internal["Render internal buttons"]
```

Visibility grouping is presentation-only. The component's own documentation explicitly places server-side gating responsibility on the caller. A caller must not pass restricted internal links merely because the row can visually separate them.

## Rendering Flow

The rendering path for each link is deterministic:

```mermaid
sequenceDiagram
    participant Caller
    participant Row as Social Icon Row
    participant Normalizer as Platform Normalizer
    participant Icons as Icon Loader
    participant Button as Shared Button
    Caller->>Row: Provide links and display options
    Row->>Normalizer: Normalize link.platform
    Normalizer-->>Row: Canonical platform key or empty result
    Row->>Icons: Resolve canonical icon reference
    Icons-->>Row: Icon component or no art
    Row->>Button: Pass size, variant, label, and destination
    Button-->>Caller: Render icon button or linked control
```

If no icon art exists for the canonical key, the renderer resolves the `website` icon instead. This guarantees that an unknown platform produces a visible mark rather than an empty button slot.

## Link and Action Behavior

A `SocialIconLink` is a discriminated union:

- Navigation form: `platform`, `href`, and optional `label` and `visibility`.
- Action form: `platform`, `onClick`, and optional `label` and `visibility`.

The component uses the presence of `onClick` to select behavior. Action controls explicitly use `type="button"`, preventing accidental form submission. Navigation controls receive `openInNewTab`, and the shared Button component is responsible for the corresponding target and relationship attributes.

The row does not validate URLs, open destinations itself, or intercept modified clicks. Those behaviors remain owned by the shared Button and the browser.

## Accessibility Behavior

Social Icon Row supplies an accessible name for every icon-only control:

- Preferred label: `link.label`.
- Fallback label: `link.platform`.

The visibility divider is marked `aria-hidden`, because it is decorative and does not represent an interactive or semantic content boundary. Unknown platforms still receive a visible globe and retain their accessible label.

Callers should provide human-readable labels whenever possible. Platform identifiers are a safe fallback, but they may be less descriptive for custom or organization-specific platforms.

## Loading-State Integration

The public layout helpers are designed for visual parity between loaded and loading states. A caller can use `socialIconRowClass(compact)` for the skeleton wrapper and `socialIconButtonProps(compact)` for each placeholder button.

Set `listItems` to true when the links represent a data-driven read list, such as a person's profiles. The component then adds `data-loading-item` to every control. Leave it false for fixed site-level sets, such as a footer's configured links.

This attribute does not create loading behavior by itself. It is a marker for the caller's loading infrastructure.

## Data Flow and Responsibilities

```mermaid
flowchart TD
    Config["Navigation or profile data"] --> Gate["Caller access and visibility gate"]
    Gate --> Adapt["Optional siteNavSocialLinks adapter"]
    Adapt --> Props["SocialIconRow props"]
    Props --> Resolve["Normalize platform and resolve icon"]
    Resolve --> Present["Apply layout and Button props"]
    Present --> Destination["Navigate or invoke action"]
```

### Caller Responsibilities

- Fetch or construct the link list.
- Gate internal links before rendering.
- Supply useful labels.
- Choose compact mode for metadata surfaces.
- Choose `listItems` when loading infrastructure expects item markers.
- Choose `groupByVisibility` only when the distinction is useful to users.

### Module Responsibilities

- Preserve input order within each rendered group.
- Normalize platform names before icon lookup.
- Render a fallback globe for unknown or unsupported platforms.
- Select button versus navigation behavior from the link union.
- Provide stable row and button sizing helpers.
- Render a divider only when both visibility groups are present.

## Typical Integration Patterns

### Site Navigation

Use `siteNavSocialLinks` when site-level social links already exist as `NavLink` values. This keeps header and footer surfaces aligned with the same navigation configuration.

### Profile Metadata

Pass a person's profile links directly and set `compact` to true. The resulting row is fit-content, quiet, and suitable for an identity or author block.

### Share or Copy Actions

Use action-form links with `onClick` for copy, share, or other client-side behavior. The row will render them as buttons rather than anchors while preserving the same icon and accessibility treatment.

### Mixed External and Internal Links

Pass visibility metadata and set `groupByVisibility` to true only after the caller has applied its server-side access rules. The component will visually separate the groups when both are present.

## Maintenance Guidance

When adding a platform mark:

1. Confirm the platform key produced by the data source and normalization utility.
2. Add an entry to the open `SOCIAL_ICONS` registry.
3. Prefer a loaded icon set reference or a Lucide reference already supported by the icon loader.
4. Preserve themed foreground behavior for marks whose default fill would not match neighboring icons.
5. Retain the website fallback for platforms that are not yet assigned dedicated art.

When changing sizing or spacing, update both the rendered row and the exported helper functions. Skeleton states depend on those helpers to match the loaded layout.

When changing link behavior, preserve the discriminated-union distinction between `href` and `onClick`, and avoid introducing nested anchors through Button composition.

## Testing Considerations

Tests for this module should cover:

- Empty link lists.
- Navigation links and action links.
- Label fallback from `label` to `platform`.
- Known platform icon resolution.
- Unknown platform globe fallback.
- Case and whitespace normalization.
- Compact and non-compact row classes.
- Compact and non-compact button properties.
- Default and explicit variants.
- Flat rendering when grouping is disabled.
- Grouped rendering with both visibility groups.
- No divider when only one visibility group is present.
- `data-loading-item` behavior for list items.
- Stable ordering within external and internal groups.

## Source And Dependency References

- [Social Icon Row implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/social-icon-row.tsx)
- [OpenFrame OSS Library repository](https://github.com/flamingo-stack/openframe-oss-lib)

The module is supplied to this application through the `@flamingo-stack/openframe-frontend-core` dependency. The source link above points to the library repository because the implementation is not defined in the frontend application repository itself.
