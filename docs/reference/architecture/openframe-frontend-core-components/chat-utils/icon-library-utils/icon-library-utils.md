# Icon Library Utils

The Icon Library Utils module provides the presentation boundary for named icons across OpenFrame's web application. It turns stored icon names, brand names, social-platform identifiers, and vendor metadata into consistent visual components. The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's `apps/web` application.

The module combines three concerns:

- **Named icon resolution** through `resolveIcon`, `findIcon`, `brandLogoForName`, and the curated `ICON_OPTIONS` list.
- **Social icon rendering** through `SocialIconRow` and its supporting platform, layout, and button helpers.
- **Vendor logo presentation** through `VendorIcon`, which applies shared avatar sizing, image proxying, loading behavior, and fallbacks.

The icon library does not own the complete icon registry. It delegates icon-name interpretation to the sibling `icon-refs` and `icon-loading` utilities in the upstream library. This keeps name normalization and component loading separate from the higher-level APIs documented here.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame web application"] --> IconLibrary["Icon Library Utils"]
    IconLibrary --> NamedIcons["Named icon APIs"]
    IconLibrary --> SocialRow["Social icon row"]
    IconLibrary --> VendorIcon["Vendor icon"]
    NamedIcons --> IconRefs["icon-refs registry"]
    NamedIcons --> IconLoading["icon-loading loader"]
    SocialRow --> SocialPlatforms["Social platform normalization"]
    SocialRow --> IconLoading
    VendorIcon --> VendorMedia["Vendor media lookup"]
    VendorIcon --> ImageProxy["Proxied image URL hook"]
    VendorIcon --> Avatar["Shared SquareAvatar"]
```

### Upstream Artifact

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The pinned package source is an npm preview artifact at version `0.0.1124`:

- [Icon library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/icon-library.tsx)
- [Social icon row source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/social-icon-row.tsx)
- [Vendor icon source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/vendor-icon.tsx)

## Named Icon Resolution

The named icon APIs are designed for data-driven UI. Callers can provide a nullable name without first checking it, and the resolver returns either a loaded icon component or a deliberate fallback.

### `brandLogoForName`

`brandLogoForName(name)` asks `brandLogoRefForName` for a brand-specific reference. When a reference exists, it is converted into an icon component with `iconOf`. When no brand mapping exists, the function returns `null`.

This is the non-fallback brand lookup. It is appropriate when the caller needs to distinguish “a known brand logo exists” from “no logo is available.”

### `resolveIcon`

`resolveIcon(iconName, options)` is the always-draw API. It accepts an optional `variant`:

- `design`, the default, resolves a design-set icon and falls back to `FileIcon`.
- `brand`, resolves a brand-set icon and falls back to the Lucide `file-text` icon.

The function delegates the actual mapping to `iconRefFor`. It then loads the returned reference through `iconOf`. Because a fallback is always returned, chips, rows, pickers, and other icon-bearing surfaces do not become visually empty when a stored name is missing or unknown.

### `findIcon`

`findIcon(iconName)` is the nullable design-set lookup. It calls `iconRefFor` with Lucide fallback behavior disabled and returns `null` when no reference or loaded component is available. Use it when the caller intentionally wants to render nothing rather than a fallback glyph.

### `IconOption` and `ICON_OPTIONS`

`IconOption` describes the admin slash-command picker contract:

- `key` is the persisted kebab-case `icon_name` value.
- `label` is the human-readable dropdown label.

`ICON_OPTIONS` is a curated subset of the larger icon library. It is grouped by user-facing purpose, including brands, content, media, time, business, communication, analytics, finance, security, people, infrastructure, development, and general status. The picker and chat share the same keys: selecting an option stores a key that `resolveIcon` can render later, avoiding a mismatch between configuration and display.

The list is intentionally not the complete registry. New entries should remain kebab-case and should correspond to a resolvable icon reference or curated alias.

## Named Icon Resolution Flow

```mermaid
flowchart TD
    Input["Nullable icon name"] --> Variant["Select design or brand variant"]
    Variant --> Reference["iconRefFor"]
    Reference --> Loaded["iconOf"]
    Loaded --> Decision{{"Icon loaded?"}}
    Decision -->|"Yes"| Draw["Return icon component"]
    Decision -->|"No, resolveIcon"| Fallback["Return FileIcon or file-text"]
    Decision -->|"No, findIcon"| Empty["Return null"]
