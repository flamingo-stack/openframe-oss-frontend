# Ui Mobile App Qr

The Ui Mobile App Qr module is a small, presentational React component from the OpenFrame Frontend Core library. It renders a server-provided mobile-app installation QR code as an inline SVG. The module deliberately keeps QR generation and mobile-store selection outside the component: it receives the encoded URL and QR artwork through `MobileAppInstallLink`, then applies the application's ODS accent color and caller-provided sizing.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The repository ecosystem records the package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Module Scope

Ui Mobile App Qr contains two public definitions:

- `MobileAppQr`: the inline SVG renderer.
- `MobileAppQrProps`: the input contract for the renderer.

There are no child modules listed for Ui Mobile App Qr. Its implementation is intentionally narrow and has no local state, effects, event handlers, network calls, platform detection, or QR encoding algorithm.

## Architecture Overview

The module sits at the presentation boundary of a larger mobile-app installation flow. A server or upstream download workflow supplies a complete install link, including the absolute address and pre-generated QR path. The component turns that data into accessible SVG markup.

```mermaid
flowchart LR
    Source["Server or Download Workflow"] --> Install["MobileAppInstallLink"]
    Install --> Qr["MobileAppQr"]
    Qr --> Surface["Card or Page Surface"]
    Qr --> Camera["Phone Camera"]
    Core["OpenFrame Frontend Core"] --> Qr
```

The component is therefore a renderer rather than an owner of installation policy. Store-link selection can be performed separately with the library's mobile-app utilities, while QR artwork remains part of the install-link data supplied to `MobileAppQr`.

## Source Location

The implementation is maintained in the OpenFrame OSS Library:

- [mobile-app-qr.tsx source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/mobile-app-qr.tsx)

## Public API

### MobileAppQrProps

`MobileAppQrProps` defines the component's two inputs:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `install` | `MobileAppInstallLink` | Yes | The install address and QR artwork to render. |
| `className` | `string` | No | Additional classes used to control or extend the SVG footprint and presentation. |

The `install` property is intentionally a structured value rather than a plain URL. This prevents the renderer from having to generate QR data and lets the producer control the artwork and its view-box dimensions.

### MobileAppInstallLink

`MobileAppInstallLink` is defined by the library's downloads types and contains the complete rendering payload:

| Property | Type | Description |
| --- | --- | --- |
| `url` | `string` | The absolute address encoded by the QR code and exposed in the accessible label. |
| `qrViewBoxSize` | `number` | The side length of the square SVG view box. The value includes the quiet zone. |
| `qrPath` | `string` | An SVG path containing the filled dark modules of the QR artwork. |

The component uses these values directly:

- `qrViewBoxSize` becomes the square view box dimensions.
- `qrPath` becomes the path's `d` attribute.
- `url` becomes part of the image's accessible name.

## Rendering Behavior

`MobileAppQr` returns one SVG element with the following behavior:

1. It creates a square coordinate system using `viewBox="0 0 qrViewBoxSize qrViewBoxSize"`.
2. It sets `shapeRendering` to `crispEdges`, preserving the sharp boundaries required by QR modules.
3. It exposes the SVG as an image with `role="img"`.
4. It sets `aria-label` to `QR code for {install.url}`.
5. It draws the supplied path with `fill="currentColor"`.
6. It applies the default classes `h-[120px] w-[120px] text-ods-accent`.
7. It merges `className` with the defaults through the shared `cn` utility.

```mermaid
sequenceDiagram
    participant Parent as "Parent View"
    participant Qr as "MobileAppQr"
    participant Svg as "Inline SVG"
    participant Phone as "Phone Camera"
    Parent->>Qr: "Pass install and optional className"
    Qr->>Svg: "Set viewBox, label, color, and path"
    Svg-->>Parent: "Render QR artwork on the surface"
    Phone->>Svg: "Scan contrasting modules and quiet zone"
```

## Visual Composition

The QR code is transparent outside its filled modules. Its color comes from the SVG `currentColor` value, which defaults to the ODS accent token through the `text-ods-accent` class. This gives the code a light-on-dark or dark-on-light appearance according to the surrounding surface and theme.

The view box is supplied by the server and includes the quiet zone. Consequently, consumers should not crop the SVG, apply a background image, or place it over a visually busy surface. The reliable placement model is a plain card or page surface with sufficient contrast between the accent color and the background.

```mermaid
flowchart TD
    Data["Install Link Data"] --> Box["Server-Supplied Square View Box"]
    Box --> Quiet["Quiet Zone Included"]
    Data --> Path["Server-Supplied QR Path"]
    Path --> Modules["Filled QR Modules"]
    Color["ODS Accent Current Color"] --> Modules
    Quiet --> Scan["Camera Scanning Surface"]
    Modules --> Scan
```

### Default Footprint

The default rendered footprint is 120 by 120 pixels. The caller owns the footprint through `className`, so a consuming surface can provide a different size when its layout requires one. The coordinate system remains independent of the CSS size because the SVG uses the supplied view box.

