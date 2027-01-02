# Named Icon

The Named Icon module provides the shared, non-React-facing icon pipeline used by OpenFrame applications. It converts an entity icon value into either a server-renderable icon component or MCP-compatible image metadata, while keeping icon lookup, theme handling, sizing, color substitution, and uploaded-image behavior consistent across surfaces.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its source is available in the [Named Icon source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/named-icon.ts).

## Purpose and Scope

Named Icon serves two related rendering paths:

- **Server-side icon rendering:** `loadNamedIcon` resolves a logical icon name to a generated icon or a Lucide icon and returns the component together with concrete drawing properties.
- **Image and protocol representation:** `entityIconImages` converts an uploaded image or named library icon into MCP `StandardIcon` records suitable for tools, prompts, resources, or results.
- **Theme normalization:** `namedIconTheme` accepts a requested theme and applies the module's dark-theme fallback policy.
- **Stable endpoint construction:** `namedIconImageUrl` builds the absolute or relative icon endpoint URL without introducing duplicate trailing slashes.

The module is intentionally independent of React rendering at its public boundary. It imports React types for component typing, but its server-rendering path reduces icon trees to host elements when a dynamically loaded Lucide icon uses wrappers such as `forwardRef`.

## Architecture Overview

```mermaid
flowchart LR
    EntityValue["Entity Icon Value"] --> ImagePath["entityIconImages"]
    ImagePath --> UploadImage["Uploaded Image URL"]
    ImagePath --> LibraryImages["Light and Dark Icon URLs"]
    LibraryImages --> IconEndpoint["Host Icon Endpoint"]

    IconName["Icon Name"] --> NamePath["loadNamedIcon"]
    NamePath --> IconRef["iconRefFor"]
    IconRef --> GeneratedSet["Generated Icon Loader"]
    IconRef --> LucideSet["Lucide Dynamic Loader"]
    GeneratedSet --> LoadedResult["Loaded Named Icon"]
    LucideSet --> HostTree["Plain SVG Host Tree"]
    HostTree --> LoadedResult
```

The module centralizes the rule that a logical icon name must resolve through `iconRefFor`. This prevents the endpoint representation and the server-rendered representation from developing separate name-to-icon mappings.

## Core Contracts

### Named Icon Properties

`NamedIconProps` extends the generated icon loader properties with optional `secondaryColor` and `tertiaryColor` values. These additional colors support marks composed of multiple visual parts.

`LoadedNamedIcon` contains:

- `Icon`, a component representing the resolved icon.
- `props`, the size and color properties with which that component must be drawn.

A failed lookup returns `null`. This occurs when the input name is absent, the name has no recognized icon reference, or a referenced dynamic loader is unavailable.

### Standard Icon

`StandardIcon` models the MCP icon shape exposed by `entityIconImages`:

- `src` identifies the image.
- `mimeType` describes the image format when known.
- `sizes` describes advertised dimensions.
- `theme` identifies whether the image is intended for a light or dark host surface.

For library icons, the module advertises a 96 by 96 pixel image and emits one record for each supported host theme. Uploaded images retain their original URL and receive a MIME type only when their file extension is recognized.

## Server-Side Loading Flow

`loadNamedIcon` accepts an icon name and a drawing context containing `size` and `color`. It resolves the name once, then chooses one of two loading strategies.

```mermaid
flowchart TD
    Start["Start with icon name"] --> Resolve["Resolve with iconRefFor"]
    Resolve --> HasSet{{"Generated set?"}}
    HasSet -->|"Yes"| ImportGenerated["Load generated icon loader"]
    ImportGenerated --> SetLoader{{"Loader available?"}}
    SetLoader -->|"No"| Missing["Return null"]
    SetLoader -->|"Yes"| GeneratedProps["Build generated icon props"]
    GeneratedProps --> Result["Return component and props"]

    HasSet -->|"No"| HasLucide{{"Lucide name?"}}
    HasLucide -->|"Yes"| ImportLucide["Load Lucide dynamic icon"]
    ImportLucide --> LucideLoader{{"Loader available?"}}
    LucideLoader -->|"No"| Missing
    LucideLoader -->|"Yes"| PlainTree["Wrap icon as a plain host tree"]
    PlainTree --> Result
    HasLucide -->|"No"| Missing
```

