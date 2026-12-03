# Ui Organization Card

The Ui Organization Card module provides a reusable React presentation component for displaying an organization in a compact card surface. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application through the shared frontend library.

The module is intentionally presentation-focused. It accepts an organization record and optional display and interaction configuration, then renders an organization identity, a short descriptor, an optional description, footer statistics, and an optional navigation or action affordance. It does not fetch organization data, mutate organization state, or define an application route.

## Module Scope

The module contains one source file and three exported core components:

| Component | Responsibility |
| --- | --- |
| `Organization` | Describes the organization data read by the card. |
| `OrganizationCardProps` | Describes rendering, navigation, action, footer, and marker inputs. |
| `OrganizationCard` | Renders either the loading representation or the populated card. |

The implementation also contains a private `OrganizationCardSkeleton`, which mirrors the populated card's layout while organization data is being read.

Source: [`organization-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/organization-card.tsx)

## Architectural Role

Ui Organization Card sits at the UI component layer of OpenFrame OSS Frontend. Application features provide organization data and decide whether the card links to another surface, exposes an action, or supplies custom footer content. The shared frontend library owns layout, loading behavior, visual states, and event isolation.

```mermaid
flowchart TD
    Feature["Application Feature"] -->|"organization and display props"| Card["OrganizationCard"]
    Card -->|"loading scope active"| Skeleton["OrganizationCardSkeleton"]
    Card -->|"loaded state"| Identity["Organization Identity"]
    Card --> Description["Description Area"]
    Card --> Footer["Footer Content"]
    Card --> Navigation["Optional Link"]
    Card --> Action["Optional Action Button"]
    Skeleton --> SharedLoading["Shared Loading Components"]
    Identity --> EntityImage["EntityImage"]
```

## Data Model

### Organization

`Organization` is a deliberately permissive view model. The card reads the following fields:

| Field | Type | Use |
| --- | --- | --- |
| `id` | `string` | Required organization identity supplied by the caller. |
| `organizationId` | `string` or omitted | Optional alternate organization identifier. It is retained for callers but is not rendered directly. |
| `name` | `string` | Primary card heading and image alternative text. |
| `imageUrl` | `string`, `null`, or omitted | Default organization image source. |
| `industry` | `string` or omitted | Preferred secondary line. |
| `tier` | `string` or omitted | Secondary-line fallback when industry is unavailable. |
| `websiteUrl` | `string` or omitted | Secondary-line fallback when industry and tier are unavailable. |
| `description` | `string` or omitted | Two-line description area. |
| `totalDevices` | `number` or omitted | Available to callers but not read directly by the card. |
| `activeDevices` | `number` or omitted | Available to callers but not read directly by the card. |
| `mrrUsd` | `number` or omitted | Available to callers but not read directly by the card. |

The index signature permits additional host fields to travel with the record without requiring the card to know about them. This supports records assembled by broader organization, tenant, or customer features while keeping this component's rendering contract small.

### Organization Card Properties

`OrganizationCardProps` has four groups of inputs:

1. **Organization and image**: `organization` is required; `fetchedImageUrl` can override the image URL present on the organization record.
2. **Surface and navigation**: `className` adds styling, and `href` wraps the card in the shared link adapter.
3. **Actions and footer**: `showActionButton`, `actionButton`, `footerStats`, `customFooter`, and `deviceCount` configure optional controls and summary content.
4. **Loading markers**: arbitrary `data-*` properties are forwarded through the loading-marker helper so card grids can identify loading items consistently.

The action button accepts an icon, accessible label, click callback, optional `ghost` or `primary` variant, and disabled state. The callback receives both the organization and the originating mouse event.

## Rendered Structure

In the populated state, the card is composed of a header, a fixed-height description area, and an optional footer. A device count or action button occupies the top-right overlay position.

```mermaid
flowchart TD
    Root["Card Surface"] --> Header["Header"]
    Root --> Description["Description Box"]
    Root --> FooterChoice{"Custom Footer?"}
    FooterChoice -->|"yes"| Custom["Custom Footer"]
    FooterChoice -->|"no"| StatsChoice{"Footer Stats Present?"}
    StatsChoice -->|"yes"| Stats["Footer Statistics"]
    StatsChoice -->|"no"| NoFooter["No Footer"]
    Header --> Image["Entity Image"]
    Header --> Name["Organization Name"]
    Header --> Descriptor["Industry, Tier, or Website"]
    Root --> TopRight["Device Count or Action"]
```

### Header

The header uses `EntityImage` with `fetchedImageUrl` taking precedence over `organization.imageUrl`. The organization name is truncated visually and exposed as a title for the full value. The secondary line selects the first available value in this order:

1. `industry`
2. `tier`
3. `websiteUrl`
4. `Organization`

This fallback guarantees that the card retains a meaningful descriptor even when organization metadata is incomplete.

### Description

The description area is always allocated in the populated card. A non-empty description is rendered as a two-line-clamped paragraph with the full value available as a title. When no description is present, the card renders an em dash instead of collapsing the layout.

### Footer

Footer precedence is explicit:

1. `customFooter` is rendered as supplied.
2. Otherwise, non-empty `footerStats` are rendered in the standard statistics layout.
3. Otherwise, no footer is rendered.

Numeric statistic values are localized with `toLocaleString()`. String values are displayed unchanged. Each statistic may include an icon and an optional label.

### Top-Right Content

When `deviceCount` is defined, the card displays a monitor icon and a localized device count. The action button is intentionally suppressed whenever a device count is present. If there is no device count, `showActionButton` and `actionButton` together enable the top-right action control.

## Loading Behavior

`OrganizationCard` reads the loading scope before rendering its normal surface. When the scope is active, it returns `OrganizationCardSkeleton` instead of attempting to render organization content.

The skeleton preserves the card's principal dimensions by reusing the same layout, radius, surface, header, description, footer, and statistic structure. It includes:

- An `EntityImage` loading form with no image source.
- A name bar and secondary-line bar.
- Two description bars when description loading is enabled.
- Two statistic placeholders when the skeleton footer is enabled.
- Loading-item markers applied to the skeleton root.

The public component enables the skeleton footer when either `customFooter` or `footerStats` is supplied. This allows a card grid to avoid reserving a footer that the loaded card will not use.

```mermaid
stateDiagram-v2
    [*] --> LoadingScopeCheck
    LoadingScopeCheck --> LoadingCard: loading scope active
    LoadingScopeCheck --> PopulatedCard: loading scope inactive
    LoadingCard --> SkeletonSurface
    SkeletonSurface --> [*]
    PopulatedCard --> HeaderAndBody
    HeaderAndBody --> OptionalFooter
    OptionalFooter --> [*]
```

## Interaction And Navigation

### Linked Cards

When `href` is provided, the component creates a block-level shared `Link` wrapper and places the card inside it. The card receives hover surface styles and a pointer cursor. Loading markers are attached to the outer link so the marker remains available on the element that represents the navigable card.

The component does not construct or validate the destination. The parent feature is responsible for providing the correct href for its route or runtime navigation model.

### Action Button

The action callback is protected from card navigation by calling `preventDefault()` and `stopPropagation()`. This allows an action such as remove, select, or manage to be placed inside a linked card without also activating the card destination.

The `primary` action variant maps to the shared accent button style. Other variants map to the bare button style and receive a danger tone marker, reflecting the implementation's intended secondary removal behavior. The supplied `label` becomes the button's accessible name, and the `disabled` flag is passed through unchanged.

```mermaid
sequenceDiagram
    participant User
    participant Action as OrganizationCard Action
    participant Handler as Action Handler
    participant Parent as Parent Feature
    User->>Action: Click action button
    Action->>Action: Prevent default and stop propagation
    Action->>Handler: Invoke with organization and event
    Handler->>Parent: Perform feature-specific operation
```

## Styling And Layout Contract

The implementation centralizes the card's geometry and surface classes so the populated and loading forms remain aligned. The relevant layout characteristics are:

- A relative, full-width vertical flex layout.
- A fixed internal padding and consistent gaps.
- A bordered card surface with the shared card background tokens.
- A six-pixel corner radius.
- A clipped overflow boundary.
- Responsive spacing for footer statistics at the content breakpoint.
- Hover border and background changes when the card is navigable.

Callers can add classes with `className`, but the component owns the minimum geometry needed for the skeleton to match the loaded card. There is no separate container-class prop on the public `OrganizationCardProps`; container styling is internal to the implementation.

## Dependency Relationships

The module assembles shared primitives from the frontend core artifact rather than implementing those concerns locally.

```mermaid
flowchart LR
    Card["OrganizationCard"] --> Link["Shared Link Adapter"]
    Card --> ClassNames["Class Name Utility"]
    Card --> LoadingScope["Loading Scope"]
    Card --> Button["Button"]
    Card --> EntityImage["EntityImage"]
    LoadingScope --> Skeletons["Media and Text Skeletons"]
    Card --> Monitor["Monitor Icon"]
```

| Dependency | Role in this module |
| --- | --- |
| Shared link adapter | Provides the link wrapper when `href` is supplied. |
| Class-name utility | Combines fixed card classes with caller classes and conditional hover styles. |
| Loading scope | Selects the skeleton representation while data is loading and applies loading markers. |
| `EntityImage` | Displays organization imagery and its loading form. |
| `Button` | Renders the optional top-right action. |
| Unified skeleton components | Render image, text, and statistic placeholders. |
| Lucide `Monitor` icon | Identifies the device count overlay. |

All of these dependencies are imported by the verified source file linked above. The module has no direct API, GraphQL, NATS, storage, or routing dependency.

## Data And Event Flow

The card is a one-way rendering boundary. Organization data and display decisions enter through props; rendered content and user events leave through the caller's supplied callback or navigation destination.

```mermaid
flowchart TD
    Input["Organization Record and Card Props"] --> Scope["Read Loading Scope"]
    Scope -->|"loading"| Placeholder["Render Skeleton"]
    Scope -->|"ready"| ResolveImage["Resolve Fetched Image or Organization Image"]
    ResolveImage --> RenderHeader["Render Header"]
    Input --> ResolveDescriptor["Resolve Industry, Tier, Website, or Default"]
    ResolveDescriptor --> RenderHeader
    Input --> RenderDescription["Render Description or Em Dash"]
    Input --> ResolveFooter["Choose Custom Footer or Footer Stats"]
    ResolveFooter --> RenderFooter["Render Footer"]
    Input --> ResolveAction["Choose Device Count or Action Button"]
    ResolveAction --> RenderTopRight["Render Top-Right Content"]
    RenderHeader --> Surface["Card Surface"]
    RenderDescription --> Surface
    RenderFooter --> Surface
    RenderTopRight --> Surface
    Surface -->|"href supplied"| Destination["Parent-Provided Destination"]
    Surface -->|"action clicked"| Callback["Parent-Provided Callback"]
```

## Usage Guidance

Use Ui Organization Card when a feature needs a consistent organization summary surface and already owns the organization data. Prefer the standard footer for simple metrics and `customFooter` when the feature needs a richer, feature-specific presentation.

Recommended caller responsibilities are:

- Supply a stable `organization.id` and human-readable `organization.name`.
- Resolve authenticated or transformed image URLs before passing `fetchedImageUrl` when required by the host application.
- Pass an explicit `href` only when the entire card should be navigable.
- Use an accessible, action-oriented `actionButton.label`.
- Avoid supplying both a device count and an action when both affordances are required, because the device count takes precedence in the top-right slot.
- Keep footer statistics concise so the card remains usable at narrow widths.
- Preserve `data-*` markers when rendering cards in loading-aware grids.

## Limitations And Edge Cases

- `organizationId`, `totalDevices`, `activeDevices`, and `mrrUsd` are part of the data contract but are not automatically displayed.
- An empty string for `deviceCount` is not possible under the numeric type, but a numeric value of `0` does not show the action button because the implementation checks the truthiness of `deviceCount` for action visibility. A caller that needs an action on a zero-device organization should account for this behavior.
- The description box remains present even when its content is empty, preserving consistent card height.
- The component does not sanitize, fetch, or otherwise transform URLs; those concerns belong to the host application and shared image or navigation infrastructure.
- The card does not manage asynchronous state. Loading is provided externally through the shared loading scope.

## Maintenance Notes

When changing this module, keep the populated and skeleton structures synchronized. Any change to card geometry, header spacing, description height, or footer arrangement should be reflected in both forms so loading grids do not shift when data arrives. Preserve action event isolation for cards that are also links, and maintain the public data contract unless all consuming features are updated together.
