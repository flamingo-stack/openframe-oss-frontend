# Device Card Ui

The Device Card Ui module provides a reusable React card for presenting a managed device in OpenFrame interfaces. It combines device identity, operating-system context, organization, lifecycle status, last-seen information, tags, connectivity, and optional actions in one responsive card.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [`device-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/device-card.tsx).

## Purpose and Scope

Device Card Ui is a presentation component rather than a data-fetching component. It receives a `Device` object and display configuration from its host, then renders a consistent card with two primary areas:

1. A header containing the device type icon, operating-system icon, device name, organization, and optional actions.
2. A status area containing either the legacy status-and-last-seen row or the lifecycle `statusLine` form, followed by optional device tags.

The component also supports a structure-preserving loading state. Loading cards retain their layout and static controls while replacing read values with skeletons and disabling interaction.

## Architecture Overview

The module sits at the boundary between application device data and shared OpenFrame UI primitives. It delegates formatting, status interpretation, icons, tags, loading behavior, and styling to neighboring library utilities and components.

```mermaid
flowchart LR
    Host["OpenFrame host view"] --> DeviceCard["DeviceCard"]
    DeviceCard --> DeviceModel["Device and DeviceCardProps"]
    DeviceCard --> StatusDisplay["useDeviceStatusDisplay"]
    DeviceCard --> Connectivity["DeviceConnectivityIcon"]
    DeviceCard --> OperatingSystem["OSTypeIcon"]
    DeviceCard --> SharedUi["Tag and skeleton primitives"]
    DeviceCard --> DateUtils["formatDate and formatTime"]
    DeviceCard --> DeviceActions["More, details, and custom actions"]
```

### Source and Runtime Boundary

Device Card Ui is defined in the OpenFrame OSS Library, while the current repository consumes the published frontend-core package at the pinned prerelease version recorded by the repository ecosystem metadata:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Source repository: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

This separation means product views provide device data and callbacks, while the library owns the card's visual structure and display rules.

## Component Model

The module exports five core identities.

| Identity | Role |
| --- | --- |
| `Device` | Describes the device values rendered by the card. Most fields are optional so the card can represent partially populated records. |
| `ActionButton` | Configures a custom action label, callback, visual variant metadata, and visibility. |
| `DeviceCardStatusLine` | Configures the lifecycle status-row form: replacement text, a tag hint, and a trailing adornment. |
| `DeviceCardProps` | Combines the device model, actions, status configuration, loading controls, tag visibility, and HTML div attributes. |
| `DeviceCard` | Renders the complete card and coordinates loading, status, formatting, and interaction behavior. |

`DeviceCardStatusLineRow` is an internal helper. It chooses between replacement text and a status tag, optionally wraps the tag in `DeviceTagHint`, and appends the adornment.

## Device Data Model

The `Device` interface supports the following values:

| Field | Type | Rendering or purpose |
| --- | --- | --- |
| `id` | `string` | Optional stable device identifier for the host. It is not rendered directly by the card. |
| `machineId` | `string` | Optional machine identifier. It is not rendered directly by the card. |
| `name` | `string` | Required display name, truncated in the header when necessary. |
| `type` | `desktop`, `laptop`, `mobile`, `tablet`, or `server` | Optional device classification. The current card uses the monitor icon for the card frame. |
| `operatingSystem` | `OSPlatformId` or legacy `macos`, `ios`, or `android` | Selects the operating-system icon. `macos` is normalized to `darwin` before rendering. |
| `organization` | `string` | Optional secondary line below the device name. |
| `status` | `active`, `inactive`, `offline`, `warning`, or `error` | Optional domain status supplied to the host or status configuration. The card does not independently derive a `Tag` from this field. |
| `lastSeen` | `string` or `Date` | Optional timestamp formatted in the viewer's local date and time representation. |
| `tags` | `string[]` | Optional tag labels rendered in an outline-tag row. |
| `ipAddress` | `string` | Optional additional device data. Not rendered directly by this component. |
| `macAddress` | `string` | Optional additional device data. Not rendered directly by this component. |
| `version` | `string` | Optional additional device data. Not rendered directly by this component. |
| `location` | `string` | Optional additional device data. Not rendered directly by this component. |

## Card Layout

The card uses a vertical frame with a header, an optional status row, and an optional tags row.

```mermaid
flowchart TD
    Card["DeviceCard frame"] --> Header["Header row"]
    Header --> IconBox["Monitor or connectivity icon"]
    Header --> Identity["OS icon, name, and organization"]
    Header --> More["More action"]
    Header --> Details["Details action"]
    Header --> Custom["Custom actions"]
    Card --> StatusChoice{{"Lifecycle status line provided?"}}
    StatusChoice -->|"Yes"| Lifecycle["Text or status tag plus adornment"]
    StatusChoice -->|"No"| Legacy["Status tag plus last seen"]
    Card --> Tags["Optional device tags"]
```

### Header

The header is always arranged as a single horizontal row:

- A bordered icon box displays a monitor icon by default.
- When `connectivity` is provided, the display mode is `lifecycle`, and the card is loaded, the icon box displays `DeviceConnectivityIcon` with the device's connectivity and last-seen values.
- The name stack displays the operating-system icon, the required device name, and the optional organization.
- The name and organization use truncation with a `title` attribute containing the full value.
- The more button is visible by default unless `actions.moreButton.visible` is `false`.
- A details component is rendered when explicitly supplied and not hidden.
- Custom actions are rendered in their configured order when their `visible` value is not `false`.

The action wrappers stop propagation, so activating an action does not also invoke the card-level `onDeviceClick` callback.

### Status Rows

The card has two mutually exclusive status-row forms.

#### Legacy Status Form

When no loaded `statusLine` is supplied, the card renders the legacy row if it has a status tag, a last-seen value, or is loading. It can contain:

- The configured `statusTag`, rendered through `Tag`.
- A `Last Seen:` label.
- A localized date and time generated from `formatDate` and `formatTime`.

If a timestamp cannot be formatted and `formatDate` returns an em dash, the formatted last-seen value is omitted.

#### Lifecycle Status Form

When `statusLine` is supplied and the card is not loading, the lifecycle row replaces the legacy row. Its behavior is:

1. Render `statusLine.text` when it is a non-empty, non-false value.
2. Otherwise render `statusTag`, if supplied.
3. Wrap the tag in `DeviceTagHint` when `statusLine.tagHint` is supplied.
4. Render `statusLine.adornment` after the text or tag.
5. Render nothing when all three values are absent.

The row maintains an eight-unit height class so text and tag variants occupy the same vertical space.

## Connectivity and Status Display

The `connectivity` prop is intentionally distinct from the device's domain `status` field. It controls whether the device icon communicates current connectivity:

```mermaid
flowchart TD
    Start["Render device icon"] --> ConnectivityGiven{{"connectivity is provided?"}}
    ConnectivityGiven -->|"No"| Monitor["Render plain monitor icon"]
    ConnectivityGiven -->|"Yes"| DisplayMode{{"display mode is lifecycle?"}}
    DisplayMode -->|"No"| Monitor
    DisplayMode -->|"Yes"| Loading{{"Card is loading?"}}
    Loading -->|"Yes"| Monitor
    Loading -->|"No"| StateIcon["Render DeviceConnectivityIcon"]
```

When the device's `lastSeen` value is a `Date`, it is converted to an ISO string for `DeviceConnectivityIcon`. String timestamps are passed through unchanged.

The display mode comes from `useDeviceStatusDisplay`, allowing the shared library to select between legacy and lifecycle presentation behavior without making the host duplicate that policy.

## Loading Behavior

Loading is enabled when either `loading` is true or the surrounding `useLoadingScope` reports a loading state. The component uses one loading switch for the whole card.

```mermaid
sequenceDiagram
    participant Host as Host view
    participant Card as DeviceCard
    participant Scope as Loading scope
    participant UI as Card primitives
    Host->>Card: Provide device and loading inputs
    Card->>Scope: Read loading scope
    Scope-->>Card: Loading state
    Card->>Card: Combine scope state with loading prop
    Card->>UI: Keep frame and controls, replace read values with skeletons
    Card-->>Host: Render inert loading card
```

In loading mode:

- The card remains in the same frame and preserves its main rows.
- The device name receives an icon skeleton and a text-line skeleton.
- The organization receives a text-line skeleton.
- The status tag and last-seen value receive loading representations.
- The tags row receives one outline tag skeleton when `showTags` is enabled.
- Connectivity rendering is suppressed in favor of the monitor icon.
- The card is inert and receives `aria-hidden`.
- The card-level click handler is removed.
- The `statusLine` form is temporarily narrowed to the legacy loading row, keeping the loading shape stable regardless of the eventual loaded status form.

This approach prevents the grid from changing height when device values arrive and avoids exposing partially loaded content as interactive content.

## Actions and Interaction

`DeviceCard` supports three action channels.

| Action | Configuration | Event behavior |
| --- | --- | --- |
| More | `actions.moreButton` | Visible by default. Calls `onClick` after stopping propagation. |
| Details | `actions.detailsButton.component` | Renders the supplied React node when visible and stops propagation from reaching the card. |
| Custom | `actions.customActions` | Renders each visible action with its label and calls its callback after stopping propagation. |

The card itself calls `onDeviceClick(device)` only when a callback is provided and the card is not loading. The root receives a pointer cursor class in that case.

The action `variant` field is part of `ActionButton`'s configuration contract, but the current `DeviceCard` implementation does not branch on it when choosing classes. Hosts should therefore treat the rendered custom-action surface as the component's current visual contract rather than assuming variant-specific styling.

## Tags

Tags are controlled by `showTags`, which defaults to true.

- In a loaded card, the tags row is omitted when `device.tags` is absent or empty.
- Each loaded tag is rendered as an outline `Tag`.
- In a loading card, one outline tag skeleton is rendered when tags are enabled.
- When `showTags` is false, neither loaded tags nor a loading tags row is rendered.

This makes the component suitable for both full device cards and compact contexts where the device is referenced by a log or ticket and tags are intentionally excluded.

## Rendering and Data Flow

```mermaid
flowchart LR
    Input["DeviceCardProps"] --> LoadingState["Loading scope plus loading prop"]
    Input --> IdentityData["Name, OS, organization"]
    Input --> StatusData["Status tag or status line"]
    Input --> ConnectivityData["Connectivity and last seen"]
    Input --> ActionData["Action configuration"]
    LoadingState --> Frame["Stable card frame"]
    IdentityData --> Frame
    StatusData --> Frame
    ConnectivityData --> Frame
    ActionData --> Frame
    Frame --> User["Rendered device card"]
```

The card does not fetch, mutate, or persist device data. Formatting and presentation decisions happen during rendering, while callbacks remain owned by the host application.

## Integration Guidance

A host integration should:

1. Supply a stable `device.name` and any available identity fields.
2. Pass a `Date` or parseable date string to `lastSeen` when last-seen information should be displayed.
3. Supply `statusTag` when the legacy status row is required.
4. Supply `statusLine` only when the lifecycle status-row contract is desired after loading completes.
5. Provide `connectivity` only when lifecycle connectivity display is intended.
6. Use `showTags={false}` in contexts that should not expose device tags.
7. Stop action callbacks from performing navigation that conflicts with the card's own `onDeviceClick` behavior, although the card already prevents event bubbling for its action wrappers.
8. Keep loading state aligned with the surrounding loading scope when the card is part of a larger loading surface.

A representative integration shape is:

```tsx
<DeviceCard
  device={device}
  statusTag={{ label: 'Active', variant: 'success' }}
  connectivity={deviceConnectivity}
  actions={{
    moreButton: { visible: true, onClick: openDeviceMenu },
    detailsButton: { component: <DetailsButton /> },
    customActions: [{ label: 'Open', onClick: openDevice }],
  }}
  onDeviceClick={openDevice}
/>
```

The example uses only the props and component behavior defined by the source implementation. The concrete `Tag` variant and action components remain host concerns.

## Accessibility and Interaction States

The implementation provides several accessibility-relevant behaviors:

- The card root accepts standard `HTMLAttributes<HTMLDivElement>` properties, allowing hosts to add application-specific metadata.
- Loading cards are marked inert and hidden from assistive technology with `aria-hidden`.
- The card-level click interaction is disabled while loading.
- Device and organization values expose their full text through `title` attributes when visual truncation occurs.
- Action clicks do not trigger the parent card click.
- The status-line tag hint can provide hover, focus, and tap guidance through `DeviceTagHint`.

Because the card root is a `div`, hosts that need keyboard-activated card navigation should provide an appropriate interactive wrapper or keyboard behavior rather than assuming the root is a native button or link.

## Styling Contract

The component defines its layout through shared OpenFrame design tokens and utility classes. Important visual decisions include:

- A bordered, rounded card frame with a card background.
- Four-unit vertical spacing between card sections.
- A six-unit rounded border around the device icon box and action surfaces.
- Secondary typography for organization, status, and last-seen information.
- Truncation for long names, organizations, status text, and timestamps.
- A fixed-height lifecycle status row to prevent layout shifts between text and tag variants.

The card uses `cn` to combine its base classes with a host-provided `className`; host styling can therefore extend the outer frame without replacing the internal layout contract.

## Edge Cases and Invariants

- A missing `lastSeen` value does not produce a last-seen row in the loaded legacy form.
- An invalid or unrenderable last-seen date is treated as absent when the date formatter returns an em dash.
- A missing operating system simply removes the OS icon; it does not remove the device name.
- A missing organization removes the secondary identity line.
- An empty lifecycle status line produces no lifecycle row.
- Loading always draws the legacy-shaped status row, even when the eventual loaded card will use `statusLine`.
- Custom actions use array indexes as React keys, so their order should remain stable while the card is mounted.
- The `Device.type`, `status`, and additional device fields are accepted by the data model but are not independently rendered by this component; hosts or related components may use them to build `statusTag`, actions, or other surrounding UI.

## Maintenance Notes

When changing this module, preserve the distinction between data, display policy, and interaction ownership:

- Keep device fetching and mutations outside `DeviceCard`.
- Keep local-time formatting consistent with the shared date utilities.
- Preserve the stable loading structure unless the surrounding grid contract changes with it.
- Maintain event propagation guards for all nested actions.
- Update the lifecycle status-row behavior and loading behavior together so the loaded and skeleton forms remain visually compatible.
- Treat the linked OpenFrame OSS Library source as the authoritative implementation for the consumed artifact version documented above.
