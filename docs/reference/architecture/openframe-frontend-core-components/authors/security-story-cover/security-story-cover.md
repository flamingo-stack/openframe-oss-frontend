# Security Story Cover

The Security Story Cover module renders the visual cover associated with a security story across page, card, stage, and story-detail layouts. It provides a fixed image slot, loading skeleton, responsive sizing, image-error fallback, and a kind-specific icon fallback when no usable cover image is available.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The source is [security-story-cover.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-cover.tsx).

## Purpose and Scope

`SecurityStoryCover` is the shared presentation component for security-story imagery. It does not fetch a story or decide which story to display. Instead, the caller supplies a small story projection containing the cover URL, story kind, and title, while the component determines:

- Which visual slot to reserve for the selected layout variant.
- Whether to show a rectangular loading skeleton.
- Whether the cover image should be eagerly prioritized.
- Whether the cover should be decorative or exposed as the primary visual region.
- How to recover when the image URL is missing or the image request fails.

The component is deliberately visual rather than content-bearing. When a cover image exists, it is rendered with an empty alternative-text value because the story headline provides the meaningful label. When there is no image, the story kind's shared icon is rendered in the same reserved slot.

## Position in the Security Story UI

The component belongs to the shared security-story presentation layer. It is intended to be composed by higher-level surfaces such as story cards, stage cards, and story pages. Those parents own story selection, text, navigation, and page structure; `SecurityStoryCover` owns only the cover slot and its visual states.

```mermaid
flowchart LR
    StoryData["Security Story Summary"] --> Cover["Security Story Cover"]
    Cover --> Slot["Fixed Visual Slot"]
    Cover --> Skeleton["Unified Skeleton"]
    Cover --> Image["Cover Image"]
    Cover --> KindIcon["Security Story Kind Icon"]
    Slot --> Page["Story Page"]
    Slot --> Card["Story Card"]
    Slot --> Stage["Stage Card"]
```

The application consumes the component through the frontend-core artifact. The component itself imports shared frontend primitives for image rendering, fallback handling, sizing, class composition, loading state, and security-story icon selection.

```mermaid
flowchart TD
    App["Application Surface"] --> Package["Frontend Core Package"]
    Package --> Cover["Security Story Cover"]
    Cover --> ImageShim["Next Image Shim"]
    Cover --> FallbackHook["Image Fallback Hook"]
    Cover --> ImageSizes["Image Slot Sizing"]
    Cover --> LoadingScope["Loading Scope"]
    Cover --> Skeleton["Unified Skeleton"]
    Cover --> IconMap["Security Story Kind Icon Map"]
    Cover --> StoryTypes["Security Story Summary Type"]
```

## Component Contract

### Input Type

The `story` property accepts an optional projection of `SecurityStorySummary`:

- `coverUrl`: the candidate URL for the transparent cover illustration.
- `kind`: the security-story kind used to select the fallback icon.
- `title`: the story title. The component receives it as part of the projection, although the cover itself uses an empty image `alt` value because the surrounding headline supplies the accessible story name.

The component also accepts these presentation properties:

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `story` | `Pick<SecurityStorySummary, 'coverUrl' \| 'kind' \| 'title'> \| null` | `undefined` | Supplies the story data needed for image or icon rendering. |
| `loading` | `boolean` | `false` | Explicitly requests the loading skeleton. |
| `variant` | `'page' \| 'card' \| 'stage' \| 'story'` | `'page'` | Selects the slot dimensions, image `sizes` hint, corner treatment, and default priority. |
| `priority` | `boolean` | Variant-dependent | Overrides the variant's default image priority when provided. |
| `className` | `string` | `undefined` | Adds classes to the outer cover frame. |

The component also reads the surrounding loading scope. Loading is active when any of the following is true:

1. A parent loading scope is active.
2. The `loading` property is true.
3. `story` is absent or null.

This means a missing story is treated as an intentional loading state rather than an invalid-input render path.

## Cover Variants

The `COVER_PLACE` configuration centralizes the geometry and image-loading policy for every supported placement. Every variant reserves its box before an image arrives, preventing layout movement when the image loads.

