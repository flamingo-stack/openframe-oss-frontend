# Features Seo Editor Preview

The Features Seo Editor Preview module provides a reusable client-side editor for SEO metadata and Open Graph imagery. It combines controlled form fields, length guidance, optional AI confidence indicators, image upload and removal actions, fallback handling, and a social-media-style live preview in one component.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web applications in this repository. Its implementation is in [`seo-editor-preview.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/seo-editor-preview.tsx).

## Module Scope

The module exposes two core symbols:

| Symbol | Role |
| --- | --- |
| `SEOEditorPreview` | Controlled editor and live preview component. |
| `SEOEditorPreviewProps` | TypeScript contract for SEO values, content fallbacks, callbacks, upload behavior, and presentation options. |

The component is intentionally self-contained at the feature level. The parent owns persisted data and API interaction, while the component owns field presentation, temporary upload state, image-error state, fallback selection, and preview rendering.

## Architectural Overview

```mermaid
flowchart TD
    Parent["Feature Editor Parent"] --> Props["SEOEditorPreviewProps"]
    Props --> Editor["SEOEditorPreview"]
    Editor --> Fields["Controlled SEO Fields"]
    Editor --> Upload["OG Image Upload Workflow"]
    Editor --> Fallbacks["Fallback Resolution"]
    Editor --> Preview["Social Media Preview"]
    Fields --> Callbacks["Parent Change Callbacks"]
    Upload --> UploadCallback["Parent Upload Callback"]
    UploadCallback --> Callbacks
    Editor --> Core["OpenFrame Frontend Core"]
    Core --> UI["Input, Textarea, Field, Label, Button"]
    Core --> Media["Image and Media-Type Utilities"]
    Core --> AI["AI and Confidence Indicators"]
```

### Runtime Boundaries

`SEOEditorPreview` does not fetch or save SEO data itself. The parent supplies current values and receives changes through callbacks. This keeps API endpoint knowledge, authentication, persistence, and form submission outside the reusable component.

The only asynchronous operation owned by the component is the invocation of the optional `onOgImageUpload` callback. The callback returns an image URL; the component then forwards that URL through `onOgImageUrlChange`.

## Component Structure

The rendered component is organized into four functional areas:

1. **SEO Title and Keywords**: A responsive two-column row containing the title and keyword fields.
2. **SEO Description and OG Image**: A responsive two-column row containing the description field and image-management surface.
3. **Live Preview**: A social-media-style card showing the effective domain, title, description, and image.
4. **Fallback Indicators**: Explanations of which source values are currently being used when SEO-specific values are empty.

```mermaid
flowchart LR
    Title["SEO Title"] --> TitleState["Length and AI State"]
    Keywords["SEO Keywords"] --> KeywordState["Controlled Value"]
    Description["SEO Description"] --> DescriptionState["Length and AI State"]
    Image["OG Image"] --> ImageState["Upload, Remove, or Fallback"]
    TitleState --> Preview["Effective Preview"]
    KeywordState --> Parent["Parent Form State"]
    DescriptionState --> Preview
    ImageState --> Preview
    Preview --> Indicators["Fallback Indicators"]
```

## Public API

### SEOEditorPreviewProps

All SEO and auto-population source fields are required strings. This avoids undefined values in controlled inputs and lets the component safely call string methods such as `trim` and `length`.

| Property | Type | Description |
| --- | --- | --- |
| `seoTitle` | `string` | Explicit SEO title value. |
| `seoDescription` | `string` | Explicit SEO description value. |
| `seoKeywords` | `string` | Explicit SEO keyword value. |
| `ogImageUrl` | `string` | Explicit Open Graph image URL. |
| `title` | `string` | Content title used when `seoTitle` is empty. |
| `summary` | `string` | Content summary used when `seoDescription` is empty. |
| `featuredImage` | `string` | Featured image used when `ogImageUrl` is empty. |
| `onSeoTitleChange` | `(value: string) => void` | Receives title edits. |
| `onSeoDescriptionChange` | `(value: string) => void` | Receives description edits. |
| `onSeoKeywordsChange` | `(value: string) => void` | Receives keyword edits. |
| `onOgImageUrlChange` | `(value: string) => void` | Receives image URL changes, including clearing the URL. |
| `onOgImageUpload` | `(file: File) => Promise<string>` | Optional parent-provided upload operation. |
| `aiConfidenceSeoTitle` | `number` | Optional confidence score for the SEO title. |
| `aiConfidenceSeoDescription` | `number` | Optional confidence score for the SEO description. |
| `aiConfidenceSeoKeywords` | `number` | Optional confidence score for the SEO keywords. |
| `domain` | `string` | Domain rendered in the preview; defaults to `openmsp.ai`. |
| `disabled` | `boolean` | Disables editable controls and upload input when true. |
| `className` | `string` | Additional class names applied to the outer container. |

## Field Behavior

### SEO Title

The title field is rendered as a controlled input. Its value is passed through `onSeoTitleChange`, and its maximum length is supplied by the shared `SEO_TITLE_MAX_LENGTH` constant.

The component calculates the current length and renders a counter in the field label row. When the value exceeds the shared limit, it marks the field invalid and displays an explanatory error indicating that search engines may truncate the title. The input also has a `maxLength` attribute, while the over-length state remains useful for values supplied programmatically by a parent.

When the explicit SEO title is empty and `title` is available, the editor displays an auto-population message. The preview uses the content title as its effective title in that case.

### SEO Keywords

The keywords field is controlled by `seoKeywords` and `onSeoKeywordsChange`. It has no local character counter or length validation in this component. If an AI confidence score is supplied, the field label includes both the AI-generated badge and the confidence badge.

### SEO Description

The description field is a controlled textarea whose maximum length comes from `SEO_DESCRIPTION_MAX_LENGTH`. Like the title field, it displays a live character counter and marks the field invalid when a programmatically supplied value exceeds the shared limit.

When the explicit SEO description is empty and `summary` is available, the editor indicates that the summary is being used. The live preview applies the same fallback.

### OG Image

The image area uses the explicit `ogImageUrl` first and falls back to `featuredImage`. When an image is available, it renders an image surface with hover actions:

- **Upload or replace**: Available only when `onOgImageUpload` is supplied.
- **Remove**: Clears the explicit Open Graph image URL through `onOgImageUrlChange('')`.

When no image is available, the surface becomes an upload prompt if an upload callback exists; otherwise, it displays a no-image state. The hidden file input accepts the shared `IMAGE_FILE_ACCEPT` value.

## Image Upload Lifecycle

The parent owns the actual API operation, while the component manages interaction state and callback sequencing.

```mermaid
sequenceDiagram
    participant User as User
    participant Editor as SEOEditorPreview
    participant Parent as Parent Upload Handler
    participant API as Image API
    User->>Editor: Selects an image file
    Editor->>Editor: Sets isUploading to true
    Editor->>Parent: Calls onOgImageUpload(file)
    Parent->>API: Uploads file
    API-->>Parent: Returns image URL
    Parent-->>Editor: Resolves with image URL
    Editor->>Parent: Calls onOgImageUrlChange(url)
    Editor->>Editor: Sets isUploading to false
```

If the upload rejects, the component logs an error and still clears the uploading state in the `finally` path. It does not display a dedicated inline upload error; applications that need user-facing error handling should implement it in the parent upload callback or surrounding form.

## Fallback Resolution

Fallback resolution is applied independently for the title, description, and image. Explicit values are trimmed before deciding whether they are present.

| Preview Value | Primary Source | Fallback | Final Empty State |
| --- | --- | --- | --- |
| Title | `seoTitle` | `title` | `Untitled` |
| Description | `seoDescription` | `summary` | `No description` |
| Image | `ogImageUrl` | `featuredImage` | No preview image surface |

```mermaid
flowchart TD
    Start["Render Preview"] --> CheckTitle{{"SEO title present?"}}
    CheckTitle -->|"Yes"| UseSeoTitle["Use SEO title"]
    CheckTitle -->|"No"| CheckSourceTitle{{"Content title present?"}}
    CheckSourceTitle -->|"Yes"| UseContentTitle["Use content title"]
    CheckSourceTitle -->|"No"| UseUntitled["Use Untitled"]
    UseSeoTitle --> CheckDescription{{"SEO description present?"}}
    UseContentTitle --> CheckDescription
    UseUntitled --> CheckDescription
    CheckDescription -->|"Yes"| UseSeoDescription["Use SEO description"]
    CheckDescription -->|"No"| CheckSummary{{"Summary present?"}}
    CheckSummary -->|"Yes"| UseSummary["Use summary"]
    CheckSummary -->|"No"| UseNoDescription["Use No description"]
    UseSeoDescription --> CheckImage{{"OG image present?"}}
    UseSummary --> CheckImage
    UseNoDescription --> CheckImage
    CheckImage -->|"Yes"| UseOgImage["Use OG image"]
    CheckImage -->|"No"| UseFeaturedImage{{"Featured image present?"}}
    UseFeaturedImage -->|"Yes"| UseFeatured["Use featured image"]
    UseFeaturedImage -->|"No"| NoImage["Render no image state"]
```

## Live Preview

The preview is a visual approximation of a social sharing card rather than a metadata writer. It renders:

- The configured `domain`, displayed in uppercase.
- The effective title, limited visually to two lines.
- The effective description, limited visually to three lines.
- The effective image in a fixed image region, or a globe-based no-image state.

The preview image uses a cover treatment, while the image-management surface uses a contained treatment so the uploaded asset can be inspected without cropping. Both surfaces share the `SEO_MEDIA_BOX_HEIGHT` layout constant where applicable, keeping the editor columns visually aligned.

## AI Confidence Presentation

Each of the three SEO text fields can optionally display AI metadata. When the corresponding confidence value is not `undefined`, the component renders:

1. `AIGeneratedBadge`, identifying the value as AI-generated.
2. `ConfidenceBadge`, showing the confidence label and percentage at small size.

The component does not calculate confidence scores or decide whether a value should be generated. It only presents scores supplied by the parent.

## State Management

The component uses three local state values:

| State | Purpose |
| --- | --- |
| `imageError` | Prevents repeated rendering of an image that failed to load and switches the surface to its empty-state presentation. |
| `isUploading` | Disables upload interactions and displays a loading indicator during the parent upload operation. |
| `fileInputRef` | Stores the hidden file input element so visible upload controls can trigger it programmatically. |

SEO values remain fully controlled by the parent. Local state therefore represents transient UI concerns only and does not become a second source of truth for persisted content.

## Responsive Layout And Accessibility Considerations

The editor uses single-column layout by default and switches to two columns at the `content-lg` breakpoint. The title and keyword fields share a row, as do the description and image controls.

The component supplies meaningful image alternative text using either `OG Image` in the editor surface or the effective preview title in the preview card. Visible controls use buttons, while the native file input remains hidden and is activated by the surrounding upload interaction.

The `disabled` prop is applied to text controls, upload actions, and the file input. The empty image surface remains visually clickable only when an upload callback is available, so a read-only instance does not advertise an unavailable action.

## Integration Guidance

A consuming feature should:

1. Initialize every required string prop to an empty string rather than `undefined`.
2. Keep SEO fields controlled in the parent state or form library.
3. Implement `onOgImageUpload` when the feature supports media persistence.
4. Return the canonical uploaded image URL from the upload callback.
5. Clear or replace the explicit Open Graph URL through `onOgImageUrlChange`.
6. Supply `title`, `summary`, and `featuredImage` so the preview remains useful before SEO-specific fields are completed.
7. Pass `disabled` while the surrounding form is unavailable or being submitted.

## Error And Edge-Case Behavior

- Empty explicit fields use their configured fallback values in the preview.
- Whitespace-only SEO values are treated as empty for fallback selection.
- A missing upload callback produces a non-interactive no-image state and removes the upload action from an existing image.
- An image-load failure switches both image surfaces away from the failed image through shared local error state.
- Upload failures are logged and do not update the image URL.
- Values supplied programmatically above the shared title or description limits are visibly flagged even though normal typing is constrained by `maxLength`.
- Removing an image clears `ogImageUrl`; it does not modify `featuredImage`, so the featured-image fallback can appear immediately afterward.

## Dependency Summary

The module is part of `@flamingo-stack/openframe-frontend-core`, consumed at version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` according to the repository ecosystem metadata.

Its direct implementation dependencies provide the following capabilities:

| Dependency Area | Used For |
| --- | --- |
| `lucide-react` | Globe, external-link, upload, close, and loading icons. |
| React state and event types | Upload state, image-error state, file-input references, and change-event typing. |
| Next image shim | Responsive image rendering in the editor and preview. |
| Shared media utilities | Accepted image-file types. |
| Shared SEO constants | Title and description length budgets. |
| Shared UI primitives | Inputs, textarea, labels, buttons, and field layout. |
| AI feature components | AI-generated and confidence indicators. |
| Shared class-name utility | Conditional styling for validation and layout states. |

## Testing Focus

Tests or manual verification for this module should cover:

- Controlled updates for all four editable SEO values.
- Title and description counters at, below, and above their limits.
- AI badges appearing only when confidence values are provided.
- Primary values taking precedence over fallbacks.
- Fallback indicators appearing for empty title, description, and image values.
- Successful upload propagation and loading-state transitions.
- Rejected uploads clearing the loading state without changing the image URL.
- Image replacement and removal actions.
- Image-load failure behavior.
- Disabled controls and the no-upload-callback state.
- Responsive two-column and single-column layouts.

## Source Of Truth

The implementation and exported symbols are maintained in the OpenFrame OSS Library source file [`seo-editor-preview.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/seo-editor-preview.tsx). This repository consumes the published frontend-core artifact rather than defining a local copy of the component.
