# Vendor Tag

The Vendor Tag module provides a compact, consistent visual treatment for vendor classifications, pricing models, selection sources, and platform capabilities. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module exposes `VendorTag`, its loading placeholder behavior, the `VendorTagProps` contract, and `VendorClassificationIcon`. It does not fetch data or perform mutations. Instead, it converts a caller-provided tag type, optional label, and optional accent color into a styled presentation.

## Module Location And Ownership

- **Source file:** `openframe-frontend-core/src/components/vendor-tag.tsx`
- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned dependency used by this repository:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Verified source:** [Vendor Tag implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/vendor-tag.tsx)

## Responsibilities

The module has five main responsibilities:

1. Render a bordered, non-wrapping vendor tag with the shared OpenFrame design tokens.
2. Map semantic tag types to labels and icons.
3. Resolve vendor classifications through the shared classification configuration rather than duplicating classification metadata.
4. Render a structurally equivalent skeleton while the surrounding loading scope is active.
5. Preserve layout space when a tag is marked hidden by using visual invisibility instead of removing the element from layout.

The module is intentionally presentation-only. The caller owns the source of the vendor classification, the decision to show a tag, and any interaction associated with the surrounding vendor card or list.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Vendor Feature Or Page"] --> VendorTag["VendorTag"]
    VendorTag --> LoadingScope["useLoadingScope"]
    VendorTag --> TypeMapper["Tag Type Mapping"]
    TypeMapper --> ClassificationTag["classificationTag"]
    ClassificationTag --> ClassificationConfig["vendorClassificationCopy"]
    ClassificationTag --> ClassificationIcon["VendorClassificationIcon"]
    ClassificationIcon --> IconResolver["resolveIcon"]
    VendorTag --> Skeleton["VendorTagSkeleton"]
    Skeleton --> LoadingPrimitives["MediaSkeleton And TextLineSkeleton"]
    VendorTag --> DesignTokens["OpenFrame Design Tokens"]
```

`VendorTag` is the public rendering entry point. Most tag types are mapped locally, while classification-oriented types delegate to `classificationTag`. `VendorClassificationIcon` is responsible for the classification icon's shape, size, tone, and optional accent tint.

## Public API

### VendorTagProps

`VendorTagProps` defines the input contract for `VendorTag`:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `VendorTagType` | Required | Semantic tag kind to render. |
| `text` | `string` | Type-dependent | Optional label override. |
| `className` | `string` | `''` | Additional classes applied to the tag frame. |
| `size` | `'sm' \| 'md'` | `'md'` | Controls horizontal and vertical padding. |
| `hidden` | `boolean` | `false` | Applies visual invisibility while retaining layout space. |
| `accentColor` | `string` | Not set | Overrides the background color of an accent classification icon tile. |

The accepted `type` values are:

- **Classification and lifecycle:** `open-source`, `commercial`, `classification`, `openframe_selected`, `openframe_connect`, `openframe_shipped`
- **Selection state:** `ai`, `manual`, `placeholder`
- **Pricing:** `free`, `freemium`, `paid`, `enterprise`
- **Platform capability:** `api`, `data`, `k8s`, `secured`
- **Recommendation:** `recommended`

The implementation also has a fallback path for an unrecognized value at runtime. TypeScript callers should use the declared union rather than relying on that fallback.

### VendorTag

`VendorTag` accepts `VendorTagProps` and returns the rendered tag or its loading representation. Its output always uses the shared frame classes:

- Flex alignment with a small icon-to-label gap.
- No label wrapping.
- Rounded border and OpenFrame border and background tokens.
- A semibold `text-h5` label.
- Small and medium padding variants.

The visual structure is the same for all tag types, although the icon and text color vary by semantic meaning.

### VendorClassificationIcon

`VendorClassificationIcon` accepts the following properties:

| Property | Type | Description |
| --- | --- | --- |
| `classification` | `string` | Server-provided classification value used to look up copy and icon metadata. |
| `accentColor` | `string` | Optional color for an accent license tile. |
| `className` | `string` | Additional classes on the icon or icon tile. |

If the classification has no configured icon, the component returns no visible icon. Otherwise, it resolves the configured icon by name through `resolveIcon` and renders it on demand.

## Tag Type Behavior

### Classification Tags

The following tag types use the shared vendor classification configuration:

| Tag type | Classification value | Label behavior |
| --- | --- | --- |
| `open-source` | `open_source` | Uses the explicit `text`, an OpenFrame one-word value, the configured label, or formatted classification text. |
| `commercial` | `commercial` | Uses the explicit `text`, the configured label, or formatted classification text. |
| `classification` | Lowercased `text` | Treats the supplied text as the classification value. |
| `openframe_selected` | `openframe_selected` | Uses the explicit text or configured classification copy. |
| `openframe_connect` | `openframe_connect` | Uses the explicit text or configured classification copy. |
| `openframe_shipped` | `openframe_shipped` | Uses the explicit text or configured classification copy. |

Lifecycle classifications receive the warning text token `text-ods-warning`. OpenFrame classifications can use a one-word label from the shared copy configuration. Classification icons are not hard-coded in `VendorTag`; their names and tones come from the classification configuration.

### Selection State Tags

- `placeholder` displays `Placeholder` with a sparkle icon and primary text.
- `ai` displays `AI Selected` with a sparkle icon and primary text.
- `manual` displays `Manually Selected` with a hand icon and secondary text.

These tags describe how a vendor choice was made rather than what the vendor sells.

### Pricing Tags

- `free` displays `Free` by default with an accent dollar marker.
- `freemium` displays `Freemium` by default with an accent dollar marker.
- `paid` displays `Paid` by default with a neutral dollar icon.
- `enterprise` displays `Enterprise` by default with an accent `E` marker.

The `text` property replaces each default label without changing the icon treatment.

### Platform Capability Tags

- `api` displays `API` by default with a plug icon.
- `data` displays `Data` by default with a database icon.
- `k8s` displays `K8s` by default with a boxes icon.
- `secured` displays `Secured` by default with a shield-check icon.

These tags use a neutral icon tile and are intended to communicate supported platform characteristics.

### Recommendation Tag

`recommended` displays `Recommended` by default with an accent star marker. A custom `text` value changes only the label.

## Classification Icon Rendering

Classification icon rendering is driven by `vendorClassificationCopy(classification)`:

1. Read the classification's shared copy and icon configuration.
2. Return no icon when the classification is unknown or has no icon.
3. Resolve the icon component by its configured name through `resolveIcon`.
4. Render non-license groups as a bare icon.
5. Render license groups inside a small `h-4 w-4` tile.
6. Apply the configured tone to the icon.
7. Apply `accentColor` only when the license icon uses the accent tone.

The distinction between bare icons and license tiles keeps OpenFrame and lifecycle marks visually lightweight while giving licensing information a consistent badge surface.

```mermaid
flowchart LR
    Value["Classification Value"] --> Lookup["vendorClassificationCopy"]
    Lookup --> HasIcon{{"Configured Icon?"}}
    HasIcon -->|"No"| Empty["No Icon"]
    HasIcon -->|"Yes"| Resolve["resolveIcon By Name"]
    Resolve --> Group{{"License Group?"}}
    Group -->|"No"| Bare["Bare Tone-Aware Icon"]
    Group -->|"Yes"| Tile["Icon Tile"]
    Tile --> Accent{{"Accent Tone?"}}
    Accent -->|"Yes"| Tint["Apply Optional Accent Color"]
    Accent -->|"No"| Neutral["Use Border Tile"]