When changing the size, preserve these properties:

- Keep the QR artwork square.
- Retain the complete view box and its quiet zone.
- Avoid scaling that makes modules indistinct at the target display size.
- Keep adequate contrast between the code and its surface.

## Accessibility

The SVG is treated as a meaningful image rather than decorative artwork. The `role="img"` attribute and URL-derived `aria-label` communicate what the code represents to assistive technologies.

The URL is part of the accessible name, so consumers should pass a useful absolute URL and avoid exposing sensitive values in the URL unless that exposure is intentional. The component does not provide a separate visible text link or installation instructions; a parent view should add those when users may not be able to scan the code.

Because the QR path is supplied as SVG path data, the producer is responsible for providing valid, safe artwork. The component does not validate, sanitize, or reinterpret the path.

## Data And Dependency Flow

```mermaid
flowchart LR
    Downloads["Download Link Producer"] --> Types["MobileAppInstallLink"]
    Types --> Renderer["MobileAppQr Renderer"]
    Classes["cn Utility"] --> Renderer
    Renderer --> SvgPath["SVG Path Fill"]
    Renderer --> A11y["Role and Accessible Label"]
    Renderer --> Layout["Caller-Owned CSS Size"]
```

The implementation has two direct library dependencies:

- `MobileAppInstallLink` from the library's downloads types, which supplies the URL, view-box size, and path.
- `cn` from the library's common utilities, which combines `className` with the default Tailwind classes using `clsx` and `tailwind-merge`.

No runtime dependency on the QR-generation package, browser camera APIs, a network client, or a store-discovery service exists inside this component.

## Relationship To Mobile-App Download Flows

The broader library also exposes mobile download types and a utility that can resolve an App Store or Google Play URL from visitor platform information. Those concerns should remain upstream of Ui Mobile App Qr:

- Use the download flow to determine which installation links are available.
- Build or obtain the `MobileAppInstallLink` payload, including its QR path.
- Render that payload with `MobileAppQr`.
- Render store badges or direct store links separately when a scan is not possible.

This separation allows the QR renderer to be used in desktop-facing onboarding, account surfaces, help content, or other installation prompts without coupling it to user-agent detection.

## Usage Pattern

A consuming React view supplies the complete install link and optionally overrides the default size:

```tsx
import { MobileAppQr } from '@flamingo-stack/openframe-frontend-core';

export function MobileInstallPrompt({ install }: { install: MobileAppInstallLink }) {
  return <MobileAppQr install={install} className="h-40 w-40" />;
}
```

The example illustrates the component contract only. The install object must be produced by the application's download-data flow and must contain a valid absolute URL, view-box size, and SVG path.

## Operational Considerations

### Contrast And Placement

Place the QR code on a plain surface such as a card or page background. Do not place it over an image or on a background close to the ODS accent in brightness. The QR code depends on contrast between the filled modules and the surrounding surface.

### Quiet Zone Preservation

The quiet zone is encoded as transparent margin in the server-provided view box. Do not trim the view box or position nearby content so tightly that the margin is visually or geometrically lost.

### Trusted Artwork

`qrPath` is inserted directly into the SVG path's `d` attribute. Its producer must treat it as trusted, valid SVG path data. The component is not an input-validation boundary.

### URL Semantics

`url` is both the encoded destination and part of the accessible label. The value should remain stable for the lifetime of the rendered install prompt and should represent the same destination as the supplied artwork.

## Testing Guidance

No test components are listed under this module in the supplied module tree. Tests added for the module should focus on observable output rather than implementation details:

- Verify that the SVG view box uses the supplied `qrViewBoxSize` twice.
- Verify that the supplied `qrPath` is rendered as the path data.
- Verify the `role="img"` attribute and URL-derived accessible label.
- Verify the default 120-pixel square footprint and accent-color class.
- Verify that a caller-provided `className` is merged into the SVG classes.
- Verify that the component renders without network access, browser camera APIs, or platform detection.
- Verify placement guidance in an integration or visual test, especially contrast and preservation of the quiet zone.

## Failure Boundaries

Ui Mobile App Qr does not report or recover from malformed input. Typical failures belong to the producer or consuming surface:

- A missing or malformed `qrPath` produces invalid or unreadable SVG artwork.
- An incorrect `qrViewBoxSize` can distort the coordinate system or remove intended margins.
- A mismatch between `url` and `qrPath` can send users to a different destination than the accessible label indicates.
- Insufficient contrast or an obscured quiet zone can prevent phone cameras from scanning the code.

Keeping these checks at the install-link generation and presentation layers makes the component predictable and reusable.

## Summary

Ui Mobile App Qr is a stateless SVG renderer for server-generated mobile installation QR artwork. `MobileAppInstallLink` owns the URL, dimensions, and path; `MobileAppQr` owns accessible inline rendering, crisp edges, ODS accent coloring, and caller-controlled sizing. Download selection, QR generation, validation, and installation instructions remain outside the module, allowing it to serve as a focused presentation primitive across OpenFrame Frontend surfaces.
