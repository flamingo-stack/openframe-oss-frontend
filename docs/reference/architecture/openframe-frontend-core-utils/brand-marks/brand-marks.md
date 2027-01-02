# Brand Marks

The Brand Marks module is a small, centralized branding utility supplied by the OpenFrame Frontend Core library. It provides a registry of inline SVG brand silhouettes and converts a named brand into a CSS-compatible `data:` URI. The frontend uses this module when a brand mark must be rendered without shipping separate image files or duplicating SVG definitions across consuming applications.

The implementation is defined in [`brand-marks.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/brand-marks.ts) in the OpenFrame OSS Library. This repository consumes it through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose and Scope

Brand Marks has two responsibilities:

- Maintain the canonical SVG source for supported technology and service brands.
- Resolve a brand name case-insensitively and encode its SVG as a URI suitable for CSS masking.

It does not fetch remote assets, choose colors, perform image loading, or provide a React or Vue component. Rendering and tinting remain the responsibility of the caller, normally through CSS `mask-image` and `-webkit-mask-image`.

## Module Architecture

Brand Marks is intentionally organized as a registry-plus-adapter utility. `BRAND_MARK_SVGS` is the source registry, while `brandMarkDataUri` is the safe presentation boundary used by consumers.

```mermaid
flowchart LR
    Consumer["Frontend Consumer"] --> Resolver["brandMarkDataUri(name)"]
    Resolver --> Normalize["Lowercase Name"]
    Normalize --> Registry["BRAND_MARK_SVGS"]
    Registry --> SVG["Inline SVG String"]
    SVG --> Encode["encodeURIComponent"]
    Encode --> URI["data:image/svg+xml URI"]
    URI --> CSS["CSS mask-image"]
```

### Responsibilities by Component

| Component | Type | Responsibility |
|---|---|---|
| `BRAND_MARK_SVGS` | `Record<string, string>` | Maps lowercase brand identifiers to inline SVG strings. |
| `BrandMarkName` | Type alias | Infers the supported brand-name union from the registry keys. |
| `brandMarkDataUri` | Function | Normalizes a lookup name, resolves the SVG, and returns an encoded data URI or an empty string. |

## Supported Brand Registry

The registry currently contains these lowercase keys:

- `amazonwebservices`
- `datadog`
- `git`
- `github`
- `gnubash`
- `googlecloud`
- `grafana`
- `ibm`
- `kubernetes`
- `linux`
- `microsoft`
- `openstack`
- `oracle`
- `perforce`
- `postgresql`
- `redhat`
- `slack`
- `splunk`
- `supabase`
- `vicarius`
- `vmware`

Each entry is an SVG string with an SVG root, a `viewBox`, an accessible `<title>`, and vector path or shape data. Most entries are designed as monochrome silhouettes for tinting. Consumers should not assume that every future or existing entry has identical dimensions or internal SVG structure; the registry is the authority for the asset content.

## Public API

### `BRAND_MARK_SVGS`

```typescript
export const BRAND_MARK_SVGS: Record<string, string>
```

The registry is keyed by lowercase names. Values are complete SVG documents represented as strings, rather than file paths or imported image modules. Keeping the assets inline makes them available synchronously and avoids a network request for the mark itself.

Although the public declaration uses `Record<string, string>`, the keys also determine the `BrandMarkName` type. Use the registry keys as the canonical identifiers when constructing typed application data.

### `BrandMarkName`

```typescript
export type BrandMarkName = keyof typeof BRAND_MARK_SVGS
```

`BrandMarkName` is derived from the object rather than maintained as a second list. Adding a new registry key therefore expands the type automatically, while removing a key removes it from the inferred union.

### `brandMarkDataUri`

```typescript
export function brandMarkDataUri(name: string): string
```

The function performs the following operations:

1. Converts the supplied name to lowercase.
2. Looks up the normalized name in `BRAND_MARK_SVGS`.
3. Returns an empty string when no matching mark exists.
4. URI-encodes the complete SVG with `encodeURIComponent`.
5. Prefixes the result with `data:image/svg+xml,`.

The function does not trim whitespace, apply aliases, validate arbitrary SVG input, or throw for an unknown name. Callers that accept user-entered or external brand identifiers should normalize or map those values before calling the function.

## Lookup and Encoding Flow

```mermaid
flowchart TD
    Start["Caller provides a brand name"] --> Lower["Convert name to lowercase"]
    Lower --> Lookup{"Known registry key?"}
    Lookup -->|"No"| Empty["Return empty string"]
    Lookup -->|"Yes"| Read["Read SVG string"]
    Read --> Encode["URI-encode SVG"]
    Encode --> Prefix["Add data:image/svg+xml prefix"]
    Prefix --> Result["Return CSS-ready URI"]
```

The lookup is case-insensitive because the function lowercases the input. For example, `GitHub`, `GITHUB`, and `github` resolve to the same registry entry. Case normalization does not make otherwise different identifiers equivalent; `amazon web services` and `amazonwebservices` are different inputs, and only the latter is registered.

## CSS Integration

The returned URI is intended to be used as a mask source. A caller supplies the visible color separately, which allows one SVG silhouette to work across themes and states.

```css
.brand-mark {
  background-color: currentColor;
  mask-position: center;
  mask-repeat: no-repeat;
  mask-size: contain;
  -webkit-mask-position: center;
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-size: contain;
}
```

```typescript
const markUri = brandMarkDataUri('Kubernetes')

const style = markUri
  ? {
      maskImage: `url(${markUri})`,
      WebkitMaskImage: `url(${markUri})`,
    }
  : undefined
```

The empty-string result is useful for conditional rendering: callers can omit the mark or select a fallback icon rather than attempting to load an invalid asset. A caller should not construct a CSS `url()` value for an unresolved name unless its styling layer explicitly handles the empty result.

## Data and Security Boundaries

The SVG data is statically authored in the library source. `brandMarkDataUri` does not make network requests and does not interpolate caller-provided content into the SVG; the caller provides only a registry key. URI encoding ensures that SVG characters are represented safely inside the data URI.

The function is not a general-purpose SVG sanitizer. If an application adds dynamic SVG content outside this registry, that content requires its own validation and sanitization policy before it is placed in CSS or markup.

## Runtime Characteristics

- **Lookup cost:** Constant-time property lookup after lowercasing.
- **Allocation:** Each successful call creates a new encoded URI string.
- **I/O:** None; all marks are bundled with the library.
- **Failure behavior:** Unknown names return `''`; no exception is raised by the lookup path for a normal string input.
- **Caching:** The module does not cache encoded results. Repeated calls for the same mark may be memoized by a caller if profiling shows that URI construction is on a hot path.
- **Rendering:** The module returns data, not a rendered element. Layout, dimensions, color, accessibility context, and fallback behavior belong to the consuming UI.

## Extension and Maintenance Workflow

To add a brand mark, maintainers should:

1. Add a lowercase canonical key to `BRAND_MARK_SVGS`.
2. Add the complete SVG string as the value.
3. Preserve the SVG `viewBox` and accessible title supplied by the asset source.
4. Confirm that the silhouette works with CSS masking and the consuming backgrounds.
5. Verify that the inferred `BrandMarkName` includes the new key.
6. Test both a canonical lowercase lookup and a mixed-case lookup.
7. Test an unknown key and confirm that the result is the empty string.

To remove or rename a key, update consumers at the same time. Because `BrandMarkName` is inferred from the registry, a removal can produce compile-time failures in typed callers, but string-based callers still require runtime testing.

## Component Interaction Summary

```mermaid
sequenceDiagram
    participant UI as "UI Component"
    participant Util as "Brand Marks Utility"
    participant Registry as "SVG Registry"
    participant CSS as "CSS Renderer"
    UI->>Util: Request brandMarkDataUri(name)
    Util->>Util: Lowercase name
    Util->>Registry: Resolve registry key
    alt Mark exists
        Registry-->>Util: Return SVG string
        Util->>Util: Encode SVG and add data URI prefix
        Util-->>UI: Return URI
        UI->>CSS: Set mask-image and color
        CSS-->>UI: Render tinted silhouette
    else Mark is missing
        Registry-->>Util: No value
        Util-->>UI: Return empty string
        UI->>UI: Render fallback or omit mark
    end
```

## Dependency and Ownership Context

Brand Marks is not implemented locally in the application repository. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend consumes the pinned package reference recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The source link at the beginning of this document points to the library revision represented by the provided component snapshot. When behavior, supported names, or SVG assets change, inspect the library source and update consumers against the package version used by the application.

## Testing Guidance

Focused tests should cover behavior rather than the large SVG path literals:

- A known lowercase key returns a string beginning with `data:image/svg+xml,`.
- A mixed-case key resolves to the same URI as its lowercase form.
- An unknown key returns `''`.
- The encoded result can be assigned to both standard and WebKit mask-image properties.
- Each registry value remains a complete SVG string with the expected root metadata.

When testing snapshots, avoid asserting unnecessarily large encoded strings unless the test is specifically protecting an asset change. Prefer checking registry membership, URI shape, and representative SVG metadata.

## Summary

Brand Marks centralizes a finite set of technology and service SVGs and exposes a minimal, synchronous API for CSS-based rendering. The registry provides the canonical assets, the inferred type keeps typed identifiers aligned with that registry, and `brandMarkDataUri` handles case-insensitive lookup plus URI encoding. Unknown names fail softly, allowing consuming interfaces to provide a fallback without introducing network or asset-loading complexity.