### Generated Icon Sets

When the reference identifies a generated icon set, the function dynamically imports the generated loader registry and selects the loader for the reference's set. The selected module is loaded only when requested. The resulting component receives properties from `propsOf`.

Color behavior depends on the reference:

- A one-color reference receives the caller's color for both primary and secondary color fields.
- An icon with its own colors preserves concrete hexadecimal or RGB values.
- CSS variables and `currentColor` cannot be resolved reliably outside a page, so those values are replaced with the caller's color.
- A reference without special color behavior receives the requested size and primary color unchanged.

### Lucide Icons

Lucide icons are loaded from `lucide-react` dynamic imports. Lucide components are commonly wrapped with `forwardRef`, but the server image renderer used by this path does not call that wrapper directly. The module therefore creates a small component that invokes the Lucide component and passes its result to `hostTree`.

`hostTree` recursively resolves the icon tree until host tags such as `svg` and `path` remain. It handles function components, wrapped components with a `render` function, nested wrappers, arrays, and child nodes. The helper is deliberately limited to icon trees, which are expected to be free of hooks.

## Image Representation Flow

`entityIconImages` accepts an `EntityIconValue` and an `iconsUrl` host endpoint. It prioritizes an uploaded URL over a library name.

```mermaid
flowchart TD
    Input["Entity Icon Value"] --> Upload{{"Uploaded URL present?"}}
    Upload -->|"Yes"| Extension["Inspect URL extension"]
    Extension --> Mime["Add known image MIME type"]
    Mime --> OneImage["Return one uploaded image"]
    Upload -->|"No"| Name{{"Library name present?"}}
    Name -->|"No"| Empty["Return empty list"]
    Name -->|"Yes"| BuildLight["Build light-theme endpoint URL"]
    Name -->|"Yes"| BuildDark["Build dark-theme endpoint URL"]
    BuildLight --> TwoImages["Return themed PNG records"]
    BuildDark --> TwoImages
```

### Uploaded Images

For an uploaded icon, the original URL becomes `src`. The extension is extracted from the URL path, excluding query parameters and fragments. The following extensions receive explicit MIME types:

| Extension | MIME Type |
| --- | --- |
| `png` | `image/png` |
| `jpg` | `image/jpeg` |
| `jpeg` | `image/jpeg` |
| `svg` | `image/svg+xml` |
| `webp` | `image/webp` |
| `gif` | `image/gif` |

Unknown extensions are still returned as images, but their `mimeType` is omitted. The function does not rewrite, validate, or proxy the uploaded URL.

### Library Images

For a named library icon, the function creates two records, one for `light` and one for `dark`. Each record:

- Uses `namedIconImageUrl` to append the encoded name and theme query parameter.
- Declares `image/png` as its MIME type.
- Advertises `96x96` in `sizes`.
- Carries the corresponding theme.

Because the resulting image may leave the page in an MCP result, callers must provide an absolute `iconsUrl` when an absolute image source is required.

## Theme Handling

`NamedIconTheme` has two values: `light` and `dark`. `namedIconTheme` accepts a nullable string and returns `light` only for the exact value `light`; every other value, including `null`, `undefined`, and arbitrary strings, becomes `dark`.

This fallback matches the module's assumption that chat surfaces are dark by default. It also prevents unsupported theme values from producing an invalid endpoint request.

```mermaid
flowchart LR
    ThemeInput["Requested theme"] --> ExactLight{{"Exactly light?"}}
    ExactLight -->|"Yes"| Light["Use light"]
    ExactLight -->|"No"| Dark["Use dark"]
```

## URL Construction

`namedIconImageUrl` removes trailing slashes from `iconsUrl`, URL-encodes the icon name, and appends the theme query parameter:

