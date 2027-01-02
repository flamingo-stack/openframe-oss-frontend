# Security Story Study Link

The Security Story Study Link component renders the provenance of a security-story figure. It presents a figure's study as a safe external link when the study provides an acceptable URL, falls back to the study name when the URL cannot be used, and identifies figures without study metadata as originating from the story itself.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in the OpenFrame OSS Frontend ecosystem. The implementation is maintained in the OpenFrame OSS Library:

[Security Story Study Link source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-study-link.tsx)

## Purpose and Scope

Security Story Study Link is a small presentation component for attribution text associated with a `SecurityStoryFigure`. Its responsibilities are deliberately narrow:

- Inspect the figure's optional study metadata.
- Validate the study URL through the shared `safeHref` utility.
- Render a quiet, secondary-style link for an accepted URL.
- Preserve the study name as non-link text when the URL is absent or rejected.
- Use the literal `From the story` label when the figure has no study.

It does not fetch study data, resolve routes, transform figure values, or decide whether a study exists. Those concerns belong to the security-story data and presentation layers that provide the `figure` prop.

## System Context

The OpenFrame OSS Frontend application consumes this component from the OpenFrame OSS Library's frontend-core package. The component sits at the boundary between security-story metadata and rendered UI: the figure model supplies attribution data, `safeHref` applies URL safety policy, and the link or typography primitives render the result.

```mermaid
flowchart LR
    FigureData["Security Story Figure"] --> StudyLink["Security Story Study Link"]
    StudyLink --> UrlGuard["safeHref URL Validation"]
    StudyLink --> LinkShim["Next Link Embed Shim"]
    StudyLink --> SpanPrimitive["Span Typography Primitive"]
    UrlGuard --> RenderedAttribution["Rendered Study Attribution"]
    LinkShim --> RenderedAttribution
    SpanPrimitive --> RenderedAttribution
```

## Component Contract

### Input

The component accepts one prop:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `figure` | `SecurityStoryFigure` | Yes | Figure metadata containing an optional `study` value. |

The relevant figure shape is:

- `value`: the figure value.
- `label`: the figure label.
- `study`: either `null` or study metadata containing a display `name` and a `url` used by this component.

The component does not display `value` or `label`; it uses only `figure.study` for attribution.

### Output States

| Condition | Rendered result | Element behavior |
| --- | --- | --- |
| `figure.study` is absent | `From the story` | Secondary-tone `Span`; no navigation target. |
| Study exists but `safeHref(figure.study.url)` returns no URL | `figure.study.name` | Secondary-tone `Span`; study attribution remains visible but is not clickable. |
| Study exists and `safeHref` returns a URL | `figure.study.name` | Quiet-styled link opened in a new tab with `noopener noreferrer`. |

## Rendering Architecture

The implementation uses three shared primitives and one shared style constant:

- **Next Link Embed Shim** — provides the link abstraction used by the host application instead of binding directly to a framework-specific link implementation.
- **`safeHref`** — validates the API-provided URL before it can become a navigation target.
- **`Span`** — renders non-link attribution in the secondary typography tone.
- **`QUIET_LINK_CLASS`** — applies secondary text color, underline styling, offset spacing, and a primary-color hover state to accepted study links.

```mermaid
flowchart TD
    Input["figure prop"] --> HasStudy{{"Study metadata present?"}}
    HasStudy -->|"No"| StoryText["Secondary Span: From the story"]
    HasStudy -->|"Yes"| ReadUrl["Read study.url"]
    ReadUrl --> Validate["Call safeHref"]
    Validate --> HasHref{{"Safe URL returned?"}}
    HasHref -->|"No"| StudyName["Secondary Span: study.name"]
    HasHref -->|"Yes"| StudyLink["Quiet Link: study.name"]
    StudyLink --> NewTab["New tab with noopener and noreferrer"]
```

## URL Safety Behavior

The API's study text is not trusted as a link destination. The component always passes `figure.study.url` through `safeHref` before assigning it to `href`.

