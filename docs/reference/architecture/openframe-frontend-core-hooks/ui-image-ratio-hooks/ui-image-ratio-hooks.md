# Ui Image Ratio Hooks

The Ui Image Ratio Hooks module provides the `useImageRatio` React hook for measuring an image after it loads. It exposes the image's intrinsic width-to-height ratio only while that measurement belongs to the currently requested image source. This prevents a newly selected image, fallback image, or cleared source from inheriting the dimensions of the preceding image.

The hook is implemented by the OpenFrame OSS Library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Ui Image Ratio Hooks addresses a small but important piece of responsive image behavior:

- It waits for the browser to load the image before reporting dimensions.
- It calculates the ratio as `naturalWidth / naturalHeight`.
- It returns `null` while the current source has not been measured.
- It associates each measurement with the `src` value that produced it.
- It provides an `onLoad` callback that can be attached directly to an image element.
- It avoids rendering a new source using the previous source's ratio.

The hook does not fetch images, perform authentication, observe layout size, calculate CSS dimensions, or provide a fallback image. Those concerns remain with the image component or the surrounding image and media infrastructure.

## Ownership and Source

The implementation belongs to the OpenFrame OSS Library rather than this application repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`use-image-ratio.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-image-ratio.ts)
- **Exported hook:** `useImageRatio`

This repository runs the hook from its web application through the pinned frontend-core dependency. The source link above is the authoritative implementation reference.

## Architecture Overview

Ui Image Ratio Hooks is a client-side adapter between a browser image element and React state. The browser supplies intrinsic dimensions through the image load event, and the hook stores the resulting ratio together with the source that was loaded.

```mermaid
flowchart LR
    Consumer["Image Consumer"] --> Hook["useImageRatio"]
    Hook --> State["Measured Source and Ratio"]
    Image["HTML Image Element"] -->|"load event"| Handler["onLoad Callback"]
    Handler --> Hook
    Hook --> Result["ratio and onLoad"]
    Result --> Consumer
```

The hook has no network or server-side dependency at runtime. Its only external runtime inputs are the current `src` value and the browser's `HTMLImageElement` load event.

## Public API

### `useImageRatio`

```typescript
useImageRatio(src: string | null | undefined): {
  ratio: number | null;
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
}
```

#### Input

| Parameter | Type | Description |
| --- | --- | --- |
| `src` | `string \| null \| undefined` | The source identity associated with the image currently being rendered. |

The hook accepts a missing source because an image may be unset, loading from a later decision, or temporarily replaced by a fallback. The source value is also used as the identity for the measurement currently stored by the hook.

#### Return Value

| Property | Type | Description |
| --- | --- | --- |
| `ratio` | `number \| null` | The current image's intrinsic width-to-height ratio, or `null` until a matching image has loaded successfully. |
| `onLoad` | `(event: SyntheticEvent<HTMLImageElement>) => void` | A React load-event handler that reads `naturalWidth` and `naturalHeight` from the image element and records a valid measurement. |

## Measurement Lifecycle

The lifecycle is deliberately source-aware. A measurement is not considered usable merely because some image has loaded; it must belong to the source passed to the current hook invocation.

```mermaid
stateDiagram-v2
    [*] --> Unmeasured
    Unmeasured --> Measured: "matching image loads with positive dimensions"
    Measured --> Unmeasured: "src changes"
    Measured --> Measured: "same src loads again"
    Unmeasured --> Unmeasured: "load has zero width or height"
    Measured --> Unmeasured: "src becomes null or undefined"
```

The implementation stores either no measurement or an object containing:

```typescript
{
  src: string | null | undefined;
  ratio: number;
}
```

On every render, the returned `ratio` is exposed only when the stored `src` is strictly equal to the current `src`. Otherwise, the hook returns `null` even if a measurement from an earlier source remains in state.

## Data Flow

The following sequence shows how a consumer obtains a ratio without allowing stale dimensions to leak into a new image frame.

```mermaid
sequenceDiagram
    participant Consumer as Image Consumer
    participant Hook as useImageRatio
    participant Image as Browser Image Element
    Consumer->>Hook: Pass current src
    Hook-->>Consumer: Return ratio or null and onLoad
    Consumer->>Image: Render image with onLoad
    Image-->>Hook: Emit load event with natural dimensions
    Hook->>Hook: Validate naturalWidth and naturalHeight
    Hook->>Hook: Store src and naturalWidth / naturalHeight
    Hook-->>Consumer: Return matching ratio on next render
    Consumer->>Hook: Pass a different src
    Hook-->>Consumer: Return null until the new source loads