```text
<iconsUrl>/<encoded-name>?theme=<light-or-dark>
```

The function does not add a protocol or otherwise normalize the host. URL responsibility remains with the caller, which is important when the same helper is used for in-page rendering and externally consumed MCP payloads.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller
    participant NamedIcon
    participant IconRefs
    participant Loader
    participant Renderer

    Caller->>NamedIcon: loadNamedIcon(name, size, color)
    NamedIcon->>IconRefs: iconRefFor(name)
    IconRefs-->>NamedIcon: generated or Lucide reference
    NamedIcon->>Loader: dynamically import selected icon
    Loader-->>NamedIcon: icon component
    NamedIcon->>Renderer: resolve component tree when needed
    Renderer-->>Caller: loaded icon and drawing props
```

The image path follows a separate interaction model: the caller supplies an entity value and host endpoint, and the module returns protocol records without loading the icon component. This separation avoids unnecessary JavaScript loading when a consumer only needs image metadata.

## Dependency Boundaries

The module depends on the following contracts:

- `IconRef` and `iconRefFor` provide the canonical logical-name mapping.
- Generated icon loaders provide the named icon component sets.
- `lucide-react/dynamicIconImports` provides lazy Lucide loaders.
- `EntityIconValue` describes either an uploaded icon URL or a library icon name.
- `LoadedIconProps` supplies the base drawing properties used by generated icons.

```mermaid
flowchart TD
    NamedIcon["Named Icon"] --> IconReferences["Icon Reference Resolver"]
    NamedIcon --> GeneratedLoaders["Generated Icon Loaders"]
    NamedIcon --> LucideImports["Lucide Dynamic Imports"]
    NamedIcon --> EntityValueType["Entity Icon Value Type"]
    NamedIcon --> LoadedPropsType["Loaded Icon Props Type"]
```

The implementation belongs to the OpenFrame OSS Library rather than this repository. OpenFrame OSS Frontend consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package version recorded for the application.

## Operational Considerations

### Missing Icons

Consumers should treat `null` from `loadNamedIcon` and an empty array from `entityIconImages` as normal missing-icon outcomes. Neither function throws for an absent logical name or missing dynamic loader.

### Color Portability

A color expressed as a CSS variable or `currentColor` is meaningful in a browser page but is not portable to a server-generated image. The module intentionally substitutes the caller's concrete color in that situation. Callers that require a custom generated color should pass a concrete CSS color value.

### URL Safety and Encoding

Icon names are passed through `encodeURIComponent`, so names containing spaces, slashes, or other URL-significant characters do not alter the endpoint path. The endpoint host itself is not escaped or validated by this module and must be configured by the caller.

### Lazy Loading

Both generated icon sets and Lucide icons are dynamically imported. Applications should expect the first request for a particular icon family to involve asynchronous module loading. The returned promise should be awaited before attempting to render the result.

## Testing and Maintenance Guidance

Changes to this module should preserve the following invariants:

1. `iconRefFor` remains the single logical-name resolution rule for server-rendered named icons.
2. Uploaded icon URLs take precedence over library names.
3. Library names produce both light and dark MCP image records.
4. Library image records remain PNG records at the advertised 96 by 96 size.
5. Unsupported themes normalize to dark.
6. Trailing slashes are removed from the icon host before URL assembly.
7. CSS variables and `currentColor` do not escape into server-rendered icon props.
8. Lucide wrappers are reduced to host elements before use by an image renderer.

The authoritative implementation and its surrounding type contracts should be reviewed together when changing icon references, generated icon loaders, entity icon values, or MCP image serialization.

## Summary

Named Icon is the boundary between logical icon names and the concrete representations required by OpenFrame surfaces. It provides lazy server rendering for generated and Lucide icons, deterministic theme-aware image URLs for library icons, transparent handling of uploaded images, and color behavior that remains valid outside a browser page. Centralizing these rules keeps React rendering, server image generation, and MCP icon metadata aligned.
