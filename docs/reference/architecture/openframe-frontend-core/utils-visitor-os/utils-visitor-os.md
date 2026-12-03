# Utils Visitor Os

The Utils Visitor Os module provides the single, server-safe operating-system detection rule used by OpenFrame frontend applications. It normalizes browser Client Hints and User-Agent data into a small set of visitor operating-system values, identifies desktop systems for download experiences, formats platform-appropriate keyboard shortcuts, and emits a before-paint script for system-specific rendering.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's `apps/web` application. The source of truth is [visitor-os.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/visitor-os.ts).

## Module Position

Utils Visitor Os is a utility module within the external OpenFrame frontend core library. It is intentionally self-contained: callers provide request or browser signals, and the module returns normalized values without requiring a browser during server-side execution.

```mermaid
flowchart LR
    Request["Server Request"] --> Signals["User-Agent and Client Hints"]
    Browser["Browser Runtime"] --> Signals
    Signals --> Detect["Utils Visitor Os"]
    Detect --> Desktop["Desktop OS Selection"]
    Detect --> Shortcut["Shortcut Label"]
    Detect --> Paint["Before-Paint Document Attribute"]
    Desktop --> Download["Desktop Download Experience"]
    Paint --> CSS["System-Specific CSS Variant"]
```

## Responsibilities

The module has four closely related responsibilities:

1. **Normalize operating-system signals.** Client Hints are preferred when available, with User-Agent parsing as a fallback.
2. **Distinguish desktop systems from mobile systems.** Only macOS, Windows, and Linux qualify as desktop operating systems for desktop application installation.
3. **Present platform-aware shortcuts.** Apple systems use the Command symbol, while other systems use the Control label.
4. **Prevent first-paint platform flicker.** A compact inline script sets a document attribute before the first paint so CSS can select the correct desktop variant without waiting for hydration.

## Operating-System Model

The public `VisitorOs` union recognizes five values:

| Value | Meaning | Desktop Installation Target |
| --- | --- | --- |
| `mac` | macOS or a Mac-like browser identity | Yes |
| `windows` | Windows | Yes |
| `linux` | Linux, Chrome OS, or Chromium OS | Yes |
| `ios` | iPhone, iPad, or iPod | No |
| `android` | Android | No |

The `DESKTOP_OSES` constant defines the desktop subset as `mac`, `windows`, and `linux`. Unknown or missing systems are represented by `null` rather than being forced into a default platform.

## Detection Algorithm

`detectVisitorOs` applies signals in a deliberate order:

1. Read the optional Client Hints platform value.
2. Remove quotation marks, trim whitespace, and compare case-insensitively.
3. Map the normalized hint through the internal platform map.
4. If no recognized hint exists, inspect the User-Agent.
5. Check phones and tablets before desktop signatures so Android is not misclassified as Linux.
6. If a Mac signature is found and the browser reports more than one touch point, classify it as iOS. This handles iPads requesting desktop websites and presenting a Macintosh User-Agent.
7. Return `null` when neither signal identifies a supported system.

```mermaid
flowchart TD
    Start["Detection Request"] --> Hint["Client Hints Platform Present?"]
    Hint -->|"yes"| Map["Normalize and Map Hint"]
    Hint -->|"no"| UserAgent["Inspect User-Agent"]
    Map --> Recognized["Recognized Platform?"]
    Recognized -->|"yes"| Touch["Mac Platform with More Than One Touch Point?"]
    Recognized -->|"no"| UserAgent
    UserAgent --> Mobile["iOS or Android Signature?"]
    Mobile -->|"yes"| MobileResult["Return Mobile OS"]
    Mobile -->|"no"| DesktopMatch["Windows, Mac, or Linux Signature?"]
    DesktopMatch -->|"yes"| Touch
    DesktopMatch -->|"no"| Unknown["Return null"]
    Touch -->|"yes and Mac"| Ios["Return ios"]
    Touch -->|"no or Not Mac"| Platform["Return Normalized OS"]
```

### Client Hints

