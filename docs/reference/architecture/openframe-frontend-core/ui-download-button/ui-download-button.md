# Ui Download Button

The Ui Download Button module provides the shared download affordance used by OpenFrame interfaces when a page presents a file for the user to retrieve. It is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application through that library.

The component standardizes the download glyph, compact sizing, quiet link treatment, and new-tab behavior for URL-based downloads. Consumers can also use the underlying button event path when a host must fetch or prepare the file itself.

## Module Scope

The module contains one implementation file and two public TypeScript symbols:

- `DownloadButton`: the rendered React button component.
- `DownloadButtonProps`: the public prop type.

There are no child modules in the supplied module tree. The source file is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/download-button.tsx).

## Architecture Overview

Ui Download Button is a thin composition layer over the library's general `Button` component. It adds the download-specific icon and defaults, then forwards the remaining props to the underlying control.

```mermaid
flowchart LR
    Consumer["Feature or page"] --> DownloadButton["DownloadButton"]
    DownloadButton --> Button["Shared Button"]
    DownloadButton --> Icon["Download01Icon"]
    Button --> Browser["Browser interaction"]
```

The module does not retrieve files, create object URLs, or manage asynchronous state itself. It defines the presentation and navigation contract; the consuming surface owns any fetch, error handling, and loading state required for programmatic downloads.

## Public API

### DownloadButtonProps

`DownloadButtonProps` is defined as the underlying `ButtonProps` type with two fields removed and one module-specific field added:

```typescript
type DownloadButtonProps = Omit<ButtonProps, 'leftIcon' | 'children'> & {
  label: string;
};
```

The shape has three important consequences:

1. `label` is required and becomes the button's visible content.
2. Callers cannot replace the standardized `leftIcon` through this component's public type.
3. Callers cannot provide `children`; the component always renders `label`.

All other supported button properties are inherited from `ButtonProps`, including the properties used by the source implementation for URL navigation and interaction state.

### DownloadButton

The component accepts `DownloadButtonProps` and applies these defaults:

| Concern | Default or behavior |
| --- | --- |
| Visible text | The required `label` value |
| Variant | `link` |
| Size | `small` |
| Leading icon | `Download01Icon`, marked `aria-hidden` |
| URL navigation | The supplied `href` is passed to `Button` |
| New-tab behavior | Enabled when `href` is present |
| Prefetching | Disabled when `href` is present |
| Additional props | Forwarded to `Button` |

The caller can override the default `variant` or `size` through the inherited button props. The icon and label contract remain owned by Ui Download Button.

## Rendering And Interaction

The render path is deliberately small:

1. Destructure `label`, `variant`, `size`, and `href` from the incoming props.
2. Resolve `variant` to `link` and `size` to `small` when they are not provided.
3. Construct `Download01Icon` with `aria-hidden="true"`.
4. Render the shared `Button` with the icon, URL, label, and forwarded props.
5. When `href` exists, add `openInNewTab: true` and `prefetch: false`.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Download as DownloadButton
    participant Button as Shared Button
    participant Browser as Browser
    Consumer->>Download: Provide label and optional href
    Download->>Download: Apply link and small defaults
    Download->>Button: Pass icon, label, href, and props
    alt href is present
        Download->>Button: Enable new tab and disable prefetch
        Button->>Browser: Open the download target in a new tab
    else href is absent
        Button->>Consumer: Use the supplied interaction handler
    end
```

## Download Modes

### URL-Based Downloads

When `href` is supplied, the component behaves as a link through the shared `Button`. It explicitly requests a new tab and disables prefetching. This keeps the current page available while the browser handles the target resource.

This mode is appropriate when the download URL is already known by the host surface, such as a generated report or a document endpoint.

### Programmatic Downloads

When `href` is omitted, Ui Download Button does not initiate a request by itself. A consumer can provide an interaction handler through the inherited button props and perform the download in application code. The source documentation specifically describes passing `loading` while that host-owned fetch is running.

A programmatic flow therefore has this ownership boundary:

```mermaid
flowchart TD
    Start["User activates button"] --> Handler["Host interaction handler"]
    Handler --> Fetch["Host fetches or prepares file"]
    Fetch --> Success["Host completes download"]
    Fetch --> Failure["Host reports failure"]
    Handler --> Loading["Host passes loading state"]
    Loading --> Handler
