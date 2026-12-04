# Platform Software Source Badge

The Platform Software Source Badge module provides a compact, consistent visual label for software inventory sources reported by Fleet MDM. It maps each supported source identifier to a human-readable label and a platform or package icon, then renders the result as an inline badge.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by the OpenFrame OSS Frontend web application. The current dependency is pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Purpose And Scope

The Platform Software Source Badge module solves three presentation problems:

- Converts Fleet MDM source identifiers such as `python_packages` and `chrome_extensions` into concise labels such as `Python` and `Chrome`.
- Associates each source with a recognizable operating-system or package icon.
- Provides a small, composable React component that can be placed in software tables, detail panels, cards, and other inventory views.

The module is presentational. It does not fetch software data, validate Fleet MDM responses, perform filtering, or persist state. The caller supplies the source identifier and may optionally supply additional CSS classes.

## Architecture Overview

The implementation is a single React component backed by a typed source union and a local configuration map. Shared class-name composition comes from the library utility `cn`, while icon components come from the library's generated brand-logo and coding-icon collections.

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Badge["SoftwareSourceBadge"]
    Badge --> Config["Source Configuration Map"]
    Config --> Label["Human-Readable Label"]
    Config --> Icon["Platform Or Package Icon"]
    Badge --> Classes["cn Class Composition"]
    Classes --> Output["Inline Badge Markup"]
    Label --> Output
    Icon --> Output
```

## Component Relationships

The module has three public TypeScript symbols and several internal implementation dependencies.

| Symbol | Role |
| --- | --- |
| `SoftwareSource` | String-literal union describing the supported Fleet MDM source identifiers. |
| `SoftwareSourceBadgeProps` | Props contract containing the required `source` and optional `className`. |
| `SoftwareSourceBadge` | React function component that resolves configuration and renders the inline badge. |
| `sourceConfig` | Internal record mapping every supported source to a label and icon. |
| `cn` | Imported utility used to combine the component's default classes with caller-supplied classes. |
| Icon components | Imported React nodes used for macOS, Linux, Windows, or generic package presentation. |

The implementation source is maintained in the OpenFrame OSS Library at [SoftwareSourceBadge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/SoftwareSourceBadge.tsx).

## Supported Source Types

The `SoftwareSource` union supports 18 Fleet MDM source identifiers.

| Source identifier | Display label | Icon family | Meaning |
| --- | --- | --- | --- |
| `apps` | App | macOS | macOS applications. |
| `chrome_extensions` | Chrome | Package | Chrome browser extensions. |
| `firefox_addons` | Firefox | Package | Firefox browser add-ons. |
| `safari_extensions` | Safari | Package | Safari browser extensions. |
| `ie_extensions` | IE | Package | Internet Explorer extensions. |
| `vscode_extensions` | VS Code | Package | Visual Studio Code extensions. |
| `atom_packages` | Atom | Package | Atom packages. |
| `homebrew_packages` | Homebrew | macOS | Homebrew packages on macOS. |
| `npm_packages` | NPM | Package | NPM packages. |
| `python_packages` | Python | Package | Python packages. |
| `apt_sources` | APT | Linux | APT packages or sources on Debian and Ubuntu systems. |
| `deb_packages` | DEB | Linux | DEB packages. |
| `rpm_packages` | RPM | Linux | RPM packages. |
| `yum_sources` | YUM | Linux | YUM packages or sources. |
| `portage_packages` | Portage | Linux | Portage packages on Gentoo systems. |
| `chocolatey_packages` | Chocolatey | Windows | Chocolatey packages on Windows. |
| `programs` | Windows | Windows | Installed Windows programs. |
| `pkg_packages` | PKG | Package | PKG packages. |

The label is intentionally concise because the badge is designed for dense inventory interfaces. The source identifier remains the canonical machine-readable value; the displayed label is a user-facing summary.

## Rendering Flow

The component resolves the source in the configuration record, composes the base and custom classes, and returns an inline element containing the selected icon and label.

```mermaid
flowchart TD
    Start["Caller Provides Source"] --> Resolve["Resolve Source Configuration"]
    Resolve --> Known{{"Known Source?"}}
    Known -->|"Yes"| Select["Use Configured Label And Icon"]
    Known -->|"No"| Fallback["Use Source As Label And Package Icon"]
    Select --> Compose["Compose Default And Custom Classes"]
    Fallback --> Compose
    Compose --> Render["Render Icon And Label"]
