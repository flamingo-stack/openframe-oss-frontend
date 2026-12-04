# Types Downloads

The Types Downloads module defines the public contract and shared vocabulary for OpenFrame download surfaces. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by applications such as `apps/web`. The module does not discover installers or construct store URLs locally. Instead, it describes the server-provided download projection that a host renders into desktop installation choices and mobile app links.

Source: [`openframe-frontend-core/src/types/downloads.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/downloads.ts)

## Purpose and Scope

Types Downloads centralizes four concerns:

- The public downloads endpoint and cache policy.
- Copy used by full and mobile-only download pages.
- The discriminated vocabulary for binary installers and package-manager commands.
- Type-safe shapes for desktop downloads, mobile store links, QR artwork, and download telemetry.

The module is deliberately presentation-oriented but data-source agnostic. The server owns the available rows, URLs, commands, labels, minimum operating-system text, and mobile QR payload. Consumers render only the values that are present.

## Position in the System

The frontend consumes the published `@flamingo-stack/openframe-frontend-core` package. A downloads service or hub produces a public projection at `/api/downloads`; a host may expose that data directly or through a proxy. The shared download page then uses the Types Downloads contract to render the response.

```mermaid
flowchart LR
    Server["Downloads service"] -->|"GET /api/downloads"| Projection["DownloadsPublic projection"]
    Projection -->|"desktop and mobile data"| Core["openframe-frontend-core"]
    Core -->|"shared types and copy"| Host["OpenFrame host application"]
    Host --> Desktop["Desktop installer and command UI"]
    Host --> Mobile["Mobile store and QR UI"]
    Host --> Telemetry["Download action telemetry"]
```

The repository ecosystem records `@flamingo-stack/openframe-frontend-core` as an npm dependency pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The source definitions documented here come from that library rather than from the application repository.

## Public Endpoint and Cache Policy

The module exports the following route and cache constants:

| Constant | Value | Role |
| --- | --- | --- |
| `DOWNLOADS_API_PATH` | `/api/downloads` | Canonical server path for the public downloads projection. Embedders can prefix it with their proxy path. |
| `DOWNLOADS_CACHE_SECONDS` | `300` | Five-minute freshness window for the CDN route and page revalidation. |

The route returns a `DownloadsPublic` value. The contract is intentionally limited to public installation metadata; it does not expose credentials, private release state, or host-specific configuration.

## Page Copy

The shared copy constants keep download surfaces consistent across hosts:

| Constant | Intended use | Text |
| --- | --- | --- |
| `DOWNLOADS_TITLE` | Full desktop-and-mobile page title | `Download OpenFrame` |
| `DOWNLOADS_TAGLINE` | Full page subtitle | `Install it on the computer you manage IT from, and on your phone. One account everywhere.` |
| `DOWNLOADS_MOBILE_TITLE` | Mobile-only page title | `Get the OpenFrame app` |
| `DOWNLOADS_MOBILE_TAGLINE` | Mobile-only page subtitle | `Alerts and tickets on your phone, signed in with the account you already have.` |
| `OPEN_APP_LABEL` | Replacement label after an installer begins downloading | `Open the app` |

Hosts should use these values instead of reproducing the text locally. The mobile-only copy communicates that the page can be rendered when desktop downloads are unavailable or intentionally omitted.

## Download Model

### Download Kinds

`APP_DOWNLOAD_KINDS` is the single declaration of supported desktop installation modes:

- `binary`: an installer file addressed by `url`.
- `command`: a one-line package-manager instruction supplied in `command`.

`AppDownloadKind` is derived from that constant, so the accepted type and the server's row vocabulary remain synchronized.

```mermaid
flowchart TD
    Row["AppDownload row"] --> Kind{"Installation kind?"}
    Kind -->|"binary"| Binary["Use url and installer label"]
    Kind -->|"command"| Command["Display and copy command"]
    Binary --> Event["Emit installer action"]
    Command --> Event2["Emit command action"]
```

### `AppDownload`

`AppDownload` represents one desktop installation option:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable row identifier, such as `mac`, `windows-arm64`, or `homebrew`. |
| `kind` | `AppDownloadKind` | Either `binary` or `command`. |
| `os` | `DesktopOs` | Target desktop operating system. The module uses the shared visitor-OS type. |
| `architecture` | `string \| null` | Architecture identifier such as `universal`, `x64`, or `arm64`; `null` for commands. |
| `url` | `string \| null` | Installer address for a binary row. |
| `command` | `string \| null` | Complete command to paste for a command row. |
| `minOsLabel` | `string \| null` | Human-readable minimum OS requirement, such as `macOS 13+`. |
| `label` | `string \| null` | Package-manager name for a command or button wording for a binary. |

The nullable fields allow the same wire shape to represent both installation kinds without forcing a host to invent values. Consumers should select the field associated with `kind` and avoid rendering absent values.

### Display Labels

`DESKTOP_OS_LABELS` maps the shared operating-system identifiers to button and card labels:

| Identifier | Display label |
| --- | --- |
| `mac` | Mac |
| `windows` | Windows |
| `linux` | Linux |

`DOWNLOAD_ARCHITECTURE_LABELS` maps architecture identifiers to user-facing text:

| Identifier | Display label |
| --- | --- |
| `universal` | Apple Silicon and Intel |
| `x64` | x64 |
| `arm64` | ARM |

A host can use these mappings when more than one installer exists for an operating system. Unknown architecture values should remain data-driven rather than being silently mapped to a misleading label.

## Mobile Installation Model

### `MobileAppInstallLink`

`MobileAppInstallLink` contains the server-generated destination and QR artwork:

- `url`: absolute address encoded by the QR code. The address is a website endpoint that redirects a device to the appropriate store.
- `qrViewBoxSize`: side length of the square SVG view box, including its quiet zone.
- `qrPath`: one SVG path containing the dark QR modules as filled rectangles.

Keeping the destination and artwork together prevents the page from displaying a QR code that encodes a different address from the visible install link. The library does not embed a host-specific store URL.

### `MobileAppLinks`

`MobileAppLinks` describes available mobile stores:

- `appStoreUrl`: Apple App Store URL, or `null` when no listing is available.
- `googlePlayUrl`: Google Play URL, or `null` when no listing is available.
- `install`: optional `MobileAppInstallLink`, or `null` when QR artwork should not be drawn.

A missing store URL means that store is not offered. Hosts should conditionally render each store action and should not substitute a guessed listing. The optional `install` field allows older or partial server responses to omit QR installation completely.

## Top-Level Response

`DownloadsPublic` is the complete public response:

```typescript
interface DownloadsPublic {
  desktop: AppDownload[];
  mobile: MobileAppLinks;
}
```

The `desktop` array preserves the server's offer order. For each operating system, the first installer is the default choice. The `mobile` object contains the store listings and optional QR installation data.

```mermaid
flowchart TD
    Response["DownloadsPublic"] --> DesktopList["desktop: AppDownload[]"]
    Response --> MobileLinks["mobile: MobileAppLinks"]
    DesktopList --> OrderedRows["Server-defined offer order"]
    OrderedRows --> Default["First installer per system is default"]
    MobileLinks --> Stores["App Store and Google Play URLs"]
    MobileLinks --> QR["Optional install URL and QR path"]
```

## Rendering and Data Flow

A typical host flow is:

1. Request the public downloads path, directly or through a proxy.
2. Deserialize the response as `DownloadsPublic`.
3. Select desktop rows for the visitor's operating system using the shared `DesktopOs` value.
4. Render the first row as the default installer and expose additional architectures or commands as alternatives.
5. Render only non-null mobile store URLs and draw QR artwork only when `install` is present.
6. Emit a `DownloadActionEvent` when a user starts an installer download or copies a command.
7. Replace the download button label with `OPEN_APP_LABEL` when the host determines that the installer is ready to open.

```mermaid
sequenceDiagram
    participant Visitor
    participant Host
    participant Endpoint
    participant DownloadPage
    participant Analytics
    Visitor->>Host: Open download surface
    Host->>Endpoint: GET /api/downloads
    Endpoint-->>Host: DownloadsPublic
    Host->>DownloadPage: Render desktop and mobile options
    Visitor->>DownloadPage: Choose installer or command
    DownloadPage->>Analytics: DownloadActionEvent
    DownloadPage-->>Visitor: Start download or copy command
```

## `DownloadActionEvent`

`DownloadActionEvent` is the normalized event payload for installation actions:

| Field | Type | Meaning |
| --- | --- | --- |
| `action` | `'installer' \| 'command'` | Whether the visitor activated a binary installer or copied an install command. |
| `id` | `string` | Identifier of the selected `AppDownload` row. |
| `os` | `DesktopOs` | Operating system associated with the row. |
| `architecture` | `string \| null` | Selected architecture, or `null` when the row has no architecture. |

The event identifies the installation choice without including the installer URL or command text. This keeps telemetry stable if server-side addresses or commands change.

## Invariants and Consumer Guidance

- Treat the server response as authoritative. The library owns the shape and labels, not the catalog of current installers.
- Do not hard-code store listings, installer URLs, QR destinations, or package-manager commands in a host.
- Use `kind` to determine whether to navigate to `url` or copy `command`.
- Do not display `null` values as empty buttons or placeholder links.
- Preserve the order of `desktop` rows; it communicates the server's preferred offer.
- Use `DOWNLOAD_ARCHITECTURE_LABELS` only for known architecture identifiers and retain a safe fallback for future values.
- Use `DownloadActionEvent.action` to distinguish a download from a copied command.
- Keep the five-minute cache policy aligned with the public route and page revalidation behavior.
- Use the shared copy constants so full and mobile-only download experiences remain consistent.

## Failure and Partial-Data Behavior

The contract supports partial availability by design:

- An empty `desktop` array can represent a mobile-only experience.
- A `null` App Store or Google Play URL means that listing is unavailable and should not be offered.
- A missing or `null` `install` value means no QR code should be drawn.
- A binary row with a missing `url`, or a command row with a missing `command`, is incomplete server data and should not produce an actionable control.
- A `null` architecture is valid for package-manager commands and other non-architecture-specific rows.

These rules let consumers degrade without fabricating installation paths. They also make the same public response usable by server-rendered, proxied, and embedded download pages.

## Maintenance Notes

Types Downloads is a contract module, so changes should be evaluated across the producer and every page that renders it. In particular:

1. Update the server projection and this shared type together when adding a new installation kind or field.
2. Extend `APP_DOWNLOAD_KINDS` before accepting a new kind in `AppDownload` rows.
3. Add display mappings when introducing a new operating-system or architecture identifier.
4. Preserve backward-compatible nullability for optional store and QR data where possible.
5. Keep event semantics stable so analytics consumers can compare installer and command actions over time.

The module is published as part of `@flamingo-stack/openframe-frontend-core`; applications should consume the package's exported definitions rather than copying this file into local code.