```

## Core Behavior

### Source-Scoped Measurements

The hook stores the source together with the ratio rather than storing only a number. This is the central correctness property of the module. When `src` changes, the old measurement remains in internal state but is masked from the consumer because its source no longer matches.

This behavior is especially useful for:

- Image galleries where the selected image changes.
- Attachment previews where a fallback can replace an original asset.
- Cards that reuse one image frame for different records.
- Responsive media that must reserve space only after the active image is known.

### Intrinsic Dimensions

The ratio is based on `naturalWidth` and `naturalHeight`, which describe the image's intrinsic dimensions rather than its rendered CSS size. The calculation is:

```text
ratio = naturalWidth / naturalHeight
```

For example, an image with intrinsic dimensions of `1200` by `800` produces a ratio of `1.5`. The hook does not round or otherwise normalize the result.

### Invalid Load Protection

The load handler records a measurement only when both intrinsic dimensions are greater than zero. A load event with a zero width or zero height is ignored, leaving the hook without a valid measurement for that source.

This protects callers from division by zero and from treating an unusable browser measurement as layout data.

### Client-Side Execution

The source file is marked `'use client'` and imports React state and event types. The hook is therefore intended for client-side React execution, where an `HTMLImageElement` load event is available.

## Component Interaction

A typical consumer combines the hook with an image element and uses the ratio as optional layout information. The hook itself does not prescribe how the ratio is applied.

```typescript
function ImageFrame({ src }: { src: string | null }) {
  const { ratio, onLoad } = useImageRatio(src);

  return (
    <figure>
      <img src={src ?? undefined} onLoad={onLoad} alt="Preview" />
      {ratio !== null && <span>{ratio}</span>}
    </figure>
  );
}
```

The example illustrates the contract rather than a required rendering pattern. Consumers may use `ratio` for an aspect-ratio style, a placeholder calculation, an image gallery frame, or diagnostic output. They should attach the returned `onLoad` handler to the image whose `src` was supplied to the hook.

## Rendering and Source Changes

The source-aware return rule can be represented as a simple decision flow:

```mermaid
flowchart TD
    Start["Render with current src"] --> HasMeasurement{{"A measurement exists?"}}
    HasMeasurement -->|"No"| NullResult["Return ratio null"]
    HasMeasurement -->|"Yes"| SameSource{{"Measured src matches current src?"}}
    SameSource -->|"No"| NullResult
    SameSource -->|"Yes"| RatioResult["Return measured ratio"]
    NullResult --> WaitLoad["Wait for the current image load event"]
    WaitLoad --> PositiveDimensions{{"Both natural dimensions are positive?"}}
    PositiveDimensions -->|"No"| NullResult
    PositiveDimensions -->|"Yes"| StoreMeasurement["Store current src and calculated ratio"]
    StoreMeasurement --> RatioResult
```

When a consumer changes `src`, it does not need to manually clear the previous ratio. The hook's source comparison performs that invalidation at the return boundary.

## Usage Guidance

### Attach the Handler to the Matching Image

Use the `onLoad` returned from the same hook invocation that received the image's `src`. This keeps the source captured by the handler aligned with the image being measured.

### Treat `null` as the Unmeasured State

Consumers should handle `ratio === null` as a normal state, not as an error. It occurs before the first successful load and whenever the current source differs from the source of the last valid measurement.

### Do Not Assume a Ratio for Missing Sources

A `null` or `undefined` source produces no matching loaded image. Consumers should avoid using a non-null ratio as a substitute for a source or as proof that an image is available.

### Keep Layout Policy Outside the Hook

The hook returns measurement data only. Decisions about minimum dimensions, placeholders, object-fit behavior, aspect-ratio CSS, and fallback rendering belong to the consuming component.

## Edge Cases

| Situation | Result |
| --- | --- |
| Initial render with no prior measurement | `ratio` is `null`. |
| Image loads with positive intrinsic dimensions | The ratio is stored with the current `src`. |
| Image loads with `naturalWidth` equal to zero | No measurement is stored from that event. |
| Image loads with `naturalHeight` equal to zero | No measurement is stored from that event. |
| `src` changes after a successful load | The old ratio is hidden and `ratio` becomes `null` until the new source loads. |
| `src` changes back to a previously measured value | The hook exposes the stored measurement if the stored source matches that value. |
| The same source loads again | The measurement is replaced with the newly calculated ratio. |

The source comparison uses JavaScript strict equality. In practical terms, callers should provide a stable, canonical source string when they expect two renders to represent the same image.

## Testing Considerations

Tests for consumers of Ui Image Ratio Hooks should cover the observable contract:

1. The initial `ratio` is `null`.
2. A valid load event produces `naturalWidth / naturalHeight`.
3. A zero intrinsic dimension does not produce a ratio.
4. Changing `src` hides the prior measurement immediately.
5. A load for the new source exposes the new ratio.
6. The returned handler reads dimensions from the event's current target.

A test can model the browser event with an object whose `currentTarget` contains `naturalWidth` and `naturalHeight`, while the consumer verifies the returned `ratio` after the handler is invoked.

## Performance and Failure Boundaries

The hook has a small runtime footprint:

- It stores one measurement object at most.
- It performs one ratio calculation per accepted load event.
- It does not create observers, timers, subscriptions, or network requests.
- It does not retry failed image loads.

Image loading failures are outside the hook's contract. If a consumer needs error handling or fallback selection, it should combine this hook with the image fallback and asset-loading behavior used by the surrounding application.

## Relationship to the Frontend System

Ui Image Ratio Hooks is a focused utility in the frontend core hook layer. It can support image-oriented UI such as attachment previews, media galleries, record cards, and other components that need intrinsic aspect information. It is independent of the NATS, chat, API, and domain-specific hook layers because it consumes only a source identity and a browser image event.

```mermaid
flowchart TD
    Frontend["OpenFrame Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> UiHooks["UI Hooks"]
    UiHooks --> Ratio["Ui Image Ratio Hooks"]
    Ratio --> Browser["Browser Image Events"]
    Ratio --> Consumers["Image and Media Consumers"]
```

## Summary

Ui Image Ratio Hooks exposes one source-aware client hook, `useImageRatio`. It waits for a valid image load, calculates the intrinsic width-to-height ratio, and makes the result available only when it belongs to the currently supplied source. This design gives image consumers reliable measurement data without allowing stale dimensions to affect a newly rendered image.