```

## Social Icon Rendering

`SocialIconRow` renders a list of `SocialIconLink` values as buttons or external links. It is intentionally data-driven: platform identifiers come from the supplied links, while the component owns the mapping from known platform names to icon references.

### Site Navigation Adapter

`siteNavSocialLinks` converts navigation links into the `SocialIconLink` shape used by the row. It selects `link.iconName` when present and otherwise uses `link.id` as the platform identifier. The resulting link retains the destination and accessible label.

This adapter allows site navigation data to feed both header and footer social rows without duplicating the conversion logic.

### Platform Mapping and Fallback

`socialIcon` looks up a platform in the open `SOCIAL_ICONS` record and loads its `IconRef` with `iconOf`. Unknown platforms return `undefined` rather than causing a type-level failure. During rendering, `renderSocialIcon` normalizes the platform name and falls back to the website globe when the platform has no art yet. As a result, an unsupported platform produces a recognizable glyph instead of a blank button.

The mapping includes GitHub, X, Reddit, LinkedIn, Luma, WhatsApp, email, websites, Slack, Discord, Telegram, YouTube, Instagram, Facebook, TikTok, RSS, and copy actions. Some marks use a themed foreground color so the row reads as a coherent set.

### Layout Modes

The row has three layout recipes, exposed through helper functions so loading skeletons can occupy the same geometry as the real buttons:

- **Stretched**, the default: full-width row, `icon` buttons, and flexible button widths.
- **Compact**: fitted row, `icon-sm` buttons, and a transparent default variant when no variant is specified.
- **Bordered**: fitted row, `icon-md` buttons, and larger spacing. This mode takes precedence over compact mode.

`socialIconRowClass` returns the row classes. `socialIconButtonProps` returns the button size and optional class name. Both accept the same `compact` and `bordered` flags as `SocialIconRow`, preventing visual drift between content and loading states.

### Link and Button Behavior

Each link is rendered as either:

- A button with an `onClick` handler when the link is action-oriented.
- A `Button` configured with `href` and `openInNewTab` when the link is navigational.

The row supplies an accessible label from `link.label` or the platform name. It can also add `data-loading-item` to every rendered item for list-loading coordination.

### Visibility Grouping

When `groupByVisibility` is enabled and both groups are non-empty, external links are rendered first, followed by a divider, then internal links. If either group is empty, the row remains flat and no stray divider is rendered. The component only presents the grouping; callers remain responsible for deciding which links are safe and appropriate to pass.

```mermaid
flowchart TD
    Links["Social icon links"] --> Grouping{{"Group by visibility?"}}
    Grouping -->|"No"| Flat["Render one row"]
    Grouping -->|"Yes"| Split["Separate external and internal links"]
    Split --> Both{{"Both groups non-empty?"}}
    Both -->|"No"| Flat
    Both -->|"Yes"| External["Render external links"]
    External --> Divider["Render divider"]
    Divider --> Internal["Render internal links"]
```

## Vendor Icon Presentation

`VendorIcon` presents a vendor logo through the shared `SquareAvatar` component. It is intended for comparison tables, dropdowns, and cards where vendor identity must align with the application's avatar system.

The component performs the following steps:

1. Calls `getVendorLogo` to obtain the vendor's logo URL.
2. Passes the URL through `useProxiedImageUrl` with direct HTTPS disabled.
3. Renders the result as a contained image in `SquareAvatar`.
4. Uses the vendor title as accessible image text and as the initials fallback.
5. Applies the shared avatar size, loading skeleton, padding, and background treatment.

The default size is `md`, the logo is contained rather than cropped, and the tile has a dark background treatment. `showBackground` can be disabled for transparent presentation. The `light` and `white` background styles add the corresponding card or white surface, with the white style also adjusting the initials color.

Loading behavior is integrated with the shared loading scope. The `loading` prop lets the avatar draw its skeleton, while `loadingItemProps` forwards loading metadata from the component's remaining props.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller as "UI caller"
    participant Resolver as "Icon resolver"
    participant Registry as "Icon reference registry"
    participant Loader as "Icon loader"
    participant Renderer as "Rendered component"

    Caller->>Resolver: Provide name and optional variant
    Resolver->>Registry: Request icon reference
    Registry-->>Resolver: Return reference or no match
    Resolver->>Loader: Load referenced icon
    Loader-->>Resolver: Return component or no component
    Resolver-->>Caller: Return icon or explicit fallback
    Caller->>Renderer: Create icon with UI props
```

## Contracts and Invariants

- Nullable icon names are accepted by all named icon APIs.
- `resolveIcon` always returns an `IconComponent`; it does not return `null`.
- `findIcon` and `brandLogoForName` preserve the distinction between a match and no match.
- The named icon layer delegates name-to-reference decisions to `icon-refs` rather than maintaining a second mapping.
- Picker keys are persisted in kebab-case and must remain resolvable by the same source used by chat rendering.
- Unknown social platforms use the website globe fallback during row rendering.
- Compact and bordered social layouts use shared helper outputs for both live buttons and loading placeholders.
- Vendor logos use the shared avatar component rather than introducing a separate sizing or fallback system.
- External social links are opened in a new tab by the `Button` link configuration.

## Operational Guidance

### Adding a Named Picker Option

Add a new `{ key, label }` entry to `ICON_OPTIONS` only after confirming that the key is supported by the icon-reference registry or is a valid curated alias. Keep the key kebab-case and use a concise human-facing label. The picker list is curated for slash-command usability, so an icon does not need to be added merely because it exists in the broader registry.

### Adding Social Platform Art

Add the platform to `SOCIAL_ICONS` with an appropriate `IconRef`. Keep the record open-ended so database-defined platforms remain renderable. If art is absent, the existing globe fallback will keep the row usable.

### Choosing a Named Icon API

Use `resolveIcon` when a visual placeholder is required, `findIcon` when absence should suppress rendering, and `brandLogoForName` when only a brand-specific logo is acceptable. Do not duplicate fallback logic in callers; the resolver's variant-specific fallback behavior is part of the module contract.

### Choosing a Social Row Mode

Use compact mode for quiet metadata or identity rows, bordered mode for profile links that need visible boundaries, and the default stretched mode for footer-like rows that should fill their container. Pass the same mode flags to loading placeholders by using `socialIconRowClass` and `socialIconButtonProps`.

## Scope and Dependencies

The module is a presentation and resolution layer. It does not fetch icon data, persist picker choices, decide whether a social link should be visible, or own vendor records. Those responsibilities remain with the caller and the upstream utilities/components listed below:

- `icon-refs` determines how names map to icon references.
- `icon-loading` loads references and supplies design-set and Lucide components.
- Social-platform utilities normalize platform identifiers.
- Vendor-media utilities locate vendor logo media.
- The proxied-image hook creates the image source used by vendor avatars.
- `SquareAvatar` supplies shared sizing, fallback, containment, and loading behavior.
