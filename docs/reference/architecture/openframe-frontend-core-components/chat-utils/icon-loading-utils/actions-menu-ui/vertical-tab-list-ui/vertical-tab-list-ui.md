# Vertical Tab List Ui

The Vertical Tab List Ui module provides an accessible, responsive list for navigating between sentence-length content panels. It is published by the OpenFrame frontend core library and consumed at runtime by applications such as `apps/web` in this repository. The component can render the same tab model as either links on narrow layouts or ARIA tabs beside a panel on wider layouts.

Source implementation: [vertical-tab-list.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/vertical-tab-list.tsx).

## Purpose and Scope

Vertical Tab List Ui solves four related presentation problems:

- Displays a vertical sequence of tab rows with labels, icons, avatars, or custom row content.
- Keeps the active row visually connected to the content panel with an accent border and background.
- Provides keyboard navigation through `ArrowUp`, `ArrowDown`, `Home`, and `End`.
- Supports loading placeholders and optional timed auto-advance without changing the caller's tab data.
- Uses the same tab definitions as links below the content `lg` breakpoint when each tab has an `href`, avoiding a panel layout that does not fit on narrow screens.

The module is presentational. The parent owns the selected tab and supplies `onTabChange`; the component does not fetch panel data or render the panel itself.

## Architecture Overview

Vertical Tab List Ui is implemented as a single public component supported by a small set of local helpers and shared library primitives.

```mermaid
flowchart LR
    App["Embedding application"] --> Props["VerticalTabListProps"]
    Props --> List["VerticalTabList"]
    List --> Content["RowContent"]
    List --> Skeleton["VerticalTabListSkeleton"]
    List --> LinkMode["Responsive link rows"]
    List --> TabMode["ARIA tab rows"]
    Content --> TabItem["TabItem data"]
    Content --> ButtonStyles["Button tab-row styles"]
    Skeleton --> LoadingScope["Loading scope and LoadingItems"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    TabMode --> Panel["Caller-owned tab panel"]
```

### Component Responsibilities

| Component or type | Responsibility |
| --- | --- |
| `VerticalTabList` | Coordinates responsive rendering, active state, keyboard navigation, loading, and auto-advance state. |
| `VerticalTabListProps` | Defines the controlled input contract for tabs, selection, panel linkage, loading, rows, and styling. |
| `TabAutoAdvance` | Describes the timer duration and whether the progress animation is playing. |
| `VerticalTabRows` | Customizes loading row count, loading avatars, and label rendering. |
| `RowContent` | Draws the active-row layer, optional progress line, leading visual, and label content. |
| `VerticalTabListSkeleton` | Preserves the list shape while tab data is loading. |
| `TabItem` | Supplies each row's identity, label, visual content, optional badge metadata, and optional narrow-layout destination. |

## Package and Dependency Context

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend application consumes that artifact through the pinned package URL recorded for this repository. The component also uses shared primitives from the same library:

- The `next-link` embed shim renders narrow-layout destinations without coupling the component directly to a router implementation.
- `cn` combines conditional class names.
- `TextLineSkeleton` supplies responsive text placeholders.
- `Button` supplies the tab-row button contract and shared button styling.
- `LoadingItems` and `useLoadingScope` coordinate explicit and inherited loading state.
- `TabItem` supplies the tab data shape, including `id`, `label`, optional `icon` or `avatar`, and optional `href`.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["OpenFrame frontend core package"]
    CorePackage --> VerticalModule["Vertical Tab List Ui"]
    VerticalModule --> LinkShim["Next link embed shim"]
    VerticalModule --> SharedUi["Button and loading primitives"]
    VerticalModule --> TabContract["TabItem contract"]