```

## Loading Behavior

`VendorTag` calls `useLoadingScope()` to determine whether the surrounding vendor content is being read. When the scope is loading, it returns `VendorTagSkeleton` instead of calculating tag-specific content.

The skeleton deliberately mirrors the production frame:

- It uses the same border, background, spacing, and size classes.
- It contains a small media skeleton for the icon position.
- It contains a text-line skeleton with the same `h5` type step as the final label.
- It is marked `aria-hidden` because it is decorative loading feedback rather than vendor information.

The `hidden` prop is still respected during loading. The skeleton receives an `invisible` class, preserving the tag's layout footprint without presenting the placeholder visually.

```mermaid
sequenceDiagram
    participant Host as "Vendor Surface"
    participant Tag as "VendorTag"
    participant Scope as "Loading Scope"
    participant Config as "Classification Config"
    participant View as "Rendered Tag"
    Host->>Tag: Render props
    Tag->>Scope: Read loading state
    alt Loading
        Scope-->>Tag: true
        Tag-->>View: Render matching skeleton
    else Ready
        Scope-->>Tag: false
        Tag->>Config: Resolve classification when required
        Config-->>Tag: Label and icon metadata
        Tag-->>View: Render label and icon
    end
```

## Styling And Layout

The frame is defined by `VENDOR_TAG_FRAME_CLASS` and size-specific padding:

| Size | Padding |
| --- | --- |
| `sm` | `px-2 py-1` |
| `md` | `px-2.5 py-1.5` |

The tag uses `whitespace-nowrap`, so long custom labels can overflow their available container. Consumers should provide an appropriate layout or label length rather than assuming the component truncates text.

Icon boxes use a consistent `h-4 w-4` footprint. The icon itself is generally rendered at 10 pixels, while resolved classification icons can use 12 or 16 pixels depending on their group.

The `hidden` property adds `invisible`, not `hidden`. This means the tag remains in normal layout flow and continues to occupy space. Use it when stable alignment is important. Use conditional rendering in the parent when the tag should not affect layout.

## Data Flow And Dependencies

```mermaid
flowchart TD
    Props["VendorTagProps"] --> Switch["Tag Type Switch"]
    Switch --> Direct["Direct Label And Icon"]
    Switch --> Classification["Classification Mapping"]
    Classification --> Copy["vendorClassificationCopy"]
    Classification --> Format["formatClassification Fallback"]
    Copy --> Icon["VendorClassificationIcon"]
    Icon --> Resolver["resolveIcon"]
    Props --> Layout["Frame And Size Classes"]
    Loading["useLoadingScope"] --> SkeletonPath["VendorTagSkeleton"]
    SkeletonPath --> SkeletonParts["MediaSkeleton And TextLineSkeleton"]
