# Utils Brand Marks

The Utils Brand Marks module centralizes monochrome SVG brand silhouettes and exposes a small lookup helper for converting those silhouettes into CSS-compatible data URIs. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications that need consistently named, tintable brand marks without bundling separate copies of each SVG.

The implementation is maintained in the [brand-marks.ts source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/brand-marks.ts) in the OpenFrame OSS Library.

## Purpose and Scope

Utils Brand Marks has two responsibilities:

- Maintain the supported brand SVG markup in one exported registry.
- Resolve a brand name case-insensitively and encode the matching SVG as a `data:image/svg+xml` URI for CSS masking.

The module does not render a React component, fetch assets, apply CSS, or perform network requests. Consumers decide how to use the returned URI, typically as the value of `mask-image` or `-webkit-mask-image`.

## Architecture Overview

The module is a static utility boundary: callers provide a brand name, the registry supplies the corresponding SVG, and the helper returns either an encoded URI or an empty string when the name is not registered.

```mermaid
flowchart LR
    App["Application or UI component"] --> Helper["brandMarkDataUri(name)"]
    Helper --> Normalize["Lowercase lookup"]
    Normalize --> Registry["BRAND_MARK_SVGS"]
    Registry --> Encode["encodeURIComponent(svg)"]
    Encode --> DataUri["CSS data URI"]
    Registry --> Missing["No matching key"]
    Missing --> Empty["Empty string"]
```

## Exported API

### `BRAND_MARK_SVGS`

`BRAND_MARK_SVGS` is a `Record<string, string>` containing inline SVG documents keyed by lowercase brand identifiers. Each entry stores SVG markup as a string. The SVGs generally use a `24` by `24` view box and a monochrome path suitable for tinting through a CSS mask.

The registry currently contains these keys:

| Key | Brand represented |
| --- | --- |
| `amazonwebservices` | Amazon Web Services |
| `datadog` | Datadog |
| `git` | Git |
| `github` | GitHub |
| `gnubash` | GNU Bash |
| `googlecloud` | Google Cloud |
| `grafana` | Grafana |
| `ibm` | IBM |
| `kubernetes` | Kubernetes |
| `linux` | Linux |
| `microsoft` | Microsoft |
| `openstack` | OpenStack |
| `oracle` | Oracle |
| `perforce` | Perforce |
| `postgresql` | PostgreSQL |
| `redhat` | Red Hat |
| `slack` | Slack |
| `splunk` | Splunk |
| `supabase` | Supabase |
| `vicarius` | Vicarius |
| `vmware` | VMware |

The registry values are public data. Consumers should use the exported keys rather than duplicating SVG markup in application code.

### `BrandMarkName`

`BrandMarkName` is a TypeScript key type derived from `BRAND_MARK_SVGS`. It represents the set of brand names known at compile time and can be used to constrain typed callers or configuration values.

Because `brandMarkDataUri` accepts a general `string`, runtime data can still be passed to the helper. Values that do not resolve to a registered key produce an empty string.

### `brandMarkDataUri(name)`

The helper has the following behavior:

1. Converts `name` to lowercase.
2. Looks up the normalized name in `BRAND_MARK_SVGS`.
3. Returns an empty string when no SVG is registered.
4. Otherwise, URI-encodes the complete SVG with `encodeURIComponent`.
5. Prefixes the encoded value with `data:image/svg+xml,`.

Conceptually, the result has this form:

```text
data:image/svg+xml,<encoded SVG markup>
```

The function does not trim whitespace, normalize punctuation, apply aliases, or throw for an unknown name. Case normalization is the only input normalization performed.

## Lookup and Encoding Flow

```mermaid
flowchart TD
    Start["Receive brand name"] --> Lower["Convert name to lowercase"]
    Lower --> Lookup["Read BRAND_MARK_SVGS[name]"]
    Lookup --> Found{{"SVG found?"}}
    Found -->|"Yes"| Encode["URI encode SVG markup"]
    Encode --> Prefix["Add data:image/svg+xml prefix"]
    Prefix --> ReturnUri["Return data URI"]
    Found -->|"No"| ReturnEmpty["Return empty string"]
```

## CSS Masking Model

The SVGs are intended for monochrome presentation and CSS tinting. The utility only creates the URI; the consuming view supplies dimensions, background color, and browser-specific mask properties.

```mermaid
sequenceDiagram
    participant View as UI view
    participant Utility as Utils Brand Marks
    participant Browser as Browser CSS engine
    View->>Utility: Request brandMarkDataUri(name)
    Utility-->>View: Return encoded SVG URI or empty string
    View->>Browser: Set mask-image and background color
    Browser-->>View: Render tinted brand silhouette
```

A typical integration pattern is:

