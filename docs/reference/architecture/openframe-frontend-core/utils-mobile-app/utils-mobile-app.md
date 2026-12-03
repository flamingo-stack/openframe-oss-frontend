# Utils Mobile App

The Utils Mobile App module resolves a mobile application store destination from server-provided download links and visitor platform signals. It is a small, pure, server-safe utility published by the OpenFrame Frontend Core library and consumed by this repository's web application.

The module contains one core function, `resolveMobileStoreUrl`, and delegates operating-system detection to `detectVisitorOs`.

## Module Scope

The Utils Mobile App module is responsible for selecting a store URL for iOS and Android visitors. It does not own store listings, installer metadata, QR-code generation, or download-page routing.

The server supplies the `MobileAppLinks` value. The utility then returns one of the following results:

- The configured App Store URL for an iOS visitor.
- The configured Google Play URL for an Android visitor.
- `null` for other platforms, unknown platforms, or a platform whose corresponding store URL is absent.

The implementation is pure: it reads its arguments, performs platform detection, and does not mutate state or access browser APIs directly.

## Architecture Overview

The module sits between download metadata and platform detection. Store URLs remain data owned by the caller, while platform classification is delegated to the visitor-OS utility.

```mermaid
flowchart LR
    Links["Mobile App Links"] --> Resolver["resolveMobileStoreUrl"]
    UserAgent["User-Agent"] --> Resolver
    TouchPoints["maxTouchPoints"] --> Resolver
    Resolver --> Detector["detectVisitorOs"]
    Detector --> Resolver
    Resolver --> Destination["Store URL or null"]
```

### Source Ownership

The implementation is defined in the OpenFrame OSS Library rather than in this repository's application code:

- Source file: [mobile-app.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/mobile-app.ts)
- Published artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `0.0.977` preview package
- Local module path: `src/utils/mobile-app`

The function is explicitly published as a granular subpath so server-only consumers, including an Edge proxy, can import the utility without depending on a broader UI module.

## Core API

### `resolveMobileStoreUrl`

```typescript
resolveMobileStoreUrl(
  links: MobileAppLinks,
  userAgent: string | null | undefined,
  maxTouchPoints?: number,
): string | null
```

#### Inputs

| Input | Type | Description |
| --- | --- | --- |
| `links` | `MobileAppLinks` | Server-provided store and install metadata. Only `appStoreUrl` and `googlePlayUrl` are read by this function. |
| `userAgent` | `string \| null \| undefined` | The request or browser user-agent string used for platform detection. |
| `maxTouchPoints` | `number \| undefined` | Optional touch-capability hint used to distinguish an iPad requesting the desktop site from a Macintosh computer. |

`MobileAppLinks` has the following relevant shape:

```typescript
interface MobileAppLinks {
  appStoreUrl: string | null;
  googlePlayUrl: string | null;
  install?: MobileAppInstallLink | null;
}
```

The optional `install` field is part of the shared download model, but `resolveMobileStoreUrl` does not inspect it. Install links and QR-code behavior are handled by the download-page and server consumers.

#### Output

| Detected platform | Return value |
| --- | --- |
| `ios` | `links.appStoreUrl` |
| `android` | `links.googlePlayUrl` |
| Any other platform | `null` |
| iOS or Android with a `null` store URL | `null` |

Because the function returns the configured value without rewriting it, an empty or malformed URL is not repaired here. URL validation and presentation remain caller responsibilities.

## Resolution Flow

The resolver first calls `detectVisitorOs` with the user-agent and the optional touch-point hint. It then performs a narrow two-case mapping.

```mermaid
flowchart TD
    Start["Receive links and platform inputs"] --> Detect["Detect visitor OS"]
    Detect --> IsIos{"iOS?"}
    IsIos -->|"yes"| AppStore["Return appStoreUrl"]
    IsIos -->|"no"| IsAndroid{"Android?"}
    IsAndroid -->|"yes"| PlayStore["Return googlePlayUrl"]
    IsAndroid -->|"no"| NoStore["Return null"]
```

The function does not fall back from one store to another. For example, an iOS visitor with no App Store URL receives `null`; the Google Play URL is never considered.

## Platform Detection Dependency

`detectVisitorOs` accepts the same user-agent and a hint object containing `maxTouchPoints`. Its detection order is significant:

1. An explicit platform hint, when available, is normalized and used first.
2. iPhone, iPad, and iPod user-agent markers resolve to iOS.
3. Android is checked before generic Linux markers because Android user-agents commonly include `Linux`.
4. Windows, Macintosh or Mac OS X, and Linux or X11 markers are classified for non-mobile handling.
5. An empty or unrecognized user-agent resolves to no platform.
6. A Macintosh classification with more than one touch point is reclassified as iOS, covering iPads that request a desktop site.

Only the iOS and Android results affect `resolveMobileStoreUrl`. Windows, macOS, Linux, ChromeOS, and unknown results all map to `null`.

