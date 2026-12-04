# Ui Entity Image

The Ui Entity Image module provides a consistent, authenticated image surface for entity records in the OpenFrame frontend. It renders an entity image when a usable source is available, derives a person-initials fallback when it is not, and presents a matching skeleton while the surrounding record is loading.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's `apps/web` application. Its source is [entity-image.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/entity-image.tsx).

## Purpose and Scope

Ui Entity Image centralizes the visual and loading behavior needed for entity thumbnails such as people, organizations, or other records with an optional image. It is intentionally small, but it coordinates several shared concerns:

- Authenticated image resolution for protected asset hosts.
- Per-source image failure handling.
- Initials derived from fallback text or alternative text.
- Responsive entity sizing with a documented override path.
- A skeleton that uses the same dimensions and corner radius as the loaded state.
- Decorative and accessible loading behavior inherited from shared UI primitives.

The module does not fetch record data, upload images, decide which entity image URL is authoritative, or open an image gallery. Callers provide the optional source and descriptive text.

## Architecture Overview

Ui Entity Image is a presentation boundary between record data and the shared image, authentication, formatting, and loading primitives.

```mermaid
flowchart TD
    Caller["Entity Record View"] --> EntityImage["EntityImage"]
    EntityImage --> LoadingScope["Loading Scope"]
    EntityImage --> AuthImage["Authenticated Image Hook"]
    EntityImage --> Fallback["Image Fallback Hook"]
    EntityImage --> Initials["Person Initials Formatter"]
    EntityImage --> ImageSurface["Image Surface"]
    EntityImage --> InitialsSurface["Initials Surface"]
    EntityImage --> Skeleton["Unified Skeleton"]
    AuthImage --> ImageSurface
    Fallback --> ImageSurface
    Initials --> InitialsSurface
    LoadingScope --> Skeleton
```

The implementation belongs to the shared library rather than to an application-specific feature. The frontend application supplies props, while the shared library owns the rendering contract and visual defaults.

## Component Contract

The module exposes `EntityImageProps` as its public prop contract. The source also exports the `EntityImage` component and the `ENTITY_IMAGE_SIZE` default-size constant.

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `src` | `string \| null \| undefined` | `undefined` | Optional image source. It is passed through authenticated asset resolution before rendering. |
| `alt` | `string \| undefined` | `undefined` | Accessible image description and the default source for initials. |
| `fallbackText` | `string \| undefined` | `alt` | Overrides the text used to derive initials. |
| `sizeClassName` | `string \| undefined` | `ENTITY_IMAGE_SIZE` | Replaces the component's complete size class for both images, initials, and skeletons. |
| `className` | `string \| undefined` | `undefined` | Adds caller styling without replacing the component's structural size contract. |

### Size Semantics

The default size is `TILE_SIZE.entity`, currently `size-[52px] content-md:size-[60px]`. This makes the entity surface responsive: it is 52 pixels at the base content size and 60 pixels at the `content-md` breakpoint.

`sizeClassName` is a replacement, not a class merge target. Callers should use it when a different box size is required. Using `className` with independent width and height utilities can leave the responsive default partially active, producing different dimensions across breakpoints.

The rendered image also receives `IMAGE_FIXED_PX.thumb` as its intrinsic width and height hint, currently 64 pixels. Those intrinsic values do not control the final responsive box; the `size-*` classes do.

## Rendering States

The component has three primary states.

```mermaid
flowchart TD
    Start["Render Ui Entity Image"] --> Held{{"Loading scope active?"}}
    Held -->|"Yes"| Loading["Render matching skeleton"]
    Held -->|"No"| Resolve["Resolve authenticated source"]
    Resolve --> Source{{"Usable source available?"}}
    Source -->|"No"| Initials["Render initials surface"]
    Source -->|"Yes"| Image["Render image surface"]
    Image --> Error{{"Image load fails?"}}
    Error -->|"Yes"| MarkFailed["Mark current source failed"]
    MarkFailed --> Resolve
    Error -->|"No"| Complete["Display image"]
    Loading --> Complete
    Initials --> Complete
```

### Loading State

When `useLoadingScope()` returns `true`, the component does not resolve or fetch the supplied image source. It immediately returns `EntityImageSkeleton` with the same `sizeClassName`, `className`, and `rounded-md` radius used by the other states.

This avoids starting asset work for records that are still represented by loading placeholders. `UnifiedSkeleton` supplies the shared skeleton surface, animation, and accessibility behavior. Unless a loading container supplies an explicit label, the skeleton is hidden from assistive technology.

### Initials Fallback State

When loading is complete but no resolved source exists, the component renders a `div` with:

- A flex layout that centers the fallback text.
- `shrink-0` to preserve the entity tile dimensions.
- A border and OpenFrame design-system background and secondary text colors.
- The shared `rounded-md` radius.
- Initials generated from `fallbackText ?? alt`.
- A question mark when no initials can be derived.

The fallback surface receives `aria-label={alt}`. The fallback is therefore still identifiable to assistive technology when an image is absent, subject to the caller providing meaningful alternative text.

### Image State

When a resolved source exists, the component renders the shared image shim with:

- `alt={alt ?? ''}`.
- An `onError` handler from `useImageFallback`.
- `object-contain` to preserve the source image inside the entity box.
- A border, fixed radius, and the selected size classes.
- `unoptimized`, because authenticated asset resolution can produce a `blob:` URL that an image optimizer cannot fetch.
- A 64-pixel intrinsic hint from `IMAGE_FIXED_PX.thumb`.

## Data and Control Flow

