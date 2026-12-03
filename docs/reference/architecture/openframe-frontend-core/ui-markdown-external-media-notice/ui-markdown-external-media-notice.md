# Ui Markdown External Media Notice

The Ui Markdown External Media Notice module provides a privacy-preserving placeholder for media referenced by untrusted Markdown content. Instead of requesting an external image, video, or diagram asset, the module preserves the media's position and identifies the blocked resource to the reader.

The module is implemented in the shared OpenFrame frontend library and consumed by applications through `@flamingo-stack/openframe-frontend-core`. Its source is [external-media-notice.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/external-media-notice.tsx).

## Purpose and Security Model

Loading an external media URL can disclose that a reader opened a message, expose request metadata, or transmit information encoded in the URL. This is particularly important for content that the application does not fully trust, such as chat replies, tickets, and knowledge-base articles.

The Ui Markdown External Media Notice module therefore follows a deny-by-default presentation model:

- External images and videos are not loaded when they are blocked by the Markdown rendering policy.
- Diagrams that would fetch images while rendering are represented without loading those images.
- The notice names the external host when a usable HTTP or HTTPS URL is available.
- The notice keeps the original media's approximate position instead of leaving an unexplained blank area.
- There is no “load anyway” action supplied by the component, avoiding a control whose label or behavior could be influenced by untrusted content.

```mermaid
flowchart TD
    Content["Untrusted Markdown Content"] --> Policy["Markdown Media Policy"]
    Policy -->|"External media blocked"| Notice["ExternalMediaNotice"]
    Policy -->|"Media allowed by renderer"| Renderer["Markdown Media Renderer"]
    Notice --> Reader["Reader sees type, host, and privacy reason"]
    Renderer --> Network["External media request"]
```

## Module Boundaries

The module contains three documented public components or exports:

| Export | Role |
| --- | --- |
| `ExternalMediaNotice` | React component that renders the blocked-media placeholder. |
| `ExternalMediaNoticeProps` | TypeScript contract for the media URL, media kind, and optional label. |
| `externalMediaHost` | URL helper that extracts the host from an HTTP or HTTPS URL. |

The source file also defines `MarkdownMediaOriginsContext`, a React context used to communicate media-origin decisions to renderers that fetch media outside the rehype pipeline. The context is initialized with an undefined value and is intended to be coordinated by the surrounding Markdown engine.

## Architecture Overview

The module is a presentation boundary between Markdown rendering policy and the reader-facing UI. It does not fetch media, rewrite URLs, or perform network access. The caller supplies the media classification and, when available, the absolute URL that would otherwise have been loaded.

```mermaid
flowchart LR
    Engine["Markdown Engine"] -->|"blocked URL and media kind"| Notice["ExternalMediaNotice"]
    Engine -->|"origin decision"| Context["MarkdownMediaOriginsContext"]
    Notice --> Host["externalMediaHost"]
    Notice --> ImageIcon["ImageOffIcon"]
    Notice --> VideoIcon["ClapperboardPlayIcon"]
    Notice --> Surface["Inline privacy notice"]
```

The component is deliberately small and stateless. Policy decisions remain with the Markdown engine and sanitizer; the notice only communicates the result of those decisions.

## Component Contract

### ExternalMediaNoticeProps

`ExternalMediaNoticeProps` has the following fields:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string \| null` | Yes | The absolute HTTP or HTTPS URL associated with the media. A diagram may omit a directly nameable URL. |
| `kind` | `'image' \| 'video' \| 'diagram'` | Yes | Determines the explanatory copy, icon, and data attribute. |
| `label` | `string \| null` | No | Human-readable media description, such as image alt text or a video title. Whitespace-only labels are ignored. |

The component returns a React element for renderable blocked media. For an image or video, it returns `null` when `url` does not produce an HTTP or HTTPS host. Diagrams are the exception: they may render a generic “other sites” explanation when no single URL can be extracted.

### Rendered Metadata

The root element includes `data-external-media` with the value supplied by `kind`:

- `data-external-media="image"`
- `data-external-media="video"`
- `data-external-media="diagram"`

The class list creates an inline-flex, bordered card with constrained width, wrapping text, and vertical alignment suitable for Markdown content. The implementation uses design-system CSS variables and ODS text and surface classes rather than hard-coded colors.

## Media-Specific Behavior

The `kind` field selects a copy and icon configuration.

| Kind | Default title | Explanation | Icon |
| --- | --- | --- | --- |
| `image` | `Image` | Images from other sites are blocked for your privacy. | `ImageOffIcon` |
| `video` | `Video` | Videos from other sites are blocked for your privacy. | `ClapperboardPlayIcon` |
| `diagram` | `Diagram` | This diagram loads images from other sites, which are blocked for your privacy. | `ImageOffIcon` |

When `label` contains non-whitespace text, it replaces the default title. The host is shown before the reason when one can be extracted. The full URL is retained as the secondary text's browser title, allowing inspection without making a request.

```mermaid
flowchart TD
    Start["Notice receives url, kind, and label"] --> Parse["Extract HTTP or HTTPS host"]
    Parse -->|"No host and kind is image or video"| Hidden["Return null"]
    Parse -->|"Host found"| Named["Render named host"]
    Parse -->|"No host and kind is diagram"| Generic["Render generic other-sites message"]
    Named --> Output["Render icon, title, host, and reason"]
    Generic --> Output
