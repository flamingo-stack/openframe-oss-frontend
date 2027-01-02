# Mobile App

The Mobile App module provides the server-safe decision logic used to choose a mobile application store from a visitor's operating system. It does not own store listings, installer links, or QR-code generation. Instead, it receives the server-provided mobile links and returns the appropriate Apple App Store or Google Play URL when the detected platform is supported.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web applications. Its implementation is published as the granular `./utils/mobile-app` subpath for server-only consumers such as an edge proxy.

## Responsibilities

The Mobile App module has a deliberately narrow responsibility:

- Define the website download-page path as `/download`.
- Detect the visitor operating system through the shared `detectVisitorOs` utility.
- Select the Apple App Store URL for iOS visitors.
- Select the Google Play URL for Android visitors.
- Return `null` for unsupported operating systems, unknown visitors, or a supported operating system whose corresponding store URL is absent.
- Remain pure and safe to execute in server and edge environments.

The module does not fetch configuration, inspect store listings, generate installation links, or render download controls. Those concerns remain with the server response and the consuming application.

## Architecture Overview

The module sits between platform detection and the server-owned set of mobile application links. The consumer supplies the request's user-agent and may provide the browser-only touch-point hint used to distinguish an iPad requesting the desktop site from a Mac.

```mermaid
flowchart LR
    Request["Request or Browser Context"] --> Detector["detectVisitorOs"]
    Detector --> Resolver["resolveMobileStoreUrl"]
    Links["MobileAppLinks from Server"] --> Resolver
    Resolver --> Apple["Apple App Store URL"]
    Resolver --> Google["Google Play URL"]
    Resolver --> Empty["null"]
```

## Public API

### `DOWNLOAD_PAGE_PATH`

`DOWNLOAD_PAGE_PATH` is the constant `/download`. It identifies the website page that presents installers and the mobile application. The constant does not construct a store URL and does not perform navigation.

### `resolveMobileStoreUrl`

```typescript
resolveMobileStoreUrl(
  links: MobileAppLinks,
  userAgent: string | null | undefined,
  maxTouchPoints?: number,
): string | null
```

| Parameter | Purpose |
| --- | --- |
| `links` | Server-provided mobile application links. The relevant store field may be `null`. |
| `userAgent` | The request or browser user-agent used for operating-system detection. `null` and `undefined` are accepted. |
| `maxTouchPoints` | Optional browser hint. Values greater than `1` allow a Macintosh user-agent to be classified as iOS, which covers an iPad requesting the desktop site. |

The function returns the selected store URL or `null`. Because the function returns the selected field directly, an absent store URL remains `null` rather than being replaced with a fallback.

## Link Contract

The resolver consumes the `MobileAppLinks` contract from the shared frontend core types:

```typescript
interface MobileAppLinks {
  appStoreUrl: string | null;
  googlePlayUrl: string | null;
  install?: MobileAppInstallLink | null;
}
```

The optional `install` field belongs to the broader download-page contract. `resolveMobileStoreUrl` does not read it. This separation keeps store selection independent from install-link and QR-code behavior.

Store listings, installer links, and the install link encoded by a QR code are server-owned values. The resolver therefore treats `links` as authoritative and does not manufacture URLs from platform names.

## Operating-System Detection

`resolveMobileStoreUrl` delegates classification to `detectVisitorOs` with the optional `maxTouchPoints` hint. The shared detector applies the following relevant precedence:

1. Explicit platform hints, when available to the detector, are considered first.
2. iPhone, iPad, and iPod user-agents are classified as iOS.
3. Android user-agents are classified as Android.
4. Macintosh user-agents are normally classified as Mac, but become iOS when `maxTouchPoints` is greater than `1`.
5. Other desktop platforms and unrecognized user-agents remain unsupported by the mobile-store resolver.

The phone and tablet checks occur before the Linux check because Android user-agents can also contain `Linux`.

```mermaid
flowchart TD
    Input["User-Agent and Optional Touch Hint"] --> Detect["detectVisitorOs"]
    Detect --> Ios{{"iOS?"}}
    Ios -->|"yes"| AppStore["Return appStoreUrl"]
    Ios -->|"no"| Android{{"Android?"}}
    Android -->|"yes"| GooglePlay["Return googlePlayUrl"]
    Android -->|"no"| Other["Other, unknown, or desktop platform"]
    Other --> NullResult["Return null"]
```