The source value passes through two independent stages: authentication-aware resolution and failed-source filtering.

```mermaid
sequenceDiagram
    participant View as Entity Record View
    participant Image as EntityImage
    participant Auth as Authenticated Image Hook
    participant Failure as Image Fallback Hook
    participant Surface as Image Surface
    View->>Image: Provide src, alt, and sizing props
    Image->>Auth: Resolve src for image/*
    Auth-->>Image: Return authenticated source or null
    Image->>Failure: Register resolved source as candidate
    Failure-->>Image: Return source and onError handler
    Image->>Surface: Render resolved source
    Surface-->>Failure: Report load failure
    Failure-->>Image: Exclude failed source
    Image->>Image: Render initials when no candidate remains
```

`useAuthedImageSrc` delegates to the shared authenticated asset machinery with the `image/*` media type. This allows protected image endpoints to be represented by a browser-loadable source without exposing authentication details in the component.

`useImageFallback` keeps a set of failed candidates. In this module there is normally one candidate, but the hook's candidate model allows the shared behavior to remain compatible with multi-source fallback patterns. When the active source fails, it is marked failed and the component re-renders the initials state if no other candidate remains.

## Dependencies and Responsibilities

| Dependency | Responsibility in Ui Entity Image |
| --- | --- |
| `useAuthedImageSrc` | Converts an optional image URL into an authenticated image asset source. |
| `useImageFallback` | Tracks failed image candidates and exposes the error callback. |
| `TILE_SIZE.entity` | Defines the responsive default entity box. |
| `IMAGE_FIXED_PX.thumb` | Provides the image's intrinsic size hint. |
| `personInitials` | Produces first-and-last initials from fallback text. |
| `UnifiedSkeleton` | Supplies the shared loading placeholder surface. |
| `useLoadingScope` | Indicates whether the parent record is currently held in a loading state. |
| `cn` | Merges structural and caller-provided class names. |
| Next image shim | Provides the shared image rendering abstraction used by the library. |

These dependencies are consumed from the `@flamingo-stack/openframe-frontend-core` package pinned by this repository at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Styling and Accessibility

The image, initials, and skeleton states intentionally share the same size and radius. This prevents layout shifts when a record transitions from loading to fallback or from fallback to an image.

The accessibility contract differs by state:

- The image uses the caller's `alt` text, or an empty alternative when none is supplied.
- The initials surface uses `aria-label={alt}`.
- The skeleton is decorative by default and is hidden from assistive technology by `UnifiedSkeleton` unless a containing loading primitive supplies a named loading status.
- The component does not infer descriptive text from `src`; callers should provide meaningful `alt` text for identifiable entities.

For decorative imagery, an empty `alt` value is appropriate. For people or named entities, callers should provide a name in `alt` and may use `fallbackText` when the initials source should differ from the image description.

## Integration Guidance

Use the component at entity boundaries where the record may have a protected or missing image. Keep data selection outside the component and pass the selected URL directly through `src`.

Recommended integration behavior:

1. Provide a stable `alt` value based on the entity's display name.
2. Provide `fallbackText` only when initials should use a different label.
3. Use `sizeClassName` for a different complete box size.
4. Use `className` for color, spacing, or surrounding layout adjustments rather than width and height overrides.
5. Wrap the record region in the application's loading scope when the entity is being fetched.
6. Treat a missing source and a failed source as normal fallback conditions, not as exceptional application errors.

A typical usage shape is shown below. The example illustrates the public contract without assuming a particular record type.

```tsx
<EntityImage
  src={entity.imageUrl}
  alt={entity.displayName}
  fallbackText={entity.initialsName}
/>
```

For a compact, explicitly sized surface, replace the full size contract through `sizeClassName`:

```tsx
<EntityImage
  src={entity.imageUrl}
  alt={entity.displayName}
  sizeClassName="size-10"
  className="border-0"
/>
```

## Failure and Edge Cases

- **No `src`:** The authenticated image hook receives no source, so the component renders initials or `?`.
- **Null or empty source:** The same initials path is used because no resolved source is available.
- **Authentication failure:** If no browser-loadable source is returned, the component uses the initials surface.
- **Image request failure:** The active candidate is marked failed by `useImageFallback`; the component falls back without retrying the same source during that render lifecycle.
- **Missing `alt` and `fallbackText`:** `personInitials` produces no initials and the fallback displays `?`. The caller should supply accessible entity text whenever possible.
- **Loading scope active:** The source is deliberately not resolved, and the skeleton is rendered instead.
- **Caller size conflict:** Width and height utilities in `className` do not reliably replace the responsive default. Use `sizeClassName`.

## Maintenance Notes

Changes to this module should preserve the following invariants:

- All three visual states use the same radius and selected size.
- Loading scope prevents image resolution and fetching.
- Authenticated sources remain unoptimized when they can be represented by `blob:` URLs.
- Image errors transition to a safe fallback instead of leaving a broken image surface.
- Alternative text remains caller-controlled.
- The default responsive size remains owned by `ENTITY_IMAGE_SIZE`, not duplicated in application code.

The module is part of the shared library artifact rather than a standalone application feature. When changing its prop contract or fallback behavior, review all consumers of `EntityImageProps` and validate the resulting rendering in both loading and non-loading scopes.

## Summary

Ui Entity Image is the standard entity-thumbnail boundary for the OpenFrame frontend. It combines authenticated asset resolution, resilient image failure handling, initials generation, responsive sizing, and loading placeholders into one predictable component. Its small public API keeps record-specific decisions with callers while ensuring consistent visual and accessibility behavior across the application.
