# Mobile App Qr Ui

The Mobile App Qr Ui module provides a small, presentational React component for displaying a server-generated mobile application installation QR code. It belongs to the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications that need to place the code inside a card, page, onboarding surface, or other caller-owned layout.

The module does not generate QR data, calculate an installation URL, fetch assets, or own a surrounding panel. Instead, it receives a complete `MobileAppInstallLink` value and renders its SVG artwork inline.

## Module Position

Mobile App Qr Ui is implemented in the OpenFrame frontend core library rather than in this application repository. The application consumes the library through the pinned frontend-core package shown in the repository ecosystem metadata.

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source:** [mobile-app-qr.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/mobile-app-qr.tsx)
- **Primary export:** `MobileAppQr`
- **Input contract:** `MobileAppQrProps`
- **Data contract:** `MobileAppInstallLink`

## Responsibilities And Boundaries

### Responsibilities

- Render the supplied QR artwork as an inline SVG.
- Use the supplied view-box size so the QR path remains aligned with its artwork.
- Preserve crisp QR edges with `shapeRendering="crispEdges"`.
- Apply the ODS accent color through `currentColor`.
- Provide an accessible image role and URL-specific label.
- Allow the caller to extend or override sizing and other classes.

### Non-Responsibilities

- Creating or validating the installation URL.
- Generating the QR path.
- Choosing the QR view-box dimensions.
- Fetching the mobile application or installation metadata.
- Providing app-store links, device detection, or navigation.
- Selecting the containing surface or responsive layout.

Keeping these concerns outside the component lets the server remain the source of truth for both the encoded address and the artwork.

## Architecture Overview

The component is a leaf presentation component. A caller supplies the server-owned install record, the component maps its fields directly to SVG attributes, and the browser renders the resulting vector artwork.

```mermaid
flowchart LR
    ServerData["Server-generated install link"] --> InstallContract["MobileAppInstallLink"]
    InstallContract --> MobileAppQr["MobileAppQr"]
    MobileAppQr --> SvgSurface["Inline SVG surface"]
    SvgSurface --> Camera["Phone camera"]
    Caller["Application layout"] --> MobileAppQr
    Caller --> Surface["Card or page surface"]
    Surface --> SvgSurface
```

The module has no state, effects, event handlers, network calls, or child components. Its observable output is determined by `install` and `className`.

## Component API

### `MobileAppQrProps`

`MobileAppQrProps` is the public prop contract for `MobileAppQr`.

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `install` | `MobileAppInstallLink` | Yes | Supplies the URL, view-box side length, and SVG path. |
| `className` | `string` | No | Lets the caller control the component footprint or add compatible utility classes. |

### `MobileAppInstallLink`

`MobileAppInstallLink` is defined by the shared frontend-core downloads types.

| Property | Type | Purpose |
| --- | --- | --- |
| `url` | `string` | Absolute address encoded by the QR code and included in the accessible label. |
| `qrViewBoxSize` | `number` | Side length of the square SVG view box, including the quiet zone. |
| `qrPath` | `string` | SVG path containing the filled dark modules of the QR artwork. |

The component treats all three values as authoritative. It does not transform the URL, recalculate the geometry, or sanitize the path at render time.

## Rendering Behavior

`MobileAppQr` renders an SVG with the following behavior:

1. The `viewBox` is built as `0 0 N N`, where `N` is `install.qrViewBoxSize`.
2. `shapeRendering="crispEdges"` keeps QR modules visually sharp instead of applying smoothing intended for illustrations.
3. The SVG is exposed as an image with `role="img"`.
4. The accessible name is `QR code for <install.url>`.
5. A path is drawn with `fill="currentColor"` and `d={install.qrPath}`.
6. The default footprint is 120 by 120 pixels.
7. The default foreground uses the `text-ods-accent` utility class.
8. `cn` combines the default classes with the caller-provided `className`.

```mermaid
flowchart TD
    Props["MobileAppQrProps"] --> ViewBox["Set square viewBox"]
    Props --> Label["Build accessible label from URL"]
    Props --> Path["Draw supplied QR path"]
    ViewBox --> Svg["Inline SVG"]
    Label --> Svg
    Path --> Svg
    Svg --> Crisp["Crisp vector modules"]
    Svg --> Scan["Camera scans encoded address"]
```

## Data Flow

The data flow is intentionally one-way. The component receives a precomputed record and emits markup; it does not report scan results back to the application.

```mermaid
sequenceDiagram
    participant Provider as Install Link Provider
    participant Caller as Calling UI
    participant QR as Mobile App Qr Ui
    participant Browser as Browser Renderer
    participant Phone as Phone Camera
    Provider->>Caller: Supply MobileAppInstallLink
    Caller->>QR: Pass install and optional className
    QR->>Browser: Render SVG viewBox, label, and path
    Browser-->>Phone: Display contrasting QR artwork
    Phone->>Phone: Decode encoded URL
```

A scan is therefore outside the component lifecycle. The QR code only encodes the URL; opening that URL, handling installation, and showing any failure state belong to the scanning device and the destination application.

## Visual And Layout Contract

The component owns a sensible default size but deliberately does not own its surrounding footprint. The default classes establish a 120-pixel square and accent-colored modules. A caller can supply a class string for a different size or for layout-specific behavior.

