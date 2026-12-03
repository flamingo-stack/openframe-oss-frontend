# Ui Info Section

The Ui Info Section module provides a reusable, labelled information card for detail views in OpenFrame. It renders a vertical list of stable rows, where each row pairs a secondary label with a leader line and a configurable value. Values can be plain text, an inline assignee picker, an inline ticket-status control, or arbitrary React content.

The module is implemented by the `openframe-frontend-core` artifact and consumed by this repository's web application. The source implementation is [`info-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/info-section.tsx).

## Module Role

Ui Info Section is a presentation and interaction boundary for compact record metadata. It deliberately keeps the row labels and layout owned by the section while allowing each value to select its own rendering and loading behavior.

Typical uses include:

- Showing ticket or device metadata in a detail surface.
- Linking a displayed value to another page.
- Showing a user or organization avatar beside a value.
- Editing an assignee without leaving the detail surface.
- Changing a ticket status inline.
- Embedding application-specific content in one row.
- Preserving the final layout while values are loading.

The component does not fetch data, manage row state, or define navigation destinations. Callers provide the complete `rows` array and the value-specific props.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Detail View Caller"] --> Section["InfoSection"]
    Section --> Caption["Optional Caption"]
    Section --> Rows["InfoSectionRow List"]
    Rows --> Label["Row Label"]
    Rows --> Leader["Leader Line"]
    Rows --> Loading["LoadingWhen Scope"]
    Loading --> Value["RowValue Dispatcher"]
    Value --> Text["TextValue"]
    Value --> Assignee["AssigneeDropdown"]
    Value --> Status["TicketStatusTag"]
    Value --> Custom["CustomValue"]
    Text --> Avatar["Optional SquareAvatar"]
    Text --> Link["Optional Button Link or Action"]
```

The section owns the outer structure and dispatches each discriminated value to a specialized renderer. Specialized controls remain responsible for their own interaction details and loading presentation.

## Component Model

### InfoSection

`InfoSection` is the public component. Its props are:

| Prop | Shape | Purpose |
| --- | --- | --- |
| `title` | `string` optional | Caption rendered above the card. |
| `rows` | `InfoSectionRow[]` | Ordered rows to render. |
| `loading` | `boolean` optional | Enables the section-wide loading scope. |
| `className` | `string` optional | Additional classes for the outer section. |

The component combines its `loading` prop with the ambient value returned by `useLoadingScope()`. This means a parent loading scope can control the section, or the caller can opt into loading directly through the prop.

### InfoSectionRow

Each row has three fields:

| Field | Shape | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable React key for the row. |
| `label` | `string` | Left-side label displayed as real copy. |
| `value` | `InfoSectionValue` | Discriminated value rendered on the right. |

Rows are rendered in the order supplied by the caller. A stable, meaningful `id` should be used because it becomes the React list key.

### InfoSectionValue

`InfoSectionValue` is a union of four value modes:

1. `InfoSectionTextValue` for a text value with optional presentation and navigation behavior.
2. `InfoSectionAssigneeValue` for an inline `AssigneeDropdown`.
3. `InfoSectionStatusValue` for a `TicketStatusTag`.
4. `InfoSectionCustomValue` for arbitrary React content.

The `type` discriminator is omitted or set to `text` for text values, and must be `assignee`, `status`, or `custom` for the other modes.

## Value Modes

### Text Values

`InfoSectionTextValue` represents a plain text value. It supports the following behavior:

- `text` is the displayed string and the fallback used for the native title tooltip.
- `imageSrc` optionally supplies a trailing avatar image.
- `imageFallback` supplies fallback initials or text when the image is absent or fails.
- `imageVariant` selects `round` or `square`, defaulting to `round`.
- `icon` supplies a leading React node.
- `onClick` renders the text as a compact link-style button with an action.
- `href` renders the text as a link. It takes precedence over `onClick`.
- `openInNewTab` requests a new-tab target when `href` is used.

Text is truncated within the value area and retains the complete value in its `title` attribute. When an image is requested, `SquareAvatar` receives the displayed text as its accessible `alt` value and uses either `imageFallback` or `text` as its fallback.

### Assignee Values

An assignee value has `type: 'assignee'` and otherwise reuses `AssigneeDropdownProps`. The section removes the discriminator before passing the remaining props to `AssigneeDropdown`.

If no `variant` is supplied, the section sets the dropdown variant to `compact`. Search and selection behavior are delegated to `AssigneeDropdown`; Ui Info Section only places the control in the row's value slot.

### Status Values

A status value has `type: 'status'` and otherwise reuses `TicketStatusTagProps`. The discriminator is removed before the props are passed to `TicketStatusTag`.

The status control becomes interactive when its supplied props, such as options and a selection callback, make it interactive. Status rendering, status styling, and status-specific loading behavior remain delegated to `TicketStatusTag`.

### Custom Values

A custom value has `type: 'custom'` and a `content` field containing a `ReactNode`. This supports badges, compound controls, or application-specific markup without requiring Ui Info Section to know the value's internal structure.

When the section is loading, string and number custom content is replaced with the shared text skeleton. Other React nodes are returned unchanged because the custom node is responsible for switching itself to a loading representation.

## Rendering Flow

```mermaid
flowchart LR
    Input["InfoSection Props"] --> Scope["Resolve Loading Scope"]
    Scope --> Map["Map Rows by Stable ID"]
    Map --> Frame["Render Label and Leader Line"]
    Frame --> Wrapper["Render LoadingWhen"]
    Wrapper --> Dispatch["Inspect Value Type"]
    Dispatch --> TextPath["Text or Default"]
    Dispatch --> AssigneePath["Assignee"]
    Dispatch --> StatusPath["Status"]
    Dispatch --> CustomPath["Custom"]
    TextPath --> TextOutput["Text, Action, Link, Icon, Avatar"]
    AssigneePath --> AssigneeOutput["Compact Assignee Picker"]
    StatusPath --> StatusOutput["Ticket Status Tag"]
    CustomPath --> CustomOutput["Caller React Node"]
