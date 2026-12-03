# Vendor Display Button

The Vendor Display Button is a reusable client-side control from the OpenFrame frontend core library. It presents a vendor as a chip with a logo, a logo fallback, and a title. Depending on its inputs, activating the control either opens the vendor on the OpenMSP platform in a new tab or reports the vendor slug to the embedding feature.

The implementation is provided by [`VendorDisplayButton`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/vendor-display-button.tsx) in the `@flamingo-stack/openframe-frontend-core` library consumed by the web application.

## Purpose and Scope

Vendor Display Button centralizes the presentation and activation behavior for vendor references. It is responsible for:

- Rendering a vendor title in a chip-style button.
- Selecting a vendor logo from the supported vendor media shapes.
- Rewriting or proxying logo URLs before they reach the image component.
- Providing an initial-letter fallback when no logo is available.
- Supporting a full display and a compact display variant.
- Navigating to an OpenMSP vendor page when an external base URL is supplied.
- Otherwise notifying the caller with the vendor slug.

It does not fetch vendor data, resolve the vendor base URL, or decide the destination route. Those responsibilities remain with the caller and the runtime configuration.

## Architecture Overview

The module is a presentation boundary between vendor data, shared image processing, shared button styling, and optional cross-application navigation.

```mermaid
flowchart LR
    Caller["Feature or page"] --> Button["VendorDisplayButton"]
    Button --> Vendor["VendorWithMedia"]
    Button --> Logo["getVendorLogo"]
    Logo --> ImageUrl["useProxiedImageUrl"]
    ImageUrl --> Image["Shared Image component"]
    Button --> Surface["Shared chip Button"]
    Button --> Runtime["Chat runtime"]
    Runtime --> Navigation["New-tab navigation"]
    Button --> Callback["onClick callback"]
```

### Runtime Context

`VendorDisplayButton` calls `useChatRuntime` even though the control is not itself a chat surface. The runtime is used as an optional navigation and image-proxy integration point:

- `executeNewTabNavigation` uses the runtime when it is present so external navigation follows the host application's URL and target-platform rules.
- `useProxiedImageUrl` reads image proxy settings from the runtime when available.
- If no runtime is available, navigation falls back to browser `window.open` behavior and image resolution falls back to the original URL when no proxy can be applied.

## Public API

The component accepts the following props:

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `vendor` | `VendorWithMedia` | Yes | Supplies the title, optional slug, and possible logo sources. |
| `onClick` | `(vendorSlug: string) => void` | No | Receives the vendor slug when no `externalUrl` is used. |
| `variant` | `'default' \| 'compact'` | No | Selects the display treatment. Defaults to `default`. |
| `externalUrl` | `string` | No | Caller-resolved OpenMSP base URL. When combined with a slug, it takes precedence over `onClick`. |

The relevant vendor shape is:

| Field | Type | Use |
| --- | --- | --- |
| `title` | `string` | Visible button label and fallback initial. |
| `slug` | `string` | Required for both navigation and callback activation. |
| `logo_url` | `string` | Preferred direct logo URL. |
| `logo` | `string \| null` | Legacy logo URL. |
| `vendor_media` | `VendorMedia[]` | Detailed vendor media collection; the first item with `media_type` equal to `logo` is used as a fallback. |
| `id` | `number` | Available vendor identity metadata; not used by the button itself. |

## Interaction and Precedence

Activation is handled by a single click function shared by both visual variants.

1. If `externalUrl` and `vendor.slug` are both present, the component builds `${externalUrl}/vendor/${vendor.slug}` and opens it in a new tab with `targetPlatform` set to `openmsp`.
2. Otherwise, if `onClick` and `vendor.slug` are present, it calls `onClick(vendor.slug)`.
3. If the slug is absent, neither action is performed.

`externalUrl` therefore takes precedence over `onClick`. The component assumes that `externalUrl` has already been scheme-normalized and points at the intended OpenMSP base URL; it does not validate, encode, or discover that URL.

```mermaid
flowchart TD
    Start["Button activated"] --> HasExternal{"External URL and slug?"}
    HasExternal -->|"Yes"| Open["Open OpenMSP vendor page in a new tab"]
    HasExternal -->|"No"| HasCallback{"Callback and slug?"}
    HasCallback -->|"Yes"| Notify["Call onClick with vendor slug"]
    HasCallback -->|"No"| Noop["Do nothing"]
```

## Logo Resolution

The component resolves the logo once per render:

```text
logo_url → legacy logo → vendor_media item with media_type "logo" → no logo
```

`getVendorLogo` also applies the shared Supabase storage URL fix to direct and legacy logo fields. The resolved value is then passed to `useProxiedImageUrl` with `directHttps: false`. This allows the host runtime's configured image proxy to participate instead of forcing direct HTTPS delivery.

Resolving the logo once is intentional. Both variants and their fallback branches use the same `logoUrl`, preventing multiple reads from producing inconsistent results and avoiding repeated media lookup work.

### Logo States

- **Logo available:** The shared image component renders the resolved, proxied URL with an accessible alternative text value in the form `Vendor title logo`.
- **Logo unavailable:** The component renders the first character of `vendor.title` as a visual fallback.
- **Empty title:** The implementation calls `vendor.title.charAt(0)`, which produces an empty fallback rather than throwing. Callers should still provide a meaningful title for a usable control label.
- **Missing slug:** The visual control still renders, but activation has no effect because neither action can be safely completed.