```

## `externalMediaHost` URL Handling

`externalMediaHost(url)` uses the platform `URL` parser and returns either a host string or `null`.

Its behavior is:

1. Parse the input as a URL.
2. Accept only `http:` and `https:` protocols.
3. Return `URL.host`, which includes the hostname and port when a non-default port is present.
4. Return `null` for parsing failures and non-HTTP(S) protocols.

This keeps unsupported schemes such as `data:`, `blob:`, and `javascript:` from being presented as external hosts. The helper does not perform network access and does not establish whether a host is trusted; those decisions belong to the surrounding Markdown policy.

| Input category | Result |
| --- | --- |
| Absolute HTTP URL | HTTP host, including a non-default port when applicable |
| Absolute HTTPS URL | HTTPS host, including a non-default port when applicable |
| Malformed URL | `null` |
| Non-HTTP(S) URL | `null` |
| Empty or unavailable URL | `null` |

## Rendering and Layout

The component is designed for two Markdown layout contexts:

- Markdown images commonly appear inside a paragraph. The notice uses spans only, so it can be inserted without introducing a block-level element inside that paragraph.
- Mermaid diagrams commonly appear inside a preformatted region. The notice explicitly enables normal whitespace handling so its text can wrap rather than inheriting preformatted spacing.

The visual structure is:

```mermaid
flowchart LR
    Root["Inline notice"] --> Icon["Media icon"]
    Root --> Text["Text column"]
    Text --> Title["Truncated title"]
    Text --> Detail["Wrapping host and privacy reason"]
```

The title is truncated within a flexible text column. The detail line can wrap long hosts using `break-words`, which prevents a host from expanding the notice beyond its container.

## Markdown Pipeline Integration

The module is intended to be called by Markdown renderers after they have determined that media should not be requested. A typical integration has these stages:

1. Markdown content is parsed.
2. The renderer or sanitizer evaluates media origins and trust policy.
3. Blocked image, video, or diagram content is mapped to `ExternalMediaNotice`.
4. The caller passes the candidate URL, media kind, and descriptive label.
5. The component renders a local-only placeholder.

```mermaid
sequenceDiagram
    participant M as Markdown Renderer
    participant P as Media Policy
    participant N as ExternalMediaNotice
    participant R as Reader
    M->>P: Evaluate media origin
    P-->>M: Block external media
    M->>N: Pass url, kind, and label
    N->>N: Extract host without network access
    N-->>R: Render local privacy notice
```

The component should not be used as a replacement for sanitization or URL policy. It communicates a decision; it does not make untrusted content safe by itself.

## Origin Context

`MarkdownMediaOriginsContext` carries the origin snapshot used by renderers that load media outside the rehype pipeline. The source describes three meaningful states:

- An `AppOrigins` value: the sanitizer supplied a snapshot of origins relevant to the media decision.
- `null`: the engine is operating under an `allowRemoteMedia` decision.
- `undefined`: no Markdown engine is above the reader, so the reader decides against the application's origins at that point.

The notice component itself does not read this context. Keeping the context separate allows a diagram renderer or another out-of-band media renderer to apply the same origin decision while retaining `ExternalMediaNotice` as a focused presentation component.

## Accessibility and Privacy Details

- Decorative icons are marked `aria-hidden`, so assistive technology receives the explanatory text rather than a duplicate icon label.
- The media label is exposed as visible text and falls back to the media noun when absent.
- The full candidate URL is available through the detail text's `title` attribute, but the URL is not loaded.
- The host is visible when it can be safely derived from an HTTP or HTTPS URL.
- The component provides no network-triggering interaction.

## Operational Considerations

### Trust the Caller’s Classification

The component accepts `kind` as a closed union, but it does not independently determine whether a URL is an image, video, or diagram. Callers should classify media using the Markdown renderer's existing parsing and policy logic.

### Preserve the Candidate URL

Pass the absolute URL when it is available. This lets the notice explain the source host and preserves useful diagnostics for the reader without initiating a request. For diagrams whose source contains escaped or otherwise indirect URLs, passing `null` is supported and produces the generic diagram explanation.

### Do Not Add a Load Action Casually

A load action would change the privacy contract. Any future opt-in loading behavior would need an explicit trusted UI boundary, an independently authored label, and a review of the URL and origin policy before it is introduced.

### Keep Styling Compatible With Inline Markdown

Changes to the root element should preserve the span-based structure and normal whitespace behavior. Replacing the spans with block-level elements could make the component invalid or disruptive when rendered inside a Markdown paragraph.

## Testing Guidance

Tests for this module should cover the contract and safety boundaries rather than network behavior:

- HTTP and HTTPS URLs expose the expected host.
- URLs with ports preserve the host and port representation.
- Malformed, empty, and non-HTTP(S) URLs return `null` from `externalMediaHost`.
- Image and video notices return no element when no host is available.
- Diagram notices still render without a host.
- A trimmed label replaces the default noun.
- A blank or whitespace-only label falls back to `Image`, `Video`, or `Diagram`.
- The appropriate `data-external-media` value is rendered.
- Rendering the notice does not call `fetch`, create an image request, or create a video request.
- Long hosts wrap inside the notice rather than forcing horizontal overflow.

## Dependencies and Ownership

The implementation is supplied by `@flamingo-stack/openframe-frontend-core`, consumed by the OpenFrame OSS Frontend application. Direct implementation dependencies visible in the source are:

- React's `createContext` and React element types.
- The shared `AppOrigins` type from the library's application-origin utilities.
- `ImageOffIcon` for blocked images and diagrams.
- `ClapperboardPlayIcon` for blocked videos.
- ODS design tokens and utility classes supplied by the shared frontend styling system.

The module owns the blocked-media presentation and host extraction helper. The Markdown engine, sanitizer, and renderer own trust evaluation, media classification, and the decision to invoke the notice.

## Source Reference

For the authoritative implementation, see [external-media-notice.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/external-media-notice.tsx).
