# Ui Device Card

The Ui Device Card module provides a reusable device summary card for OpenFrame interfaces. It renders a device identity, operating-system marker, organization, status, last-seen time, tags, and optional actions in a compact, interactive surface. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

Implementation source: [`device-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/device-card.tsx)

## Purpose and Scope

Ui Device Card is a presentation component rather than a data-fetching component. The host supplies a `Device` object and optional rendering and interaction configuration. The card then:

- Presents the device name, operating system, organization, status, last-seen time, and tags.
- Offers a consistent action area for a more-actions control, a details control, and custom actions.
- Supports both the legacy status row and the lifecycle display's status-line form.
- Uses the lifecycle device connectivity indicator when connectivity data is supplied and lifecycle display mode is active.
- Preserves the loaded card's structure while showing skeletons during loading.
- Prevents device activation and hides the loading card from assistive technology while its values are being read.

The module does not fetch devices, calculate device status, mutate device records, or navigate to a device detail page. Those responsibilities remain with the consuming screen.

## Module Architecture

The module is a thin composition layer around device-specific presentation primitives and shared UI primitives from OpenFrame Frontend Core.

```mermaid
flowchart TD
    Host["Device list or detail surface"] --> Card["DeviceCard"]
    Card --> Model["Device and DeviceCardProps"]
    Card --> Identity["Device identity row"]
    Card --> Status["Status row"]
    Card --> Tags["Tags row"]
    Card --> Actions["Action controls"]
    Identity --> OsIcon["OSTypeIcon"]
    Identity --> Monitor["MonitorIcon"]
    Status --> Display["useDeviceStatusDisplay"]
    Status --> Connectivity["DeviceConnectivityIcon"]
    Status --> Tag["Tag"]
    Status --> Date["formatDate and formatTime"]
    Card --> Loading["useLoadingScope"]
    Loading --> Skeleton["MediaSkeleton and TextLineSkeleton"]
```

### Runtime Dependencies

The implementation imports the following capabilities from the shared frontend library:

| Capability | Role in Ui Device Card |
| --- | --- |
| `cn` | Combines the card's base classes with consumer-supplied classes and interactive state classes. |
| `formatDate` and `formatTime` | Formats `lastSeen` in the viewer's local date and time representation. |
| `OSPlatformId` | Types supported operating-system identifiers. |
| `DeviceConnectivityIcon` | Shows online or offline state and provides last-seen context in lifecycle mode. |
| `useDeviceStatusDisplay` | Determines whether lifecycle presentation is active. |
| `DeviceTagHint` | Wraps a status tag with hover, focus, and tap hint behavior. |
| `OSTypeIcon` | Displays the device operating-system icon. |
| `MonitorIcon` | Supplies the default device icon when connectivity presentation is not active. |
| `Ellipsis01Icon` | Supplies the more-actions glyph. |
| `MediaSkeleton` and `TextLineSkeleton` | Render loading placeholders without changing the card layout. |
| `useLoadingScope` | Allows a parent loading scope to put the card into its inert loading state. |
| `Tag` and `TagProps` | Render status and device tags. |

These dependencies are assembled into the published `@flamingo-stack/openframe-frontend-core` package; Ui Device Card itself owns the composition and event-boundary behavior described below.

## Component Inventory

### `Device`

`Device` is the view model accepted by the card. Only `name` is required. The remaining properties are optional so the same card can represent partially populated records and records from different device surfaces.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Device record identifier. |
| `machineId` | `string` | Agent or machine identifier. |
| `name` | `string` | Primary device label. |
| `type` | `desktop`, `laptop`, `mobile`, `tablet`, or `server` | Device category. The current card reserves the device icon box for the monitor glyph; the type remains available in the model for consumers. |
| `operatingSystem` | `OSPlatformId`, `macos`, `ios`, or `android` | Operating-system identifier. Legacy `macos` is mapped to the icon library's `darwin` value. |
| `organization` | `string` | Organization shown below the device name. |
| `status` | `active`, `inactive`, `offline`, `warning`, or `error` | Status value available to the host and status configuration. The card receives the rendered status through `statusTag`. |
| `lastSeen` | `string` or `Date` | Last device report time. It is formatted in local time when displayed. |
| `tags` | `string[]` | Device tags shown in outline tags when non-empty. |
| `ipAddress` | `string` | Optional network address retained in the view model. |
| `macAddress` | `string` | Optional hardware address retained in the view model. |
| `version` | `string` | Optional agent or device version. |
| `location` | `string` | Optional device location. |

### `ActionButton`

`ActionButton` describes a custom action rendered in the card header. Its `label` is required. `onClick` is optional, and `visible` defaults to true when omitted. The `variant` value is part of the public configuration shape, although the current rendering uses the shared bordered action treatment for custom actions.

### `DeviceCardStatusLine`

`DeviceCardStatusLine` enables the lifecycle display's compact status-row form:

- `text` replaces the status tag with one line of secondary-colored text.
- `tagHint` supplies explanatory content around the status tag through `DeviceTagHint`.
- `adornment` is rendered after the text or tag, such as an outdated-agent marker.

If none of these values produces content, the status-line row is omitted.

### `DeviceCard`

`DeviceCard` is the exported visual component. Its root is a `div` with the card frame, optional HTML attributes, loading markers, and the click handler supplied by the host.

## Public Properties

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `device` | `Device` | Required | Source values for identity, organization, tags, and last-seen display. |
| `actions` | Object | More button visible | Configures the more button, details component, and custom actions. |
| `actions.moreButton.visible` | `boolean` | `true` | Controls whether the bordered ellipsis control is rendered. |
| `actions.moreButton.onClick` | `() => void` | None | Called after the more control stops event propagation. |
| `actions.detailsButton.visible` | `boolean` | `true` | Controls the supplied details component. |
| `actions.detailsButton.component` | `React.ReactNode` | None | Rendered as the details action when present. |
| `actions.customActions` | `ActionButton[]` | None | Adds labeled action controls to the header. |
| `statusTag` | `TagProps` | None | Supplies the status tag's label, variant, icon, close handler, and classes. |
| `statusLine` | `DeviceCardStatusLine` | None | Switches the loaded card to the lifecycle status-line form. |
| `connectivity` | `string \| null` | Omitted | Enables lifecycle connectivity icon rendering when lifecycle display mode is active. `null` represents a device that has not reported or is offline according to the component contract. |
| `onDeviceClick` | `(device: Device) => void` | None | Receives the device when the loaded card itself is clicked. |
| `loading` | `boolean` | `false` | Puts the card into its inert skeleton state. |
| `showTags` | `boolean` | `true` | Controls whether the tags row is rendered in both loaded and loading states. |
| `className` | `string` | None | Adds consumer styling to the card root. |
| Other HTML attributes | `React.HTMLAttributes<HTMLDivElement>` | None | Passed to the card root after component-managed attributes are established. |

## Rendered Structure

The card has one stable outer frame and up to three content rows.

```mermaid
flowchart TD
    Frame["Card frame"] --> Head["Header row"]
    Frame --> StatusRow["Status row"]
    Frame --> TagRow["Tags row"]
    Head --> IconBox["Device icon box"]
    Head --> NameStack["OS icon, name, organization"]
    Head --> More["More button"]
    Head --> Details["Details component"]
    Head --> Custom["Custom actions"]
    StatusRow --> Legacy["Status tag and Last Seen"]
    StatusRow --> Lifecycle["Text or status tag and adornment"]
    TagRow --> DeviceTags["Outline device tags"]
```

### Header Row

The header contains the following elements from left to right:

1. A bordered icon box. It renders `DeviceConnectivityIcon` only when `connectivity` is not `undefined`, lifecycle display mode is active, and the card is loaded. Otherwise it renders the plain monitor icon.
2. A flexible identity stack. The first line contains the operating-system icon, when available, and the truncated device name. The second line contains the truncated organization, when available.
3. The optional more button. Its click handler stops propagation before invoking `actions.moreButton.onClick`.
4. The optional details component, also protected from triggering the card click.
5. Visible custom actions. Each custom action stops propagation before invoking its callback.

The name and organization use `title` attributes so truncated labels remain inspectable by pointer users.

### Status Row

When `statusLine` is supplied and the card is loaded, the lifecycle form takes precedence. It renders text or a status tag, followed by the optional adornment, and keeps the row at the same 32-pixel height.

When the lifecycle form is not active, the legacy row renders:

- The supplied `statusTag`, including its variant and icon.
- A `Last Seen:` label and formatted timestamp when `device.lastSeen` exists.
- Skeleton versions of the tag and timestamp while loading.

An invalid or missing `lastSeen` value is omitted from the timestamp text. The component uses the shared date and time formatters rather than forcing UTC, so the display follows the viewer's local time and locale conventions.

### Tags Row

With `showTags` enabled, loaded devices with one or more tags receive a wrapping outline-tag row. The row is omitted for loaded devices without tags. Loading cards receive one representative loading tag so the first-screen grid retains its intended geometry. With `showTags` disabled, neither loaded nor loading cards render a tags row.

## Interaction Model

```mermaid
sequenceDiagram
    participant User as "User"
    participant Card as "DeviceCard"
    participant Host as "Host callback"
    User->>Card: "Click card"
    alt "Loaded and onDeviceClick exists"
        Card->>Host: "onDeviceClick(device)"
    else "Loading or no card callback"
        Card-->>User: "No device activation"
    end
    User->>Card: "Click more, details, or custom action"
    Card-->>Card: "Stop propagation"
    Card->>Host: "Invoke action callback or render supplied component"
```

The card-level click handler is installed only when `onDeviceClick` exists and the card is not loading. Action controls stop propagation, allowing an action to be used without also opening the device. The implementation does not define navigation; callbacks determine what happens next.

## Loading and Accessibility Behavior

Ui Device Card has a single loading switch composed from the explicit `loading` property and the nearest `useLoadingScope()` result. Loading behavior is intentionally structural:

- The card keeps its icon box, header layout, action controls, and labels in place.
- The operating-system icon and device name become an icon skeleton and text skeleton.
- The organization becomes a text skeleton.
- The status tag and last-seen value become skeletons.
- The tags row receives one loading tag when tags are enabled.
- The card root receives `inert` and `aria-hidden` while loading.
- The card-level click handler is removed while loading.
- The loaded `statusLine` form is not used during loading; the legacy skeleton status row is used instead.

This approach prevents placeholder content from shifting the surrounding device grid and avoids exposing incomplete values to assistive technology.

## Device Status Presentation

Status computation is deliberately outside the card. A host can pass `statusTag` and, when needed, `statusLine` after applying its own device-status rules. The card only chooses how those values are laid out.

Connectivity is a separate concern from lifecycle status:

- `connectivity` omitted: render the plain monitor icon for backward-compatible behavior.
- `connectivity` supplied and lifecycle display active: render the connectivity icon with the device's last-seen value.
- Loading: render the plain monitor icon and skeleton values regardless of connectivity input.

This separation lets a consumer show a lifecycle-specific online or offline indicator without changing the status-tag contract.

## Data and Event Flow

```mermaid
flowchart LR
    Record["Device record"] --> Normalize["Host maps record to Device"]
    Normalize --> Props["DeviceCardProps"]
    Props --> Identity["Identity rendering"]
    Props --> StatusData["statusTag, statusLine, connectivity"]
    StatusData --> StatusView["Status rendering"]
    Props --> ActionData["Action configuration"]
    ActionData --> ActionView["Action rendering"]
    Identity --> Surface["Rendered card"]
    StatusView --> Surface
    ActionView --> Surface
    Surface --> Events["Host callbacks"]
```

The host owns record selection, permission checks, status calculation, navigation, and mutations. Ui Device Card owns only presentation, event isolation, local-time formatting, and loading semantics.

## Usage Pattern

A consuming screen supplies a device and binds callbacks for the actions it owns. The following example shows the public shape without assuming a route or data-fetching implementation:

```tsx
<DeviceCard
  device={device}
  statusTag={{ label: 'Active', variant: 'success' }}
  connectivity={deviceConnectivity}
  onDeviceClick={handleDeviceClick}
  actions={{
    moreButton: {
      visible: true,
      onClick: handleMoreClick,
    },
    detailsButton: {
      component: <DetailsButton onClick={handleDetailsClick} />,
    },
    customActions: [
      {
        label: 'Connect',
        onClick: handleConnect,
      },
    ],
  }}
  showTags
/>
```

For a lifecycle status row, provide `statusLine` and optionally use `tagHint` and `adornment`:

```tsx
<DeviceCard
  device={device}
  statusTag={{ label: 'Pending', variant: 'warning' }}
  statusLine={{
    tagHint: pendingExplanation,
    adornment: outdatedAgentMark,
  }}
/>
```

The examples show the component contract only. Callback implementations and route targets are application concerns and are not defined by this module.

## Maintenance Considerations

- Keep the loaded and loading structures aligned. New identity or status content should have a corresponding loading representation when it affects card geometry.
- Preserve event propagation boundaries for new header actions. A control that does not stop propagation can accidentally trigger `onDeviceClick`.
- Keep date formatting in the shared formatter path so cards and device tables continue to use the same local-time behavior.
- Treat `statusTag` and `statusLine` as presentation inputs. Device-status policy belongs in the consuming device feature, not in this reusable card.
- Preserve `showTags` behavior in loading mode so cards used for logs or tickets do not gain a misleading placeholder row.
- When changing the shared `Device` model, check consumers that provide partial device records and consumers that depend on legacy operating-system values.

## Source and Ownership

Ui Device Card is implemented in the OpenFrame Frontend Core library and consumed by this frontend application through the published `@flamingo-stack/openframe-frontend-core` artifact. The authoritative implementation, including the component interfaces and styling constants, is [`device-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/device-card.tsx).
