# Info Section Ui

The Info Section Ui module provides a reusable, labelled information card for displaying record metadata in the OpenFrame frontend. It presents rows as a left-aligned label, a leader line, and a configurable value. Values can be plain text, an assignee picker, a ticket-status control, or arbitrary React content.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. Its implementation is maintained in the OpenFrame OSS Library:

- [Info Section source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/info-section.tsx)

## Purpose And Scope

Info Section Ui standardizes the presentation of compact, read-oriented details such as ticket metadata, customer information, device properties, and ownership. It also supports controlled inline editing for values whose controls are already supplied by the shared component library.

The component is responsible for:

- Arranging an optional caption and a bordered card.
- Rendering each row with a stable React key.
- Selecting a value renderer from a discriminated `type` field.
- Delegating assignee behavior to `AssigneeDropdown`.
- Delegating status presentation and interaction to `TicketStatusTag`.
- Supporting text links, click actions, icons, avatars, and custom content.
- Preserving the same row structure while values are loading.
- Applying shared design tokens and utility classes for spacing, color, typography, and borders.

It does not fetch data, manage row state, resolve assignees, or define ticket-status business rules. Those concerns remain with the caller and the delegated controls.

## Module Architecture

Info Section Ui is a presentational composition layer. The exported `InfoSection` component owns the card and row layout, while `RowValue` routes each value to the appropriate specialized renderer.

```mermaid
flowchart TD
    Consumer["Feature Or Page"] --> InfoSection["InfoSection"]
    InfoSection --> Row["Info Section Row"]
    Row --> LoadingWhen["LoadingWhen"]
    LoadingWhen --> RowValue["RowValue"]
    RowValue --> TextValue["TextValue"]
    RowValue --> Assignee["AssigneeDropdown"]
    RowValue --> Status["TicketStatusTag"]
    RowValue --> Custom["CustomValue"]
    TextValue --> Button["Button"]
    TextValue --> Avatar["SquareAvatar"]
    TextValue --> Icon["ArrowRightUpIcon"]
    TextValue --> Skeleton["TextLineSkeleton"]
    Assignee --> AssigneeProps["Assignee Dropdown Props"]
    Status --> StatusProps["Ticket Status Tag Props"]
```

### Runtime Ownership

The module is part of the shared OpenFrame frontend component library rather than an application-specific feature. The repository consumes that library through the pinned npm preview artifact shown in the repository ecosystem metadata. At runtime, the application supplies row data and callbacks, and the shared component renders the resulting card.

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Package["OpenFrame Frontend Core"]
    Package --> Info["Info Section Ui"]
    Info --> SharedControls["Shared UI Controls"]
    SharedControls --> Browser["Rendered Detail Card"]
```

## Public API

The file defines four exported value-related types, one row shape, the component props, and the `InfoSection` component.

### `InfoSectionProps`

`InfoSectionProps` configures the complete card:

| Property | Type | Purpose |
| --- | --- | --- |
| `title` | `string` optional | Caption rendered above the card, such as `Ticket Details`. |
| `rows` | `InfoSectionRow[]` | Ordered rows displayed inside the card. |
| `loading` | `boolean` optional | Forces all values into their loading presentation. |
| `className` | `string` optional | Additional classes applied to the outer container. |

The component also observes an ambient loading scope through `useLoadingScope`. Consequently, a parent loading scope can activate loading behavior without every caller passing `loading` explicitly.

### `InfoSectionRow`

Each row has the following shape:

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable key used by React when rendering the row list. |
| `label` | `string` | Left-side descriptive label. |
| `value` | `InfoSectionValue` | Right-side value configuration. |

Rows are rendered in the order supplied. The component does not sort, filter, or transform them.

### `InfoSectionValue`

`InfoSectionValue` is a discriminated union. The `type` property selects the renderer.

#### Text Values

A text value has an optional `type` of `text` and a required `text` string. It can additionally provide:

- `icon`: React content shown before the text.
- `imageSrc`: Image source for a trailing avatar.
- `imageFallback`: Fallback initials or text for the avatar.
- `imageVariant`: `square` or `round`, defaulting to `round`.
- `onClick`: Callback that makes the text an interactive button.
- `href`: Link destination. When present, it takes precedence over `onClick`.
- `openInNewTab`: Forces a link to use a new tab and adds an arrow-up-right icon.

When neither `href` nor `onClick` is supplied, the value is rendered as plain primary text. Long text is truncated and retains the complete text in a title attribute.

#### Assignee Values

An assignee value has `type: 'assignee'` and otherwise uses `AssigneeDropdownProps`. The module removes the discriminator before passing the remaining properties to `AssigneeDropdown` and defaults its variant to `compact` when the caller does not provide one.

This keeps assignee searching and selection behavior in the shared assignee control rather than duplicating it in Info Section Ui.

#### Status Values

A status value has `type: 'status'` and otherwise uses `TicketStatusTagProps`. The module removes the discriminator and passes the remaining properties to `TicketStatusTag`.

Status interaction is enabled by the props supplied to `TicketStatusTag`, typically including status options and a selection callback. Info Section Ui does not interpret or validate status values itself.

#### Custom Values

A custom value has `type: 'custom'` and a required `content: ReactNode`. This allows callers to insert a badge, compound control, formatted value, or another shared component while retaining the standard row layout.

## Rendering Flow

The following flow describes how props become rendered output.

```mermaid
flowchart TD
    Start["Receive InfoSection Props"] --> Scope["Read Ambient Loading Scope"]
    Scope --> Combine["Combine Scope With loading Prop"]
    Combine --> Root["Render Optional Title And Card"]
    Root --> MapRows["Map Rows In Supplied Order"]
    MapRows --> Label["Render Row Label"]
    Label --> Leader["Render Leader Line"]
    Leader --> ValueBox["Create Value Box"]
    ValueBox --> LoadingWhenNode["Enter LoadingWhen"]
    LoadingWhenNode --> Discriminate["Inspect value.type"]
    Discriminate --> TextPath["Text Renderer"]
    Discriminate --> AssigneePath["Assignee Renderer"]
    Discriminate --> StatusPath["Status Renderer"]
    Discriminate --> CustomPath["Custom Renderer"]
    TextPath --> Complete["Complete Row"]
    AssigneePath --> Complete
    StatusPath --> Complete
    CustomPath --> Complete
