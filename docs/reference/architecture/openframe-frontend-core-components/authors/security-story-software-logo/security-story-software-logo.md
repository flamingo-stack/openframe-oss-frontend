# Security Story Software Logo

The Security Story Software Logo module provides the visual identity for software named by a security story or OpenSec experience. It selects between a vendor logo and a security-story-kind icon while preserving a consistent avatar size and loading state.

The module is implemented by `SecurityStorySoftwareLogo` in the OpenFrame Frontend Core library and is consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

**Source:** [Security Story Software Logo implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-software-logo.tsx)

## Purpose and Scope

`SecurityStorySoftwareLogo` is a small presentation component with one responsibility: choose the most informative available visual for a software reference.

- When a software logo URL is available, it renders the shared `VendorIcon` component.
- When the component is loading, it also renders `VendorIcon`, even if no URL is available, so the vendor avatar can represent the loading state.
- When neither a logo URL nor loading state is present, it renders `SecurityStoryIcon` using the story kind as the fallback.
- It passes the requested avatar size to either visual path.

The component does not fetch software metadata, normalize URLs, resolve story data, or perform navigation. Those concerns belong to the caller and to the shared components it delegates to.

## Module Context

The module sits in the shared security-story component family of the OpenFrame Frontend Core library. It bridges two visual systems:

1. Vendor-branded imagery, represented by `VendorIcon`.
2. Semantic story-kind imagery, represented by `SecurityStoryIcon`.

The fallback is intentionally based on `kind`, not on the software name. This means a story remains visually identifiable when a directory logo is missing.

```mermaid
flowchart LR
    StoryView["Security Story View"] --> SoftwareLogo["Security Story Software Logo"]
    SoftwareLogo -->|"URL or loading state"| VendorIcon["Vendor Icon"]
    SoftwareLogo -->|"No URL and not loading"| StoryIcon["Security Story Icon"]
    VendorIcon --> VendorImage["Vendor Logo or Initials"]
    StoryIcon --> KindGlyph["Story Kind Icon"]
```

## Public API

`SecurityStorySoftwareLogo` accepts the following properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | Required | Software or vendor name. It is passed to `VendorIcon` as the vendor title and is used by that component for logo alternative text and fallback initials. |
| `url` | `string \| null` | Not set | Optional software or vendor logo URL. A truthy value selects the vendor-logo path. |
| `kind` | `SecurityStoryKind` | Required | Security story kind used by `SecurityStoryIcon` when a logo is unavailable. |
| `size` | `AvatarSize` | `'sm'` | Shared avatar size passed to the selected visual component. |
| `loading` | `boolean` | Not set | Indicates that the logo presentation is loading. Its presence selects `VendorIcon`, including when `url` is absent. |

The component returns the selected visual component and does not expose additional state or callbacks.

## Selection Logic

The selection rule is deliberately short and ordered:

1. Evaluate `url || loading`.
2. If the expression is truthy, render `VendorIcon` with `{ title: name, logo: url ?? null }`.
3. Otherwise, render `SecurityStoryIcon` with the supplied `kind`.

```mermaid
flowchart TD
    Start["Receive name, url, kind, size, and loading"] --> HasLogoOrLoading{{"URL or loading is present?"}}
    HasLogoOrLoading -->|"Yes"| BuildVendor["Build vendor data from name and URL"]
    BuildVendor --> RenderVendor["Render Vendor Icon"]
    HasLogoOrLoading -->|"No"| RenderKind["Render Security Story Icon for kind"]
    RenderVendor --> Complete["Return selected visual"]
    RenderKind --> Complete
```

The distinction between a missing URL and a loading state is important. A loading value does not cause a direct icon to be shown; it keeps rendering within the `VendorIcon` path so that the shared avatar loading treatment is used.

## Rendering Details

### Vendor Logo Path

The vendor path receives a vendor object with two fields:

```tsx
<VendorIcon
  vendor={{ title: name, logo: url ?? null }}
  size={size}
  loading={loading}
/>
```

`VendorIcon` is responsible for the vendor-specific avatar behavior, including resolving the logo source, applying the shared avatar presentation, displaying the vendor name as alternative text, and falling back to the vendor title when an image is unavailable. `SecurityStorySoftwareLogo` does not duplicate those behaviors.

A non-null URL is passed through as `logo`. When the component is loading without a URL, `url ?? null` produces a null logo while the loading flag remains available to `VendorIcon`.

### Security Story Kind Path

When no URL exists and the component is not loading, the module renders:

```tsx
<SecurityStoryIcon kind={kind} size={size} />
```

`SecurityStoryIcon` maps the supplied `SecurityStoryKind` to the corresponding story-kind glyph and presents it in a bordered, rounded avatar surface. It also supplies an accessible image role and kind-specific label. The software name is not used in this fallback path because the kind is the available semantic identity.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as "Story Consumer"
    participant Logo as "Security Story Software Logo"
    participant Vendor as "Vendor Icon"
    participant Kind as "Security Story Icon"

    Parent->>Logo: "Pass software identity and story kind"
    alt "URL exists or loading is true"
        Logo->>Vendor: "Pass title, logo, size, and loading"
        Vendor-->>Parent: "Render vendor avatar"
    else "No URL and not loading"
        Logo->>Kind: "Pass kind and size"
        Kind-->>Parent: "Render semantic kind icon"
    end