The `VisitorOsHints.platform` field represents either `navigator.userAgentData.platform` in the browser or the `Sec-CH-UA-Platform` request header on the server. The module treats this as the preferred signal because modern browsers may freeze portions of the traditional User-Agent string. Quoted header values such as `"Windows"` are normalized before lookup.

Recognized Client Hints values are:

- `macOS` to `mac`
- `Windows` to `windows`
- `Linux` to `linux`
- `Chrome OS` and `Chromium OS` to `linux`
- `Android` to `android`
- `iOS` to `ios`

Safari and Firefox may omit Client Hints, so the User-Agent fallback remains necessary.

### User-Agent Fallback

When the platform hint is absent or unknown, the User-Agent is checked in this order:

1. `iPhone`, `iPad`, or `iPod` produces `ios`.
2. `Android` produces `android`.
3. `Windows NT`, `Win64`, or `Win32` produces `windows`.
4. `Macintosh` or `Mac OS X` produces `mac`, subject to touch-point refinement.
5. `Linux`, `X11`, or `CrOS` produces `linux`.
6. Any other value produces `null`.

The input may be `null` or `undefined`. An empty or missing User-Agent produces `null` unless a recognized Client Hint is available.

## Desktop Projection

`desktopOsOf` converts a general visitor operating system into the desktop subset. It returns the value unchanged for `mac`, `windows`, or `linux`, and returns `null` for `ios`, `android`, or an unknown value.

`detectDesktopOs` composes the two operations:

```text
detectDesktopOs(userAgent, hints)
  = desktopOsOf(detectVisitorOs(userAgent, hints))
```

This composition keeps mobile detection separate from desktop-download decisions. A phone or tablet can still be recognized accurately without being offered a desktop installer.

## Shortcut Presentation

The module also exposes the platform shortcut rule. `usesCommandKey` treats `mac` and `ios` as Apple systems. `shortcutLabel(os, key)` therefore returns:

- `⌘K` for a Mac or iOS visitor when `key` is `K`.
- `Ctrl K` for Windows, Linux, Android, unknown, or missing operating-system values.

This default is intentionally conservative: when the system is unknown, the label uses the broadly understood Control notation rather than hiding the shortcut.

## Before-Paint Rendering

`desktopOsBeforePaintScript(attribute)` returns an inline JavaScript string intended to run before the first paint. The generated script repeats the same detection policy as `detectVisitorOs`, then sets the supplied document attribute only when the result is a desktop system:

- `mac`
- `windows`
- `linux`

For phones, tablets, and unknown systems, the attribute is left absent. The host application's CSS can therefore render a no-system fallback for those cases.

```mermaid
sequenceDiagram
    participant Document as Document
    participant Script as Before-Paint Script
    participant Navigator as Navigator
    participant CSS as Host CSS
    Document->>Script: Execute before first paint
    Script->>Navigator: Read platform hint, User-Agent, and touch points
    Navigator-->>Script: Browser signals
    Script->>Script: Apply visitor OS detection rule
    alt Desktop system detected
        Script->>Document: Set supplied attribute to mac, windows, or linux
        Document->>CSS: Expose desktop attribute selector
        CSS-->>Document: Show matching system variant
    else Mobile or unknown system
        Script->>Document: Leave attribute absent
        CSS-->>Document: Show fallback variant
    end
```

The script is wrapped in `try/catch`. If any browser API access or script operation throws, it leaves the attribute unset so the host's fallback styling remains available. This makes the optimization non-critical to application startup.

## Component Reference

| Component | Role | Important Behavior |
| --- | --- | --- |
| `VisitorOsHints` | Input type | Carries an optional platform hint and optional touch-point count. |
| `desktopOsBeforePaintScript` | First-paint helper | Generates a browser-safe inline script that sets a desktop attribute before paint. |
| `desktopOsOf` | Projection helper | Converts a general visitor OS into `DesktopOs` or `null`. |
| `detectDesktopOs` | Desktop detector | Combines visitor detection and desktop projection. |
| `detectVisitorOs` | Primary detector | Prefers Client Hints, then parses User-Agent data, with iPad touch refinement. |
| `shortcutLabel` | Presentation helper | Produces `⌘<key>` for Apple systems and `Ctrl <key>` otherwise. |
| `usesCommandKey` | Shortcut predicate | Returns true for `mac` and `ios`. |
| `DESKTOP_OSES` | Desktop allowlist | Defines the supported desktop installation targets. |

