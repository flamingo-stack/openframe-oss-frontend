# Icon Library

The Icon Library centralizes icon selection for chat-related UI in the OpenFrame frontend core library. It converts stored names and human-readable names into renderable icon components, supports design and brand variants, provides brand-logo discovery, and exposes a curated option list for the administrator slash-command picker.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source file is [`icon-library.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/icon-library.tsx).

## Purpose And Scope

The Icon Library is the presentation-facing layer of the icon pipeline. It does not decide which name maps to which icon. That policy belongs to the icon-reference and registry modules. Instead, it coordinates reference resolution and component loading, then applies a predictable fallback when a caller needs an icon that cannot be resolved.

Its responsibilities are:

- Resolve a name to a design-set or brand-set icon component.
- Find an icon without forcing a fallback when a caller may intentionally render nothing.
- Discover a company or product logo from a name.
- Keep the administrator picker’s stored keys aligned with the chat renderer’s lookup path.
- Preserve the distinction between the curated picker subset and the larger generated icon library.

Its boundary is intentionally narrow: it returns icon components and picker metadata, while loading, normalization, aliases, registry entries, and generated icon exports are handled by adjacent library modules.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Chat UI or Admin Picker"] --> Library["Icon Library"]
    Library --> Refs["Icon References"]
    Library --> Loading["Icon Loading"]
    Refs --> Registry["Aliases and Icon Registry"]
    Loading --> Generated["Generated Icon Sets"]
    Loading --> Lucide["Lucide Icons"]
    Library --> Component["Renderable Icon Component"]
    Library --> Fallback["Fallback Glyph"]
```

The module is part of the `chat/utils` area of `@flamingo-stack/openframe-frontend-core`. In this repository it runs as library code used by frontend applications; it is not a standalone service and does not make network requests.

## Resolution Pipeline

Every resolution path begins with an input name and ends with either a component, a deliberate `null`, or a fallback component. The selected variant controls whether the design or brand policy is used.

```mermaid
flowchart TD
    Input["Icon Name"] --> Variant{"Variant Selected?"}
    Variant -->|"design"| DesignRef["Resolve Design Reference"]
    Variant -->|"brand"| BrandRef["Resolve Brand Reference"]
    DesignRef --> DesignIcon{"Component Found?"}
    BrandRef --> BrandIcon{"Component Found?"}
    DesignIcon -->|"yes"| DesignResult["Return Design Component"]
    DesignIcon -->|"no"| DesignFallback["Return File Icon"]
    BrandIcon -->|"yes"| BrandResult["Return Brand Component"]
    BrandIcon -->|"no"| BrandFallback["Return file-text Glyph"]
```

For design resolution, the reference layer can use the generated design set and, when enabled, a matching Lucide name. For brand resolution, the reference layer first checks the normalized brand registry and then attempts name-based lookup. The Icon Library consumes the resulting reference through the loading layer rather than duplicating those rules.

## Public API

### `IconOption`

`IconOption` describes one selectable entry in the administrator slash-command picker:

| Property | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Stored `icon_name` value. Keys are kebab-case generated names or curated aliases. |
| `label` | `string` | Human-friendly text displayed in the picker. |

The key is the persistence and rendering contract. A selected key is expected to be passed back through `resolveIcon`, so the icon shown in the picker-backed chat chip or autocomplete matches the administrator’s selection.

### `brandLogoForName`

```typescript
brandLogoForName(name: string | null | undefined): IconComponent | null
```

This function searches for a brand logo based on one to three contiguous words from the supplied name. The underlying reference resolver converts candidate words to PascalCase, appends `LogoIcon`, and checks whether the generated icon set contains that export.

The function returns:

- A loaded icon component when a matching logo export exists.
- `null` when no matching brand logo is available.

Because the result may be `null`, callers can use this function when an absent logo should remain absent rather than become a generic glyph.

### `resolveIcon`

```typescript
resolveIcon(
  iconName: string | null | undefined,
  opts?: { variant?: 'design' | 'brand' },
): IconComponent
```

`resolveIcon` is the primary total-resolution API. The default variant is `design`.

| Variant | Reference policy | Fallback |
| --- | --- | --- |
| `design` | Uses the design icon reference, with the normal Lucide fallback path enabled by the reference resolver. | Generated `FileIcon`. |
| `brand` | Uses the normalized brand registry or brand-name lookup. | Lucide `file-text`. |

A missing, empty, unknown, or un-loadable name therefore never leaves a chip or row without an icon. The fallback is selected only after the reference has been resolved and the loading layer has failed to produce a component.

### `findIcon`

```typescript
findIcon(iconName: string | null | undefined): IconComponent | null
```

`findIcon` resolves only the design set and deliberately disables the Lucide fallback at the reference layer. It returns `null` when the name has no design reference or when the referenced component cannot be loaded.

Use `findIcon` when the absence of an icon carries meaning, such as an optional decorative area. Use `resolveIcon` when the interface requires a stable visual affordance.

### `ICON_OPTIONS`

`ICON_OPTIONS` is a readonly curated array of `IconOption` values. It is intended for the administrator slash-command editor rather than as an exhaustive index of every generated icon.

The current categories are:

- Brands, including OpenFrame, Slack, HubSpot, ClickUp, GitHub, and common platform brands.
- Content and documents, including files, folders, books, and attachments.
- Media, including video, audio, images, cameras, and playback.
- Date and time, including calendars, clocks, alarms, and timers.
- Places and business, including buildings, education, hospitals, and shops.
- Communication, including chat, messages, email, search, mentions, and notifications.
- Charts and analytics, including pie, bar, line, trend, and activity icons.
- Finance, including money, invoices, cards, currencies, and receipts.
- Security, including shields, locks, keys, fingerprints, and scanning.
- People, including users, groups, identity cards, and avatars.
- Devices and infrastructure, including laptops, monitors, phones, storage, cloud, and networking.
- Code and development, including terminals, databases, bugs, packages, branches, and pull requests.
- General and status, including settings, navigation, actions, support, status, and common metadata.

The generated library is larger than this curated list. Adding a key to `ICON_OPTIONS` should be reserved for an option that is useful in the slash-command experience and must preserve the kebab-case naming convention used by `chat_admin_slash_commands.icon_name`.

## Component Interaction Details

### Reference Selection

The Icon Library delegates name interpretation to `iconRefFor` and `brandLogoRefForName`:

1. `resolveIcon` selects `design` or `brand`.
2. `iconRefFor` resolves the name into an icon reference.
3. Brand references use normalized keys and registry entries before name-based lookup.
4. Design references use the design set and may use a matching Lucide name.
5. `brandLogoForName` independently searches generated logo exports from the supplied name.

This separation keeps naming policy out of the rendering facade. A change to aliases, registry entries, or normalization should be made in the reference layer, not by adding special cases to this module.

### Component Loading And Caching

The Icon Library passes references to `iconOf`. The loading layer can obtain an icon from a generated set or a Lucide loader and caches the resulting component by serialized reference. References that include presentation properties can be wrapped so size, color, and mark-specific properties are applied consistently when rendered.

The Icon Library itself does not import individual generated icons. This allows the generated library and on-demand Lucide loading strategy to evolve without changing callers.

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Library as Icon Library
    participant Refs as Icon References
    participant Loader as Icon Loading
    participant Set as Generated or Lucide Set
    Caller->>Library: Request icon name
    Library->>Refs: Resolve reference and variant
    Refs-->>Library: Icon reference or null
    Library->>Loader: Load component from reference
    Loader->>Set: Load on demand when needed
    Set-->>Loader: Component or unavailable
    Loader-->>Library: Component or null
    Library-->>Caller: Component or defined fallback
```

### Brand Logo Discovery

Brand discovery is name-based and bounded. The resolver tokenizes the name on non-alphanumeric characters, examines up to three-word windows, and checks generated exports such as `AcmeLogoIcon`. It returns the first matching component and otherwise returns `null`.

This behavior makes names such as a product name, company name, or multi-word vendor name eligible for logo discovery without requiring a separate mapping table in the Icon Library.

## Fallback Semantics

Fallback behavior is part of the module’s user-interface contract:

- `resolveIcon` is total and always returns an `IconComponent`.
- Design resolution falls back to the generated `FileIcon`.
- Brand resolution falls back to the Lucide `file-text` icon.
- `findIcon` is partial and returns `null` instead of a fallback.
- `brandLogoForName` is partial and returns `null` when a logo cannot be inferred.
- The separate dynamic-icon registry uses its own globe fallback for missing or unknown brand names; that behavior belongs to the registry facade, not to `resolveIcon`.

The distinction prevents inconsistent empty states: required chat affordances get a stable fallback, while optional decorative consumers can detect that no icon exists.

## Administrator Picker Flow

The curated options connect persistence, administration, and chat rendering through the same key space.

```mermaid
flowchart TD
    Admin["Administrator"] --> Picker["Slash-Command Picker"]
    Picker --> Option["IconOption key and label"]
    Option --> Store["chat_admin_slash_commands.icon_name"]
    Store --> Chat["Chat Chip or Autocomplete"]
    Chat --> Resolve["resolveIcon"]
    Resolve --> Render["Rendered Icon"]
```

The important invariant is that every curated `key` is an icon name understood by the same resolver used at display time. This avoids picker values that save successfully but display a different fallback in chat.

## Usage Guidance

Choose the API according to the desired absence behavior:

| Need | Recommended API |
| --- | --- |
| Always render an icon for a chat chip, row, or picker value | `resolveIcon` |
| Render a logo only when a recognizable brand exists | `brandLogoForName` |
| Render a design icon only when the name is explicitly supported | `findIcon` |
| Populate the admin slash-command dropdown | `ICON_OPTIONS` |

When introducing a new icon option:

1. Verify that the key is available to the generated icon set, registry, or supported alias path.
2. Keep the persisted key kebab-case.
3. Add a human-readable label that describes the visual meaning rather than the implementation name.
4. Confirm that `resolveIcon` renders the selected key in the same variant used by the chat surface.
5. Prefer updating the icon registry or reference definitions when the issue is name mapping, rather than adding lookup logic here.

## Dependency Boundaries

The Icon Library depends on two internal utility areas from the OpenFrame frontend core library:

- **Icon references** provide `iconRefFor` and `brandLogoRefForName`, including normalization, aliases, registry lookup, design-versus-brand policy, and Lucide eligibility.
- **Icon loading** provides `iconOf`, `lucideIcon`, and `setIcon`, including generated-set lookup, on-demand Lucide loading, presentation-property handling, and caching.

The consuming repository pins the frontend core artifact through the package URL `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The source implementation documented here comes from the linked library commit above; consumers should verify behavior against the version used by their application when changing icon data or generated exports.

## Maintenance Considerations

- Keep this module as a facade. Do not duplicate alias, normalization, or registry rules here.
- Preserve the total nature of `resolveIcon`; chat surfaces rely on its fallback guarantee.
- Preserve the nullable nature of `findIcon` and `brandLogoForName`; callers use `null` to distinguish “not available” from a fallback glyph.
- Treat `ICON_OPTIONS` as a curated product surface, not a replacement for the full generated icon library.
- When changing generated icon names, update the source registry or generated set and then validate both picker rendering and chat rendering.
- Keep source-level documentation and option labels aligned with the persisted `icon_name` convention.

## Source Reference

- [`icon-library.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/icon-library.tsx)