```

The outer element receives `aria-hidden` whenever loading is active. This prevents an incomplete loading representation from being treated as meaningful accessible content while the visual structure remains stable.

## Value Rendering Details

### Text Rendering

`TextValue` first renders an optional leading icon. It then chooses one of three presentations:

1. A text skeleton when the loading scope is active.
2. A compact link-style `Button` when `href` or `onClick` is present.
3. A plain `span` for non-interactive text.

For links, `href` takes precedence over `onClick`. The callback is only passed to `Button` when there is no `href`, preventing a link from accidentally executing the click callback instead of navigating. The `openInNewTab` option is passed through to `Button`, and the arrow-up-right icon visually communicates the forced new-tab behavior.

If either `imageSrc` or `imageFallback` is defined, `SquareAvatar` is rendered after the text. The avatar uses the text as its accessible `alt` value and uses the text as the fallback when an explicit fallback is not supplied.

### Assignee Rendering

`RowValue` strips `type` from an assignee value before spreading the remaining props into `AssigneeDropdown`. The default compact variant keeps the control aligned with the small row layout. Loading behavior is delegated to the control through the ambient loading scope.

### Status Rendering

Status values follow the same discriminator-removal pattern and are passed to `TicketStatusTag`. This allows the shared status component to preserve its own tag styling, options, and interaction contract.

### Custom Rendering

`CustomValue` returns arbitrary React content unchanged. There is one loading-specific accommodation: when the content is a string or number and loading is active, it renders the same text-line skeleton used for text values. Rich custom content remains responsible for its own loading representation.

## Loading Behavior

Info Section Ui uses two loading inputs:

- The explicit `loading` prop on `InfoSection`.
- The value returned by `useLoadingScope` from an enclosing loading context.

The effective state is the logical OR of those inputs. `LoadingWhen` wraps every row value, allowing child controls to participate in the shared loading contract. Labels, leader lines, row spacing, the title, and the card remain visible, so the loading layout preserves the page's information hierarchy instead of replacing the whole card with a generic block.

```mermaid
sequenceDiagram
    participant Parent as Parent Feature
    participant Section as InfoSection
    participant Scope as Loading Scope
    participant Loader as LoadingWhen
    participant Value as Row Value

    Parent->>Section: Pass rows and optional loading
    Section->>Scope: Read ambient loading state
    Scope-->>Section: Scope state
    Section->>Loader: Pass effective loading state
    Loader->>Value: Render value or loading representation
    Value-->>Section: Stable value box content
    Section-->>Parent: Card with labels and preserved row structure
