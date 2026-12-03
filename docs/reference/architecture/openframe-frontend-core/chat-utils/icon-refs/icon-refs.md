# Icon Refs

The Icon Refs module is the central, framework-independent resolver for icon names used throughout OpenFrame chat and application surfaces. It converts backend names, database values, product names, and conventional icon names into declarative `IconRef` values that identify either a generated icon-set component or a Lucide icon.

The module is published by the OpenFrame frontend core library and is consumed at runtime by applications built from this repository. Its source of truth is [`icon-refs.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/icon-refs.ts).

## Purpose And Scope

Icon Refs establishes one deterministic answer to the question: “What should this icon name draw?” It keeps icon selection as plain data and pure functions, without importing React components directly. This allows browser renderers and server-side helpers to apply the same naming and fallback rules.

The module supports four main responsibilities:

- Resolve design-oriented glyphs and aliases for chips, rows, pickers, and image-backed icon surfaces.
- Resolve brand-oriented icons for social links, channel platforms, and source rows.
- Normalize PascalCase database values into canonical kebab-case registry keys.
- Resolve company or product logos from generated brand-logo names without maintaining a separate company list.

Icon Refs does not load or render icons. Rendering is delegated to consumers such as icon-library, icon-loading, icon-registry, entity-icon implementations, and server-side named-icon helpers.

## Architectural Position

The module sits between external icon identifiers and the generated icon sets. It depends on generated icon-name metadata, platform identity color utilities, and the shared `IconRef` type. Downstream rendering code consumes the resulting reference and decides how to lazy-load, color, size, and display the icon.

```mermaid
flowchart LR
    Source["Backend Names, Database Values, Product Names"] --> Normalize["normalizeIconKey"]
    Normalize --> Resolver["iconRefFor"]
    Resolver --> Alias["ICON_ALIASES"]
    Resolver --> Registry["ICON_REGISTRY"]
    Resolver --> Convention["Generated Naming Convention"]
    Resolver --> Lucide["LUCIDE_ICON_NAMES"]
    Product["Company Or Product Name"] --> Logo["brandLogoRefForName"]
    Logo --> Generated["Generated Brand Logo Set"]
    Alias --> Ref["IconRef Data"]
    Registry --> Ref
    Convention --> Ref
    Lucide --> Ref
    Generated --> Ref
    Ref --> Render["Icon Renderers"]
```

### Runtime Dependencies

| Dependency | Role |
| --- | --- |
| `platformAccentVarName` | Produces CSS variable names for platform-specific brand colors. |
| `ICON_SET_NAMES` | Identifies generated icon component exports that actually exist. |
| `LUCIDE_ICON_NAMES` | Restricts design-variant Lucide fallback to known Lucide names. |
| `IconRef` | Describes a generated-set icon or a Lucide icon and its optional presentation data. |

The generated icon sets are treated as the authority for component names. Icon Refs only returns a generated-set reference when the requested export appears in `ICON_SET_NAMES`.

## Core Data Model

An `IconRef` is a small declarative object. The module produces two primary forms:

```typescript
{ set: 'GithubIcon' }
{ lucide: 'megaphone' }
```

References can also include rendering hints used by the icon-loading and icon-library layers:

- `size`: the default mark size, currently `16` for selected platform marks.
- `color`: the primary color or CSS color expression.
- `secondaryColor`: a second color used by multi-part marks.
- `tertiaryColor`: a third color used by marks such as OpenMSP.
- `oneColor`: requests a single tint for a multi-part glyph.
- `ownColor`: preserves colors defined by the reference instead of inheriting only from its containing slot.

The module defines `IconVariant` as either `design` or `brand`. The default is `design`.

## Resolution Pipeline

`iconRefFor` is the public entry point for resolving an icon name. Its behavior depends on the requested variant and the optional Lucide fallback flag.

```mermaid
flowchart TD
    Start["iconRefFor(name, options)"] --> Present{{"Name Present?"}}
    Present -->|"No"| Null["Return null"]
    Present -->|"Yes"| Variant{{"Brand Variant?"}}
    Variant -->|"Yes"| Key["Normalize Key"]
    Key --> BrandRegistry{{"Registry Entry?"}}
    BrandRegistry -->|"Yes"| BrandRef["Return ICON_REGISTRY Reference"]
    BrandRegistry -->|"No"| DesignResolve["Resolve Design Name"]
    Variant -->|"No"| DesignResolve
    DesignResolve --> AliasCheck{{"Alias Or Generated Set Match?"}}
    AliasCheck -->|"Yes"| DesignRef["Return Design Reference"]
    AliasCheck -->|"No"| LucideAllowed{{"Lucide Fallback Enabled?"}}
    LucideAllowed -->|"No"| Null
    LucideAllowed -->|"Yes"| LucideCheck{{"Known Lucide Name?"}}
    LucideCheck -->|"Yes"| LucideRef["Return Lucide Reference"]
    LucideCheck -->|"No"| Null
```

### Design Variant

For the default `design` variant, resolution follows this order:

1. Return an exact entry from `ICON_ALIASES`.
2. Try the generated-set naming convention, such as `chart-pie` to `ChartPieIcon`.
3. Try the alternate capitalization of the `ai` token, allowing both forms such as `BrainAIIcon` and `AdobeAiIcon`.
4. If no generated icon exists and `lucide` is enabled, check `LUCIDE_ICON_NAMES` and return a Lucide reference.
5. Otherwise return `null`.

The generated-set result is assigned `currentColor` so conventional icons inherit the color of their containing row or slot rather than an unrelated default color embedded in the icon component.

### Brand Variant

For the `brand` variant, the module first normalizes the name and checks `ICON_REGISTRY`. This gives social and platform names explicit brand behavior. If the registry has no entry, the resolver falls back to the design pipeline.

This distinction is important for names that have both a brand and a Lucide interpretation. For example, `github` resolves to the generated brand icon in the brand registry, while `Github` is normalized to `github-lucide` for database values that represent the Lucide outline.

### Disabled Lucide Fallback

Passing `{ lucide: false }` prevents design resolution from falling through to Lucide. This is useful for callers that want to draw only generated design-set icons and handle unknown values themselves.

```typescript
const generatedOnly = iconRefFor('unknown-name', { lucide: false });
// generatedOnly is null when no alias or generated icon exists
```

## Alias Table

`ICON_ALIASES` handles names that do not follow the generated set naming convention or that intentionally need a specific visual treatment.

### Platform And Brand Aliases

| Input names | Reference behavior |
| --- | --- |
| `clickup`, `clickup-logo`, `clickup-logo-grey` | Grey ClickUp logo. |
| `slack`, `slack-logo`, `slack-logo-grey` | Grey Slack logo. |
| `hubspot`, `hubspot-logo`, `hubspot-logo-grey` | Grey HubSpot logo. |
| `github`, `github-logo` | GitHub glyph. |
| `openframe`, `openframe-logo`, `logo-openframe` | One-color OpenFrame glyph. |
| `openmsp-logo` | OpenMSP mark with platform brand color and theme-aware bubbles. |
| `flamingo`, `flamingo-logo` | Flamingo mark with Flamingo brand color. |
| `flamingo-logo-grey` | Flamingo mark inheriting `currentColor`. |
| `mlg-logo` | Major League GitHub mark in the primary text color. |
| `tmcg-logo` | TMCG mark with TMCG brand color. |
| `microsoft-365-logo-grey` | Office 365 generated logo. |

`OPENMSP_MARK`, `FLAMINGO_MARK`, and `OPENFRAME_GLYPH` are shared reference objects. Shared objects ensure that aliases for the same mark preserve identical size and color semantics.

### Utility And Content Aliases

| Input names | Reference |
| --- | --- |
| `rocket`, `rocket-01`, `rocket-02` | `Rocket02Icon`. |
| `video` | `VideoRecorderIcon`. |
| `headphones` | `HeadphoneIcon`. |
| `book`, `book-open` | `BookIcon`. |
| `file`, `file-text` | `FileIcon`. |
| `chats`, `message-square`, `message-circle` | `ChatsIcon`. |
| `megaphone`, `bell`, `info`, `star`, `package` | Matching Lucide icon. |
| `openai-logo` | Grey OpenAI logo. |
| `anthropic-logo` | Grey Anthropic logo. |

These aliases preserve compatibility with production command keys, Figma fixtures, older feed entries, and names used by platform or navigation data.

## Brand Registry

`ICON_REGISTRY` is the explicit kebab-case registry used by the brand variant. Each entry identifies either a Lucide icon or a generated icon-set export.

The registry includes:

- Common utility icons such as `activity`, `banknote`, `calendar`, `search`, `shield`, and `users`.
- Brand-sensitive social icons such as `facebook`, `github`, `instagram`, `linkedin`, `twitter`, `whatsapp`, `youtube`, and `x`.
- Platform integrations such as `slack`, `clickup`, `hubspot`, `openframe`, and `tiktok`.
- Explicit `-lucide` keys for social names where the outline version must be selected, including `facebook-lucide`, `github-lucide`, `instagram-lucide`, and `youtube-lucide`.

The plain social key generally represents the brand icon. The `-lucide` suffix explicitly selects the Lucide version when both interpretations are available.

## Key Normalization

`normalizeIconKey` maps PascalCase values to canonical registry keys. This supports database columns such as `channel_platforms.icon_name`, which may store component-style names rather than kebab-case identifiers.

Examples include:

| Stored value | Canonical key | Resulting intent |
| --- | --- | --- |
| `Facebook` | `facebook-lucide` | Lucide Facebook outline. |
| `Github` | `github-lucide` | Lucide GitHub outline. |
| `FacebookIcon` | `facebook` | Facebook brand icon. |
| `GitHubIcon` | `github` | GitHub brand icon. |
| `SlackIcon` | `slack` | Slack brand icon. |
| `TableProperties` | `table` | Lucide table-properties icon. |
| `OpenFrameLogo` | `openframe` | OpenFrame logo. |

Keys not present in the PascalCase alias table are returned unchanged. The function does not lowercase or otherwise transform arbitrary input, so callers should provide either a known PascalCase alias or a canonical registry key.

## Conventional Generated Icon Resolution

When an icon name is not an alias, `conventionIconRef` converts it into candidate generated export names:

1. Trim and lowercase the input.
2. Replace underscores with hyphens.
3. Split on hyphens.
4. Capitalize each token.
5. Try the normal PascalCase export.
6. Try a second export with the `ai` token capitalized as `AI`.
7. Return the first candidate found in `ICON_SET_NAMES`.

For example, `chart-pie` produces `ChartPieIcon`, while an input containing an empty token, such as `chart--pie`, returns `null`.

The resolver intentionally checks the generated name set instead of assuming that a file exists. This prevents references to components that the generated icon package does not export.

## Company And Product Logo Resolution

`brandLogoRefForName` resolves a company or product name using generated brand-logo conventions. It does not maintain a hardcoded company list.

The function:

1. Splits the name into alphanumeric word runs.
2. Examines windows of up to three words.
3. Tries longer windows before shorter windows.
4. Converts each word window to PascalCase.
5. Appends `LogoIcon`.
6. Returns a reference only when the resulting export exists in `ICON_SET_NAMES`.

For a name such as `Azure AD`, the resolver tries `AzureAdLogoIcon` before `AzureLogoIcon`. Only exports ending in `LogoIcon` qualify, preventing a generic icon such as `CloudIcon` from being mistaken for a company logo.

```typescript
const logo = brandLogoRefForName('Google Cloud Platform');
// Returns the first matching generated LogoIcon reference, or null.
```

A newly generated brand logo becomes available to this resolver as soon as its export name is included in the generated icon-name set; no change to the resolver is required.

## Color And Size Semantics

Icon Refs encodes visual intent where color cannot be safely delegated to a renderer:

- Generic generated icons use `currentColor` and inherit the color of their slot.
- Grey brand logos are selected for neutral rows and picker surfaces.
- OpenFrame glyphs can be one-color so they tint consistently with neighboring icons.
- OpenMSP, Flamingo, and TMCG preserve their own platform identity colors.
- OpenMSP uses primary text, background, and OpenMSP accent colors for its multi-part mark.
- The default mark size is `16` when a shared mark needs an explicit size.

Platform color variables are derived through `platformAccentVarName`, so the same mark keeps the identity of the platform it represents rather than inheriting the accent color of the page displaying it.

## Consumer Interaction

Icon Refs is intentionally renderer-agnostic. A typical rendering path is:

```mermaid
sequenceDiagram
    participant Data as "Backend Or Database"
    participant Resolver as "Icon Refs"
    participant Loader as "Icon Loading"
    participant View as "UI Surface"
    Data->>Resolver: "Provide icon name and variant"
    Resolver-->>Data: "Return IconRef or null"
    Data->>Loader: "Pass IconRef"
    Loader->>Loader: "Load generated or Lucide component"
    Loader-->>View: "Render with size and color hints"
    View-->>Data: "Show icon or caller fallback"
```

The broader icon stack can use the same reference in several ways:

- `icon-library` resolves names for interactive chat and source surfaces.
- `icon-loading` interprets set names, Lucide names, colors, and sizes.
- `icon-registry` maps dynamic icon references to components.
- Entity and vendor icon components use the resolved reference when rendering cards or rows.
- Server-side named-icon helpers can apply the same naming rules without importing React.

These consumers should not recreate alias, brand, or naming-convention logic. Changes to what a name draws belong in Icon Refs.

## Return Values And Fallbacks

The public resolvers return either an `IconRef` or `null`:

| Situation | Result |
| --- | --- |
| Missing or empty name | `null`. |
| Known alias | The alias reference. |
| Existing generated icon name | A generated-set reference. |
| Known Lucide design name | A Lucide reference, when fallback is enabled. |
| Brand registry match | The registry reference. |
| Unknown name | `null`; the caller supplies its own fallback glyph. |
| Product name without a generated `LogoIcon` | `null`. |

The module does not throw for ordinary unknown names. This lets callers render a stable fallback rather than treating user- or backend-provided names as fatal errors.

## Extension And Maintenance Guide

When adding or changing an icon mapping:

1. Confirm the generated export name is present in `ICON_SET_NAMES`.
2. Decide whether the name is a design alias, a brand registry entry, or a company-logo convention.
3. Preserve canonical kebab-case keys in `ICON_REGISTRY`.
4. Add PascalCase mappings to the normalization table when database values require them.
5. Use `currentColor` for icons that should inherit their slot color.
6. Use explicit platform color variables only for marks that own their brand identity.
7. Keep aliases data-only and avoid importing UI framework code.
8. Verify both design and brand variants when a name has two visual meanings.
9. Check unknown-name behavior so the caller still receives a safe `null` fallback.

## Design Considerations

### Why Resolution Is Centralized

Multiple surfaces consume the same backend names: chat chips, slash-command rows, source rows, social links, administrative lists, and icon images. Centralizing the answer prevents one surface from drawing a brand icon while another draws a generic or Lucide glyph for the same value.

### Why Registry Keys Are Explicit

Conventional generated names are useful for the large design set, but brand semantics are not always predictable from a name. The registry makes those decisions visible, supports brand-versus-Lucene variants, and documents compatibility with persisted database values.

### Why Logo Matching Is Convention-Based

Company logos are generated assets. Matching the `<Brand>LogoIcon` convention allows the generated asset inventory to grow without requiring a manually maintained list in application code.

### Why Unknown Names Return Null

Unknown input can originate in persisted records, older feeds, or incomplete integrations. Returning `null` gives each surface a chance to choose an appropriate fallback and avoids loading a component that does not exist.

## API Summary

| Export | Type | Responsibility |
| --- | --- | --- |
| `ICON_ALIASES` | Read-only record | Maps exceptional design names to `IconRef` values. |
| `ICON_REGISTRY` | Read-only record | Maps canonical brand keys to generated or Lucide references. |
| `normalizeIconKey` | Function | Converts supported PascalCase identifiers to registry keys. |
| `iconRefFor` | Function | Resolves a name for the design or brand variant. |
| `brandLogoRefForName` | Function | Resolves a company or product name to a generated logo reference. |
| `IconVariant` | Type | Describes `design` and `brand` resolution modes. |

## Operational Checklist

Use the following checklist when diagnosing a missing or incorrect icon:

- Confirm the input name is not empty and does not contain an unintended spelling variant.
- Check whether the name requires an entry in `ICON_ALIASES`.
- For brand surfaces, check `ICON_REGISTRY` before adding a design alias.
- For PascalCase database values, check `PASCAL_TO_KEBAB_ALIASES` through `normalizeIconKey`.
- Confirm the generated export appears in `ICON_SET_NAMES`.
- Verify whether a `-lucide` key is required to distinguish an outline from a brand icon.
- Inspect color hints when an icon appears invisible or uses the wrong platform accent.
- Treat `null` as an expected fallback signal, not as an exception.
