# Ticket Types Seo Editor Preview

## Overview

The Ticket Types Seo Editor Preview module provides the shared SEO and social-sharing presentation used by OpenFrame content editors. Its primary editor, `SEOEditorPreview`, lets a host edit SEO title, description, keywords, and Open Graph imagery while showing a live representation of how the page may appear when shared.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. The host owns persistence and upload APIs; the shared component owns field layout, validation feedback, fallback behavior, upload state, and preview composition.

## Module Scope

The module tree identifies this module under the ticket-type feature area. The supplied core components are concentrated in the OpenFrame frontend core library:

| Source component | Responsibility |
| --- | --- |
| [`SEOEditorPreview`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/seo-editor-preview.tsx) | Renders editable SEO fields, OG-image management, fallback indicators, and the live link-share preview. |
| [`SEOEditorPreviewProps`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/seo-editor-preview.tsx) | Defines the controlled field values, callbacks, optional upload integration, confidence metadata, and display configuration supplied by the host. |

The component is deliberately controlled. It does not save records, call an API directly, or derive persistence-specific state. A parent supplies values and receives changes through callbacks.

## Architecture Overview

```mermaid
flowchart TD
    HostEditor["Ticket Type Editor"] -->|"controlled values"| SeoEditor["SEOEditorPreview"]
    HostEditor -->|"change callbacks"| SeoEditor
    HostEditor -->|"upload handler"| SeoEditor
    SeoEditor --> Fields["SEO fields"]
    SeoEditor --> OgImage["OG image manager"]
    SeoEditor --> SharePreview["Link share previews"]
    Fields --> TitleRules["Title and description limits"]
    Fields --> Confidence["AI confidence indicators"]
    OgImage --> ImageFallback["OG image then featured image"]
    SharePreview --> NetworkCards["Network-specific previews"]
```

### Library Boundary

The module runs from the pinned `@flamingo-stack/openframe-frontend-core` package version recorded for this repository. The library supplies the visual component and its surrounding UI primitives. The application supplies record data, event handlers, and any endpoint-specific upload implementation.

This boundary keeps the component reusable across content types. The same editor can be mounted by a ticket type form or another content editor without embedding assumptions about the backend route or persistence model.

## SEO Editor Layout

The editor is presented as a bordered card with three functional areas:

1. **SEO title and keywords** — displayed side by side on larger content widths.
2. **SEO description and OG image** — displayed side by side on larger content widths, with a shared media height so the controls remain visually aligned.
3. **Share preview** — displays the effective title, description, image, site identity, and URL used for sharing.

On smaller viewports, each grid collapses to one column. The component uses shared `Field`, `Input`, `Textarea`, `TagsInput`, `Label`, and `Button` primitives rather than owning duplicate form controls.

## Field Contracts

### SEO Title

The title is a controlled string. The component:

- Displays the current character count.
- Applies the `SEO_TITLE_MAX_LENGTH` server-safe cap to the input.
- Marks an over-length programmatically supplied value as invalid.
- Explains that search engines may truncate values above the configured budget.
- Shows an auto-population note when the SEO title is empty and a source `title` exists.
- Displays an AI-generated badge and confidence percentage when `aiConfidenceSeoTitle` is provided.

The preview uses the trimmed SEO title when present. Otherwise it falls back to the source `title`, then to `Untitled`.

### SEO Description

The description follows the same controlled-field pattern:

- The character count uses `SEO_DESCRIPTION_MAX_LENGTH`.
- Over-length values receive an error message and invalid styling.
- The input is capped at the shared maximum length.
- An empty description can be auto-populated from the supplied `summary`.
- Optional AI-generated and confidence indicators appear beside the label.

The preview uses the trimmed SEO description when present. Otherwise it falls back to `summary`, then to `No description`.

### SEO Keywords

Keywords are represented as `string[]`, not as a comma-delimited string. `TagsInput` receives the complete list and reports the complete list through `onSeoKeywordsChange`. This preserves keyword boundaries and leaves serialization decisions to the host.

### OG Image

The OG-image area supports both existing images and upload-enabled editing:

- When `ogImageUrl` is available, it renders the image in a fixed-height preview area.
- If an upload handler exists, a replacement button is shown on hover.
- A remove button clears the URL through `onOgImageUrlChange('')`.
- When no usable OG or featured image exists, it renders a dashed empty state.
- When `onOgImageUpload` is present, a hidden image input accepts the shared `IMAGE_FILE_ACCEPT` value.
- Upload progress is represented by a spinner, and the parent receives the resulting URL after the handler resolves.
- Upload failures are logged and the uploading state is always cleared.

The component intentionally does not implement an upload endpoint. The parent can authenticate, persist, transform, or otherwise validate the file before returning its final URL.

## Fallback Resolution

The editor distinguishes between explicit SEO values and source content. The effective preview values are resolved as follows:

| Preview value | Preferred source | Fallback |
| --- | --- | --- |
| Title | Trimmed `seoTitle` | `title`, then `Untitled` |
| Description | Trimmed `seoDescription` | `summary`, then `No description` |
| Image | Trimmed `ogImageUrl` | `featuredImage` |
| Site name | `siteName` | `domain` |
| Share URL | — | `https://` plus `domain` |

Fallback indicators are rendered below the share preview so editors can distinguish saved SEO metadata from values that will be inferred at render time.