```css
.brand-mark {
  background-color: currentColor;
  mask-image: var(--brand-mark-uri);
  mask-position: center;
  mask-repeat: no-repeat;
  mask-size: contain;
  -webkit-mask-image: var(--brand-mark-uri);
  -webkit-mask-position: center;
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-size: contain;
}
```

The CSS example illustrates the intended contract. It is not supplied by this module.

## Data and Asset Characteristics

- The assets are embedded in the JavaScript bundle as string literals.
- There is no runtime asset request or filesystem lookup.
- The lookup keys are lowercase and correspond to the registry entries.
- SVG markup remains inline until `brandMarkDataUri` encodes it.
- The returned URI can be assigned directly to a CSS custom property or style value.
- An empty return value is the module's unknown-brand signal; callers should avoid applying an empty mask or provide a fallback presentation.

The `vicarius` mark differs from the other entries in its source representation: it uses a `32` by `32` view box and contains gradients and SVG definitions. The helper treats it the same as every other registry value and encodes the full SVG without inspecting or transforming its contents.

## Usage Guidance

### Typed Registry Access

Use `BrandMarkName` when the brand is known at development time:

```typescript
import {
  BRAND_MARK_SVGS,
  brandMarkDataUri,
  type BrandMarkName,
} from '@flamingo-stack/openframe-frontend-core'

const name: BrandMarkName = 'github'
const svg = BRAND_MARK_SVGS[name]
const maskUri = brandMarkDataUri(name)
```

Use `brandMarkDataUri` directly for values originating from configuration, APIs, or user-selected data, and handle the empty-string result explicitly:

```typescript
const maskUri = brandMarkDataUri(configuredBrand)

if (maskUri) {
  element.style.setProperty('--brand-mark-uri', `url("${maskUri}")`)
}
```

The import path above reflects the published artifact boundary. The exact application bundler configuration determines whether the package root or another documented export path is used.

### Avoiding Duplicate Assets

Do not copy one of the SVG strings into a feature module. Referencing the registry keeps naming, accessibility titles, and asset updates centralized. If a new mark is required, add it to the library registry and update the derived `BrandMarkName` type automatically through the existing `keyof` relationship.

## Failure Modes and Edge Cases

| Input or condition | Result | Recommended consumer behavior |
| --- | --- | --- |
| Registered key in any letter case | Encoded SVG data URI | Apply the URI to the desired mask or image property. |
| Unknown key | Empty string | Render a generic fallback or omit the mark. |
| Empty string | Empty string | Treat it as unavailable. |
| Name with extra whitespace | Usually empty string unless whitespace is part of a key | Trim or validate external input before calling the helper if whitespace is possible. |
| Name with punctuation or an alias | Empty string unless it exactly matches a registry key after lowercasing | Map aliases in the caller or extend the registry deliberately. |

The function assumes that `name` is a string. TypeScript callers receive that guarantee from the signature; untyped callers should validate input before invocation.

## Security and Rendering Considerations

The helper encodes static SVG text from the trusted registry. It does not encode arbitrary caller-provided SVG markup. The input controls only which registry key is selected, so unknown names cannot inject markup into the returned URI.

Consumers should still follow their application's content-security and style policies when assigning data URIs. The utility does not sanitize, rewrite, or validate SVG content at runtime.

## Testing Considerations

Tests for integrations using Utils Brand Marks should cover:

- A known key returns a URI beginning with `data:image/svg+xml,`.
- Case-insensitive names resolve to the same registry entry.
- Unknown and empty names return `''`.
- The encoded output decodes to the original registry SVG.
- A consumer handles an unavailable mark without applying an invalid CSS mask.
- The `BrandMarkName` type rejects identifiers that are not registry keys at compile time.

The module itself is deterministic and side-effect free, so unit tests do not need a browser, network connection, or DOM environment.

## Dependency and Ownership Context

Utils Brand Marks is part of the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its only data dependency is the local SVG registry declared in the same source file. It does not depend on NATS, GraphQL, authentication state, application configuration, or other runtime services.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["@flamingo-stack/openframe-frontend-core"]
    Core --> BrandMarks["Utils Brand Marks"]
    BrandMarks --> SVG["Embedded SVG registry"]
```

The source implementation and any changes to the asset set belong in the OpenFrame OSS Library source file linked at the beginning of this document. Applications should consume the published library export rather than maintaining a parallel implementation.

## Maintenance Checklist

When changing Utils Brand Marks:

1. Keep registry keys lowercase and stable.
2. Preserve valid SVG markup and the intended monochrome or mask-compatible behavior.
3. Add or update the corresponding `title` in the SVG when introducing a new mark.
4. Confirm that the derived `BrandMarkName` type exposes the intended key.
5. Verify known, unknown, mixed-case, and whitespace inputs.
6. Check both standard and WebKit mask properties in consuming UI integrations.
7. Update any consumer fallback behavior when adding a brand that changes supported product flows.
