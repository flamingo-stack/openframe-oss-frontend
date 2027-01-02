# Organization Card Ui

The Organization Card Ui module provides a reusable React card for presenting an organization in OpenFrame interfaces. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the frontend application as a presentational component.

The module combines organization identity, descriptive metadata, optional device counts, configurable footer statistics, loading-state rendering, and optional navigation or action behavior in one consistent card surface.

## Module Location And Ownership

- **Runtime library:** `@flamingo-stack/openframe-frontend-core`
- **Source module:** `src/components/ui/organization-card`
- **Primary source file:** [`organization-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/organization-card.tsx)
- **Integration context:** OpenFrame OSS Frontend consumes the library artifact rather than defining this component locally.
- **Public exports:** `Organization`, `OrganizationCard`, and `OrganizationCardProps`

## Responsibilities

Organization Card Ui is responsible for:

1. Rendering a stable organization summary layout.
2. Selecting the best available organization image URL.
3. Displaying organization name and a secondary identity field.
4. Reserving a fixed-height description region for visual consistency.
5. Rendering either device count, an action button, or neither in the upper-right area.
6. Rendering caller-provided footer content or formatted statistics.
7. Switching to a matching skeleton while the surrounding loading scope is active.
8. Preserving `data-*` markers used by loading and grid-level instrumentation.
9. Wrapping the complete card in a navigation link when `href` is provided.

It does not fetch organization data, format API responses, persist actions, or determine application routes. Those responsibilities belong to the consuming application.

## Architecture Overview

The module is a thin presentation boundary. Application code supplies an `Organization` value and optional display or interaction configuration. The card delegates image rendering, loading behavior, button presentation, link behavior, and class composition to shared library primitives.

```mermaid
flowchart LR
    App["OpenFrame application"] -->|"organization and display props"| Card["OrganizationCard"]
    Card -->|"loading scope"| Loading["useLoadingScope"]
    Card -->|"image source"| Image["EntityImage"]
    Card -->|"optional action"| Button["Button"]
    Card -->|"optional navigation"| Link["Next Link shim"]
    Card -->|"class composition"| Classes["cn utility"]
    Loading --> Skeleton["OrganizationCardSkeleton"]
    Skeleton --> MediaSkeleton["MediaSkeleton and TextLineSkeleton"]
    Skeleton --> Image
```

## Public API

### Organization

`Organization` is the data contract consumed by `OrganizationCard`.

| Field | Type | Required | Rendering role |
|---|---|---:|---|
| `id` | `string` | Yes | Stable organization identifier available to the caller. |
| `organizationId` | `string` | No | Optional alternate or external organization identifier. The card does not render it directly. |
| `name` | `string` | Yes | Primary card heading and image alternative text. |
| `imageUrl` | `string \| null` | No | Fallback image source. |
| `industry` | `string` | No | Preferred secondary identity text. |
| `tier` | `string` | No | Secondary identity fallback when `industry` is absent. |
| `websiteUrl` | `string` | No | Secondary identity fallback when both `industry` and `tier` are absent. |
| `description` | `string` | No | Two-line-clamped description. |
| `totalDevices` | `number` | No | Available to the caller but not rendered automatically. |
| `activeDevices` | `number` | No | Available to the caller but not rendered automatically. |
| `mrrUsd` | `number` | No | Available to the caller but not rendered automatically. |
| Additional keys | `unknown` | No | Preserved for host data; ignored by the card. |

The index signature allows host records to carry additional fields without requiring a second mapping step, while the card intentionally reads only the fields documented above.

### OrganizationCardProps

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `organization` | `Organization` | — | Organization record displayed by the card. |
| `fetchedImageUrl` | `string` | — | Preferred image source when an image was fetched or transformed separately. |
| `className` | `string` | — | Additional classes on the card surface or loading skeleton. |
| `href` | `string` | — | Makes the complete card navigable through the shared link shim. |
| `showActionButton` | `boolean` | `false` | Enables an action button when an action configuration is also supplied. |
| `actionButton` | object | — | Defines icon, accessible label, click handler, visual variant, and disabled state. |
| `footerStats` | array | — | Renders compact icon, value, and optional label statistics. |
| `customFooter` | `React.ReactNode` | — | Replaces the generated statistics footer. |
| `deviceCount` | `number` | — | Displays a monitor icon and localized device count in the top-right. |
| `data-*` props | `unknown` | — | Forwarded as loading markers to the relevant outer element. |

The action configuration has this shape:

```typescript
{
  icon: React.ReactNode;
  label: string;
  onClick: (organization: Organization, event: React.MouseEvent) => void;
  variant?: 'ghost' | 'primary';
  disabled?: boolean;
}
```

Footer statistics use this shape:

```typescript
{
  icon?: React.ReactNode;
  value: string | number;
  label?: string;
}
```

## Visual Structure

The card uses exported layout constants so the loaded and loading forms share the same geometry:

- `ORGANIZATION_CARD_RADIUS_CLASS`: six-pixel corner radius.
- `ORGANIZATION_CARD_LAYOUT_CLASS`: relative, full-width, vertical flex layout with spacing, clipping, and padding.
- `ORGANIZATION_CARD_SURFACE_CLASS`: border and card background.
- `ORGANIZATION_CARD_HEADER_CLASS`: horizontal identity header.
- `ORGANIZATION_CARD_TEXT_CLASS`: flexible text column that allows long names to truncate.
- `ORGANIZATION_CARD_DESCRIPTION_CLASS`: fixed-height description region.
- `ORGANIZATION_CARD_FOOTER_CLASS`: horizontally distributed footer container.
- `ORGANIZATION_CARD_STATS_CLASS`: compact, responsive statistics row.
- `ORGANIZATION_CARD_STAT_CLASS`: icon-and-text statistic item.

```mermaid
flowchart TD
    Surface["Card surface"] --> Header["Header"]
    Surface --> Description["Description region"]
    Surface --> Footer["Footer region"]
    Header --> Image["Organization image"]
    Header --> Identity["Name and secondary identity"]
    Footer --> Custom["Custom footer"]
    Footer --> Stats["Generated footer statistics"]
    Surface --> TopRight["Device count or action"]
```

## Rendering Behavior

### Identity Header

The header renders `EntityImage` and a text column:

1. `fetchedImageUrl` is used when it is truthy.
2. Otherwise, `organization.imageUrl` is used.
3. The organization name is rendered as the primary heading and is truncated visually with the full value available in the title attribute.
4. The secondary line chooses the first truthy value in this order: `industry`, `tier`, `websiteUrl`, then `Organization`.

The name is also passed as image alternative text, giving the image meaningful context when an image is available.

### Description

The description region is always allocated in the loaded card. When `organization.description` is present, it is rendered as a two-line-clamped paragraph with the full description available through the title attribute. When it is absent, the card renders an em dash as the empty marker.

Keeping the region present prevents cards with missing descriptions from collapsing vertically relative to cards with descriptions.

### Top-Right Content

The top-right slot follows a priority order:

1. If `deviceCount` is not `undefined`, the card renders a monitor icon and localized device count.
2. If no device count is available and `showActionButton` is true with an `actionButton`, the card renders the configured action button.
3. Otherwise, the slot remains empty.

The implementation checks `!deviceCount` before showing the action button. Consequently, a device count of `0` is treated as falsy for the action-button condition even though the device-count branch still renders `0 devices`. Consumers that need an action button should omit `deviceCount` when no count is intended.

### Footer Selection

Footer content is selected in this order:

1. `customFooter`, when supplied, is rendered unchanged.
2. Otherwise, a non-empty `footerStats` array produces the generated statistics row.
3. If neither is supplied, no footer is rendered.

Numeric statistic values and `deviceCount` are formatted with `toLocaleString()`. String statistic values are displayed unchanged.

## Interaction Model

### Navigation

When `href` is supplied, the card is wrapped in the shared `Link` component from the library's Next link shim. The wrapper receives the loading markers and uses block-level, inherited text styling. The inner card gets hover styling and a pointer cursor.

When `href` is absent, the card itself receives the `data-*` markers.

### Action Button

The action button is intentionally independent from card navigation:

- Its click handler calls `preventDefault()` and `stopPropagation()`.
- It then invokes `actionButton.onClick(organization, event)`.
- A `primary` action maps to the shared accent button variant.
- Any other configured variant maps to the bare button variant with a danger tone on hover.
- `disabled` is passed to the button.
- `label` is used as the button's accessible label.

This event isolation allows a card to be navigable while still supporting a separate card-level action.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Card as "OrganizationCard"
    participant Action as "Action button"
    participant Handler as "Consumer callback"
    participant Route as "Link navigation"
    User->>Action: "Click action"
    Action->>Card: "Mouse event"
    Card->>Card: "Prevent default and stop propagation"
    Card->>Handler: "onClick(organization, event)"
    User->>Card: "Click card surface"
    Card->>Route: "Navigate when href exists"
```

## Loading State

`OrganizationCard` calls `useLoadingScope()` before rendering the loaded card. When the surrounding loading scope is active, it returns `OrganizationCardSkeleton` instead of reading organization content.

The skeleton mirrors the card's geometry and includes:

- An `EntityImage` loading form with a null source.
- Name and secondary-line text skeletons.
- An optional two-line description skeleton.
- An optional footer with two icon-and-value skeleton statistics.
- The same surface, radius, layout, and caller class names as the loaded card.
- Loading markers produced by `loadingItemProps`.

The skeleton footer is shown only when `customFooter` or `footerStats` is truthy. This preserves the caller's intended card shape while the data is loading. The skeleton does not attempt to render the custom footer itself; it renders a generic footer placeholder.

```mermaid
flowchart TD
    Render["Render OrganizationCard"] --> Scope{"Loading scope active?"}
    Scope -->|"Yes"| Skeleton["Render OrganizationCardSkeleton"]
    Scope -->|"No"| Loaded["Render loaded card"]
    Skeleton --> SkeletonImage["EntityImage loading form"]
    Skeleton --> SkeletonText["Text line skeletons"]
    Skeleton --> SkeletonDescription["Optional description skeleton"]
    Skeleton --> SkeletonFooter["Optional footer skeleton"]
    Loaded --> OrganizationData["Read organization fields"]
```

## Data And Control Flow

```mermaid
flowchart LR
    Record["Organization record"] --> SelectImage["Select fetched or record image"]
    Record --> SelectMeta["Select industry, tier, website, or fallback"]
    Record --> SelectDescription["Select description or empty mark"]
    Props["Card props"] --> SelectTopRight["Select device count or action"]
    Props --> SelectFooter["Select custom footer or statistics"]
    SelectImage --> View["Card view"]
    SelectMeta --> View
    SelectDescription --> View
    SelectTopRight --> View
    SelectFooter --> View
    View -->|"href present"| Navigation["Link-wrapped card"]
    View -->|"href absent"| Surface["Standalone card"]
```

## Composition And Dependencies

The component depends on shared primitives from the same frontend library:

| Dependency | Role in Organization Card Ui |
|---|---|
| `EntityImage` | Renders organization imagery and its loading form. |
| `Button` | Supplies the action-button semantics, size, variant, and disabled behavior. |
| `MediaSkeleton` | Provides the footer icon placeholders in the loading state. |
| `TextLineSkeleton` | Provides loading bars for identity and description text. |
| `useLoadingScope` | Determines whether the card should render its skeleton. |
| `loadingItemProps` | Normalizes and attaches `data-*` loading markers. |
| `cn` | Combines layout, state, and caller-provided CSS classes. |
| Next link shim | Provides application-compatible navigation without coupling the card to a specific router implementation. |
| `Monitor` from `lucide-react` | Indicates the device-count metadata. |

The module does not directly depend on customer hooks, NATS, API clients, or organization query services. Data acquisition and domain-specific actions remain outside this UI boundary.

## Usage Pattern

A minimal organization card supplies only the required record:

```tsx
<OrganizationCard
  organization={{
    id: 'org-123',
    name: 'Example Organization',
  }}
/>
```

A navigable card with statistics can be configured as follows:

```tsx
<OrganizationCard
  organization={organization}
  href={`/organizations/${organization.id}`}
  fetchedImageUrl={organizationImageUrl}
  footerStats={[
    { value: organization.activeDevices ?? 0, label: 'active' },
    { value: organization.totalDevices ?? 0, label: 'total' },
  ]}
/>
```

An action-enabled card can provide an explicit callback:

```tsx
<OrganizationCard
  organization={organization}
  showActionButton
  actionButton={{
    icon: <RemoveIcon />,
    label: 'Remove organization',
    variant: 'ghost',
    onClick: (selectedOrganization, event) => {
      removeOrganization(selectedOrganization.id, event);
    },
  }}
/>
```

These examples describe the component contract; route construction, icon selection, and mutation behavior are owned by the consuming application.

## Accessibility And Semantics

- The organization name is rendered as an `h3`, providing a heading inside the card.
- The image receives the organization name as alternative text.
- Full values are exposed through `title` attributes when visual truncation is applied.
- The action button requires a caller-provided accessible `label`, which becomes `aria-label`.
- The skeleton is marked `aria-hidden` because it is a visual loading representation rather than meaningful content.
- A navigable card uses a link wrapper, while the action button prevents its click from activating that navigation.

Consumers should provide meaningful organization names, action labels, and destination URLs. They should also avoid placing additional interactive controls inside `customFooter` unless the resulting interaction and focus behavior are intentionally designed.

## Styling And Layout Invariants

The component is designed for card grids and list surfaces:

- `min-w-0` on text and footer containers allows long content to shrink instead of overflowing.
- `overflow-clip` keeps media and interactive decoration within the rounded surface.
- The description's fixed height maintains equal card heights across a collection.
- The loaded and skeleton cards use the same exported layout constants to reduce loading-state layout shift.
- Hover treatment is applied only when `href` is present.
- `className` extends the card surface in loaded mode and the skeleton container in loading mode.

If a consumer changes the card's layout through `className`, it should preserve enough space for the header, description, and optional footer to maintain the intended grid rhythm.

## Edge Cases And Implementation Notes

- `fetchedImageUrl` takes precedence only when truthy; otherwise the organization image URL is used.
- A missing industry, tier, and website URL produces the literal secondary label `Organization`.
- A missing description produces an em dash rather than an empty block.
- `footerStats` with an empty array produces no generated footer.
- `customFooter` always takes precedence over `footerStats`.
- A `deviceCount` of `0` renders as `0 devices` and suppresses the action-button branch because the action condition uses a falsy check.
- The organization record may contain extra host fields, but those fields are not automatically displayed.
- The component does not use `totalDevices`, `activeDevices`, or `mrrUsd` directly; callers must map such values into `deviceCount`, `footerStats`, or `customFooter`.
- When `href` is present, loading markers are attached to the link wrapper; without `href`, they are attached to the card surface.

## Testing Considerations

Tests or consumer-level verification should cover:

1. Required organization rendering with no optional fields.
2. Image precedence between `fetchedImageUrl` and `organization.imageUrl`.
3. Secondary metadata fallback order.
4. Description rendering and empty-mark behavior.
5. Device count formatting, including zero.
6. Action-button rendering and event isolation from card navigation.
7. Disabled action behavior and accessible label propagation.
8. Custom footer precedence over generated statistics.
9. Numeric statistic localization and string preservation.
10. Link wrapping and hover-state activation when `href` is supplied.
11. Loading-scope skeleton rendering and footer placeholder selection.
12. Forwarding of `data-*` markers in both linked and standalone forms.

## Operational Boundaries

Organization Card Ui is a reusable view component, not an organization-management workflow. It should receive already-authorized and presentation-ready data from its host. The host remains responsible for:

- Loading and transforming organization records.
- Resolving image URLs and authentication requirements.
- Choosing application routes.
- Performing removal, selection, or other mutations.
- Handling errors, notifications, and optimistic updates.
- Supplying domain-specific footer content.

This separation keeps the component portable across organization grids, search results, dashboards, and chat-oriented surfaces while allowing each host to control data and navigation policy.
