# Navigation Header Organization Filter

The Navigation Header Organization Filter is a reusable client-side navigation control supplied by the OpenFrame Frontend Core library. It presents the currently selected organization in the application header, optionally displays the organization’s device count, and exposes a callback for changing the organization scope.

The module is implemented by the `HeaderOrganizationFilter` component and its two exported TypeScript interfaces. In this repository, the component is consumed from the pinned `@flamingo-stack/openframe-frontend-core` package rather than implemented locally.

## Module Role

The Navigation Header Organization Filter gives technicians and administrators a consistent way to switch between:

- **All Organizations**, represented by an empty organization ID.
- A specific organization selected from the supplied organization list.

The control is intentionally presentation-oriented. It does not fetch organizations, persist selection state, or perform navigation itself. The consuming application owns those responsibilities and passes the resulting state back through the component properties.

## Architecture Overview

The component sits at the boundary between application-owned organization state and shared OpenFrame Frontend Core UI primitives.

```mermaid
flowchart LR
    AppState["Application Organization State"] --> Props["HeaderOrganizationFilterProps"]
    Props --> Filter["HeaderOrganizationFilter"]
    Filter --> Menu["Dropdown Menu Primitives"]
    Filter --> Button["Button Primitive"]
    Filter --> Icon["Filter Icon"]
    Filter --> Callback["onOrgChange Callback"]
    Callback --> AppState
```

The frontend application supplies the available organizations and current selection. The component resolves display data, renders the header control, and reports user selections back to the application.

## Core Components

All core components originate in `openframe-oss-lib`, specifically the OpenFrame Frontend Core artifact.

| Component | Kind | Responsibility |
| --- | --- | --- |
| `HeaderOrganizationFilter` | React component | Renders the organization selector and dispatches organization changes. |
| `HeaderOrganizationFilterOrganization` | TypeScript interface | Describes an organization option and its optional device count. |
| `HeaderOrganizationFilterProps` | TypeScript interface | Defines the controlled input state, callback, count, and styling contract. |

Source implementation: [Header Organization Filter source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/header-organization-filter.tsx).

## Component Contract

### Header Organization Filter Organization

Each organization option has the following shape:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier returned when the option is selected. |
| `name` | `string` | Yes | Human-readable organization name shown in the menu and selected label. |
| `deviceCount` | `number` | No | Device count displayed when this organization is selected. |

### Header Organization Filter Props

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `organizations` | `HeaderOrganizationFilterOrganization[]` | `[]` | Organization options rendered below the all-organizations option. |
| `selectedOrgId` | `string` | `undefined` | Identifier used to resolve the selected organization. |
| `onOrgChange` | `(id: string) => void` | `undefined` | Optional callback invoked after a menu item is selected. |
| `totalDeviceCount` | `number` | `undefined` | Count used for the all-organizations view when no organization-specific count applies. |
| `className` | `string` | `undefined` | Additional classes merged into the trigger button. |

The callback and count properties are optional, so the component can render safely before application data or handlers are available. Selection remains externally controlled: choosing an item invokes the callback but does not mutate `selectedOrgId` inside the component.

## Rendering Behavior

The display state is derived as follows:

1. The component searches `organizations` for an entry whose `id` equals `selectedOrgId`.
2. If a matching entry exists, its `name` becomes the trigger label.
3. If there is no matching entry, the label is **All Organizations**.
4. The device count is the selected organization’s `deviceCount` when that value is defined.
5. Otherwise, the component falls back to `totalDeviceCount`.
6. The count line is omitted when the resolved count is `undefined`.

The selected organization’s count uses nullish fallback semantics. A defined value, including zero, is preserved and formatted with `toLocaleString()` before the `Devices` suffix is displayed.

```mermaid
flowchart TD
    Start["Receive Props"] --> Match["Find Organization Matching selectedOrgId"]
    Match -->|"Match found"| Selected["Use Organization Name"]
    Match -->|"No match"| All["Use All Organizations"]
    Selected --> Count["Resolve Organization Count"]
    All --> Total["Use totalDeviceCount"]
    Count --> Display["Render Label and Optional Count"]
    Total --> Display
```

## Interaction Flow

The trigger is rendered as a cell-style button with a fixed minimum width of 240 pixels. It contains a filter icon, a truncated organization label, and an optional truncated device count. Activating the trigger opens a dropdown aligned to the end of the trigger.

The dropdown always begins with an **All Organizations** item. Its selection calls `onOrgChange` with an empty string. Each supplied organization then becomes an item whose selection calls `onOrgChange` with that organization’s ID.

```mermaid
sequenceDiagram
    participant User as User
    participant Filter as Header Organization Filter
    participant Menu as Dropdown Menu
    participant App as Application State
    User->>Filter: Activate organization trigger
    Filter->>Menu: Open organization options
    User->>Menu: Select organization option
    Menu->>Filter: Invoke option handler
    Filter->>App: Call onOrgChange with ID or empty string
    App->>Filter: Re-render with updated selectedOrgId
```