The SVG background is transparent. This allows the code to sit directly on the caller's surface, but it also means the surface must provide adequate contrast. The QR artwork includes its quiet zone in the server-provided view box. Do not crop the SVG view box or place the code over an image, busy texture, or a color close to the accent color.

On dark surfaces, the accent modules may appear light on dark. QR readers can handle either polarity when contrast and the quiet zone are preserved. Visual testing should cover both light and dark supported surfaces.

## Accessibility

The SVG is exposed with `role="img"` and receives an accessible label containing the encoded URL. This gives assistive technology a meaningful description instead of exposing an unlabeled vector graphic.

Integrating applications should:

- Keep the URL human-readable and meaningful because it appears in the accessible name.
- Avoid adding a conflicting label on a parent that would hide or misrepresent the code.
- Provide nearby instructions for users who cannot scan the code.
- Ensure the code remains visible at the caller-selected size and has adequate contrast.

The component does not make the SVG interactive. If the surrounding UI offers a copy or open action, that action should be implemented by the caller and should not be inferred from the QR rendering component.

## Integration Flow

A typical integration obtains or constructs a `MobileAppInstallLink`, places `MobileAppQr` in a plain surface, and supplies layout classes when the default 120-pixel footprint is not appropriate.

```typescript
import { MobileAppQr } from '@flamingo-stack/openframe-frontend-core'

function MobileInstallCard({ install }) {
  return (
    <section>
      <h2>Install the mobile app</h2>
      <MobileAppQr install={install} className="h-40 w-40" />
      <p>Scan this code with your phone camera.</p>
    </section>
  )
}
```

The example assumes the application already has a valid `install` value. It intentionally leaves URL acquisition, error handling, and the containing surface to the application layer.

## Process Flow

```mermaid
flowchart TD
    Start["Begin mobile install presentation"] --> Load["Obtain install link record"]
    Load --> Ready{{"Record available?"}}
    Ready -->|"No"| Fallback["Show caller-owned loading or fallback UI"]
    Ready -->|"Yes"| Render["Render MobileAppQr"]
    Render --> Contrast{{"Surface has sufficient contrast?"}}
    Contrast -->|"No"| Adjust["Move code to a plain contrasting surface"]
    Contrast -->|"Yes"| Present["Present scan instructions"]
    Present --> Scan["User scans QR code"]
    Scan --> Destination["Device opens encoded install URL"]
```

The component itself covers only the render step. The availability check, fallback state, contrast decision, instructions, and destination behavior must be coordinated by the caller or the surrounding feature.

## Styling And Theming

The component uses the ODS accent color through the `text-ods-accent` class and renders the path with `currentColor`. This allows the shared design system to determine the foreground color without changing the server-generated path.

When overriding styles:

- Preserve a square aspect ratio.
- Preserve the complete view box and transparent quiet zone.
- Use a color with sufficient contrast against the surface.
- Avoid transforms or filters that blur, round, or partially clip QR modules.
- Keep the code large enough for the expected camera distance.

The component does not set a background, border, padding, or responsive breakpoint. Those are layout decisions for the consuming application.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| No QR artwork appears | `qrPath` is empty or invalid | Inspect the supplied `MobileAppInstallLink` payload and server-generated SVG path. |
| Artwork is clipped | The caller or a parent clips the SVG | Check overflow, dimensions, and whether the full square view box is displayed. |
| Camera cannot scan | Insufficient contrast, too little space, or altered quiet zone | Move the code to a plain surface and remove filters or cropping. |
| Label is incorrect | The supplied `url` is incorrect | Verify the server-owned install record before it reaches the component. |
| Code is too small | The default or caller-selected footprint is inadequate | Increase the square dimensions with `className` and test on target devices. |
| Code has soft edges | CSS or a parent transform introduces scaling or filtering | Prefer integer-friendly dimensions and avoid visual effects on the SVG. |

There is no component-level loading, error, or scan callback API. Those states should not be debugged as internal component state because the component has none.

## Security And Data Considerations

The URL is rendered into an accessible label and encoded in the server-provided path. Applications should therefore treat the install record as user-visible data:

- Generate installation URLs from trusted server configuration.
- Confirm that the URL uses the expected scheme and destination before presenting it.
- Do not place secrets or short-lived credentials in the URL unless the installation protocol explicitly requires them.
- Treat `qrPath` as trusted SVG data produced by the server-side QR pipeline.
- Keep the component's SVG rendering separate from arbitrary user-authored SVG content.

The component does not navigate to the URL or perform a network request, so URL navigation policy remains the responsibility of the scanning device and the surrounding application.

## Testing Guidance

Tests for this module should focus on its deterministic rendering contract:

- The SVG has the expected square view box from `qrViewBoxSize`.
- The SVG exposes `role="img"` and a label containing `url`.
- The path receives the exact supplied `qrPath`.
- The default classes include the 120-pixel footprint and ODS accent color.
- A caller-provided `className` is combined with the defaults.
- The SVG uses crisp edge rendering.
- The component does not make network calls or invoke callbacks.

Visual or manual checks should additionally verify scan reliability on supported light and dark surfaces, with the quiet zone intact.

## Summary

Mobile App Qr Ui is a deliberately narrow rendering boundary between server-generated mobile installation metadata and application layout. `MobileAppQr` owns accessible, crisp inline SVG presentation; `MobileAppInstallLink` owns the address and QR geometry; and the caller owns acquisition, placement, instructions, fallback states, and navigation behavior.