## Resolution Flow

The resolver performs no asynchronous work and has no side effects. Each invocation follows the same sequence:

1. Pass `userAgent` and `maxTouchPoints` to `detectVisitorOs`.
2. If the result is `ios`, return `links.appStoreUrl`.
3. If the result is `android`, return `links.googlePlayUrl`.
4. For every other result, return `null`.

```mermaid
sequenceDiagram
    participant Consumer
    participant Resolver as Mobile App Resolver
    participant Detector as OS Detector
    participant ServerData as Server Links
    Consumer->>Resolver: Provide links, userAgent, and maxTouchPoints
    Resolver->>Detector: Detect visitor OS
    Detector-->>Resolver: iOS, Android, or another result
    alt iOS
        Resolver->>ServerData: Read appStoreUrl
        ServerData-->>Resolver: Store URL or null
    else Android
        Resolver->>ServerData: Read googlePlayUrl
        ServerData-->>Resolver: Store URL or null
    else Other or unknown
        Resolver-->>Consumer: null
    end
    Resolver-->>Consumer: Selected URL or null
```

## Behavior Matrix

| Detected operating system | Returned value |
| --- | --- |
| iOS | `links.appStoreUrl` |
| Android | `links.googlePlayUrl` |
| Windows | `null` |
| macOS | `null` |
| Linux or ChromeOS | `null` |
| Unknown or missing user-agent | `null` |
| iPad reporting a Macintosh user-agent with more than one touch point | `links.appStoreUrl` |
| iOS with `appStoreUrl: null` | `null` |
| Android with `googlePlayUrl: null` | `null` |

The final two rows are a consequence of returning the selected link field without a fallback. A missing server listing is therefore distinguishable from an unsupported platform only by inspecting the input and detection result separately.

## Integration Boundaries

### Server and Edge Consumers

The server can pass the request's user-agent to the resolver when handling an install-link redirect or preparing a download response. This works without browser globals because the resolver accepts the user-agent and touch-point values as explicit arguments.

The server cannot reliably identify an iPad that requests the desktop site from the user-agent alone because that device can identify itself as Macintosh. A browser consumer can pass `navigator.maxTouchPoints`; when the value is greater than `1`, the shared detector reclassifies that Macintosh user-agent as iOS.

### Download Page

`DOWNLOAD_PAGE_PATH` identifies the page where installers and mobile application information are presented. The resolver does not own that page's rendering or its server-side data loading. Consumers should use the server's `MobileAppLinks` response for badges, listings, installer links, and QR-code availability.

### Shared Frontend Core

The implementation depends on two shared frontend-core definitions:

- `detectVisitorOs` from the visitor operating-system utility performs platform classification.
- `MobileAppLinks` from the downloads types defines the server-owned store-link contract.

The implementation source is available in [the Mobile App utility](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/mobile-app.ts) in the OpenFrame OSS Library.

## Usage Considerations

- Pass the original or normalized user-agent string available to the current execution environment.
- Pass `maxTouchPoints` only when a browser context can provide it; omit it for server-side calls.
- Do not infer store URLs from an operating-system name. Use the values returned through `MobileAppLinks`.
- Handle a `null` result as an intentional outcome, not as an exception.
- Keep navigation, rendering, analytics, and QR-code behavior in the consuming layer.
- Avoid assuming that every iOS or Android visitor has a published store listing, because either store field may be `null`.

## Testing Scenarios

A focused test suite should cover the resolver's decision table and its integration boundary with operating-system detection:

- iPhone, iPad, and iPod user-agents return the Apple App Store field.
- Android user-agents return the Google Play field.
- A Macintosh user-agent with more than one touch point returns the Apple App Store field.
- A Macintosh user-agent without the touch-point hint returns `null`.
- Windows, Linux, ChromeOS, empty, `null`, and `undefined` user-agents return `null`.
- A supported platform with a `null` store field returns `null`.
- The optional `install` field does not affect store selection.
- The function does not mutate `links` or depend on browser-only globals.

## Summary

Mobile App is a small policy boundary for mobile-store selection. It combines server-owned links with shared visitor-platform detection, handles the iPad desktop-site edge case when browser touch information is available, and returns either the appropriate store URL or `null`. Its pure, synchronous design makes it suitable for web, server, and edge consumers while leaving download-page data and presentation to the surrounding application.
