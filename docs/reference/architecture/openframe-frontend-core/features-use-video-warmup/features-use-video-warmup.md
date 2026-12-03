# Features Use Video Warmup

The Features Use Video Warmup module is a client-side video-loading utility from the `@flamingo-stack/openframe-frontend-core` library. It reduces the delay between a user selecting a public video and the first frame appearing by preconnecting to video origins and, when appropriate, preloading Supabase-hosted video bytes.

The module is intentionally conservative: it always prepares the network path, but only downloads video data when the video container is near the viewport, the browser has not enabled Save-Data, and the effective video URL belongs to the configured Supabase Storage origin.

## Module Location And Ownership

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by the frontend application. The source file is [`use-video-warmup.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/use-video-warmup.ts).

The module exports four core symbols:

| Symbol | Role |
| --- | --- |
| `saveDataEnabled` | SSR-safe browser capability check for `navigator.connection.saveData`. |
| `useVideoOriginPreconnect` | Preconnect-only hook for consumers that cannot provide a video-container ref. |
| `UseVideoWarmupResult` | Result type containing the viewport ref callback and proximity state. |
| `useVideoWarmup` | Full hook that combines origin preconnects with near-viewport, origin-gated video preloading. |

## Purpose And Design Goals

The module addresses the click-to-first-frame path for public video content. Its design has four goals:

1. Establish TCP and TLS connections to known video-bearing origins as early as possible.
2. Avoid downloading video bytes for content that is far below the viewport.
3. Respect the browser's Save-Data preference on potentially metered connections.
4. Avoid speculative preloads for Mux HLS and YouTube, where the implementation expects the player or provider to perform its own useful fetches.

The implementation is a hook rather than a player. It does not render video, fetch metadata, create a player instance, or manage playback state.

## Architecture Overview

The module has two operating paths. Both paths resolve the Supabase origin from an explicit option first and then from `ChatRuntime`. The full path additionally subscribes to near-viewport state and manages a temporary preload link.

```mermaid
flowchart TD
    Consumer["Video consumer"] --> Warmup["useVideoWarmup"]
    Consumer --> Preconnect["useVideoOriginPreconnect"]
    Warmup --> Runtime["ChatRuntime endpoints"]
    Preconnect --> Runtime
    Warmup --> Viewport["useNearViewport"]
    Warmup --> Gate["Preload gates"]
    Gate --> Link["Temporary video preload link"]
    Preconnect --> Origins["Mux and Supabase origins"]
    Link --> Storage["Supabase Storage video"]
    Origins --> Connections["Anonymous origin preconnects"]
```

### Dependency Responsibilities

- **`useChatRuntime`** supplies the default `supabaseStorageOrigin` through `runtime.endpoints` when the caller does not provide one.
- **`useNearViewport`** supplies a ref callback and an `isNear` boolean based on an intersection-observer-style near-viewport gate.
- **Mux origin constants** provide the stream and image origins used by the shared preconnect path.
- **React DOM** provides `preconnect`, allowing React to deduplicate matching preconnect hints.
- **The browser document** receives and later removes the temporary `link` element used for video preloading.

## Origin Preparation

`useVideoOriginPreconnect` is the common origin-preparation primitive. It resolves the Supabase origin as follows:

1. Use the `supabaseStorageOrigin` argument when it is defined.
2. Otherwise read `runtime?.endpoints.supabaseStorageOrigin` from `useChatRuntime`.
3. Always attempt to preconnect to the Mux stream origin.
4. Always attempt to preconnect to the Mux image origin.
5. Preconnect to the resolved Supabase origin only when one exists.

Every preconnect uses `crossOrigin: 'anonymous'`. This matches the static Mux hints described by the implementation and allows React 19 to deduplicate identical runtime hints. If a preconnect call throws, the hook does not propagate the error. In non-production builds it writes a warning to the console.

```mermaid
flowchart LR
    Input["Explicit Supabase origin"] --> Resolve["Resolve effective origin"]
    Runtime["ChatRuntime Supabase origin"] --> Resolve
    Resolve --> MuxStream["Mux stream origin"]
    Resolve --> MuxImage["Mux image origin"]
    Resolve --> Supabase["Resolved Supabase origin"]
    MuxStream --> Preconnects["Anonymous preconnect hints"]
    MuxImage --> Preconnects
    Supabase --> Preconnects
```

The Mux origins are stable public CDN hostnames and are represented by imported constants. The Supabase origin is deployment-specific and must remain configurable rather than being embedded in the library.

## Full Warmup Flow

`useVideoWarmup` composes the preconnect-only hook with `useNearViewport`. It returns the near-viewport ref and state to the consumer, which attaches the ref to the element that represents the video region.

The preload effect is eligible only when all of the following conditions hold:

- `isNear` is `true`.
- `videoUrl` is present.
- An effective Supabase origin is available.
- `saveDataEnabled()` is `false`.
- The origin parsed from `videoUrl` exactly matches the effective Supabase origin.

If any condition fails, the effect performs no preload. The hook still performs its origin preconnect work, including when `videoUrl` is absent.

```mermaid
flowchart TD
    Render["Hook render"] --> Preconnect["Preconnect video origins"]
    Render --> Observe["Observe consumer container"]
    Observe --> Near{{"Near viewport?"}}
    Near -->|"No"| Wait["Wait for proximity"]
    Near -->|"Yes"| HasUrl{{"Video URL present?"}}
    HasUrl -->|"No"| Skip["Skip preload"]
    HasUrl -->|"Yes"| HasOrigin{{"Supabase origin resolved?"}}
    HasOrigin -->|"No"| Skip
    HasOrigin -->|"Yes"| SaveData{{"Save-Data enabled?"}}
    SaveData -->|"Yes"| Skip
    SaveData -->|"No"| SameOrigin{{"URL matches Supabase origin?"}}
    SameOrigin -->|"No"| Skip
    SameOrigin -->|"Yes"| Inject["Inject low-priority video preload"]
    Inject --> Cleanup["Remove link on effect cleanup"]
```

### Near-Viewport Gate

The default `nearMargin` is `1000px`. This gives the browser roughly one viewport of lookahead on desktop while avoiding immediate downloads for distant content. Consumers may provide a different root margin when the layout, content density, or expected interaction distance requires it.

The module does not define the observer itself. It delegates observation to `useNearViewport`, so the consumer only needs to attach the returned `ref` callback to an element.

### Save-Data Gate

`saveDataEnabled` is the single Save-Data check used by the preload gate. It behaves as follows:

- On the server, it returns `false` because `navigator` is unavailable.
- In a browser, it reads `navigator.connection?.saveData`.
- It returns `true` only when the value is exactly `true`.
- Missing browser connection information is treated as Save-Data being disabled.

This behavior prevents the warmup code from failing during server rendering while ensuring an explicit browser preference suppresses speculative video bytes.

### URL And Origin Gate

The preload path parses `videoUrl` with `new URL(videoUrl, 'http://placeholder.local')`. This supports absolute URLs and safely handles URL parsing without relying on the current page origin. Invalid URLs are ignored.

The resulting URL origin must equal `resolvedOrigin` exactly. This means the module preloads only the configured Supabase-hosted asset. Mux URLs and YouTube URLs are intentionally no-ops on the preload side, even though their origins are still preconnected.

## Preload Link Lifecycle

When all gates pass, the effect creates a document link with these properties:

| Property | Value | Reason |
| --- | --- | --- |
| `rel` | `preload` | Requests the asset before normal media interaction. |
| `as` | `video` | Identifies the resource type to the browser. |
| `href` | `videoUrl` | Uses the effective URL supplied by the consumer. |
| `crossOrigin` | `anonymous` | Matches the expected public asset request mode. |
| `fetchPriority` | `low`, when supported | Avoids competing with the page's LCP image and other critical resources. |

The link is appended to `document.head`. The effect cleanup removes the same link when its dependencies change or the component unmounts. This prevents stale URLs from accumulating in the document head.

```mermaid
sequenceDiagram
    participant Consumer as Video consumer
    participant Hook as Warmup hook
    participant Browser as Browser document
    participant CDN as Supabase Storage
    Consumer->>Hook: Render with video URL and container ref
    Hook->>Hook: Preconnect Mux and Supabase origins
    Hook->>Hook: Receive near viewport state
    alt Preload gates pass
        Hook->>Browser: Append low-priority video preload link
        Browser->>CDN: Request video bytes
        Hook-->>Consumer: Return ref and isNear true
    else A gate fails
        Hook-->>Consumer: Return ref and isNear state
    end
    Consumer->>Hook: Unmount or change URL
    Hook->>Browser: Remove managed preload link
```

## Public API

### `saveDataEnabled`

```typescript
saveDataEnabled(): boolean
```

Returns whether the current browser explicitly requests reduced data usage. The function is safe to call during server rendering.

### `useVideoOriginPreconnect`

```typescript
useVideoOriginPreconnect(options?: {
  supabaseStorageOrigin?: string;
}): void
```

Use this variant when the consumer cannot attach a ref to the element that will contain the video. It preconnects to Mux stream and image origins and, when available, the configured Supabase origin. It does not create an intersection-observer subscription and does not inject preload links.

The explicit origin takes precedence over the runtime origin. If neither is available, Mux preconnects still occur.

### `UseVideoWarmupResult`

```typescript
interface UseVideoWarmupResult<T extends Element = HTMLDivElement> {
  ref: (node: T | null) => void;
  isNear: boolean;
}
```

The `ref` callback is attached to the consumer's video container. `isNear` exposes the current near-viewport state for diagnostics or complementary UI behavior.

### `useVideoWarmup`

```typescript
useVideoWarmup<T extends Element = HTMLDivElement>(options?: {
  videoUrl?: string | null;
  supabaseStorageOrigin?: string;
  nearMargin?: string;
}): UseVideoWarmupResult<T>
```

| Option | Default | Description |
| --- | --- | --- |
| `videoUrl` | `undefined` | Effective video URL. A missing value skips preload but does not skip preconnect. |
| `supabaseStorageOrigin` | Runtime endpoint | Deployment-specific Supabase Storage origin. Explicit input overrides the runtime value. |
| `nearMargin` | `'1000px'` | Near-viewport root margin used by the viewport hook. |

## Consumer Integration Pattern

A consumer that owns the video container should use the full hook and attach the returned ref to that container. The hook does not require the consumer to use a particular video player.

```tsx
const { ref, isNear } = useVideoWarmup({
  videoUrl: publicVideoUrl,
  nearMargin: '1000px',
});

return (
  <section ref={ref} data-video-near={isNear}>
    <VideoPlayer src={publicVideoUrl} />
  </section>
);
```

The example shows the integration shape only. The warmup hook and the player remain separate concerns: the player renders and plays the media, while the hook manages network hints.

A consumer that delegates video rendering to another component and cannot place a ref on the video container should use `useVideoOriginPreconnect` instead. This avoids subscribing to a ref that will never be mounted and avoids shipping the full preload machinery for that use case.

## Provider And Configuration Expectations

The module is designed to run in hosts that provide a chat runtime or an equivalent runtime context with `endpoints.supabaseStorageOrigin`. Callers can also pass the origin explicitly. The fallback order is:

```text
explicit supabaseStorageOrigin -> runtime endpoints supabaseStorageOrigin -> no Supabase preload
```

The Mux origins are library-owned constants. If a host also emits static Mux preconnect tags, the static and runtime hints should use the same origins and anonymous cross-origin mode so browser and React deduplication can work as intended.

## Behavior By Video Provider

| Provider or source | Origin preconnect | Video-byte preload | Expected warmup behavior |
| --- | --- | --- | --- |
| Supabase Storage MP4 | Yes, when origin is resolved | Yes, when all gates pass | The browser begins a low-priority request near the viewport. |
| Mux HLS | Yes, for stream and image origins | No | The Mux player is expected to warm its manifest path when mounted. |
| YouTube | No provider-specific preload | No | YouTube maintains its own origin and player loading behavior. |
| Missing or invalid URL | Mux and configured Supabase preconnects as applicable | No | The hook remains safe while content is unavailable. |

## Performance And Correctness Considerations

- **Preconnect is not preload.** Preconnect establishes the connection path but does not download video bytes.
- **Preload is deliberately delayed.** The near-viewport gate prevents distant media from competing for bandwidth.
- **Priority is low.** The preload is intended to improve interaction latency without displacing critical first-paint resources.
- **Origin matching is strict.** A URL from a different host is not treated as a Supabase asset, even if it is also a public video URL.
- **Cleanup is explicit.** Each effect invocation owns the link it creates and removes it during cleanup.
- **Runtime fallback is optional.** Without an explicit or runtime Supabase origin, Mux preconnects still work, but Supabase video bytes are not preloaded.
- **Browser APIs are guarded.** Save-Data detection is SSR-safe, and preconnect failures are contained.

## Testing And Troubleshooting Guidance

When diagnosing the module in a browser, verify the following in order:

1. The consumer attached the returned `ref` to the intended video container.
2. `isNear` becomes `true` when the container enters the configured margin.
3. The effective Supabase origin is present either in the hook options or runtime endpoints.
4. The video URL's parsed origin exactly matches that origin.
5. `navigator.connection.saveData` is not explicitly `true` for the test browser.
6. A `preload` link with `as="video"` appears in the document head after the gates pass.
7. The link disappears when the URL changes or the owning component unmounts.
8. Network requests show anonymous mode and low fetch priority where the browser exposes those details.

If the link is absent, the most likely causes are an unmounted ref, a false `isNear` value, missing origin configuration, Save-Data being enabled, an invalid URL, or an origin mismatch. If preconnects are absent, inspect the browser console for the development-only warning emitted when `ReactDOM.preconnect` fails.

## Scope Boundaries

The module does not:

- authenticate or proxy video requests;
- validate media codecs or file existence;
- select a video provider;
- render controls, posters, captions, or playback UI;
- retry failed downloads;
- guarantee that a preload is honored by every browser;
- replace provider-specific player initialization.

Those responsibilities belong to the consuming player and the surrounding video features. Features Use Video Warmup supplies only the network preparation layer.