```

### Known Source Resolution

For values represented by the `SoftwareSource` type, `sourceConfig[source]` normally returns a configured entry. The configured entry contains:

- A short `label` string.
- An icon React node sized with `h-4 w-4`.

The component also includes a defensive fallback. If a runtime value is not found in the record, it displays the raw value as the label and uses `PackageClassicIcon`. This protects the UI from an unrecognized value that may arrive despite compile-time typing or from data crossing a JavaScript boundary.

### Output Structure

The returned structure is an inline-flex `span` with these default classes:

- `inline-flex` keeps the badge aligned with surrounding inline content.
- `items-center` vertically aligns the icon and label.
- `gap-2` separates the icon from the label.
- `text-ods-text-primary` applies the design-system primary text color.

The optional `className` is passed through `cn` with the defaults, allowing callers to extend or override styling according to the host layout.

## Icon Selection Strategy

The module uses four icon choices rather than one unique icon for every source:

```mermaid
flowchart TD
    Source["Software Source"] --> Mac["macOS Source"]
    Source --> Linux["Linux Source"]
    Source --> Win["Windows Source"]
    Source --> Generic["Package-Or Extension Source"]
    Mac --> MacIcon["MacosIcon"]
    Linux --> LinuxIcon["LinuxIcon"]
    Win --> WinIcon["WindowsClassicIcon"]
    Generic --> PackageIcon["PackageClassicIcon"]
```

- `MacosIcon` is used for macOS applications and Homebrew packages.
- `LinuxIcon` is used for APT, DEB, RPM, YUM, and Portage sources.
- `WindowsClassicIcon` is used for Chocolatey packages and Windows programs.
- `PackageClassicIcon` is used for browser extensions, editor packages, language packages, and PKG packages, as well as the fallback path.

This grouping communicates the broad source family without making the component dependent on a large collection of source-specific artwork.

## Public API

### `SoftwareSource`

`SoftwareSource` is a TypeScript string-literal union. It limits callers to the 18 source identifiers listed in [Supported Source Types](#supported-source-types). The union provides editor completion and compile-time protection against misspelled source names.

### `SoftwareSourceBadgeProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `source` | `SoftwareSource` | Yes | Fleet MDM software source identifier. |
| `className` | `string` | No | Additional CSS classes passed to the outer inline element. |

### `SoftwareSourceBadge`

`SoftwareSourceBadge` is a React function component with the following usage shape:

```tsx
import { SoftwareSourceBadge } from '@flamingo-stack/openframe-frontend-core';

export function SoftwareRow() {
  return <SoftwareSourceBadge source="python_packages" />;
}
```

A caller can add layout-specific classes without reimplementing the source mapping:

```tsx
<SoftwareSourceBadge
  source="chrome_extensions"
  className="text-sm font-medium"
/>
```

## Integration Boundaries

The component sits at the boundary between software inventory data and UI presentation.

```mermaid
sequenceDiagram
    participant View as Software View
    participant Badge as SoftwareSourceBadge
    participant Map as Source Configuration
    participant Icons as Icon Components
    View->>Badge: Pass source and optional className
    Badge->>Map: Look up source
    Map-->>Badge: Return label and icon
    Badge->>Icons: Render selected icon node
    Icons-->>Badge: Provide icon markup
    Badge-->>View: Return inline source badge
```

The component expects its caller to handle:

- Loading and error states for software inventory data.
- Selection of the correct source field from an API or Fleet MDM response.
- Table or card placement and responsive layout.
- Any tooltip, accessible context, or expanded source description required by the surrounding view.

The component itself handles source-to-label and source-to-icon presentation consistently across those host surfaces.

## Data And State Behavior

The Platform Software Source Badge module is stateless:

- It does not use React state or effects.
- It does not make network requests.
- It does not subscribe to Fleet MDM updates.
- It does not transform software records beyond resolving the source display configuration.
- It does not mutate the supplied props or shared configuration.

Rendering is deterministic for a given `source` and `className`. The only runtime branch is whether the source key resolves to a configured entry or uses the defensive fallback.

## Accessibility And Visual Behavior

The implementation renders visible text in addition to the icon, so the badge does not rely on icon recognition alone. The concise label communicates the source category to users and remains available to assistive technology as ordinary text content.

The icon is decorative in the component's visual model because the text label carries the semantic source name. If a host view needs an explicit accessible name, it should provide that context at the surrounding control or row level rather than treating the badge as an interactive control.

The component does not add interactive behavior, focus handling, keyboard handlers, or hover-only semantics. It should therefore be embedded inside an accessible parent when it appears in a clickable software row.

## Extension And Maintenance Guidance

When Fleet MDM introduces a new source type, update the following parts together in the library source:

1. Add the identifier to `SoftwareSource`.
2. Add a corresponding entry to `sourceConfig`.
3. Select the icon family that best communicates the source platform or package category.
4. Add the source to the supported-source documentation and tests.
5. Verify the result in every host surface that displays software inventory.

The defensive fallback should remain in place even when the union is expanded. It protects production rendering when a server adds a value before all clients have been updated or when untyped external data bypasses TypeScript checks.

## Operational Considerations

Because this is a library-provided presentational component, operational changes are delivered through the OpenFrame OSS Library artifact consumed by the frontend. The frontend currently consumes `@flamingo-stack/openframe-frontend-core` version `0.0.977` from the configured package preview URL.

Changes to labels, icons, supported values, or default classes should be treated as shared UI changes. They can affect all frontend surfaces that import the component, including software inventory tables and detail views.

## Summary

The Platform Software Source Badge module provides a typed and centralized rendering policy for Fleet MDM software sources. Its small API accepts a source identifier and optional classes, while its configuration map supplies stable labels and platform-aware icons. The result is a consistent, stateless inline badge that can be reused wherever software source metadata appears.
