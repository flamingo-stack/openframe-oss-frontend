# Cover Image Url Hooks

The Cover Image Url Hooks module provides the React hook used to derive a generated cover-image URL for a record. It combines record metadata with the host application's image endpoints obtained from the chat runtime, then delegates URL construction to the shared `buildCoverImageUrl` utility.

The module is implemented in the OpenFrame Frontend Core library and runs in this repository's `apps/web` application. The source file is [use-cover-image-url.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-cover-image-url.ts).

## Purpose and Scope

Cover Image Url Hooks is intentionally a small adapter layer. It does not fetch an image, render an image element, or manage image loading state. Its responsibilities are to:

- Read image endpoint configuration from the current chat runtime.
- Accept the record title and optional site branding metadata.
- Select a wide or square cover variant.
- Allow callers to disable URL generation.
- Memoize the derived URL until an input changes.

The returned value is either a URL string suitable for an image consumer or `null` when generation is disabled or no title is available.

## Architecture Overview

The hook sits between application components and two runtime-provided services: chat runtime context and the shared cover-image URL builder.

```mermaid
flowchart LR
    Consumer["React Consumer"] --> Hook["useCoverImageUrl"]
    Hook --> Runtime["Chat Runtime Context"]
    Runtime --> Endpoints["Image Endpoints"]
    Hook --> Builder["buildCoverImageUrl"]
    Builder --> Url["Generated Cover URL"]
    Url --> Consumer
```

### Module Boundaries

| Boundary | Responsibility |
| --- | --- |
| `useCoverImageUrl` | React-facing API, default values, enablement, and memoization. |
| `useChatRuntime` | Supplies the active runtime and its endpoint configuration. |
| `buildCoverImageUrl` | Serializes cover metadata and selects the configured image path. |
| Calling component | Decides where and how to use the returned URL. |

The hook is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The URL-builder implementation belongs to that same library; the hook adapts it to React runtime state.

## Public API

### `UseCoverImageUrlArgs`

`UseCoverImageUrlArgs` describes the inputs accepted by `useCoverImageUrl`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string \| undefined \| null` | — | The record title used to generate the cover. A missing or empty title prevents URL generation. |
| `siteName` | `string` | `''` | Optional name displayed as the site or owner identity on the cover. |
| `domain` | `string \| null \| undefined` | — | Optional website host used by the cover builder for site branding such as logo and color. |
| `aspect` | `'wide' \| 'square'` | `'wide'` | Selects the wide cover or the square cover variant. |
| `enabled` | `boolean` | `true` | When `false`, the hook returns `null` rather than generating a URL. |

### `useCoverImageUrl`

```typescript
useCoverImageUrl(args: UseCoverImageUrlArgs): string | null
```

The hook is a client-side React hook. It obtains the endpoint configuration with `useChatRuntime()?.endpoints`, so it remains safe when no chat runtime is available. The endpoint value is passed through to the shared URL builder, which is responsible for applying the appropriate image endpoint fallback and path selection.

## URL Construction Flow

The hook first applies its local guards and then delegates construction. The builder receives the title plus only the optional metadata that is present.

```mermaid
flowchart TD
    Start["Hook invoked"] --> EnabledCheck{{"Enabled?"}}
    EnabledCheck -->|"No"| NullResult["Return null"]
    EnabledCheck -->|"Yes"| TitleCheck{{"Title present?"}}
    TitleCheck -->|"No"| NullResult
    TitleCheck -->|"Yes"| RuntimeRead["Read runtime endpoints"]
    RuntimeRead --> Build["Call buildCoverImageUrl"]
    Build --> Params["Serialize title, site, and domain"]
    Params --> Aspect["Select wide or square asset"]
    Aspect --> ReturnUrl["Return URL string"]
```

At the builder boundary, the observed behavior is:

1. The title is placed in `URLSearchParams`.
2. `site` is included when the normalized `siteName` is non-empty.
3. `domain` is included when supplied.
4. The selected aspect determines the cover file chosen by the builder.
5. The endpoint configuration determines the image folder used as the URL base.

Because `URLSearchParams` performs encoding, titles and metadata containing URL-sensitive characters are serialized as query parameter values rather than concatenated directly into the URL.

## Component Interaction

The following sequence describes one render cycle and the memoized calculation.

```mermaid
sequenceDiagram
    participant View as React Consumer
    participant Hook as useCoverImageUrl
    participant Context as Chat Runtime Context
    participant Builder as buildCoverImageUrl
    View->>Hook: Provide title and cover options
    Hook->>Context: Read current runtime endpoints
    Context-->>Hook: Return endpoints or undefined
    Hook->>Hook: Compare memoization dependencies
    alt Generation disabled or title missing
        Hook-->>View: Return null
    else Generation enabled
        Hook->>Builder: Build URL with endpoints and metadata
        Builder-->>Hook: Return URL string
        Hook-->>View: Return memoized URL
    end