```

## Data Flow

The component transforms its input only at the vendor boundary. The software name becomes `vendor.title`, and the optional URL becomes `vendor.logo`. The story kind is passed unchanged to the fallback component.

```mermaid
flowchart TD
    Inputs["Component Props"] --> Name["name"]
    Inputs --> Url["url"]
    Inputs --> Kind["kind"]
    Inputs --> Size["size"]
    Inputs --> Loading["loading"]
    Name --> VendorData["vendor.title"]
    Url --> VendorLogo["vendor.logo"]
    Size --> VendorPath["Vendor Icon size"]
    Loading --> VendorPath
    Kind --> KindPath["Security Story Icon kind"]
    Size --> KindPath
    VendorData --> Decision["Selection rule"]
    VendorLogo --> Decision
    Loading --> Decision
    Decision --> VendorPath
    Decision --> KindPath
```

## Usage Pattern

A caller supplies the software display name and story kind, and optionally supplies a directory logo URL.

```tsx
<SecurityStorySoftwareLogo
  name={software.name}
  url={software.logoUrl}
  kind={story.kind}
  size="sm"
/>
```

For an explicitly loading presentation, the caller can set `loading` while the logo URL is unavailable or still being prepared.

```tsx
<SecurityStorySoftwareLogo
  name={software.name}
  kind={story.kind}
  loading
/>
```

The examples show the component contract without implying where `software`, `story`, or their fields originate. Data acquisition remains outside this module.

## State and Behavior Matrix

| `url` | `loading` | Selected renderer | Visual intent |
| --- | --- | --- | --- |
| Truthy | False or true | `VendorIcon` | Show or load the vendor-branded avatar. |
| Null or absent | True | `VendorIcon` | Use the vendor avatar's loading treatment without a logo URL. |
| Null or absent | False or absent | `SecurityStoryIcon` | Show the story-kind fallback icon. |
| Empty string | False or absent | `SecurityStoryIcon` | Treat the empty URL as unavailable. |

Because the implementation uses JavaScript truthiness for the selection test, an empty string behaves as an unavailable URL. A non-empty string selects the vendor path.

## Accessibility and Presentation Responsibilities

The module preserves the accessibility behavior of its delegates rather than creating a second set of labels.

- The vendor path gives `VendorIcon` the software name, allowing the shared avatar to derive vendor-logo alternative text and a name-based fallback.
- The fallback path delegates to `SecurityStoryIcon`, which exposes the story-kind glyph with an image role and kind-specific accessible label.
- `size` is forwarded consistently, preventing the wrapper from changing the visual scale between the two paths.
- Loading behavior is forwarded to `VendorIcon`; callers should use the loading prop when the vendor presentation is not ready.

The component itself does not add interactive behavior, focus management, click handling, or links. It should therefore be placed inside an appropriately labeled interactive or navigational control when the surrounding experience requires one.

## Dependencies

The implementation has four direct dependencies:

| Dependency | Role |
| --- | --- |
| `AvatarSize` | Restricts the accepted avatar-size values and is shared with the delegated renderers. |
| `SecurityStoryKind` | Defines the semantic story kind used by the fallback icon. |
| `VendorIcon` | Renders vendor imagery, loading state, and vendor-name fallback behavior. |
| `SecurityStoryIcon` | Renders the story-kind icon when no software logo is available. |

The component is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. Runtime transport, NATS behavior, API access, and security-story data retrieval are outside the module boundary.

## Failure and Fallback Behavior

The module is designed to degrade from branded imagery to semantic identification:

1. A valid, truthy URL enables the vendor presentation.
2. If the vendor presentation is loading, the loading state remains owned by `VendorIcon`.
3. If no usable URL is available after loading is not active, the story kind supplies a stable fallback.

The component does not validate that a URL is reachable and does not catch image-loading errors itself. Any image error handling or fallback from a failed remote image is delegated to `VendorIcon` and its underlying avatar implementation.

## Maintenance Guidance

When changing this module:

- Preserve the URL-or-loading selection rule unless the product explicitly changes the loading contract.
- Keep vendor object construction aligned with `VendorIcon`'s expected `title` and `logo` fields.
- Forward new shared avatar properties consistently to both visual paths when equivalent behavior is required.
- Avoid duplicating vendor-image, initials, or accessibility logic that belongs to `VendorIcon`.
- Update the `SecurityStoryKind` mapping and `SecurityStoryIcon` implementation when adding a new fallback kind; this wrapper only forwards the kind.
- Keep the default size aligned with the surrounding security-story visual language unless all consumers are reviewed.

## Summary

`SecurityStorySoftwareLogo` is the visual decision point for software identity in security-story interfaces. It prefers a vendor logo when available, retains the vendor renderer during loading, and otherwise supplies a semantic story-kind icon. By delegating image, loading, sizing, and accessibility details to shared components, it keeps the security-story presentation consistent without owning data retrieval or interaction behavior.