## Data Flow Across Environments

The module supports two execution paths:

| Environment | Available Signals | Recommended Entry Point |
| --- | --- | --- |
| Server | User-Agent and, when present, `Sec-CH-UA-Platform`; no touch-point signal | `detectVisitorOs` or `detectDesktopOs` |
| Browser | User-Agent, `navigator.userAgentData.platform`, and `navigator.maxTouchPoints` | `detectVisitorOs`, `detectDesktopOs`, and the browser integration that supplies hints |
| Before first paint | Browser navigator values only | Generated output from `desktopOsBeforePaintScript` |

A server-rendered page may classify an iPad as `mac` because the server cannot observe touch points. Browser-side detection can refine that result to `ios` when more than one touch point is reported. Consumers should therefore avoid treating the server result as immutable when the browser can provide richer signals.

## Design Guarantees

### One Detection Rule

The module centralizes operating-system detection so consumers do not independently inspect `navigator.platform`, User-Agent strings, or platform-specific regular expressions. This prevents download offers, shortcut hints, and first-paint variants from drifting apart.

### Server Safety

The pure detection functions accept values as arguments and do not require `window` or `navigator`. They can run during server rendering, request handling, tests, or browser execution.

### Stable Unknown Behavior

Unrecognized input returns `null`. The module does not guess an operating system from incomplete data, which allows callers to provide an explicit fallback.

### Mobile-First Classification

Mobile signatures are checked before Linux and Macintosh signatures. This avoids classifying Android as Linux and gives touch points a defined role in the iPad-versus-Mac ambiguity.

### First-Paint Consistency

The generated script intentionally mirrors the detector's ordering and mappings. The source comments identify tests as the mechanism that keeps the script and the TypeScript implementation equivalent.

## Integration Guidance

When adding a new consumer:

1. Pass request User-Agent and Client Hints values into `detectVisitorOs` or `detectDesktopOs` rather than parsing them locally.
2. Use `desktopOsOf` when an existing normalized visitor value is already available.
3. Use `shortcutLabel` for user-visible keyboard hints instead of checking the platform directly.
4. Use `desktopOsBeforePaintScript` only for a first-paint desktop variant, and provide a CSS fallback for an absent attribute.
5. Treat `null` as a supported outcome and decide explicitly how the caller should render or behave.
6. Preserve the distinction between `ios` and `mac`; iPads can request desktop sites while still being mobile devices.

## Limitations And Edge Cases

- The server cannot observe `maxTouchPoints`, so an iPad may initially appear as `mac` when it requests a desktop site.
- Client Hints are not universally available; User-Agent parsing is a required fallback.
- Chrome OS and Chromium OS are intentionally represented as `linux` because the desktop application model groups them with Linux.
- The before-paint script only marks desktop operating systems. It does not mark mobile or unknown systems.
- A malformed or unavailable signal results in `null` or an absent document attribute, not an exception escaping the helper.

## Testing Considerations

Tests for this module should verify the same cases across both the pure detector and the generated before-paint script:

- Each recognized Client Hints platform, including quoted values and mixed casing.
- User-Agent fallback for iOS, Android, Windows, macOS, Linux, X11, and Chrome OS.
- Android being checked before Linux.
- An iPad-like Mac identity becoming `ios` when `maxTouchPoints` is greater than one.
- Desktop projection returning `null` for mobile and unknown values.
- Command shortcuts for macOS and iOS, and Control shortcuts for all other values.
- Missing, empty, or malformed inputs.
- The before-paint script setting only the requested desktop attribute and safely ignoring runtime errors.

## Summary

Utils Visitor Os is the normalization boundary between platform signals and platform-aware frontend behavior. Its detector provides consistent values for server and browser code, its desktop projection keeps mobile devices out of desktop installation flows, its shortcut helper keeps keyboard guidance accurate, and its before-paint script avoids visible platform-variant flicker. Keeping these decisions in one library utility is the primary architectural guarantee of the module.
