# Utils Named Icon

The Utils Named Icon module provides the shared, non-React-facing icon pipeline used by OpenFrame Frontend. It converts an entity icon value into either a server-loadable icon component or MCP-compatible image metadata, while keeping library icons and uploaded images consistent across surfaces.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source file is [`named-icon.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/named-icon.ts).

## Purpose And Scope

Utils Named Icon covers two related rendering paths:

- **Server-side named-icon rendering:** `loadNamedIcon` resolves a name through the shared icon reference registry, dynamically loads either a generated icon or a Lucide icon, and returns a plain component plus drawing props.
- **External icon metadata:** `entityIconImages` converts an uploaded image or a library icon name into MCP standard `icons` entries.
- **Theme and URL normalization:** `namedIconTheme` normalizes requested themes, and `namedIconImageUrl` builds the host icon endpoint URL.

The module does not fetch application data, choose an entity icon, or render a React page. It is a small boundary utility between icon identity, generated icon implementations, image endpoints, and consumers that need portable image metadata.

## Architecture Overview

The module has two entry paths that share the same icon value and naming conventions. Named library icons are resolved through `iconRefFor`; uploaded icons bypass the library and remain external image URLs.

```mermaid
flowchart LR
    Value["Entity Icon Value"] --> Decision{"Uploaded URL?"}
    Decision -->|"Yes"| Images["entityIconImages"]
    Decision -->|"No, library name"| Images
    Name["Library Icon Name"] --> Load["loadNamedIcon"]
    Load --> Ref["iconRefFor"]
    Ref --> Generated["Generated Icon Loader"]
    Ref --> Lucide["Lucide Dynamic Loader"]
    Generated --> Loaded["Loaded Named Icon"]
    Lucide --> HostTree["Plain SVG Host Tree"]
    HostTree --> Loaded
    Images --> Upload["Uploaded Image Entry"]
    Images --> Endpoint["Themed Icon Endpoint URLs"]
```

## Component Relationships

| Component | Responsibility | Output |
| --- | --- | --- |
| `NamedIconProps` | Extends generated loader props with optional secondary and tertiary colors. | Props for a loaded icon component |
| `LoadedNamedIcon` | Packages the resolved component and its concrete drawing props. | `{ Icon, props }` or no result |
| `loadNamedIcon` | Resolves a name and dynamically loads a generated or Lucide icon. | `Promise<LoadedNamedIcon \| null>` |
| `namedIconTheme` | Accepts only the supported light value explicitly. | `'light'` or `'dark'` |
| `StandardIcon` | Describes MCP-compatible image metadata. | `src`, optional MIME type, size, and theme |
| `namedIconImageUrl` | Builds a URL for a library icon and theme. | Absolute or relative URL string, depending on `iconsUrl` |
| `entityIconImages` | Converts an entity icon value to image entries. | `StandardIcon[]` |
| `entityIconImages` | Uses `NAMED_ICON_PIXELS` for library icon metadata. | `96x96` size declaration |

## Named Icon Loading

### Resolution Process

`loadNamedIcon` accepts a nullable icon name and the requested pixel size and color. It first calls `iconRefFor`, which is the module's single naming rule. The resulting reference determines one of three outcomes:

1. A generated icon set is selected through `ref.set`.
2. A Lucide icon is selected through `ref.lucide`.
3. No supported reference exists, so the function returns `null`.

```mermaid
flowchart TD
    Start["loadNamedIcon(name, size, color)"] --> Resolve["Resolve with iconRefFor"]
    Resolve --> RefSet{"Generated set?"}
    RefSet -->|"Yes"| SetLoader["Load ICON_LOADERS set"]
    SetLoader --> SetExists{"Loader exists?"}
    SetExists -->|"No"| NullResult["Return null"]
    SetExists -->|"Yes"| GeneratedIcon["Load generated icon"]
    GeneratedIcon --> GeneratedProps["Build props from color metadata"]
    GeneratedProps --> Result["Return Icon and props"]
    RefSet -->|"No"| RefLucide{"Lucide reference?"}
    RefLucide -->|"No"| NullResult
    RefLucide -->|"Yes"| LucideLoader["Load dynamic Lucide import"]
    LucideLoader --> LucideExists{"Loader exists?"}
    LucideExists -->|"No"| NullResult
    LucideExists -->|"Yes"| LucideIcon["Load Lucide icon"]
    LucideIcon --> Tree["Resolve to plain SVG host tree"]
    Tree --> LucideProps["Use requested size and color"]
    LucideProps --> Result
```

### Generated Icons

For generated icons, the function dynamically imports the generated `ICON_LOADERS` registry, selects the loader for `ref.set`, and loads its default component. If the registry has no loader for the resolved set, the function returns `null` rather than throwing.

Generated icon props are selected by `propsOf`:

- A `oneColor` icon receives the requested color as both `color` and `secondaryColor`.
- An `ownColor` icon receives its declared color values after `concrete` normalizes non-concrete values.
- Other icons receive only the requested `size` and `color`.

A declared color is considered concrete only when it starts with `#` or `rgb`. Values such as CSS variables and `currentColor` are replaced with the caller's color because those values cannot be reliably resolved outside a page or browser styling context.

### Lucide Icons

Lucide icons are loaded through `lucide-react/dynamicIconImports`. The returned component is wrapped in a plain function component that passes size and color to the Lucide component and then calls `hostTree`.

This extra step is important for server image rendering. Lucide icons are `forwardRef` components, while the server image renderer used by this path does not invoke `forwardRef` or `memo` components directly. `hostTree` recursively resolves function components, wrapped components, arrays, and children until the result consists of host elements such as `svg` and `path`.

The host-tree resolver is intentionally limited to icon trees and does not provide a general React renderer. Icon trees must not introduce hooks or unrelated application behavior.

## External Icon Image Metadata

`entityIconImages` produces the standard icon shape used by MCP tools, prompts, resources, and results.

### Uploaded Images

When `icon.url` exists, the URL is returned unchanged as `src`. The extension before any query string or fragment is used to infer a MIME type for these extensions:

| Extension | MIME type |
| --- | --- |
| `png` | `image/png` |
| `jpg` or `jpeg` | `image/jpeg` |
| `svg` | `image/svg+xml` |
| `webp` | `image/webp` |
| `gif` | `image/gif` |

Unknown extensions still produce a valid entry, but omit `mimeType`. Uploaded images also omit generated size and theme metadata because the module does not transform or inspect the uploaded asset.

### Library Names

When no URL exists but `icon.name` is present, the function returns two entries, one for each host theme:

- A light-theme image URL
- A dark-theme image URL

Both entries declare `image/png` and `96x96`, using the `NAMED_ICON_PIXELS` constant. The `theme` field identifies which host-theme variant should be used.

The supplied `iconsUrl` must be absolute when the resulting metadata leaves the current page, such as in an MCP result. `namedIconImageUrl` removes trailing slashes from the endpoint before appending the encoded name and theme query parameter.

### Empty Values

If the entity icon is missing, has neither a URL nor a name, or is otherwise empty, `entityIconImages` returns an empty array. This makes absence explicit without inventing a fallback image.

## Theme Handling

`NamedIconTheme` has exactly two values: `light` and `dark`. `namedIconTheme` preserves `light` only when the input is exactly the string `light`; every other value, including `null`, `undefined`, and unsupported strings, becomes `dark`.

This default matches the chat's dark surfaces and prevents unrecognized input from creating an unsupported theme variant.

```mermaid
flowchart TD
    Input["Theme input"] --> Light{"Exactly light?"}
    Light -->|"Yes"| LightTheme["Use light"]
    Light -->|"No"| DarkTheme["Use dark"]
```

## URL Construction

`namedIconImageUrl(iconsUrl, name, theme)` performs three operations:

1. Removes one or more trailing slashes from `iconsUrl`.
2. URI-encodes the icon name so spaces and reserved characters are safe in the path.
3. Appends `?theme=light` or `?theme=dark`.

For example, with an endpoint ending in a slash and a name containing a space, the result has one separator and an encoded path segment:

```typescript
const url = namedIconImageUrl(
  'https://icons.example.test/api/icons/',
  'example mark',
  'dark',
)
// https://icons.example.test/api/icons/example%20mark?theme=dark
```

The function does not validate that `iconsUrl` is absolute, that the endpoint is reachable, or that the name exists. Those concerns belong to the caller or the endpoint.

## Data Flow By Consumer

```mermaid
sequenceDiagram
    participant Consumer
    participant Utils as Utils Named Icon
    participant Registry as Icon Reference Registry
    participant Loader as Dynamic Icon Loader
    participant Endpoint as Icon Endpoint
    Consumer->>Utils: Request named icon or image metadata
    alt Server-side component
        Utils->>Registry: Resolve icon name
        Registry-->>Utils: Generated set or Lucide reference
        Utils->>Loader: Import selected icon lazily
        Loader-->>Utils: Icon implementation
        Utils-->>Consumer: Component and concrete props
    else MCP image metadata
        Utils->>Endpoint: Build themed URL only
        Endpoint-->>Utils: URL metadata, no fetch by utility
        Utils-->>Consumer: Standard icon entries
    end
```

## API Reference

### `loadNamedIcon`

```typescript
async function loadNamedIcon(
  iconName: string | null | undefined,
  options: { size: number; color: string },
): Promise<LoadedNamedIcon | null>
```

Use this when the caller needs to render a named icon through a server-capable image or markup path. The result includes the loaded `Icon` component and the props that must be passed to it. A `null` result means the name cannot be resolved or its dynamic loader is unavailable.

### `namedIconTheme`

```typescript
function namedIconTheme(value: string | null | undefined): 'light' | 'dark'
```

Use this at input boundaries where a theme may come from a query parameter, protocol payload, or other untrusted string.

### `namedIconImageUrl`

```typescript
function namedIconImageUrl(
  iconsUrl: string,
  name: string,
  theme: 'light' | 'dark',
): string
```

Use this to address the host's icon endpoint. The icon name is encoded as one path segment.

### `entityIconImages`

```typescript
function entityIconImages(
  icon: EntityIconValue | null | undefined,
  iconsUrl: string,
): StandardIcon[]
```

Use this when a consumer needs MCP-compatible image descriptors rather than a React component. Uploaded images take precedence over names.

## Integration Considerations

- Keep `iconRefFor` as the single source of truth for mapping names to generated or Lucide icons. Do not duplicate name-to-icon conditionals in consumers.
- Pass the caller's requested size and color to `loadNamedIcon`; generated icon metadata may add secondary and tertiary colors when appropriate.
- Treat a `null` result from `loadNamedIcon` as an unsupported or unavailable icon, not as an exception condition.
- Use an absolute `iconsUrl` whenever `entityIconImages` is used for data that can leave the page.
- Preserve both theme entries for library icons when producing MCP metadata. Consumers can select the entry appropriate for their surface.
- Do not assume uploaded images are PNGs. MIME inference is extension-based and intentionally leaves unknown formats unspecified.
- Avoid using `hostTree` as a general-purpose component renderer. It exists only to flatten hook-free icon trees for the server image path.

## Failure And Fallback Behavior

| Situation | Behavior |
| --- | --- |
| Name is `null` or `undefined` | `loadNamedIcon` returns `null`; `entityIconImages` returns `[]` unless a URL exists. |
| Name has no icon reference | `loadNamedIcon` returns `null`. |
| Generated set has no loader | `loadNamedIcon` returns `null`. |
| Lucide name has no dynamic loader | `loadNamedIcon` returns `null`. |
| Uploaded URL has an unknown extension | Returns `src` without `mimeType`. |
| Theme is unsupported | `namedIconTheme` returns `dark`. |
| Endpoint has trailing slashes | `namedIconImageUrl` normalizes them before building the path. |

## Testing And Maintenance Guidance

Changes to this module should preserve the following invariants:

1. Every supported library name resolves through `iconRefFor` rather than a second registry.
2. Generated icon colors that depend on page CSS are replaced with the requested concrete color.
3. Lucide icons are flattened to host tags before being passed to a server image renderer.
4. Library icon metadata includes both light and dark variants at `96x96`.
5. Uploaded icon URLs are preserved exactly and are not replaced by generated endpoint URLs.
6. Unsupported values fail closed with `null` or an empty list instead of generating a broken image URL.
7. Names are URI-encoded and endpoint trailing slashes do not create duplicate separators.

The module is part of the shared frontend-core artifact consumed by OpenFrame Frontend, so updates should be reviewed for compatibility with both the application's server rendering path and external MCP consumers.