```

The module supplies the consistent control; it does not prescribe the transport, response parsing, retry strategy, or notification mechanism.

## Component Relationships

The module has two direct implementation dependencies:

| Dependency | Role |
| --- | --- |
| `Button` | Supplies the base control, inherited prop contract, visual variants, sizing, navigation, and interaction behavior. |
| `Download01Icon` | Supplies the visual download glyph rendered in the leading icon slot. |

The library's `Button` receives `leftIcon` and the label as its children. When `href` is present it also receives the navigation-specific options inserted by `DownloadButton`.

```mermaid
classDiagram
    class DownloadButtonProps {
        +string label
        +ButtonProps inheritedProps
    }
    class DownloadButton {
        +render(props: DownloadButtonProps)
    }
    class Button {
        +render(buttonProps)
    }
    class Download01Icon {
        +aria-hidden true
    }
    DownloadButton --> DownloadButtonProps
    DownloadButton --> Button
    DownloadButton --> Download01Icon
```

## Usage Contract

A consumer should provide a concise action label that describes the file or format being downloaded, for example `Download PDF`. The label is both the visible button text and the accessible name supplied through the underlying button content.

A URL-based usage shape is:

```tsx
<DownloadButton label="Download PDF" href={pdfUrl} />
```

A host-managed usage shape is:

```tsx
<DownloadButton
  label="Download PDF"
  loading={isDownloading}
  onClick={handleDownload}
/>
```

The examples show the component contract without asserting a specific page route or download endpoint. The endpoint and request lifecycle belong to the consuming feature.

## Accessibility And UX

The component establishes several consistent user-interface behaviors:

- The download glyph is decorative because it is rendered with `aria-hidden="true"`.
- The text label remains the primary action name and should be meaningful without relying on the icon.
- The default `link` variant keeps the control visually quiet beside the content it represents.
- The default `small` size provides one consistent download treatment across surfaces.
- URL downloads open in a new tab, avoiding an implicit navigation away from the current page.

Consumers remain responsible for making dynamically fetched downloads understandable while they are loading or when they fail. They should use the inherited button state and event props rather than changing the standardized icon or label structure.

## Data And State Flow

Ui Download Button has no internal data store and no module-owned asynchronous state. Its inputs and outputs can be summarized as follows:

| Stage | Owner | Data or behavior |
| --- | --- | --- |
| Action label | Consumer | Passed as `label` |
| Download target | Consumer | Passed as `href`, when known |
| Visual defaults | Ui Download Button | `link`, `small`, and the download glyph |
| File request | Browser or consumer | Browser for `href`; consumer for an event-driven flow |
| Loading and failure state | Consumer | Passed through inherited button props |

This separation allows the same control to represent both a direct resource link and a host-managed export without embedding feature-specific networking logic in the shared UI module.

## Integration In The Frontend

The OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` at the pinned package preview version recorded for the repository. Ui Download Button therefore executes as library code assembled into the frontend application rather than as a local implementation in this repository.

The code graph identifies `TrustCenterPage` in the OpenFrame OSS Library as a caller and also records additional hidden callers. Because graph coverage is partial, the visible caller list is not exhaustive. The source documentation describes the component as suitable for surfaces such as Trust Center PDFs and margin reports.

## Testing And Maintenance

The library contains a dedicated test file at `openframe-frontend-core/src/components/ui/__tests__/download-button.test.tsx`, according to the code graph. Maintenance changes should preserve the following invariants:

- `label` remains the sole visible content input.
- The component continues to reserve the leading icon slot for `Download01Icon`.
- The default variant remains `link`.
- The default size remains `small`.
- URL-based usage continues to set new-tab behavior and disable prefetching.
- Non-URL usage continues to leave download execution and loading state to the host.

When changing inherited button behavior, verify both modes independently: a supplied `href` should retain its link semantics, while an event-driven consumer should retain control over the request lifecycle.

## Summary

Ui Download Button is the canonical small download control for OpenFrame surfaces. It standardizes presentation and URL navigation while intentionally leaving file retrieval, asynchronous state, and failure handling to the consuming feature. Its narrow composition over `Button` and `Download01Icon` makes it reusable without coupling shared UI code to a particular download service or page.