## Visual Variants

### Default Variant

The default variant is an accent-toned chip intended for the primary vendor presentation. It has these characteristics:

- Uses the shared `Button` with `variant="chip"` and `data-tone="accent"`.
- Constrains itself to the available row width with `max-w-full overflow-hidden`.
- Displays a 20-pixel logo box with a border and card or border background.
- Displays the title using the `text-h4` style.
- Truncates long titles and exposes the full title through the title attribute.
- Uses the first character as a fallback without uppercasing it.

The exported `VENDOR_DISPLAY_BUTTON_FRAME_CLASS` combines the shared chip button class with the layout constraint. The exported `VENDOR_DISPLAY_BUTTON_LOGO_CLASS` defines the reusable 20-pixel logo-box geometry. The current component applies the layout class directly; the exported constants are also useful to adjacent presentation code such as matching skeletons.

### Compact Variant

The compact variant is intended for denser lists or secondary references. It has these characteristics:

- Uses the shared `Button` with `variant="chip"`.
- Displays the same 20-pixel logo footprint without the default variant's accent data attribute.
- Uses a border-colored fallback tile when the logo is absent.
- Displays the title using the `text-h6` style.
- Does not add the default variant's explicit truncation class or title attribute.
- Uppercases the first fallback character.

Both variants remain actual buttons, so callers should not wrap them in another interactive element.

## Data and Rendering Flow

```mermaid
sequenceDiagram
    participant Caller
    participant VendorButton
    participant Media
    participant Proxy
    participant Browser
    Caller->>VendorButton: Provide vendor and optional destination props
    VendorButton->>Media: Resolve logo from vendor fields
    Media-->>VendorButton: Logo URL or null
    VendorButton->>Proxy: Resolve image URL with direct HTTPS disabled
    Proxy-->>VendorButton: Proxied URL or original URL
    VendorButton-->>Caller: Render chip and title
    Caller->>VendorButton: Activate button
    alt external URL and slug are present
        VendorButton->>Browser: Open OpenMSP vendor route in a new tab
    else callback and slug are present
        VendorButton-->>Caller: Call onClick with slug
    else slug or action is missing
        VendorButton-->>Caller: No action
    end
```

## Integration Guidance

### Navigation Integration

Use `externalUrl` when the desired behavior is to open the canonical OpenMSP vendor page. The caller should resolve the platform base URL through the application's platform configuration and pass the resulting absolute URL. Do not pass a path-only value when a new-tab destination is expected.

Use `onClick` when the surrounding feature owns navigation, filtering, modal opening, or another in-application action. The callback receives only the slug, so any additional vendor context should remain available in the caller's state.

### Vendor Data Integration

The component supports both lightweight and detailed vendor payloads. A lightweight payload can provide `title`, `slug`, and `logo_url`; a legacy payload can provide `logo`; and a detailed payload can provide `vendor_media`. The caller should normalize neither shape solely for this control unless the broader feature needs a single data model.

### Image Integration

The component uses the shared image-size token `IMAGE_FIXED_PX.glyph`, which is 20 pixels, for both rendered logo dimensions. Keep the visual container and image dimensions aligned when changing chip height or replacing the shared button variant.

## State and Failure Behavior

| Condition | Rendered result | Activation result |
| --- | --- | --- |
| Valid logo and slug | Logo plus title | Navigates or calls back according to precedence. |
| No logo, valid slug | Initial-letter tile plus title | Navigates or calls back according to precedence. |
| Logo and no slug | Logo plus title | No action. |
| No logo and no slug | Initial-letter tile plus title | No action. |
| `externalUrl` and slug | Either logo state plus title | Opens the constructed OpenMSP vendor URL; `onClick` is ignored. |
| Callback and slug, no external URL | Either logo state plus title | Calls the callback with the slug. |
| No runtime context | Normal rendering | Navigation uses the lower-level browser fallback; image processing uses the original URL if no proxy is available. |

The component does not expose loading, error, disabled, or selected states. If a feature needs those states, it should compose this control with a surrounding loading or interaction pattern rather than infer them from missing media.

## Accessibility and UX Considerations

- The shared `Button` gives the control native button semantics and keyboard activation behavior.
- Logo images include alternative text based on the vendor title.
- The default title includes a title attribute to expose truncated content on pointer hover.
- The fallback initial preserves a recognizable vendor cue when imagery is unavailable.
- A missing slug produces a visually active-looking button with no action. Callers should avoid rendering an actionable-looking control without a slug, or provide a higher-level disabled treatment if that state is possible in their data flow.
- Because external navigation opens a new tab, the surrounding product copy should make that behavior clear where it may surprise users.

## Maintenance Notes

- Keep logo selection in `getVendorLogo` rather than duplicating field precedence inside the button.
- Preserve the single `logoUrl` resolution unless there is a deliberate reason to change render-time consistency.
- Changes to `externalUrl` handling should account for the `openmsp` target-platform argument and the no-runtime browser fallback.
- Changes to chip geometry should update the shared layout and logo constants together.
- Preserve the `vendor.slug` guard before invoking navigation or a callback.
- If URL encoding or validation becomes necessary, add it at the navigation boundary or in the caller's URL resolver rather than silently changing the route format here.

## Source Reference

The implementation and its inline behavior notes are maintained in the OpenFrame frontend core library:

- [`vendor-display-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/vendor-display-button.tsx)