| Variant | Slot geometry | Image size hint | Corners | Default lead behavior |
| --- | --- | --- | --- | --- |
| `page` | Full width, `21:9` aspect ratio | Hero slot | Extra-large rounded corners | Lead visual |
| `story` | Square, full width, maximum width `320px` | Panel slot | Extra-large rounded corners | Lead visual |
| `stage` | `72px` square, increasing to `150px` at the `720px` container breakpoint | Preview slot | Medium rounded corners | Non-lead visual |
| `card` | Fixed `72px` square | Mark slot | Medium rounded corners | Non-lead visual |

The `lead` flag is an internal placement property. It controls whether the outer frame is treated as an important visual region and establishes the default image loading priority. The page and story variants are lead placements; card and stage variants are not.

```mermaid
flowchart TD
    Variant["Selected Variant"] --> PagePlace["Page: 21 to 9 Hero Slot"]
    Variant --> StoryPlace["Story: Square Panel Slot"]
    Variant --> StagePlace["Stage: Responsive Square Preview"]
    Variant --> CardPlace["Card: 72 Pixel Mark"]
    PagePlace --> Lead["Lead Placement"]
    StoryPlace --> Lead
    StagePlace --> Supporting["Supporting Placement"]
    CardPlace --> Supporting
    Lead --> Priority["Priority by Default"]
    Supporting --> Lazy["Lazy by Default"]
```

## Rendering States

### Loading State

When loading is active, the component returns `UnifiedSkeleton` with the rectangular variant. The skeleton receives the same frame classes and corner treatment as the eventual cover. This keeps the slot dimensions stable and ensures the loading state has the same visual shape as the loaded state.

No image or fallback icon is rendered during this state.

### Image State

When `useImageFallback` produces a usable source, the component renders the shared image shim with:

- `fill`, so the image occupies the reserved frame.
- `object-contain`, so the complete transparent illustration remains visible rather than being cropped.
- The selected responsive `sizes` hint.
- The computed priority value.
- The fallback hook's error handler.
- An empty `alt` value because the story headline is the content label.

The source is expected to be a transparent PNG whose background has already been removed. Consequently, the image has no independent fill or box and is displayed over the page's existing surface and theme.

### Kind Icon State

If there is no usable cover source, the component renders a centered icon from `SECURITY_STORY_KIND_ICON` using the story's `kind`. The icon is sized to one-third of the slot in both dimensions and uses the secondary text color. This preserves the cover's footprint while communicating the story category.

### Image Error Recovery

The fallback hook receives `story.coverUrl` and returns the current source plus an error callback. If the image fails to load, the callback updates the fallback state. On the next render, the component follows the same no-source branch and displays the kind icon in the original location.

```mermaid
flowchart TD
    Start["Render Security Story Cover"] --> Loading{{"Loading or Story Missing?"}}
    Loading -->|"Yes"| ShowSkeleton["Render Rectangular Skeleton"]
    Loading -->|"No"| ReadFallback["Read Fallback Source"]
    ReadFallback --> HasSource{{"Usable Cover Source?"}}
    HasSource -->|"Yes"| RenderImage["Render Contained Cover Image"]
    HasSource -->|"No"| RenderIcon["Render Kind Icon"]
    RenderImage --> ImageError{{"Image Load Fails?"}}
    ImageError -->|"No"| Complete["Keep Cover Image"]
    ImageError -->|"Yes"| RetryFallback["Update Fallback State"]
    RetryFallback --> RenderIcon
    ShowSkeleton --> Complete
    RenderIcon --> Complete
```

## Image Loading and Performance

The component distinguishes the largest visual paint from supporting covers:

- `page` and `story` placements are lead placements and default to priority loading.
- `card` and `stage` placements are supporting placements and default to non-priority loading so they can load as the reader approaches them.
- The explicit `priority` property overrides the placement default when a caller has a more specific rendering policy.
- The `sizes` value is selected from shared image-slot definitions rather than being duplicated in this component.
- Fixed dimensions and aspect ratios are applied before the image request resolves, avoiding cumulative layout shift.