```

The implementation does not own the panel component, the panel's data loading, URL selection, or application routing policy. Those remain application responsibilities.

## Public API

### `VerticalTabListProps`

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `tabs` | `TabItem[]` | Yes | Ordered rows to render. An empty array produces an empty list and no keyboard target. |
| `activeTab` | `string` | Yes | Controlled identifier of the open row. It may temporarily be absent from `tabs`; the first available tab becomes the keyboard entry point. |
| `onTabChange` | `(tabId: string) => void` | Yes | Called after a click or supported keyboard movement. |
| `label` | `string` | No | Accessible name applied to the navigation and tab list. |
| `panelId` | `string` | No | Identifies the single panel controlled by the rows and enables generated tab IDs. |
| `autoAdvance` | `TabAutoAdvance` | No | Enables the active row's progress animation and controls its duration and play state. |
| `loading` | `boolean` | No | Explicitly displays skeleton rows. Defaults to `false`. |
| `rows` | `VerticalTabRows` | No | Customizes skeleton count, skeleton avatar, and label rendering. |
| `className` | `string` | No | Adds caller-provided classes to the rendered list containers. |

### `TabAutoAdvance`

| Property | Type | Description |
| --- | --- | --- |
| `durationMs` | `number` | CSS animation duration for the active row's bottom progress line. |
| `playing` | `boolean` | Runs the progress line when `true`; pauses it when `false`. |

Changing `activeTab` starts a new run for that tab. The component tracks a run count per tab so the progress element receives a new key and its fill animation restarts whenever the row opens.

### `VerticalTabRows`

| Property | Type | Description |
| --- | --- | --- |
| `skeletonCount` | `number` | Number of loading rows. Defaults to the number of tabs. |
| `skeletonAvatar` | `ReactNode` | Visual placeholder shown before each loading label. |
| `render` | `(tab?: TabItem) => ReactNode` | Renders custom labels. It receives a tab for loaded rows and no tab for skeleton rows. |

## Rendering Modes

The component derives `links` only when there is at least one tab and every tab has an `href`. In that case, both representations are rendered in the document:

1. A navigation containing link rows is visible below the content `lg` breakpoint.
2. An ARIA tab list is visible from the content `lg` breakpoint upward.
3. CSS switches visibility rather than moving content after hydration, which keeps the responsive transition stable.

If any tab lacks an `href`, only the tab-list representation is rendered. This prevents a mixed list from presenting some rows as page links and others as panel controls.

```mermaid
flowchart TD
    Start["Receive tabs"] --> HasTabs{{"At least one tab?"}}
    HasTabs -->|"No"| Empty["Render empty tab list"]
    HasTabs -->|"Yes"| AllLinks{{"Does every tab have href?"}}
    AllLinks -->|"No"| Tabs["Render ARIA tab list"]
    AllLinks -->|"Yes"| Responsive["Render links and ARIA tabs"]
    Responsive --> Narrow["Narrow layout shows links"]
    Responsive --> Wide["Wide layout shows tabs"]
```

Each active row uses `data-state="active"`, while the row's decorative layer fades between visible and hidden states. The row's own accent line is drawn over the list's neutral border.

## Interaction and Accessibility

### Keyboard Navigation

The tab list has `role="tablist"` and `aria-orientation="vertical"`. Only the entry row has `tabIndex={0}`; all other rows use `tabIndex={-1}`. The entry is the active row when it exists, otherwise the first tab.

Supported keys are relative to the current entry:

| Key | Result |
| --- | --- |
| `ArrowDown` | Selects the next row, wrapping to the first row. |
| `ArrowUp` | Selects the previous row, wrapping to the last row. |
| `Home` | Selects the first row. |
| `End` | Selects the last row. |

The handler prevents the browser's default action, calls `onTabChange`, then focuses the corresponding tab element. Unsupported keys are left untouched.

```mermaid
sequenceDiagram
    participant User as User
    participant List as Vertical Tab List Ui
    participant Parent as Parent state
    participant Panel as Tab panel
    User->>List: Press ArrowDown, ArrowUp, Home, or End
    List->>List: Resolve target index and prevent default
    List->>Parent: Call onTabChange(nextTabId)
    List->>List: Focus target tab row
    Parent->>List: Re-render with new activeTab
    Parent->>Panel: Render or update selected content
```

### ARIA Relationships

When `panelId` is provided, each tab receives an ID generated by `verticalTabId(panelId, tabId)`, following the pattern `panelId-tab-tabId`. The caller can use that ID as the panel's `aria-labelledby` value. Each row also exposes:

- `role="tab"`
- `aria-selected` based on `activeTab`
- `aria-controls={panelId}` when a panel ID is available
- The supplied list label through `aria-label`

The component does not generate the panel or apply `role="tabpanel"`; the caller must apply those attributes to the controlled panel.

## Loading Behavior

Loading is active when either the explicit `loading` prop is true or an enclosing loading scope reports loading. In that state, the component renders `VerticalTabListSkeleton` instead of interactive rows.

The skeleton preserves the list's border and tab-row styling. By default, each row contains responsive text skeletons with three lines in a narrow list, two lines from 480 pixels, and one line from 720 pixels. A custom `rows.render()` can replace those text skeletons, and `rows.skeletonAvatar` can provide the leading placeholder.

Skeleton rows are marked `aria-hidden`, so incomplete loading content is not exposed as interactive navigation. Loading row count is `rows.skeletonCount` when provided, otherwise `tabs.length`.

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> Loading: explicit loading or loading scope
    Loading --> Reading: loading ends
    Reading --> Active: tabs rendered
    Active --> Active: tab selection changes
    Active --> Loading: data becomes unavailable
```