```

The module imports these shared pieces:

- `cn` combines conditional class names.
- `formatClassification` provides title-style fallback text for unknown classification values.
- `vendorClassificationCopy` supplies classification labels, groups, words, icon names, and tones.
- `resolveIcon` loads configured named icons without coupling this module to every concrete icon component.
- `MediaSkeleton` and `TextLineSkeleton` provide loading primitives.
- `useLoadingScope` coordinates loading presentation with the host surface.
- Lucide icons provide the fixed icons used for selection, pricing, and platform capability tags.

## Usage Patterns

### Render A Fixed Semantic Tag

```tsx
<VendorTag type="recommended" />
<VendorTag type="paid" text="Per technician" size="sm" />
<VendorTag type="secured" />
```

### Render A Classification Tag With A Host Accent

```tsx
<VendorTag
  type="open-source"
  text="Open Source"
  accentColor={vendorAccentColor}
/>
```

`accentColor` affects the accent classification icon tile when the shared classification metadata identifies an accent-toned license icon. It does not recolor the entire tag frame.

### Preserve Space While Hiding A Tag

```tsx
<VendorTag type="recommended" hidden />
```

This is useful when neighboring vendor cards should keep stable alignment while recommendation metadata is unavailable.

## Integration Guidance

### Choosing A Tag Type

Prefer the most specific semantic type available. Use pricing types for cost model information, selection types for provenance, capability types for technical support, and classification types for server-defined vendor taxonomy. Avoid using arbitrary `type` strings in TypeScript code because the public union communicates the supported visual vocabulary.

### Supplying Custom Text

Use `text` when the caller has a context-specific label or a localized label. For classification tags, an explicit text value takes precedence over configured copy except where `classification` uses the value as the lookup key. For fixed semantic tags, custom text changes the visible label but not the icon or tone.

### Using Accent Colors

Pass `accentColor` only when the host surface has a meaningful accent color, such as a vendor card hover accent. The color is applied to an accent license icon tile through an inline style. Other icon groups and neutral tiles retain their design-token colors.

### Loading Scope Requirements

Place `VendorTag` inside the appropriate loading scope when its surrounding vendor data is asynchronous. The component does not accept an explicit `loading` prop. Its loading state is inherited from `useLoadingScope`.

## Accessibility And Semantics

The component's output is a visual tag container with a text label. It does not add a link, button behavior, tooltip, or interactive event handling. If the surrounding vendor surface is interactive, the parent should own the interactive semantics and ensure the tag does not create a misleading separate control.

The loading skeleton is hidden from assistive technology. The final label remains available as ordinary text. Icon-only details are supplementary because every supported fixed tag also exposes a visible label, while unknown classifications can render text without an icon.

## Edge Cases

- **Unknown classification:** The classification icon is omitted, and the label falls back to formatted classification text.
- **Missing `text` for `classification`:** The lookup value becomes an empty string, so the result follows the unknown-classification fallback behavior.
- **Missing icon configuration:** `VendorClassificationIcon` returns no icon without failing the tag.
- **Unknown runtime tag type:** The fallback displays the supplied `type` or `text` and no icon. This path is defensive because the TypeScript contract rejects unknown values.
- **Hidden loading state:** The skeleton is rendered but made invisible, preserving layout space.
- **Long labels:** The frame does not wrap or truncate labels. The parent layout must account for available width.

## Maintenance Notes

When adding a new fixed tag type, update the `VendorTagProps` union and the single tag-content switch together. Define its default label, icon treatment, and text tone explicitly. When adding a classification, update the shared vendor classification configuration rather than hard-coding its icon or label in this module.

Keep the loading frame synchronized with the production frame. Changes to `VENDOR_TAG_FRAME_CLASS`, `VENDOR_TAG_SIZE_CLASS`, or `VENDOR_TAG_LABEL_TYPE` should be reflected in both the final tag and `VendorTagSkeleton` so loading does not cause layout shifts.

The implementation is owned by the shared library, not by this application repository. Changes should therefore be made and reviewed in the verified [shared Vendor Tag source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/vendor-tag.tsx), then consumed through the repository's pinned package version.