```

## Memoization and Recalculation

The URL calculation is wrapped in `useMemo`. It is recalculated when any of the following dependencies changes:

- Runtime `endpoints`.
- `title`.
- `siteName`.
- `domain`.
- `aspect`.
- `enabled`.

When none of these values changes, the hook returns the previously calculated value for that render lifecycle. Memoization avoids repeatedly rebuilding the query string during unrelated parent renders; it does not cache or fetch the resulting image.

## State and Edge-Case Behavior

### Disabled Generation

When `enabled` is `false`, the hook returns `null` immediately from its memoized calculation. This is useful for optional cover slots where the caller wants to preserve layout logic without producing a URL.

### Missing Title

A missing, `undefined`, `null`, or empty-string title also returns `null`. The title is the required semantic input for a generated cover, so the hook does not call the builder without it.

### Missing Chat Runtime

`useChatRuntime()` is optional at the call site. If it returns no runtime, the hook passes `undefined` endpoints to the builder rather than throwing. Endpoint fallback behavior therefore remains centralized in `buildCoverImageUrl` and its supporting utility.

### Empty Site Name

`siteName` defaults to an empty string. The hook converts an empty value to `undefined` before invoking the builder, preventing an empty `site` query parameter from being emitted.

### Domain Values

The `domain` value is passed through when supplied and omitted when it is `null` or `undefined`. The hook does not validate, normalize, or resolve the domain itself.

### Aspect Selection

The default aspect is `wide`. Callers that render a compact square slot can set `aspect` to `square`; the builder maps that choice to the corresponding cover asset.

## Data Contract

The hook's data flow can be summarized as follows:

```mermaid
flowchart TD
    Input["Cover Image Inputs"] --> Guard["enabled and title guards"]
    RuntimeInput["Chat Runtime endpoints"] --> BuilderInput["Builder inputs"]
    Guard --> BuilderInput
    Input --> Metadata["siteName, domain, and aspect"]
    Metadata --> BuilderInput
    BuilderInput --> Builder["buildCoverImageUrl"]
    Builder --> Output["string URL or null"]
```

The hook does not expose the endpoint object, parsed URL parameters, loading status, error state, or an image response. Consumers should treat the result as a derived display value and use their own image component or fallback behavior.

## Usage Pattern

A component can use the hook to derive a URL and conditionally pass it to its image presentation layer:

```tsx
import { useCoverImageUrl } from '@flamingo-stack/openframe-frontend-core';

function RecordCover({ title, domain }: { title?: string; domain?: string }) {
  const coverUrl = useCoverImageUrl({
    title,
    domain,
    aspect: 'wide',
  });

  if (!coverUrl) {
    return null;
  }

  return <img src={coverUrl} alt="Generated record cover" />;
}
```

The example shows the hook contract only. Image loading, accessibility policy, error fallback, and layout sizing remain the responsibility of the consuming component.

## Operational Considerations

- Configure the chat runtime endpoints before expecting the application-specific image location to be used.
- Treat `null` as an expected result, not as an error condition.
- Keep the title stable when possible so the memoized calculation remains effective.
- Use `square` only for a square presentation slot; the default `wide` variant is intended for larger cover placements.
- Do not append query parameters manually to the returned URL. Supply supported metadata through the hook so serialization remains centralized.
- If a cover fails to display, inspect the runtime endpoint configuration and the consumer's image handling separately; this hook only derives the URL.

## Testing Focus

Tests for consumers or future changes to this module should cover:

1. A valid title with default options returns a URL.
2. `enabled: false` returns `null`.
3. `undefined`, `null`, and empty titles return `null`.
4. The default aspect is `wide`.
5. `square` selects the square builder option.
6. Empty `siteName` is omitted from builder metadata.
7. Supplied `siteName` and `domain` reach the builder.
8. A missing chat runtime does not cause the hook to throw.
9. Changes to title, endpoint configuration, metadata, aspect, or enablement recalculate the result.
10. Titles and metadata containing URL-sensitive characters are safely serialized by the shared builder.

## Source Reference

- [Cover Image URL Hook implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-cover-image-url.ts)