## Auto-Advance Behavior

Auto-advance is a visual timing contract rather than an internal timer. The caller controls `activeTab` and should advance it after the desired duration. Vertical Tab List Ui displays the current row's elapsed interval as a two-pixel accent line along the row's bottom edge.

Behavior details:

- The line is shown only when `autoAdvance` exists and the row has opened at least once.
- The animation duration is `autoAdvance.durationMs`.
- The animation runs only while the row is active and `playing` is true.
- Changing `playing` pauses or resumes the CSS animation without resetting its current position.
- Selecting another row increments its run value and restarts that row's animation.
- Reduced-motion users do not receive the animated progress effect because the progress line is hidden under `motion-reduce`.

This separation lets an application pause auto-advance when the page is hidden, when a user interacts with the list, or when a demo is not ready to move forward.

## Data and Event Flow

The component follows a controlled state flow. It stores only presentation bookkeeping for animation restarts; selection remains in the parent.

```mermaid
flowchart LR
    Data["TabItem[] and activeTab"] --> Render["VerticalTabList render"]
    Render --> Entry["Derive keyboard entry"]
    Render --> Rows["Render row content"]
    User["Click or keyboard input"] --> Change["onTabChange(tabId)"]
    Change --> Owner["Parent updates activeTab"]
    Owner --> Data
    Rows --> PanelLink["aria-controls and href relationship"]
    Data --> Loading["Loading state"]
    Loading --> Skeleton["Responsive skeleton rows"]
```

The `runs` state contains the last open tab, a total run count, and the most recent run number for each tab. When the controlled `activeTab` changes, the component schedules an update during render so the newly opened row can receive a fresh animation key. This state does not replace or compete with the parent's selected-tab state.

## Layout and Styling Contract

The implementation uses a small set of stable layout conventions:

- The outer list is a full-width vertical flex column with a neutral left border.
- Active rows add a two-pixel accent border and card-colored background.
- Row labels can occupy multiple lines and retain the full sentence rather than truncating it.
- A tab's `avatar` takes precedence over its `icon`; a label is used when neither visual is present.
- Link rows use the shared `tabRow` button-kind classes so link and button presentations remain visually consistent.
- The component accepts a `className`, but callers should preserve the list's width and border behavior when overriding layout classes.

## Usage Pattern

A parent supplies a stable tab model and controls the selected ID. The panel is rendered separately and references the generated tab ID when `panelId` is supplied.

```tsx
const tabs = [
  { id: 'overview', label: 'Overview', href: '/overview' },
  { id: 'activity', label: 'Activity', href: '/activity' },
];

<VerticalTabList
  tabs={tabs}
  activeTab={activeTab}
  onTabChange={setActiveTab}
  label="Device sections"
  panelId="device-panel"
  autoAdvance={{ durationMs: 5000, playing: isPlaying }}
/>
```

The example illustrates the public contract only. The application remains responsible for defining `activeTab`, updating it in response to `onTabChange`, and rendering the corresponding panel.

## Failure Modes and Edge Cases

- **Active ID is missing:** The first available tab becomes the focus entry, but no row is marked active unless the parent supplies a matching ID.
- **No tabs:** No keyboard target is available. The component still renders the structural tab list when not loading.
- **Mixed `href` values:** The component uses tab mode only, avoiding a partially linked responsive navigation.
- **Loading with no tabs:** The default skeleton count is zero; provide `rows.skeletonCount` when the expected number of rows is known before tab data arrives.
- **Missing `panelId`:** Rows remain usable, but generated IDs and `aria-controls` are omitted. Supply a panel ID when the list controls a named panel.
- **Reduced motion:** The active-row transition is disabled and the auto-advance fill line is hidden for reduced-motion users.
- **Auto-advance responsibility:** The component does not change `activeTab` after `durationMs`; the caller must implement the selection progression.

## Maintenance Notes

When changing this module, preserve the following invariants:

1. Keep selection controlled through `activeTab` and `onTabChange`.
2. Keep the link and tab renderings semantically distinct while allowing the responsive CSS switch.
3. Keep keyboard focus movement synchronized with the selected target.
4. Preserve the `aria-selected`, `aria-controls`, and generated tab ID relationships.
5. Keep loading rows non-interactive and hidden from assistive technology until real tabs are available.
6. Respect reduced-motion behavior for both active-row transitions and auto-advance visuals.

For implementation-level changes, consult the [source component](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/vertical-tab-list.tsx) and keep application-specific panel behavior in the consuming application rather than adding it to this shared UI module.