## Dependency Relationships

The implementation depends on shared primitives from OpenFrame Frontend Core:

- `cn` merges the default trigger classes with an optional caller-provided `className`.
- `Filter02Icon` provides the filter glyph displayed in the trigger.
- `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, and `DropdownMenuTrigger` provide menu composition and interaction behavior.
- `Button` supplies the trigger’s cell-style visual treatment and button semantics.

```mermaid
flowchart TD
    Filter["Header Organization Filter"] --> ClassNames["cn Utility"]
    Filter --> FilterIcon["Filter02Icon"]
    Filter --> Dropdown["Dropdown Menu Components"]
    Filter --> Button["Button Component"]
    Dropdown --> Trigger["Menu Trigger"]
    Dropdown --> Content["Menu Content"]
    Content --> Items["Menu Items"]
```

These dependencies are bundled by the upstream `@flamingo-stack/openframe-frontend-core` artifact, which this repository consumes at the package URL recorded for the application dependency.

## Selection State Model

The component uses a simple controlled-state model:

```mermaid
stateDiagram-v2
    [*] --> AllOrganizations
    AllOrganizations --> SpecificOrganization: Select organization ID
    SpecificOrganization --> AllOrganizations: Select All Organizations
    SpecificOrganization --> SpecificOrganization: Select another organization ID
```

The component itself does not transition between these states. The transition is completed by the parent in response to `onOrgChange`, followed by a render with the new `selectedOrgId`.

## Accessibility And Presentation

The component delegates menu behavior to the shared dropdown primitives and uses a button as the trigger. The selected label and device count are placed in separate text lines, while long labels are truncated visually. The full selected label is also supplied as the trigger label’s `title` value, allowing the complete name to remain discoverable when the visible text is clipped.

The component does not define custom loading, error, empty-list, or permission states. An empty `organizations` array still renders the all-organizations option. Applications that need those states should decide whether to hide, disable, or replace the control before rendering it.

## Integration Guidance

A parent component should:

1. Load or derive the organization options.
2. Store the current organization ID, using an empty string for all organizations if that is the application’s chosen convention.
3. Pass the current ID as `selectedOrgId`.
4. Handle `onOrgChange` by updating local state and applying the organization scope to the relevant data queries.
5. Pass `totalDeviceCount` for the all-organizations view and `deviceCount` on individual options when those counts are available.
6. Use `className` only for layout adjustments that belong to the surrounding header context.

The component should not be treated as the source of truth for authorization. The parent and backend must still enforce which organizations the current user may access.

## Example Usage

The following example illustrates the controlled integration pattern. The data-fetching and authorization logic remain application responsibilities.

```tsx
import { useState } from 'react';
import {
  HeaderOrganizationFilter,
  type HeaderOrganizationFilterOrganization,
} from '@flamingo-stack/openframe-frontend-core';

const organizations: HeaderOrganizationFilterOrganization[] = [
  { id: 'acme', name: 'Acme MSP', deviceCount: 1280 },
  { id: 'northwind', name: 'Northwind IT', deviceCount: 342 },
];

export function OrganizationHeaderControl() {
  const [selectedOrgId, setSelectedOrgId] = useState('');

  return (
    <HeaderOrganizationFilter
      organizations={organizations}
      selectedOrgId={selectedOrgId}
      totalDeviceCount={1622}
      onOrgChange={setSelectedOrgId}
    />
  );
}
```

## Operational Considerations

### Missing Selection

If `selectedOrgId` is absent or does not match an option, the component presents **All Organizations**. This makes stale selections visually safe, but the parent should still reconcile stale IDs with its query and permission state.

### Missing Callback

Selecting an item is a no-op when `onOrgChange` is not supplied. This is useful for read-only or preview contexts, but an interactive production control normally should provide the callback.

### Count Precedence

A selected organization’s `deviceCount` takes precedence over `totalDeviceCount`. For the all-organizations view, the total count is used. No count text is rendered when neither value is defined.

### Long Names

The trigger uses truncation to preserve header width. The component’s default trigger width is 240 pixels, and callers can add classes to adapt that layout to a particular header.

## Testing Considerations

Tests for consumers of this module should verify:

- The default label is **All Organizations** when no organization matches the selected ID.
- A matching organization name replaces the default label.
- The all-organizations item calls `onOrgChange` with an empty string.
- A specific organization item calls `onOrgChange` with its ID.
- A selected organization count overrides the total count.
- The total count is used for the all-organizations view.
- Zero is rendered as a valid count.
- The count line is absent when no count is available.
- An empty organization list still leaves the all-organizations choice available.

## Ownership And Source Boundary

The Navigation Header Organization Filter is not a local implementation in OpenFrame OSS Frontend. Its runtime behavior is provided by the OpenFrame Frontend Core library consumed by the application. Changes to rendering, props, or menu behavior should therefore be coordinated with the upstream library source and its published package version.
