# Downloads Types

The Downloads Types module defines the shared contract for the OpenFrame download experience. It describes the public desktop and mobile download payload, the vocabulary used to render operating-system and architecture choices, the server-generated mobile installation artwork, and the telemetry event emitted when a visitor installs or copies a command.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application through the library dependency. The implementation source is [`downloads.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/downloads.ts).

## Purpose and Scope

Downloads Types is a contract-only module. It does not fetch installers, render controls, generate QR codes, or decide which downloads are available. Instead, it gives the server, host application, download page, and analytics code a common vocabulary for those responsibilities.

Its central design principle is that download destinations are server-provided. The frontend receives the complete public projection and renders only the entries that are present. This keeps links, commands, labels, and QR artwork out of the library's hard-coded UI logic.

## Module Contents

The module contains five kinds of definitions:

- **Transport constants** identify the public API route and cache lifetime.
- **Presentation constants** provide titles, taglines, operating-system labels, architecture labels, and the post-install action label.
- **Desktop contracts** model binary installers and package-manager commands.
- **Mobile contracts** model store links and a server-generated install QR code.
- **Analytics contracts** describe an installer download or copied command.

```mermaid
flowchart TD
    Server["Downloads API"] --> Payload["DownloadsPublic payload"]
    Payload --> Desktop["Desktop download rows"]
    Payload --> Mobile["Mobile store links and QR artwork"]
    Desktop --> Page["Download page"]
    Mobile --> Page
    Page --> Event["DownloadActionEvent"]
    Event --> Analytics["Host analytics"]
```

## External Dependency

The module imports `DesktopOs` from the library's visitor operating-system utilities. That type is used to constrain both desktop download rows and download action events to the supported desktop systems:

- `mac`
- `windows`
- `linux`

The download module does not define operating-system detection. A host may use visitor detection elsewhere, but this module only consumes the resulting `DesktopOs` value in its data and event contracts.

## Public Download Payload

`DownloadsPublic` is the top-level wire shape returned by the public downloads endpoint. It has two required sections:

| Field | Type | Meaning |
| --- | --- | --- |
| `desktop` | `AppDownload[]` | Ordered desktop installers and install commands. |
| `mobile` | `MobileAppLinks` | Available mobile store listings and optional QR installation data. |

The server controls the contents and order of both sections. An empty array or a null mobile link communicates that an option is not currently offered; the page should not invent a fallback URL.

```mermaid
classDiagram
    class DownloadsPublic {
        +AppDownload[] desktop
        +MobileAppLinks mobile
    }
    class AppDownload {
        +string id
        +AppDownloadKind kind
        +DesktopOs os
        +string architecture
        +string url
        +string command
        +string minOsLabel
        +string label
    }
    class MobileAppLinks {
        +string appStoreUrl
        +string googlePlayUrl
        +MobileAppInstallLink install
    }
    class MobileAppInstallLink {
        +string url
        +number qrViewBoxSize
        +string qrPath
    }
    DownloadsPublic --> AppDownload
    DownloadsPublic --> MobileAppLinks
    MobileAppLinks --> MobileAppInstallLink
```

## Desktop Download Model

### App Download

`AppDownload` represents one way to install the desktop application on one operating system. It supports two mutually exclusive delivery modes through `AppDownloadKind`:

- `binary` represents an installer file and uses `url`.
- `command` represents a complete package-manager command and uses `command`.

The `APP_DOWNLOAD_KINDS` tuple is the single declaration of the allowed kind values. `AppDownloadKind` is derived from that tuple, so the runtime list and the TypeScript union remain aligned.

### Field Semantics

| Field | Type | Semantics |
| --- | --- | --- |
| `id` | `string` | Stable row identifier used by rendering and analytics. |
| `kind` | `AppDownloadKind` | Whether the row is a binary installer or command. |
| `os` | `DesktopOs` | Target desktop operating system. |
| `architecture` | `string \| null` | Architecture label such as `universal`, `x64`, or `arm64`; null for commands. |
| `url` | `string \| null` | Installer address for a `binary` row. |
| `command` | `string \| null` | Complete command to copy for a `command` row. |
| `minOsLabel` | `string \| null` | Human-readable minimum operating-system requirement, such as `macOS 13+`. |
| `label` | `string \| null` | Package-manager name for a command or button-specific wording for a binary installer. |

The nullable fields deliberately support both row kinds without introducing separate transport types. Consumers should select the field appropriate to `kind` rather than assuming both a URL and command are present.

### Ordering and Defaults

`DownloadsPublic.desktop` preserves the order supplied by the server. The documented convention is that, for each operating system, the first installer is the default choice. Consumers should therefore avoid sorting rows independently unless they also preserve the server's intended default.

### Operating-System and Architecture Vocabulary

`DESKTOP_OS_LABELS` maps the internal desktop values to display names:

| Value | Display label |
| --- | --- |
| `mac` | Mac |
| `windows` | Windows |
| `linux` | Linux |

`DOWNLOAD_ARCHITECTURE_LABELS` provides the display text for known architecture values:

| Value | Display label |
| --- | --- |
| `universal` | Apple Silicon and Intel |
| `x64` | x64 |
| `arm64` | ARM |

The architecture map is intentionally keyed by `string`, allowing the server to provide an architecture value that is not yet represented by a predefined display label. A consumer should define a safe fallback when a key is absent.

## Mobile Installation Model

### Store Links

`MobileAppLinks` describes where the mobile app can be installed:

- `appStoreUrl` is the Apple App Store address, or null when unavailable.
- `googlePlayUrl` is the Google Play address, or null when unavailable.
- `install` is optional and nullable. When present, it contains the server-generated install address and QR path.

A missing or null store URL means that the corresponding store listing should not be offered. The type does not require both stores to be available.

### QR Installation Data

`MobileAppInstallLink` keeps the encoded install address and its artwork together:

- `url` is the absolute address encoded by the QR code.
- `qrViewBoxSize` is the side length of the square SVG view box, including its quiet zone.
- `qrPath` is one SVG path containing filled rectangles for the dark QR modules.

The QR code is not represented as an image URL. The host receives the path and view-box size and can draw the artwork without independently generating a code. Keeping `url` and `qrPath` in one server response prevents the displayed destination from diverging from the encoded destination.

```mermaid
flowchart LR
    MobileData["MobileAppLinks"] --> StoreA["App Store URL"]
    MobileData --> StoreG["Google Play URL"]
    MobileData --> Install["Optional MobileAppInstallLink"]
    Install --> Address["Absolute install URL"]
    Install --> ViewBox["QR view-box size"]
    Install --> Path["QR SVG path"]
```

## Page Copy Constants

The module exports shared copy for hosts that render the download page:

| Constant | Value or role |
| --- | --- |
| `DOWNLOADS_API_PATH` | `/api/downloads`, the public downloads projection route. |
| `DOWNLOADS_CACHE_SECONDS` | `300`, the documented freshness and revalidation window. |
| `DOWNLOADS_TITLE` | `Download OpenFrame`. |
| `DOWNLOADS_TAGLINE` | Desktop and mobile installation message for a general host. |
| `DOWNLOADS_MOBILE_TITLE` | `Get the OpenFrame app`. |
| `DOWNLOADS_MOBILE_TAGLINE` | Mobile-only installation message. |
| `OPEN_APP_LABEL` | `Open the app`, shown after an installer is on its way. |

The API path is the library's canonical route. Embedding hosts may prefix it with their own proxy path, but the module does not encode host-specific routing.

## Download Action Events

`DownloadActionEvent` is the event payload emitted when a visitor takes a desktop installation action. Its `action` discriminator has two values:

- `installer` means the visitor activated a binary download button.
- `command` means the visitor copied an installation command.

The remaining fields identify the row and its target:

| Field | Type | Purpose |
| --- | --- | --- |
| `action` | `installer \| command` | Distinguishes the user interaction. |
| `id` | `string` | Identifies the source `AppDownload` row, such as `mac`, `windows-arm64`, or `homebrew`. |
| `os` | `DesktopOs` | Identifies the target operating system. |
| `architecture` | `string \| null` | Carries the row architecture, or null where the row has none. |

The event intentionally carries selection metadata rather than the installer URL or command. Analytics consumers can group activity by operating system, architecture, row identifier, and action without recording the installation payload itself.

```mermaid
sequenceDiagram
    participant Visitor
    participant Page as Download page
    participant Host as Host analytics
    Visitor->>Page: Select installer or copy command
    Page->>Page: Read AppDownload row
    Page->>Host: Emit DownloadActionEvent
    Host-->>Page: Record action
    Page-->>Visitor: Start download or show copied state
```

## End-to-End Processing Flow

The expected flow is server-driven:

1. A host requests the public downloads projection at `DOWNLOADS_API_PATH`.
2. The server returns `DownloadsPublic` with the currently offered desktop and mobile options.
3. The page renders desktop rows in the received order.
4. For binary rows, the page uses `url`; for command rows, it presents `command` for copying.
5. The page renders only non-null mobile store URLs and renders QR artwork only when `install` is present.
6. After a desktop action, the host creates a `DownloadActionEvent` from the selected row.
7. Once a binary installer is being downloaded, the page may replace the download action with `OPEN_APP_LABEL` according to the host's application flow.

```mermaid
flowchart TD
    Request["Request public downloads"] --> Response["Receive DownloadsPublic"]
    Response --> DesktopRows["Render ordered desktop rows"]
    Response --> MobileLinks["Render available mobile links"]
    DesktopRows --> KindCheck{{"Binary or command?"}}
    KindCheck -->|"binary"| Download["Open installer URL"]
    KindCheck -->|"command"| Copy["Copy install command"]
    Download --> Track["Emit installer event"]
    Copy --> TrackCommand["Emit command event"]
    MobileLinks --> QRCheck{{"Install QR present?"}}
    QRCheck -->|"yes"| Draw["Draw server-provided QR path"]
    QRCheck -->|"no"| Skip["Do not draw QR"]
```

## Validation and Consumer Guidance

Consumers should apply the following invariants when turning the contract into UI behavior:

- Branch on `kind` before reading `url` or `command`.
- Do not render a binary action when its `url` is null.
- Do not present a command-copy action when its `command` is null.
- Treat null store URLs as unavailable rather than as empty links.
- Treat absent and null `install` values as “no QR code.”
- Preserve desktop row order unless the product explicitly defines another ordering policy.
- Use `DESKTOP_OS_LABELS` and `DOWNLOAD_ARCHITECTURE_LABELS` for consistent vocabulary.
- Include the source row's `id`, `os`, and `architecture` when emitting `DownloadActionEvent`.
- Keep server-provided URLs and commands opaque; this module does not define URL construction or installer verification.

## Caching and Availability

The route's declared cache window is five minutes, represented by `DOWNLOADS_CACHE_SECONDS = 300`. This value describes how long the download projection and page revalidation may remain fresh. It is not a client-side retry policy and does not guarantee that an installer remains available after the response is cached.

Availability is represented structurally:

- No desktop options: `desktop` is an empty array.
- No Apple listing: `mobile.appStoreUrl` is null.
- No Google listing: `mobile.googlePlayUrl` is null.
- No QR artwork: `mobile.install` is absent or null.

This approach lets the server publish platform-specific availability without requiring a new frontend release.

## Source Reference

For the authoritative declarations, comments, and literal values, see [`openframe-frontend-core/src/types/downloads.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/downloads.ts) in OpenFrame OSS Library.
