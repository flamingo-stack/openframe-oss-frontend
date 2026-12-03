# Features Policy Configuration Panel

The Features Policy Configuration Panel is a reusable client-side React component for displaying and editing permission policies grouped by category. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by this repository's web applications as a presentation layer: the host owns policy data and persists changes, while the panel owns responsive layout, expansion state, loading presentation, and bulk-selection state.

The implementation is provided by [`policy-configuration-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/policy-configuration-panel.tsx) in the OpenFrame frontend core library.

## Purpose And Scope

The panel presents a hierarchy of permission categories and their policies:

- Each category has an icon, name, configuration count, and expand or collapse control.
- Each policy has a display name, tool icon, and approval level.
- In edit mode, individual policy approval levels can be changed.
- On desktop-sized content areas, a category-level dropdown can apply one approval level to every policy in that category.
- During loading, categories remain visually stable while policy rows are withheld and controls are disabled.
- The component does not fetch data, define persistence, or apply permissions itself. Those responsibilities remain with the host callbacks and the policy-management feature that embeds the panel.

## Module Position In The System

The module is part of the `features` component family in `@flamingo-stack/openframe-frontend-core`. The frontend application consumes that library through the pinned package reference recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The library supplies the panel and the shared permission and approval-level types. The application supplies category data, edit-mode state, loading state, and callbacks that connect user actions to its own state or API layer.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] -->|"renders and configures"| Panel["PolicyConfigurationPanel"]
    Panel -->|"reads"| Types["Permission Types"]
    Panel -->|"uses"| Levels["Approval Level Controls"]
    Panel -->|"uses"| Ui["Shared UI Primitives"]
    Panel -->|"emits callbacks"| App
    App -->|"persists changes"| Backend["Application Policy Service"]
```

The backend service is shown as an application boundary rather than a documented endpoint. The panel source does not define a route or network request.

## Architecture Overview

`PolicyConfigurationPanel` is the public component. It renders one `CategorySection` per visible category. Each section renders zero or more `PolicyRow` instances when expanded and loaded. The category and policy rows use shared library components for approval-level controls, tool icons, buttons, dropdown menus, loading skeletons, and collapsible animation.

```mermaid
flowchart TD
    Panel["PolicyConfigurationPanel"] --> State["Expanded IDs and bulk levels"]
    Panel --> Loading["Loading switch"]
    Panel --> Category["CategorySection"]
    Category --> Header["Category header"]
    Category --> Collapse["Collapsible policy frame"]
    Collapse --> Policy["PolicyRow"]
    Policy --> Level["ApprovalLevelView"]
    Header --> Bulk["ApprovalLevelDropdown"]
    Header --> Tool["ToolIcon"]
    Policy --> Tool
    Category --> Skeleton["TextLineSkeleton"]
    Panel --> Scope["useLoadingScope"]
    Category --> Scope
```

### Public Component

`PolicyConfigurationPanel` accepts `PolicyConfigurationPanelProps`:

| Property | Type | Purpose |
| --- | --- | --- |
| `categories` | `PermissionCategory[]` | Category and policy data to render. |
| `editMode` | `boolean` | Selects read-only or editable approval-level presentation. |
| `onPolicyPermissionChange` | `(categoryId, policyId, level) => void` | Receives an individual policy change. |
| `onCategoryPermissionChange` | `(categoryId, level) => void` | Receives a bulk category change. |
| `loading` | `boolean` | Marks the panel as loading independently of the page loading scope. |
| `skeletonCount` | `number` | Number of placeholder category rows when loading with no categories. Defaults to `4`. |
| `className` | `string` | Additional class names for the outer frame. |

The callback arguments use identifiers from the supplied data. The panel does not infer policy relationships from `naturalKey` or `commandPattern`; it displays the policy name and forwards the category and policy identifiers selected by the user.

### Category Data

Each `PermissionCategory` contains:

- `id`, the stable category identifier.
- `name`, the visible category label.
- `icon`, an optional React node. The panel uses a shield icon when no icon is supplied.
- `policies`, the policies belonging to the category.

Each `PermissionPolicy` contains `id`, `name`, `naturalKey`, `commandPattern`, `toolName`, and `approvalLevel`. The panel uses `id`, `name`, `toolName`, and `approvalLevel` directly. `naturalKey` and `commandPattern` remain available to the host but are intentionally not rendered by the row.

## Component Interaction

The following sequence describes a single-policy edit. Persistence is deliberately outside the component.

```mermaid
sequenceDiagram
    participant Operator as Operator
    participant Panel as PolicyConfigurationPanel
    participant Row as PolicyRow
    participant Level as ApprovalLevelView
    participant Host as Host State
    Operator->>Panel: Opens a category
    Panel->>Row: Renders expanded policy rows
    Operator->>Level: Chooses an approval level
    Level->>Row: Calls onChange with the next level
    Row->>Panel: Forwards category ID, policy ID, and level
    Panel->>Host: Calls onPolicyPermissionChange
    Host-->>Panel: Supplies refreshed categories
    Panel-->>Operator: Displays the current level
```

## Rendering And State Model

### Expansion State

The panel stores expanded category identifiers in a `ReadonlySet<string>`. Clicking a category header toggles its identifier. The dedicated chevron button stops propagation before toggling, preventing an accidental second toggle from the header handler.

Expansion state is presentation state owned by the panel. Refreshing the `categories` prop does not inherently collapse the user's open categories. A category cannot be expanded while it is loading; its policy content remains collapsed and hidden until loading ends.

### Bulk Selection State

The panel stores the most recently selected bulk level per category in a record. Selecting a category-level option updates that record and calls `onCategoryPermissionChange` only when the selected value is a defined approval level. Clearing the dropdown removes the display value but does not call the bulk callback.

Bulk selections reset when `editMode` changes. This prevents a selection made in one mode from being displayed as if it were still applicable after switching between read-only and edit presentations.

### Loading State

The panel combines two loading sources:

1. The optional `loading` prop supplied by the host.
2. The shared `useLoadingScope` value supplied by the surrounding page.

When either source is active:

- Category rows are collapsed and inert.
- Category expansion controls are disabled.
- Bulk permission dropdowns are disabled.
- Policy rows are not rendered.
- Existing category names and icons remain visible when supplied.
- Missing category names and configuration counts use skeleton content.
- If no categories are supplied, `skeletonCount` placeholder rows are shown. The default is exposed as `POLICY_CONFIGURATION_PANEL_SKELETON_CATEGORIES`.

This approach keeps the panel's frame and category geometry stable while policy data is read.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Expanded: Category toggle
    Expanded --> Ready: Category collapse
    Ready --> Loading: Loading begins
    Expanded --> Loading: Loading begins
    Loading --> Ready: Loading ends
    Loading --> Loading: Refresh remains pending
```

## Responsive Layout

The component uses the library's content breakpoint named `content-md` rather than relying solely on the browser viewport.

| Area | Below `content-md` | At or above `content-md` |
| --- | --- | --- |
| Policy approval level | Stacks beneath the policy name. | Appears in a right-hand column. |
| Category bulk dropdown | Hidden. Policies must be edited individually. | Visible in the category header when `editMode` is enabled. |
| Policy tool icon | Can move beside the policy name in edit mode. | Remains in the leading icon tile. |
| Expand button | Uses the smaller compact padding. | Uses the larger desktop padding. |

The category-level column is fixed to `296px` at the desktop content breakpoint. The panel itself is an overflow-hidden, rounded, bordered card with the library's card and border tokens.

## Approval-Level Behavior

The panel supports the approval levels exposed by the shared approval-level module:

| Value | Display Label | Meaning |
| --- | --- | --- |
| `ALLOW` | Allow | Runs on its own and provides a summary afterward. |
| `ASK_USER` | Ask User | Asks the person at the computer first. |
| `ASK_TECHNICIAN` | Ask Technician | Requires technician approval before execution. |
| `DENY` | Restrict | Never runs. |

In read-only mode, `ApprovalLevelView` displays the level's icon and label. In edit mode, it displays the current label beside a segmented selector containing the available levels. The panel passes an accessible label that points to the policy name, allowing the selector to be associated with the relevant policy row.

The category dropdown uses the same approval-level metadata but presents it as a menu. It adds a `Clear Global Permission` item for removing the panel's local bulk-selection display state. Clearing does not undo a previously persisted backend change; the host determines how and when category-level changes are applied.

## Detailed Interaction Flows

### Expand A Category

```mermaid
flowchart TD
    Start["User activates category header"] --> ReadyCheck{"Category is loading?"}
    ReadyCheck -->|"Yes"| Ignore["Ignore activation"]
    ReadyCheck -->|"No"| Toggle["Toggle category ID in expanded set"]
    Toggle --> Animate["Animate height and opacity"]
    Animate --> Rows["Render or hide policy rows"]
```

The content wrapper uses a collapsible hook with a 300 millisecond duration. When collapsed, it also becomes invisible so hidden policy controls are removed from the tab order and accessibility tree.

### Apply A Category-Level Permission

```mermaid
flowchart TD
    Choose["User opens category permission menu"] --> Select["User selects an approval level"]
    Select --> Store["Store level for category display"]
    Store --> Callback["Call onCategoryPermissionChange"]
    Callback --> Refresh["Host updates policy state"]
    Refresh --> Render["Panel renders supplied data"]
```

The bulk dropdown is available only on desktop-sized content and in edit mode. Its click handler stops propagation so selecting a menu item does not expand or collapse the category.

### Change One Policy

```mermaid
flowchart TD
    PolicySelect["User selects level in policy row"] --> ApprovalView["ApprovalLevelView emits next level"]
    ApprovalView --> PanelForward["Panel forwards category and policy IDs"]
    PanelForward --> HostHandler["Host callback handles change"]
    HostHandler --> DataRefresh["Host supplies updated categories"]
```

The panel does not optimistically mutate the policy object. The visible policy level changes when the host supplies the corresponding updated data.

## Accessibility And Interaction Details

- Category expansion is available from the entire non-loading header row and from the explicit chevron button.
- The chevron button exposes `Expand` or `Collapse` through its accessible label.
- Policy names have stable generated IDs based on category and policy identifiers.
- Editable approval-level controls reference the associated policy name through `aria-labelledby`.
- Collapsed policy content uses `visibility: hidden` in addition to opacity and height transitions, removing inactive controls from keyboard navigation and the accessibility tree.
- Disabled loading controls do not respond to expansion or permission changes.
- Long category and policy names are truncated visually while retaining the full value in a title attribute.
- Tool and approval-level icons are marked as decorative where the surrounding text already communicates their meaning.

## Loading And Skeleton Contract

The loading presentation has two modes:

1. **Known categories:** the panel draws the category names and icons passed by the host, while the count and policy content remain loading placeholders.
2. **Unknown categories:** the panel creates `skeletonCount` empty category records, each with a default shield icon and placeholder text.

The default placeholder count is four. Hosts can set `skeletonCount` when their page normally contains a different number of category groups. A loading category is keyed by its array index because its placeholder identifier is intentionally empty.

The category section also marks each header with the loading-item metadata used by the shared loading scope. This lets page-level loading behavior recognize the same visual rows without requiring the panel to duplicate loading orchestration.

## Integration Example

The host supplies pure data and connects the callbacks to its own state or service layer:

```tsx
import { PolicyConfigurationPanel } from '@flamingo-stack/openframe-frontend-core';

export function PolicySettings({ categories, editMode, loading }) {
  return (
    <PolicyConfigurationPanel
      categories={categories}
      editMode={editMode}
      loading={loading}
      onPolicyPermissionChange={(categoryId, policyId, level) => {
        // Update or persist one policy in the host application.
        savePolicy(categoryId, policyId, level);
      }}
      onCategoryPermissionChange={(categoryId, level) => {
        // Apply the selected level to every policy in the category.
        saveCategoryPermission(categoryId, level);
      }}
    />
  );
}
```

The example illustrates the component contract only. The source does not define `savePolicy`, `saveCategoryPermission`, a route, or a particular persistence protocol; an application must provide those operations.

## Extension And Maintenance Guidance

When changing this module:

- Preserve the distinction between panel-owned presentation state and host-owned policy data.
- Keep loading as a single effective switch so page loading scopes and the explicit `loading` prop behave consistently.
- Route single-policy changes through `onPolicyPermissionChange` and category changes through `onCategoryPermissionChange` rather than mutating input objects.
- Preserve the responsive distinction between category bulk editing and per-policy editing.
- Keep approval-level labels, hints, icons, and tone classes sourced from the shared approval-level metadata.
- Treat `naturalKey` and `commandPattern` as host-facing policy metadata unless the product design explicitly requires displaying them.
- Update accessible labels and keyboard behavior when changing the row or selector structure.
- Verify loading, empty-category, read-only, edit-mode, mobile, desktop, expanded, and collapsed states after layout changes.

## Source And Ownership

The implementation belongs to the OpenFrame frontend core library rather than this application repository. Its source is pinned to the commit in the link below:

- [Policy Configuration Panel source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/policy-configuration-panel.tsx)

This repository consumes the component through `@flamingo-stack/openframe-frontend-core`. Application-specific data retrieval, authorization, persistence, routing, and error handling are outside the documented component boundary.