```mermaid
flowchart LR
    SeoTitle["SEO title"] --> TitleDecision{{"Value present?"}}
    TitleDecision -->|"Yes"| EffectiveTitle["Effective title"]
    TitleDecision -->|"No"| SourceTitle["Source title"]
    SourceTitle --> TitleFallback{{"Source title present?"}}
    TitleFallback -->|"Yes"| EffectiveTitle
    TitleFallback -->|"No"| Untitled["Untitled"]
    Untitled --> EffectiveTitle

    SeoDescription["SEO description"] --> DescriptionDecision{{"Value present?"}}
    DescriptionDecision -->|"Yes"| EffectiveDescription["Effective description"]
    DescriptionDecision -->|"No"| Summary["Summary"]
    Summary --> SummaryFallback{{"Summary present?"}}
    SummaryFallback -->|"Yes"| EffectiveDescription
    SummaryFallback -->|"No"| NoDescription["No description"]
    NoDescription --> EffectiveDescription

    OgImage["OG image URL"] --> ImageDecision{{"Value present?"}}
    ImageDecision -->|"Yes"| EffectiveImage["Effective share image"]
    ImageDecision -->|"No"| FeaturedImage["Featured image"]
    FeaturedImage --> EffectiveImage
```

## Share Preview Behavior

The share-preview section is introduced by a globe icon and the label `How it looks when shared`. It passes the effective values to `LinkSharePreviews`:

- `title` receives the resolved title.
- `description` receives the resolved description.
- `imageUrl` prefers the explicit `shareImageUrl` override and otherwise uses the resolved OG or featured image.
- `siteName` prefers `siteName` and otherwise uses `domain`.
- `siteIcon` is forwarded when supplied.
- `url` is constructed as `https://${domain}`.

This means `shareImageUrl` can describe the actual crawler-facing image independently from the editor's selected OG image. The component does not fetch or inspect social networks itself; the network-specific rendering remains inside `LinkSharePreviews`.

## State and Event Flow

```mermaid
sequenceDiagram
    participant Editor as "Ticket Type Editor"
    participant Preview as "SEOEditorPreview"
    participant Upload as "Host upload handler"
    participant Share as "Link share previews"

    Editor->>Preview: Render controlled SEO values
    Preview->>Preview: Compute lengths and fallback values
    Preview->>Share: Render effective title, description, image, and URL
    Editor->>Preview: Type a new SEO value
    Preview-->>Editor: Invoke corresponding change callback
    Editor->>Preview: Provide updated controlled value
    Editor->>Preview: Select an OG image file
    Preview->>Upload: Call onOgImageUpload(file)
    Upload-->>Preview: Resolve uploaded URL
    Preview-->>Editor: Invoke onOgImageUrlChange(url)
    Editor->>Preview: Render the persisted or pending image URL
```

## Disabled and Loading-Like States

`disabled` is passed to all editable controls and upload controls. A disabled editor can still display current values and the share preview, but it does not permit editing, removal, replacement, or file selection.

Uploading is local transient state. While an upload is in progress, the file input and replacement control are disabled and an activity spinner is shown. The component uses `try`, `catch`, and `finally` so the spinner is cleared whether the host resolves or rejects the upload promise.

## AI Confidence Presentation

Each SEO field has an independent optional confidence score:

- `aiConfidenceSeoTitle`
- `aiConfidenceSeoDescription`
- `aiConfidenceSeoKeywords`

When a score is not `undefined`, the editor renders both `AIGeneratedBadge` and `ConfidenceBadge`. This allows the host to show confidence for only the fields generated by its enrichment pipeline. The editor does not calculate, normalize, or persist scores.

## Integration Responsibilities

A host integrating the module should:

1. Keep SEO values in parent state or a form controller.
2. Pass source `title`, `summary`, and `featuredImage` as strings, including empty strings when unavailable.
3. Persist changes from the four change callbacks according to the host's save strategy.
4. Supply `onOgImageUpload` when the host supports image uploads and return the final URL from that handler.
5. Use `disabled` while the enclosing record is read-only or being submitted.
6. Provide `domain`, `siteName`, `siteIcon`, and `shareImageUrl` when the host's public sharing identity differs from defaults.
7. Treat the fallback indicators as editor guidance, not as a second persistence mechanism.

## Error and Edge-Case Behavior

- Empty SEO values are valid from the component's perspective because source fields can supply preview fallbacks.
- Whitespace-only SEO title and description values are treated as empty for preview resolution.
- Programmatic values above the configured limits are visibly invalid even though normal typing is capped.
- An image load failure switches the OG image area to the empty/upload state for the current render.
- An upload rejection is logged and does not replace the current OG URL.
- Clearing an OG image exposes the featured-image fallback when one is available.
- Without an upload handler, the OG area is display-only when an image exists and says `No image` when it does not.

## Related Source Components

The module directly composes `LinkSharePreviews` and shared UI primitives from the same frontend-core artifact. Those implementations are outside the supplied core-component set for this module, so this document describes their integration contract without duplicating their internals.

The software, sortable-list, video, time-tracker, and other components listed elsewhere in the `ticket-types` tree are not part of the supplied Ticket Types Seo Editor Preview core implementation and are therefore not treated as dependencies here.

## Source and Version Context

- Component source: [`seo-editor-preview.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/features/seo-editor-preview.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Consumer application: OpenFrame OSS Frontend web application
