# Visitor Os

The Visitor Os module provides the single, server-safe rule for identifying the operating system used by a visitor. It is consumed by the OpenFrame frontend to select desktop download installers and to render platform-appropriate keyboard shortcut hints.

The implementation lives in the OpenFrame OSS Library and is consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The source file is [`visitor-os.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/visitor-os.ts).

## Purpose And Scope

Visitor Os centralizes operating-system detection so callers do not independently inspect `navigator.platform`, User-Agent strings, or browser-specific behavior. It exposes:

- A shared operating-system vocabulary for macOS, Windows, Linux, iOS, and Android.
- Desktop-only classification for installer selection.
- Client Hints support, with User-Agent fallback for browsers that do not send hints.
- Touch-point handling that distinguishes an iPad requesting a desktop site from a Mac.
- Shortcut labels using Command on Apple systems and Control elsewhere.
- A pre-paint browser script that applies the desktop operating-system attribute before the first rendered frame.

The module does not identify a browser, determine a precise device model, or provide a general-purpose device taxonomy. Unknown systems return `null`.

## Architecture Overview

Visitor Os is a small, functional boundary between platform signals and frontend presentation. The server can use request headers and User-Agent values, while browser code can additionally use `navigator.userAgentData.platform` and `navigator.maxTouchPoints`.

```mermaid
flowchart LR
    Signals["Request or browser platform signals"] --> Detect["detectVisitorOs"]
    Detect --> Visitor["VisitorOs classification"]
    Visitor --> Desktop["desktopOsOf or detectDesktopOs"]
    Visitor --> Shortcut["shortcutLabel"]
    Browser["Browser before-paint script"] --> Attribute["Desktop document attribute"]
    Attribute --> Css["Platform-specific CSS variant"]
```

### Runtime Boundaries

| Runtime | Available signals | Primary entry point | Result |
|---|---|---|---|
| Server | User-Agent and optional `Sec-CH-UA-Platform` value | `detectVisitorOs` or `detectDesktopOs` | A stable classification for server-rendered content |
| Browser application code | User-Agent Client Hints and touch-point count | `detectVisitorOs` through the consuming hook layer | A classification that can distinguish iPad from Mac |
| Browser document head | `window.navigator` before paint | `desktopOsBeforePaintScript` | A `mac`, `windows`, or `linux` document attribute |

The server cannot observe touch points. Consequently, a server-side request that presents an iPad as a Macintosh may initially classify it as `mac`; browser-side detection can refine the result to `ios`.

## Operating-System Model

The `VisitorOs` union contains five recognized values:

- `mac`: macOS desktop systems.
- `windows`: Windows desktop systems.
- `linux`: Linux and Chrome OS systems. Chrome OS is treated as Linux because Chrome OS runs Linux applications.
- `ios`: iPhone, iPad, and iPod systems.
- `android`: Android phones and tablets.

The `DesktopOs` type is derived from `DESKTOP_OSES` and contains only `mac`, `windows`, and `linux`. Mobile and tablet operating systems are intentionally excluded from desktop installer decisions.

```mermaid
flowchart TD
    Visitor["VisitorOs"] --> Mac["mac"]
    Visitor --> Windows["windows"]
    Visitor --> Linux["linux"]
    Visitor --> Ios["ios"]
    Visitor --> Android["android"]
    Mac --> Desktop["DesktopOs"]
    Windows --> Desktop
    Linux --> Desktop
```

## Detection Algorithm

`detectVisitorOs(userAgent, hints)` returns a `VisitorOs` value or `null`. The algorithm has two stages:

1. Read the normalized Client Hints platform when present.
2. Otherwise inspect the User-Agent using ordered regular-expression checks.

The order is significant. Android is checked before Linux because Android User-Agent strings commonly include `Linux`. iOS device markers are checked before desktop markers. A Mac classification is then changed to iOS when the browser reports more than one touch point.

```mermaid
flowchart TD
    Start["Detection request"] --> Hint["Normalize Client Hints platform"]
    Hint --> KnownHint{{"Known hint?"}}
    KnownHint -->|"Yes"| HintOs["Map hint to VisitorOs"]
    KnownHint -->|"No"| UserAgent["Read User-Agent"]
    HintOs --> Touch["Apply touch-point refinement"]
    UserAgent --> Empty{{"User-Agent present?"}}
    Empty -->|"No"| Unknown["Return null"]
    Empty -->|"Yes"| Mobile["Check iOS and Android markers"]
    Mobile --> DesktopMarkers["Check Windows, Mac, and Linux markers"]
    DesktopMarkers --> Touch
    Touch --> Result["Return VisitorOs"]
```

### Client Hints Mapping

The `HINT_PLATFORMS` table maps the platform names used by User-Agent Client Hints to the module vocabulary:

| Client Hints value | Visitor Os result |
|---|---|
| `macOS` | `mac` |
| `Windows` | `windows` |
| `Linux` | `linux` |
| `Chrome OS` | `linux` |
| `Chromium OS` | `linux` |
| `Android` | `android` |
| `iOS` | `ios` |

The implementation removes quotation marks, trims whitespace, and compares values case-insensitively. This accommodates quoted values from the `Sec-CH-UA-Platform` request header as well as browser-provided strings.

### User-Agent Fallback

When Client Hints are absent or unrecognized, the fallback checks the User-Agent in this order:

1. `iPhone`, `iPad`, or `iPod` produces `ios`.
2. `Android` produces `android`.
3. `Windows NT`, `Win64`, or `Win32` produces `windows`.
4. `Macintosh` or `Mac OS X` produces `mac`.
5. `Linux`, `X11`, or `CrOS` produces `linux`.
6. An empty or unrecognized value produces `null`.

## Touch-Point Refinement

Apple devices create an ambiguity when an iPad requests a desktop site: its User-Agent can identify itself as Macintosh. The module uses `maxTouchPoints > 1` as the refinement signal. A detected `mac` therefore becomes `ios` when the browser reports more than one touch point.

This refinement is applied after both Client Hints and User-Agent detection. It is deliberately not applied to Windows or Linux classifications.

```mermaid
flowchart TD
    MacResult["Initial mac classification"] --> TouchCount{{"More than one touch point?"}}
    TouchCount -->|"Yes"| Tablet["Refine to ios"]
    TouchCount -->|"No"| MacDesktop["Keep mac"]
```

The server cannot supply this signal, so server-rendered and hydrated client-side classifications may differ for an iPad. Consumers should use the browser-side detection path when the distinction matters after hydration.

## Desktop Classification

`desktopOsOf(os)` converts a general visitor classification into a desktop classification:

- `mac`, `windows`, and `linux` are returned unchanged.
- `ios`, `android`, and `null` return `null`.

`detectDesktopOs(userAgent, hints)` is a convenience composition of `detectVisitorOs` and `desktopOsOf`. It is the appropriate entry point when a caller needs to choose a desktop installer rather than describe the visitor's complete operating system.

```mermaid
flowchart LR
    Input["User-Agent and hints"] --> Detect["detectVisitorOs"]
    Detect --> Desktop["desktopOsOf"]
    Desktop --> Installer["Desktop installer choice"]
    Desktop --> NoInstaller["No desktop installer variant"]
```

## Shortcut Presentation

`usesCommandKey(os)` returns `true` for `mac` and `ios`. All other values, including Windows, Linux, Android, and `null`, use Control. `shortcutLabel(os, key)` formats the visible hint as follows:

| Operating system | Example for key `K` |
|---|---|
| `mac` or `ios` | `⌘K` |
| `windows`, `linux`, `android`, or `null` | `Ctrl K` |

Using `shortcutLabel` keeps keyboard hints aligned with the same operating-system model used for other platform-specific UI decisions.

## Pre-Paint Platform Attribute

`desktopOsBeforePaintScript(attribute)` returns a compact inline script for execution before the first paint. The script repeats the detection rule in browser-native JavaScript because it must run before the application has hydrated.

The script:

1. Reads `navigator.userAgentData.platform` when available.
2. Falls back to `navigator.userAgent`.
3. Applies the iPad touch-point refinement.
4. Sets the supplied document attribute to `mac`, `windows`, or `linux` only for desktop systems.
5. Leaves the attribute absent for iOS, Android, and unknown systems.
6. Catches all exceptions and leaves the attribute unset if detection fails.

The host page can render all platform variants and use the attribute to show the correct one immediately. This avoids a flash of the wrong installer or shortcut hint and avoids requiring server-side personalization that could reduce CDN cacheability.

```mermaid
sequenceDiagram
    participant Document as "Document head"
    participant Browser as "Browser navigator"
    participant Script as "Before-paint script"
    participant Css as "Host CSS"
    Document->>Script: "Execute before first paint"
    Script->>Browser: "Read platform and touch points"
    Browser-->>Script: "Return available signals"
    Script->>Script: "Apply shared detection order"
    Script->>Document: "Set desktop attribute or leave absent"
    Document->>Css: "Expose matching platform variant"
    Css-->>Document: "Render the first frame"
```

The `attribute` parameter is serialized into the generated script. Callers should pass the document attribute name expected by the host page, such as a platform marker. The function itself does not mutate the document; it only produces the script string.

## Component Reference

### Visitor Os Hints

`VisitorOsHints` is the optional input shape for supplemental platform signals:

- `platform?: string | null` is the Client Hints platform value.
- `maxTouchPoints?: number` is the browser touch-point count.

The shape is intentionally compatible with both server and browser callers. Server callers can omit `maxTouchPoints`.

### Detect Visitor Os

`detectVisitorOs(userAgent, hints = {})` is the canonical classifier. It is pure with respect to its inputs and safe to call in server-rendered code. It returns `null` when no supported platform signal is available.

### Desktop Os Of

`desktopOsOf(os)` narrows a general `VisitorOs` value to the desktop subset. It is useful when the caller already has a classification and needs to determine whether desktop-only behavior applies.

### Detect Desktop Os

`detectDesktopOs(userAgent, hints?)` combines detection and desktop narrowing. Use it for installer or desktop-application choices.

### Shortcut Label

`shortcutLabel(os, key)` provides the display string for a keyboard shortcut. It delegates the Apple-versus-non-Apple decision to `usesCommandKey`.

### Desktop Os Before Paint Script

`desktopOsBeforePaintScript(attribute)` creates the browser bootstrap script used to apply a desktop platform attribute before rendering. Its detection logic is intentionally kept equivalent to `detectVisitorOs`; tests are expected to protect that equivalence.

## Integration Guidance

### Server Rendering

Pass the request User-Agent and, where available, the `Sec-CH-UA-Platform` value to `detectVisitorOs` or `detectDesktopOs`. Treat `null` as the unknown-platform variant rather than guessing a platform.

### Browser Rendering

Use the consuming browser hook layer for reactive client-side detection. Do not add independent checks against `navigator.platform` or duplicate User-Agent regular expressions in components. The shared module exists so all platform-dependent behavior follows one rule.

### Download Offers

Use `detectDesktopOs` for desktop application installer selection. Do not offer a desktop installer based solely on a non-null `VisitorOs`, because iOS and Android are recognized visitor systems but are not desktop operating systems.

### Keyboard Hints

Use `shortcutLabel` for platform-sensitive shortcut copy. This ensures iOS receives the same Command-key convention as macOS and unknown systems receive the safe Control-key fallback.

### First-Paint UI

Use the generated pre-paint script when a platform-specific variant must be correct in the first frame. The host should provide a no-system fallback because the attribute is intentionally absent for mobile, unknown, and error cases.

## Data-Flow Summary

```mermaid
flowchart TD
    Request["Request User-Agent"] --> ServerDetect["Server detection"]
    ClientHint["Client Hints platform"] --> ServerDetect
    Touch["Browser touch points"] --> ClientDetect["Client refinement"]
    ServerDetect --> ServerOs["Initial VisitorOs"]
    ClientDetect --> ClientOs["Browser VisitorOs"]
    ServerOs --> Hydration["Server-rendered platform UI"]
    ClientOs --> Hydration
    ClientOs --> ShortcutUi["Shortcut labels"]
    ServerOs --> InstallerUi["Desktop installer selection"]
    BeforePaint["Before-paint script"] --> ImmediateUi["First-frame desktop variant"]
```

## Design Constraints And Edge Cases

- Client Hints take precedence over the User-Agent because modern browsers may freeze or reduce User-Agent detail.
- Safari and Firefox may omit Client Hints, so User-Agent fallback is required.
- Android must be checked before Linux because Android User-Agent values commonly contain `Linux`.
- iPad desktop-mode User-Agent values may look like macOS; touch points correct this only in the browser.
- Chrome OS and Chromium OS are represented as Linux for desktop application behavior.
- `null` is a meaningful result and should be handled explicitly.
- The pre-paint script may fail safely: any exception leaves the document attribute unset.
- The generated script and the TypeScript classifier must remain behaviorally aligned to prevent hydration and first-paint inconsistencies.

## Testing Considerations

Tests for Visitor Os should cover:

- Every supported Client Hints platform mapping, including quoted and mixed-case values.
- Client Hints precedence over conflicting User-Agent values.
- iPhone, iPad, and iPod User-Agent detection.
- Android detection before the Linux fallback.
- Windows, macOS, Linux, X11, and Chrome OS User-Agent forms.
- Empty, missing, and unknown User-Agent values.
- Mac-to-iOS refinement for more than one touch point and preservation of Mac for zero or one touch point.
- Desktop narrowing for all five operating-system values and `null`.
- Command-key formatting for Apple systems and Control-key formatting for every other result.
- Equivalence between `desktopOsBeforePaintScript` behavior and the TypeScript detection rule.

## Source And Ownership

Visitor Os is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The authoritative implementation and its inline documentation are maintained in the OpenFrame OSS Library source file:

[`openframe-frontend-core/src/utils/visitor-os.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/visitor-os.ts)