```mermaid
sequenceDiagram
    participant Caller
    participant Resolver as resolveMobileStoreUrl
    participant Detector as detectVisitorOs
    Caller->>Resolver: links, userAgent, maxTouchPoints
    Resolver->>Detector: userAgent and touch hint
    Detector-->>Resolver: iOS, Android, or another OS
    alt iOS
        Resolver-->>Caller: appStoreUrl
    else Android
        Resolver-->>Caller: googlePlayUrl
    else Other or unknown
        Resolver-->>Caller: null
    end
```

## Request and Browser Data Flow

The utility supports both server and browser-oriented flows:

- On the server, a redirect or request handler can pass the request's user-agent. The server cannot reliably identify an iPad that presents itself as a Macintosh, so that case may resolve to the download page rather than directly to a store.
- In a browser, the caller can additionally pass `navigator.maxTouchPoints`. When a Macintosh-looking user-agent reports more than one touch point, the detector treats it as iOS.
- The caller supplies the final links. The utility does not fetch store metadata or construct URLs.

```mermaid
flowchart TD
    Request["Incoming request or browser visit"] --> Metadata["Server supplies MobileAppLinks"]
    Request --> Signals["User-Agent and optional touch points"]
    Metadata --> Resolve["resolveMobileStoreUrl"]
    Signals --> Resolve
    Resolve --> Store["Configured App Store or Google Play URL"]
    Resolve --> Download["null, allowing download-page handling"]
```

## Download Page Relationship

The source module declares the download-page path as `/download` for the surrounding download experience. The resolver itself does not navigate to that path and does not create redirects. A caller can use the `null` result to keep a visitor on the download page, show store badges, or apply another product-specific fallback.

This separation keeps responsibilities clear:

- `MobileAppLinks` describes what the server knows about available stores and installation.
- `resolveMobileStoreUrl` selects the platform-specific store destination.
- The caller decides whether to redirect, render a badge, show a QR code, or remain on the download page.

## Behavioral Examples

| Inputs | Result | Reason |
| --- | --- | --- |
| iPhone user-agent, non-null App Store URL | App Store URL | iOS maps to `appStoreUrl`. |
| Android user-agent, non-null Google Play URL | Google Play URL | Android maps to `googlePlayUrl`. |
| Windows user-agent, both URLs present | `null` | Desktop platforms are not mobile-store targets. |
| Macintosh user-agent with `maxTouchPoints` greater than `1` | App Store URL | The touch hint reclassifies the device as iOS. |
| Android user-agent with `googlePlayUrl: null` | `null` | The selected server-provided link is absent. |
| Missing or unrecognized user-agent | `null` | No mobile platform can be established. |

## Integration Guidance

### Provide Server-Owned Links

Pass the `MobileAppLinks` object received from the download metadata source. Do not duplicate store URLs in application code. This allows listings, installer links, and QR-code payloads to remain centrally managed.

### Preserve Null Results

Treat `null` as an intentional result, not as an error. It represents either a non-mobile visitor, an unknown platform, or a missing listing. The caller should define the appropriate fallback for its context.

### Pass Touch Information Only When Available

`maxTouchPoints` is optional. Server consumers normally provide only the user-agent. Browser consumers may pass the value from the platform's touch capability API to improve iPad detection.

### Keep URL Policy Outside the Resolver

The resolver performs selection only. Redirect safety, origin checks, link validation, analytics, and user-facing error handling belong at the integration boundary.

## Testing Considerations

Tests for this module should focus on the platform-to-link contract and the boundary behavior:

- Returns the App Store URL for iPhone, iPad, and iPod signals.
- Returns the Google Play URL for Android signals, even when the user-agent also contains `Linux`.
- Reclassifies a Macintosh-looking device as iOS when `maxTouchPoints` is greater than `1`.
- Returns `null` for Windows, macOS without the touch hint, Linux, ChromeOS, empty user-agents, and unknown user-agents.
- Returns `null` when the selected store URL is `null`.
- Does not use the other platform's URL as a fallback.
- Does not inspect or alter the optional `install` field.
- Remains deterministic for identical inputs and safe to execute without browser globals.

A useful test matrix varies three dimensions independently: detected platform, selected link value, and touch-point hint. This catches regressions in both the resolver's mapping and the visitor-OS dependency's iPad handling.

## Design Characteristics

- **Pure:** No I/O, mutation, navigation, or global state.
- **Server-safe:** Accepts explicit signals rather than requiring browser APIs.
- **Data-driven:** Store destinations come from `MobileAppLinks`.
- **Conservative:** Unknown or unsupported platforms return `null`.
- **Composable:** The caller controls redirects, rendering, analytics, and fallbacks.
- **Granularly publishable:** The utility is available through the `./utils/mobile-app` subpath for focused server and Edge consumers.