```

The implementation uses the following loading representations:

| Value kind | Loading representation |
| --- | --- |
| Text | `TextLineSkeleton` with an inline `text-h4` line and fixed width. |
| Assignee | The loading behavior of `AssigneeDropdown`. |
| Status | The loading behavior of `TicketStatusTag`. |
| Custom string or number | The shared text-line skeleton. |
| Other custom React content | The supplied content, which must manage its own loading state if needed. |

## Layout And Styling

The layout is expressed through named class constants in the source:

- `INFO_SECTION_ROOT_CLASS` creates the vertical outer stack and title-to-card gap.
- `INFO_SECTION_TITLE_CLASS` styles the optional secondary caption.
- `INFO_SECTION_CARD_CLASS` creates the rounded, bordered card with the shared card background and internal padding.
- `INFO_SECTION_ROW_CLASS` aligns each row horizontally and prevents width overflow.
- `INFO_SECTION_LABEL_CLASS` keeps labels from shrinking and applies secondary text styling.
- `INFO_SECTION_LINE_CLASS` creates the flexible one-pixel leader line between label and value.
- `INFO_SECTION_VALUE_CLASS` aligns value content and allows it to shrink within the available width.

The value text uses the `text-h4` scale, while the optional title uses `text-h5`. Shared ODS design tokens provide border, card, primary-text, and secondary-text colors. The flex layout uses `min-w-0` and truncation so long values do not force the card beyond its container.

## Interaction And Accessibility

Info Section Ui supports several interaction patterns without changing the row structure:

- Text actions use the shared link-style `Button` component.
- Navigable text uses `href`, preserving native browser new-tab affordances unless `openInNewTab` is explicitly requested.
- Forced new-tab links display `ArrowRightUpIcon` with `aria-hidden` enabled because the link behavior is conveyed by the control itself.
- Avatars receive an `alt` value derived from the displayed text.
- Loading cards set `aria-hidden` while they are incomplete.
- Row keys come from caller-provided stable identifiers rather than array indexes.

The component does not add labels, keyboard behavior, or selection semantics to custom content. Custom controls must provide their own accessible names and interaction behavior.

## Data And Dependency Boundaries

```mermaid
flowchart TD
    DataSource["Feature Data And State"] --> RowModel["InfoSectionRow[]"]
    RowModel --> Section["InfoSection"]
    Section --> TextControl["Text And Link Presentation"]
    Section --> AssigneeControl["AssigneeDropdown"]
    Section --> StatusControl["TicketStatusTag"]
    Section --> CustomContent["Caller Supplied ReactNode"]
    TextControl --> DesignTokens["ODS Design Tokens"]
    AssigneeControl --> AssigneeLogic["Assignee Search And Selection"]
    StatusControl --> StatusLogic["Ticket Status Presentation And Selection"]
```

The direct implementation dependencies are:

- `cn` for combining the root class with an optional caller class.
- `ArrowRightUpIcon` for forced new-tab links.
- `TextLineSkeleton` for text-shaped loading states.
- `AssigneeDropdown` and `AssigneeDropdownProps` for assignee values.
- `Button` for interactive text values.
- `LoadingWhen` and `useLoadingScope` for loading coordination.
- `SquareAvatar` for optional trailing images.
- `TicketStatusTag` and `TicketStatusTagProps` for status values.

These dependencies are all resolved within `@flamingo-stack/openframe-frontend-core`. Info Section Ui composes their public contracts and does not replace their internal behavior.

## Usage Pattern

A caller typically constructs rows from application state and passes them to `InfoSection`. The following example illustrates the supported value variants without depending on application-specific data-fetching code:

```tsx
import { InfoSection } from '@flamingo-stack/openframe-frontend-core';

const rows = [
  {
    id: 'customer',
    label: 'Customer',
    value: {
      text: 'Acme Corporation',
      imageSrc: '/images/acme.png',
    },
  },
  {
    id: 'assignee',
    label: 'Assignee',
    value: {
      type: 'assignee',
      value: assignee,
      options: assigneeOptions,
      onSelect: handleAssigneeSelect,
    },
  },
  {
    id: 'status',
    label: 'Status',
    value: {
      type: 'status',
      status: ticketStatus,
      options: statusOptions,
      onSelect: handleStatusSelect,
    },
  },
  {
    id: 'documentation',
    label: 'Documentation',
    value: {
      text: 'Open documentation',
      href: documentationUrl,
      openInNewTab: true,
    },
  },
];

<InfoSection title="Ticket Details" rows={rows} loading={isLoading} />;
```

The exact fields accepted by assignee and status values are inherited from `AssigneeDropdownProps` and `TicketStatusTagProps`. Callers should use the versions exported by the installed shared library rather than duplicating those types locally.

## Extension Guidance

When adding a new value kind, keep the existing discriminated-union pattern:

1. Define a value interface with a unique `type` literal.
2. Add it to `InfoSectionValue`.
3. Add a branch to `RowValue`.
4. Remove the discriminator before passing props to the delegated control.
5. Decide how the new value participates in `LoadingWhen`.
6. Preserve the existing value-box alignment and truncation behavior.
7. Add an accessible loading and interaction strategy.

Avoid putting data fetching, domain-specific transformations, or status interpretation into this component. Those responsibilities belong in the feature layer or in the specialized shared control.

## Operational Considerations

- **Stable identity:** `row.id` must be stable and unique within the supplied rows to avoid React reconciliation issues.
- **Long values:** Text values are truncated visually. The title attribute preserves the full plain-text value for pointer users.
- **Responsive width:** The value area is allowed to shrink, but custom content should also respect available width.
- **Loading consistency:** Prefer the loading scope when multiple nested controls need to transition together.
- **Link precedence:** Supplying both `href` and `onClick` intentionally results in link behavior.
- **Avatar fallback:** Providing `imageFallback` without `imageSrc` still causes an avatar to render.
- **Custom accessibility:** Custom nodes are not modified, so their accessible names and states are the caller's responsibility.

## Summary

Info Section Ui is a small but flexible composition primitive for detail cards. Its core design is a stable row structure combined with a discriminated value model. Shared controls handle specialized behavior, while Info Section Ui handles layout, value dispatch, loading coordination, and consistent presentation. This separation makes the component suitable for read-only metadata as well as inline assignee and status workflows across OpenFrame frontend features.