The component does not itself perform data fetching. Image retrieval and error handling are delegated to the image shim and fallback hook, allowing the shared frontend infrastructure to control URL handling and image behavior consistently across the application.

## Accessibility and Semantics

The outer frame sets `aria-hidden` only for non-lead placements. Therefore:

- Page and story covers remain available as meaningful visual regions in the accessibility tree.
- Card and stage covers are treated as decorative because their adjacent card content supplies the story's textual meaning.
- Loaded cover images use `alt=""` so screen readers do not announce the story title twice.
- The kind icon fallback is placed inside the same frame and inherits the frame's decorative or lead semantics.

The component does not create a link, heading, button, or navigation action. Interactive semantics must be supplied by the parent story card or page component.

## Component Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as Parent Surface
    participant Cover as Security Story Cover
    participant Scope as Loading Scope
    participant Hook as Image Fallback Hook
    participant Image as Image Shim
    participant Icon as Kind Icon Map

    Parent->>Cover: Provide story and variant
    Cover->>Scope: Read current loading scope
    Scope-->>Cover: Loading state
    alt Loading is active
        Cover-->>Parent: Render reserved skeleton slot
    else Story is available
        Cover->>Hook: Initialize with cover URL
        Hook-->>Cover: Source and error handler
        alt Source is available
            Cover->>Image: Render contained image
            Image-->>Cover: Load success or error
            alt Image fails
                Cover->>Hook: Invoke error handler
                Hook-->>Cover: Clear or replace source
                Cover->>Icon: Select icon by story kind
                Icon-->>Parent: Render fallback icon
            else Image succeeds
                Image-->>Parent: Display cover illustration
            end
        else Source is unavailable
            Cover->>Icon: Select icon by story kind
            Icon-->>Parent: Display fallback icon
        end
    end
```

## Styling and Layout Invariants

The outer frame always combines `relative` and `overflow-hidden` with the selected placement box. This provides a stable containing block for the filled image and clips content to the intended bounds.

Placement-specific corner classes are applied to both the skeleton and loaded frame. The image itself uses containment rather than cover cropping, which is important for illustrations that must remain whole and for transparent artwork that should not be forced to fill the slot.

The `className` property is appended to the frame after the standard frame and placement classes. Callers can therefore add layout or theme-specific classes, but they should preserve the placement's box and positioning assumptions when extending the component.

## Failure and Edge-Case Behavior

| Condition | Result |
| --- | --- |
| `story` is omitted or null | Rectangular loading skeleton |
| `loading` is true | Rectangular loading skeleton |
| Parent loading scope is active | Rectangular loading skeleton |
| `coverUrl` is absent | Centered icon for `story.kind` |
| Cover request fails | Fallback hook transitions to the kind icon |
| `priority` is omitted | Lead variants are prioritized, others are not |
| `priority` is supplied | Supplied value overrides the variant default |
| Unknown variant at runtime | Not expected; the typed variant is used to index `COVER_PLACE` |

The component assumes that a non-loading story includes a valid `kind` understood by the shared icon map. Validation of story data belongs to the data and type layers rather than to this visual component.

## Maintenance Guidance

When changing this component, keep the following boundaries intact:

1. Add new placements to `SecurityStoryCoverVariant` and `COVER_PLACE` together.
2. Preserve a fixed box for every placement so loading and loaded states have identical geometry.
3. Keep image sizing hints in the shared image-size definitions rather than embedding responsive policy in callers.
4. Preserve the fallback path from failed image to kind icon.
5. Reconsider `aria-hidden` and `alt` behavior whenever a placement becomes interactive or gains independent text.
6. Keep image priority limited to the largest paint unless a page-level performance decision explicitly requires otherwise.
7. Use the shared image shim, loading scope, skeleton, class utility, and icon map so behavior remains consistent with other frontend-core components.

## Summary

Security Story Cover is a small, policy-rich rendering boundary. It turns a security story summary into a stable visual slot that works across four layouts, handles loading without layout shift, prioritizes only lead imagery, preserves transparent illustrations with containment, and degrades gracefully to a kind-specific icon when imagery is unavailable. Higher-level security-story surfaces remain responsible for content, navigation, and interaction while this component provides consistent cover presentation.