```

For every row, the label and leader line are rendered outside the loading switch. The value is rendered inside `LoadingWhen`, so the section preserves its information architecture while the value control supplies an appropriate loading shape.

## Layout and Styling

The implementation defines a small set of layout classes:

- The root is a vertical flex column with a small gap between the caption and card.
- The optional title uses secondary text styling and a heading-sized text token.
- The card is a rounded, bordered surface with the design-system card background and padding tokens.
- Each row is a full-width, minimum-width-safe horizontal flex layout.
- The label does not shrink.
- The leader line grows to fill the space between the label and value.
- The value container is minimum-width-safe, horizontally aligned, and able to shrink.
- Text values use primary text styling and are truncated rather than overflowing the card.

The `className` prop is applied to the root container, allowing a caller to adjust placement or composition without replacing the module's internal row structure.

## Loading Behavior

Ui Info Section uses a structure-preserving loading model:

1. The section determines loading from its own `loading` prop or the nearest loading scope.
2. The root receives `aria-hidden` while loading.
3. The title, labels, and leader lines remain visible as real content.
4. Each value is wrapped by `LoadingWhen`.
5. Text values render `TextLineSkeleton` with the `h4` text style and a compact fixed width.
6. Assignee and status values are allowed to render their own control-specific loading states through the shared loading scope.
7. Custom string and number values use the text skeleton; arbitrary custom nodes remain under the custom node's control.

This approach prevents loading placeholders from changing row alignment or hiding the labels that explain the pending values.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: loading prop or parent scope
    Loading --> TextSkeleton: text value
    Loading --> ControlSkeleton: assignee or status value
    Loading --> CustomContent: custom non-text node
    TextSkeleton --> Ready: value available
    ControlSkeleton --> Ready: control value available
    CustomContent --> Ready: custom node resolves
```

## Interaction and Navigation

Text values have three mutually related display paths:

- With neither `href` nor `onClick`, the value is static text.
- With `onClick`, the value is rendered as a compact link-style button and invokes the callback.
- With `href`, the value is rendered as a link and takes precedence over `onClick`.

The link path preserves normal browser new-tab affordances. `openInNewTab` additionally requests that the link always open in a new tab. Ui Info Section does not transform or validate the destination; callers provide the URL.

Assignee and status values are interactive controls supplied by the shared frontend-core library. Their events and data contracts are passed through rather than intercepted by the section.

## Dependency Boundaries

```mermaid
flowchart TD
    InfoSection["InfoSection"] --> CoreLoading["Loading Scope Utilities"]
    InfoSection --> CoreButton["Button"]
    InfoSection --> CoreAvatar["SquareAvatar"]
    InfoSection --> CoreAssignee["AssigneeDropdown"]
    InfoSection --> CoreStatus["TicketStatusTag"]
    InfoSection --> CoreSkeleton["TextLineSkeleton"]
    InfoSection --> CoreClassNames["Class Name Utility"]
```

The implementation imports all of these dependencies from the same `openframe-frontend-core` artifact. No API client, store, route, or server endpoint is part of this module's implementation. Runtime data and mutations therefore belong to the caller or to the delegated controls.

## Usage Pattern

A caller should build rows from domain data and select the narrowest value mode that matches the UI requirement:

- Use a text value for read-only metadata.
- Add `href` for navigable metadata.
- Add `imageSrc` or `imageFallback` when identity context is useful.
- Use an assignee value when the user must search and select an assignee inline.
- Use a status value when the user must inspect or change ticket status inline.
- Use a custom value only when the existing modes cannot express the content.
- Set `loading` when the complete row data is not yet ready, while still providing the labels and row structure.

Because the component does not normalize domain data, callers should prepare display text, avatar fallbacks, control props, and stable row IDs before rendering.

## Accessibility Considerations

The implementation provides several accessibility-oriented behaviors:

- Loading sections are marked with `aria-hidden` while loading.
- Text values expose the full untruncated text through the `title` attribute.
- Avatar images use the text value as their alternative text.
- Link values retain standard browser navigation behavior.
- Labels remain present during loading, preserving context for the visible skeletons.
- Interactive assignee and status semantics are delegated to their dedicated controls.

The component does not add an explicit semantic list or description-list role. Consumers that need specialized semantics should consider the surrounding detail-view structure when placing the card.

## Maintenance Notes

- Preserve the `type` discriminator when adding a new value mode or changing dispatch behavior.
- Keep row IDs stable across renders to avoid unnecessary row remounts.
- Maintain the leader-line layout when changing value content so long values remain shrinkable.
- Keep loading behavior structure-preserving; replacing the entire card with a generic spinner would remove useful labels and alter layout.
- When changing delegated control props, verify the corresponding `AssigneeDropdown`, `TicketStatusTag`, and loading-scope contracts in the same frontend-core artifact.
- Keep the public source and artifact boundary clear: this repository consumes the implementation from `@flamingo-stack/openframe-frontend-core` rather than defining a duplicate local component.

## Summary

Ui Info Section is a compact, extensible detail-card primitive. It owns row composition, label-to-value alignment, value dispatch, and structure-preserving loading. It delegates identity rendering, assignee selection, status presentation, buttons, and skeleton details to shared frontend-core primitives, allowing detail views to remain consistent while supporting both read-only and inline-editable metadata.