The shared utility rejects or ignores values that are not suitable for navigation, including empty values, values containing unsafe control or separator characters, invalid same-origin paths, bare schemes, unsupported URL schemes, and malformed URLs. It accepts valid same-origin paths, hash links, and URLs using an allowed scheme according to the utility's policy.

This creates an important distinction between attribution and navigation:

1. A study name can still be shown when its URL is absent or unsafe.
2. An unsafe URL never reaches the rendered link.
3. The component does not silently discard the provenance text merely because navigation is unavailable.

```mermaid
flowchart TD
    StudyUrl["Study URL from API"] --> SafeHref["safeHref"]
    SafeHref -->|"Accepted"| Href["Use returned href"]
    SafeHref -->|"Rejected or empty"| NoHref["Do not create a link"]
    Href --> LinkText["Render study name as a link"]
    NoHref --> PlainText["Render study name as secondary text"]
```

## Interaction Flow

The component has no local state and performs no asynchronous work. Its behavior is deterministic for a given `figure` object.

```mermaid
sequenceDiagram
    participant Parent as Security Story View
    participant StudyLink as Security Story Study Link
    participant Guard as safeHref
    participant UI as Link or Span Primitive
    Parent->>StudyLink: Pass figure
    alt no study metadata
        StudyLink->>UI: Render secondary From the story text
    else study metadata exists
        StudyLink->>Guard: Validate study.url
        alt URL accepted
            Guard-->>StudyLink: Return safe href
            StudyLink->>UI: Render study name as quiet link
            UI-->>Parent: Open target in a new tab
        else URL rejected
            Guard-->>StudyLink: Return null
            StudyLink->>UI: Render study name as secondary text
        end
    end
```

## Link Security and Accessibility Characteristics

Accepted study links are rendered with:

- `target="_blank"`, so the study opens in a separate browsing context.
- `rel="noopener noreferrer"`, which prevents the opened page from retaining a scripting reference to the opener and suppresses referrer transmission.
- The study name as the link text, preserving meaningful attribution rather than exposing the raw URL.
- Quiet link styling from `QUIET_LINK_CLASS`, including an underline that visually distinguishes the interactive state.

When no usable URL exists, the fallback is plain secondary text. This prevents a visually link-like attribution from advertising navigation that cannot safely be provided.

## Process Summary

1. The parent security-story UI supplies a `SecurityStoryFigure`.
2. The component checks whether `figure.study` exists.
3. If it does not, the component renders `From the story` in a secondary `Span`.
4. If it does, the component passes `figure.study.url` to `safeHref`.
5. A returned URL produces a quiet link whose visible text is `figure.study.name`.
6. A null result produces the same study name as secondary, non-link text.

## Dependency Notes

Security Story Study Link is part of the security-story component family in `@flamingo-stack/openframe-frontend-core`. It relies on shared library behavior rather than implementing its own URL parser or typography system:

| Dependency | Role |
| --- | --- |
| `SecurityStoryFigure` | Defines the figure input and optional study metadata. |
| `safeHref` | Applies the shared URL acceptance policy. |
| `QUIET_LINK_CLASS` | Provides consistent quiet-link presentation for security-story copy. |
| Next Link Embed Shim | Supplies the host-compatible link element. |
| `Span` | Provides secondary-tone fallback text. |

The OpenFrame OSS Frontend ecosystem pins `@flamingo-stack/openframe-frontend-core` to `0.0.1124` through the package preview dependency. The component itself is library code; this application repository documents and runs the artifact rather than defining the implementation locally.

## Maintenance Guidance

When changing this component, preserve the following invariants:

- Never assign the API-provided study URL directly to `href`.
- Keep the study name visible when navigation is unavailable.
- Keep the no-study label distinct from the invalid-URL fallback so users can distinguish missing provenance from unavailable navigation.
- Retain `noopener noreferrer` when using a new-tab target.
- Reuse the shared link and typography primitives so the component remains consistent with other security-story surfaces.
- If the figure contract changes, update the `SecurityStoryFigure` type and all producers together rather than adding ad hoc shape assumptions here.

## Source Reference

The implementation and its inline behavior documentation are available in the OpenFrame OSS Library source:

[OpenFrame OSS Library: `security-story-study-link.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-study-link.tsx)
