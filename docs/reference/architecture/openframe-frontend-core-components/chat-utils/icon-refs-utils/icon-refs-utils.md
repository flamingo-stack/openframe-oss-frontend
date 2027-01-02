# Icon Refs Utils

## Purpose

The Icon Refs Utils module is the central, data-driven resolver for named icons in the OpenFrame frontend. It converts backend, chat, navigation, social, and vendor-facing icon names into `IconRef` values that identify either a generated OpenFrame icon-set component or a Lucide icon.

The module is provided by the `@flamingo-stack/openframe-frontend-core` dependency consumed by this application. Its source of truth is [`icon-refs.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/icon-refs.ts).

The design goal is consistency: every surface that draws an icon should obtain its answer from the same alias tables, naming conventions, registry, and brand-logo lookup rules. This prevents chat chips, slash-command rows, source rows, social links, and server-side icon rendering from interpreting the same name differently.

## Scope and Ownership

Icon Refs Utils owns **icon identity resolution**, not icon rendering. It does not load React components, render SVG markup, or fetch remote images. Instead, it returns compact references such as a generated-set name, a Lucide name, size metadata, and optional color metadata.

The module's primary responsibilities are:

- Resolve design icons through explicit aliases, generated icon naming conventions, and optionally Lucide.
- Resolve brand icons through the canonical brand registry before falling back to design resolution.
- Normalize PascalCase database values into canonical kebab-case registry keys.
- Resolve company and product logos by generated `<Brand>LogoIcon` names without maintaining a separate company list.
- Preserve brand-specific colors where a mark must retain its own identity.
- Return `null` for unsupported or empty names so callers can select their own fallback glyph.

The surrounding icon-loading and icon-library utilities consume these references. Those utilities are part of the same upstream frontend-core library but are outside this module's supplied component set.

## Architecture Overview

```mermaid
flowchart LR
    Input["Backend or UI icon name"] --> Resolver["iconRefFor"]
    Resolver --> Variant{{"Requested variant"}}
    Variant -->|"design"| Design["Alias and generated-set lookup"]
    Variant -->|"brand"| Normalize["normalizeIconKey"]
    Normalize --> Registry["ICON_REGISTRY"]
    Registry --> DesignFallback["Design fallback"]
    Design --> LucideFallback["Optional Lucide fallback"]
    DesignFallback --> Result["IconRef or null"]
    LucideFallback --> Result
    Registry --> Result
    LogoName["Company or product name"] --> LogoResolver["brandLogoRefForName"]
    LogoResolver --> LogoSet["Generated LogoIcon lookup"]
    LogoSet --> LogoResult["IconRef or null"]
```

## Resolution Model

### Design Variant

The default `iconRefFor` variant is `design`. It resolves names in this order:

1. Check `ICON_ALIASES` for an explicit mapping.
2. Try the generated icon-set naming convention.
3. If enabled, check the generated Lucide name set.
4. Return `null` when no source recognizes the name.

The optional `lucide` flag controls step three. Passing `lucide: false` restricts the result to the explicit aliases and generated OpenFrame set. This is useful for callers such as `findIcon` that need to distinguish a known design-set icon from a generic Lucide fallback.

### Brand Variant

The `brand` variant first normalizes the input with `normalizeIconKey`, then performs an exact lookup in `ICON_REGISTRY`. If the registry has no entry, it falls back to the design resolver.

This ordering is intentional. A key such as `github` represents a brand icon in the brand registry, while a Lucide outline can be requested as `github-lucide`. PascalCase values such as `Github` are normalized to the Lucide-specific key where the data contract requires it.

### Company and Product Logos

`brandLogoRefForName` searches generated logo exports rather than a hard-coded company table. It tokenizes the supplied name, creates PascalCase word combinations, and checks candidates ending in `LogoIcon`.

Up to three adjacent words are considered, with longer candidates tried first. For example, a multi-word product name can match its complete generated logo before shorter components are attempted. Generic glyphs do not match because only names ending in `LogoIcon` are accepted.

## Core Data Structures

### `IconRef` Values

The resolver returns the `IconRef` type imported from the icon-loading utilities. The supplied implementation demonstrates these reference forms:

- `set`: the generated icon component export name, such as `GithubClassicIcon`.
- `lucide`: a Lucide icon name, such as `search`.
- `size`: a default mark size, currently 16 for shared marks.
- `color`, `secondaryColor`, and `tertiaryColor`: color expressions used by multi-part or brand-specific marks.
- `oneColor`: indicates that a multi-part mark should be treated as one tintable glyph.
- `ownColor`: preserves colors defined by the mark instead of inheriting only the surrounding slot color.

The reference remains data until a rendering utility loads the selected component. This keeps resolution usable by both browser and server-side code.

### `ICON_ALIASES`

`ICON_ALIASES` handles names that cannot be resolved safely by convention. It includes:

- Production chat command keys such as `clickup`, `slack`, `hubspot`, `github`, `rocket`, and `openframe`.
- Older and Figma-canonical names such as `clickup-logo`, `rocket-01`, and `logo-openframe`.
- Platform marks for OpenFrame, OpenMSP, Flamingo, TMCG, and Major League GitHub.
- Generic aliases such as `book` to `BookIcon`, `file-text` to `FileIcon`, and `message-square` to `ChatsIcon`.
- Explicit Lucide aliases for common actions such as `bell`, `info`, `megaphone`, `package`, and `star`.

These values are immutable at the exported boundary, so consumers should treat the table as configuration rather than a runtime extension point.

### `ICON_REGISTRY`

`ICON_REGISTRY` is the canonical kebab-case brand registry. Each entry points to either a Lucide icon or a generated set icon. The registry distinguishes brand intent from outline intent, for example:

- `facebook` resolves to `FacebookClassicIcon`, while `facebook-lucide` resolves to Lucide's `facebook` icon.
- `github` resolves to `GithubClassicIcon`, while `github-lucide` resolves to Lucide's `github` icon.
- `youtube` resolves to `YoutubeClassicIcon`, while `youtube-lucide` resolves to Lucide's `youtube` icon.
- `slack`, `clickup`, `hubspot`, `linkedin`, `whatsapp`, `tiktok`, `x`, and `openframe` resolve to generated brand marks.

The registry also carries color metadata for OpenFrame because its frame and internal squares need different treatment on dark surfaces.

### PascalCase Normalization

`normalizeIconKey` maps PascalCase values from platform tables to registry keys. It supports both generic Lucide-style names, such as `BookOpen` and `DollarSign`, and brand exports, such as `SlackIcon`, `LinkedInIcon`, and `OpenFrameLogo`.

The normalization table is deliberately explicit. It prevents ambiguous transformations from silently changing the semantic choice between a brand icon and a Lucide outline.

## Generated-Set Convention

`conventionIconRef` makes most generated icons discoverable without adding an alias for each one. It:

1. Trims and lowercases the input.
2. Converts underscores to hyphens.
3. Splits the key into non-empty tokens.
4. Pascal-cases the tokens and appends `Icon`.
5. Tries both ordinary casing and the special `AI` token casing.
6. Checks the resulting export name in `ICON_SET_NAMES`.

For example, `chart-pie` becomes `ChartPieIcon`. The second spelling attempt handles generator inconsistencies such as `BrainAIIcon` versus `AdobeAiIcon`.

Generated-set matches receive `currentColor` so that named glyphs inherit the color of their containing row, chip, or card. This avoids accidentally applying a component's standalone default color in a context where icons should match neighboring text.

## Shared Mark Semantics

Several aliases share immutable reference objects to keep their behavior consistent:

- `OPENMSP_MARK` uses the OpenMSP brand accent as a tertiary color and theme tokens for its other bubbles.
- `FLAMINGO_MARK` uses Flamingo's platform accent.
- `OPENFRAME_GLYPH` renders the OpenFrame logo as a one-color glyph that can inherit its slot color.
- Grey vendor marks such as ClickUp, Slack, and HubSpot use generated grey-logo exports.
- Common monochrome marks such as GitHub, Rocket, Book, Chats, and File inherit the surrounding text color where appropriate.

The `brandColor` helper derives a CSS variable from the platform identity utility. This ensures that a mark keeps the brand color of the platform it represents rather than inheriting the accent of the page displaying it.

## Component Interaction

```mermaid
flowchart TD
    Surface["Chat, command, source, social, or server surface"] --> Resolver["iconRefFor or brandLogoRefForName"]
    Resolver --> Ref["IconRef"]
    Ref --> Loader["Icon loading or icon-library utility"]
    Loader --> Component["Generated set or Lucide component"]
    Component --> Surface
    VendorButton["VendorDisplayButton"] --> VendorMedia["Vendor logo media lookup"]
    VendorMedia --> VendorImage["Proxied vendor image or initial fallback"]
    VendorButton --> VendorImage
```

`VendorDisplayButton` is adjacent to this module rather than a consumer of `iconRefFor` in the supplied source. It demonstrates a separate vendor-logo path: it resolves vendor media, proxies the image URL, and falls back to the vendor's initial. It should not be confused with `brandLogoRefForName`, which resolves generated icon-set logos by name.

The custom icon source provides `XIcon` and `XCircleIcon`, which are small inline SVG components used by UI code. They are not part of the named-icon registry and are not returned by Icon Refs Utils.

## Data Flow

```mermaid
sequenceDiagram
    participant Surface as "Icon Surface"
    participant Resolver as "Icon Refs Utils"
    participant Set as "Generated Icon Set"
    participant Renderer as "Icon Renderer"

    Surface->>Resolver: Request name and variant
    Resolver->>Resolver: Normalize and inspect aliases or registry
    Resolver->>Set: Check generated export names
    Set-->>Resolver: Export name exists or is absent
    Resolver-->>Surface: Return IconRef or null
    Surface->>Renderer: Pass IconRef
    Renderer->>Set: Load selected component when drawn
    Set-->>Renderer: Render SVG component
```

The generated set check is a name-membership operation. Component loading is deferred to the renderer, so resolving a name does not load every possible icon.

## API Reference

### `iconRefFor(iconName, options?)`

Returns the icon reference for a name or `null`.

- `iconName`: nullable input name.
- `options.variant`: `design` by default, or `brand` for registry-first resolution.
- `options.lucide`: enabled by default for design resolution; disable it to exclude generic Lucide fallback.

Use this function whenever a surface needs the single canonical answer for what a named icon draws.

### `normalizeIconKey(key)`

Returns the canonical registry key for a PascalCase or kebab-case input. It does not perform a full icon lookup and does not validate that the returned key exists in `ICON_REGISTRY`.

### `brandLogoRefForName(name)`

Returns a generated brand-logo reference or `null`. It is appropriate for company and product names when the generated icon set contains a corresponding `<Brand>LogoIcon` export.

### `ICON_ALIASES` and `ICON_REGISTRY`

These exported read-only records are the module's declarative mapping tables. Add or change entries only when the external name contract, generated export, color behavior, or brand-versus-design semantics have been verified.

## Failure and Fallback Behavior

- Empty, `null`, and `undefined` names return `null`.
- Empty tokens created by malformed separators prevent convention matching.
- An unknown design name returns `null` after alias, generated-set, and optional Lucide checks.
- An unknown brand name falls back to design resolution before returning `null`.
- A missing company logo returns `null`; callers decide whether to show a generic icon, initials, or no mark.
- A PascalCase key not listed in the normalization table passes through unchanged and may then fail registry lookup.

This separation keeps fallback policy at the caller boundary. Icon Refs Utils identifies what exists; it does not impose a universal visual fallback.

## Maintenance Guidance

When adding or changing an icon name:

1. Confirm whether the name is a backend contract, a UI-only alias, a database value, or a generated export.
2. Prefer the generated naming convention for new generated icons.
3. Add an explicit alias when the external name differs from the generated export, when legacy names must remain supported, or when a brand/design distinction matters.
4. Update `ICON_REGISTRY` for brand-variant behavior and add a `-lucide` key when both interpretations are needed.
5. Add PascalCase normalization only for values that are actually stored or emitted by an external contract.
6. Preserve `currentColor` for monochrome contextual glyphs and explicit brand colors only where the mark requires them.
7. Verify the generated export exists in the upstream icon set before changing a resolver table.

The upstream source file is the authoritative implementation for this module: [`icon-refs.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/icon-refs.ts). Related supplied sources are [`custom-icons.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/custom-icons.tsx) and [`vendor-display-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/vendor-display-button.tsx).

## Operational Context

This application consumes the upstream frontend-core package at the pinned ecosystem version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. Icon Refs Utils therefore follows the generated icon names and exported contracts of that dependency version. The module does not publish a separate icon package or define a separate runtime service.
