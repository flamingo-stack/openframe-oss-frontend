# Chat Mingo Info Card

The Chat Mingo Info Card module provides a compact, reusable record or entity card for Mingo chat surfaces. It renders a leading avatar or icon, a title, an optional description, an optional status pill, and an optional trailing action. The card can be static, navigable, or clickable, while preserving valid phrasing-only markup for cards rendered inside chat message paragraphs.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The source of truth is [`mingo-info-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-info-card.tsx).

## Purpose and Scope

Chat Mingo Info Card centralizes the visual and interaction contract for compact Mingo records. It is designed for contexts where a record link may be embedded directly in a chat message, as well as contexts where the same card is rendered by an entity-card dispatcher outside a conversation.

The module is responsible for:

- Rendering a consistent card frame with media, text, status, and trailing controls.
- Supporting image avatars with an initials fallback when an image fails to load.
- Supporting icon-based leading media when no image is available.
- Exposing navigation through an anchor or an in-place action through a button.
- Rendering either host-provided actions or a grouped overflow menu.
- Resolving loading state from both a local prop and the ambient loading scope.
- Keeping the card and skeleton composed entirely of phrasing-content elements.

The module does not fetch records, decide which action belongs to a record type, or own chat transport state. Those responsibilities remain with the host, entity-card dispatch, loading infrastructure, and chat modules that supply the card's props.

## Architecture Overview

Chat Mingo Info Card is a presentation boundary around shared UI primitives and a small action context. The public card coordinates state selection and chooses the content-region element; private helpers render media and loading geometry.

```mermaid
flowchart LR
    Host["Chat or entity-card host"] --> Provider["MingoInfoCardActionProvider"]
    Host --> Card["MingoInfoCard"]
    Provider --> Context["Action context"]
    Card --> Context
    Card --> Media["Card media"]
    Card --> Skeleton["MingoInfoCardSkeleton"]
    Card --> Shared["Shared UI primitives"]
    Shared --> Image["Image and Link shims"]
    Shared --> Actions["Actions menu and Button"]
    Shared --> Loading["Loading scope and skeletons"]
    Shared --> Styling["Tag variants and class utilities"]
```

### Module Boundaries

| Boundary | Responsibility | Main API |
| --- | --- | --- |
| Card presentation | Builds the card frame and content region | `MingoInfoCard` |
| Host action override | Supplies one trailing action for an external host | `MingoInfoCardActionProvider` |
| Action contract | Describes the icon, accessible label, and callback | `MingoInfoCardAction` |
| Status contract | Describes status text and tag palette | `MingoInfoCardStatus` |
| Navigation contract | Describes the card's anchor behavior | `MingoInfoCardAnchorProps` |
| Loading presentation | Matches loaded card geometry while data is unavailable | `MingoInfoCardSkeleton` |

## Public API

### MingoInfoCard

`MingoInfoCard` accepts `MingoInfoCardProps` and returns the complete card. Its content region is selected according to this precedence:

1. `loading` or an active loading scope renders the skeleton.
2. `anchorProps` renders the content region as a link.
3. `onClick` renders the content region as a button.
4. Neither interaction prop renders a non-interactive content region.

The trailing control is selected independently:

- A provided action from `MingoInfoCardActionProvider` takes precedence over `menuGroups`.
- Non-empty `menuGroups` render an overflow menu when no provider action is present.
- With neither, the trailing control is omitted.

This separation keeps the main content action independent from the trailing control. In particular, the overflow or host action is not nested inside the navigation anchor or content button.

### MingoInfoCardProps

| Property | Type | Behavior |
| --- | --- | --- |
| `title` | `ReactNode` | Primary title. It uses the shared heading treatment and truncates overflow. |
| `description` | `ReactNode` | Optional secondary line. It is omitted when not supplied and truncates overflow. |
| `imageSrc` | `string` | Optional leading image. It takes precedence over `icon`. |
| `imageAlt` | `string` | Image alternative text and initials-fallback source. |
| `icon` | `ReactNode` | Optional glyph inside the leading media box, used only when `imageSrc` is absent. |
| `status` | `MingoInfoCardStatus` | Optional status pill. The default variant is `success`. |
| `menuGroups` | `ReadonlyArray<ActionsMenuGroup>` | Overflow-menu groups. An empty or omitted array hides the menu. |
| `menuAriaLabel` | `string` | Accessible overflow-trigger label. Defaults to `More actions`. |
| `anchorProps` | `MingoInfoCardAnchorProps` | Makes the main content region navigable. It takes precedence over `onClick`. |
| `onClick` | `() => void` | Makes the main content region a button when `anchorProps` is absent. |
| `loading` | `boolean` | Requests the loading skeleton. It is combined with the ambient loading scope. |
| `className` | `string` | Appends classes to the root card or skeleton. |

### MingoInfoCardAnchorProps

`MingoInfoCardAnchorProps` contains the navigation data passed to the link shim:

- `href` is required.
- `target` supports `_blank`.
- `rel` is optional.
- `onClick` can observe or handle the anchor event.

The anchor occupies only the main content region. The trailing action remains a sibling, preserving valid interactive-element nesting.

### MingoInfoCardStatus

`MingoInfoCardStatus` contains a React node `label` and an optional tag `variant`. The label is rendered in an uppercase, truncated pill. If no variant is supplied, the card uses the shared `success` palette.

### MingoInfoCardAction

`MingoInfoCardAction` describes a host-specific replacement for the overflow menu:

- `icon`: the rendered trailing control icon.
- `label`: the accessible name of the trailing button.
- `onClick`: the callback invoked by the trailing button.

### MingoInfoCardActionProvider

`MingoInfoCardActionProvider` places one `MingoInfoCardAction` in React context. This is useful when an external host decides the action after entity-card dispatch, such as replacing the overflow menu with a detach action for an attached record.

The provider does not alter the card's main content behavior. It only changes the trailing-control choice.

## Rendering and Interaction Flow

```mermaid
flowchart TD
    Start["Receive card props"] --> Scope["Read loading scope"]
    Scope --> LoadingCheck{{"Loading active?"}}
    LoadingCheck -->|"Yes"| RenderSkeleton["Render span-only skeleton"]
    LoadingCheck -->|"No"| ReadAction["Read action context"]
    ReadAction --> MediaCheck["Choose image, icon, or no media"]
    MediaCheck --> ContentCheck{{"Anchor supplied?"}}
    ContentCheck -->|"Yes"| RenderAnchor["Render link content region"]
    ContentCheck -->|"No"| ClickCheck{{"Click handler supplied?"}}
    ClickCheck -->|"Yes"| RenderButton["Render button content region"]
    ClickCheck -->|"No"| RenderStatic["Render static content region"]
    RenderAnchor --> Trailing["Choose host action, menu, or none"]
    RenderButton --> Trailing
    RenderStatic --> Trailing
    Trailing --> Complete["Render complete card"]
```

### Content Region Selection

The content region combines the leading media, text column, and status pill. It owns the card's flexible width and the divider before the trailing control. Interactive content receives hover, focus, and active-state styling.

The implementation intentionally gives `anchorProps` priority over `onClick`. This prevents ambiguous behavior when a host supplies both navigation and a click callback. The anchor's own optional click handler remains available through `anchorProps.onClick`.

### Trailing Control Selection

The action context is checked before `menuGroups`. Consequently, a provider action suppresses the overflow menu even when menu groups are also supplied. This allows a host to replace generic record actions with a context-specific action without changing the card's main content props.

The trailing button uses a shared fixed footprint. The overflow trigger uses `menuAriaLabel`, defaulting to `More actions`; a provider action uses the action's own `label`.

## Media and Status Behavior

```mermaid
flowchart LR
    Props["Media props"] --> ImageCheck{{"imageSrc present?"}}
    ImageCheck -->|"Yes"| ImageFrame["Image with initials fallback"]
    ImageFrame --> ErrorCheck{{"Image load fails?"}}
    ErrorCheck -->|"Yes"| Initials["Show personInitials(imageAlt)"]
    ErrorCheck -->|"No"| ImageVisible["Show image"]
    ImageCheck -->|"No"| IconCheck{{"icon present?"}}
    IconCheck -->|"Yes"| IconFrame["Show boxed icon"]
    IconCheck -->|"No"| NoMedia["Render no leading media"]
    ImageVisible --> Text["Title and description"]
    Initials --> Text
    IconFrame --> Text
    NoMedia --> Text
    Text --> StatusCheck{{"status present?"}}
    StatusCheck -->|"Yes"| Status["Render shared tag variant"]
    StatusCheck -->|"No"| Finish["Finish content region"]
    Status --> Finish
```

### Image Media

When `imageSrc` is present, the card renders a 40-pixel image frame and an initials layer behind it. The initials are derived from `imageAlt`, with `?` as the final fallback. If the image emits an error, its display is hidden so the already-rendered initials layer becomes visible.

The image uses the shared avatar size constant, border, rounded corners, object-cover behavior, and the unoptimized image-shim mode used by the component. The image alternative text is `imageAlt` when supplied, otherwise an empty string.

### Icon Media

When there is no `imageSrc` but an `icon` is supplied, the card renders the icon in a 40-pixel bordered box. The icon itself is constrained to a 24-pixel inner area and inherits the surrounding text color through the icon system.

When neither image nor icon is provided, the leading media region is omitted and the text column expands into the available space.

### Status

The status pill reuses the shared tag palette rather than defining card-specific colors. This keeps status semantics aligned with the rest of the UI. The card uses a span-based wrapper so the status remains valid inside the card's phrasing-only structure.

## Loading Behavior

The card combines two loading sources:

```text
loading = useLoadingScope() || loadingProp
```

If either source is active, the component returns `MingoInfoCardSkeleton` before rendering normal content. The skeleton mirrors the loaded card's broad geometry:

- A 40-pixel leading media placeholder.
- A flexible title line and shorter description line.
- A trailing status or control placeholder.
- The same card border, background, spacing, radius, and overflow treatment.

The skeleton accepts the caller's `className`, allowing a host to preserve layout-specific sizing while data is loading.

## Markup and Accessibility Design

The component is intentionally span-only at its block boundary. The source comments explain that record links can be replaced in place inside a chat message paragraph. Therefore, the card uses `span`, `a`, `img`, and `button` elements rather than block containers such as `div`.

This design has several consequences:

- The root card is a `span` with flex display classes.
- Static content is a `span`.
- Navigation uses a sibling `a` element for the main region.
- Clickable content uses a button supplied by the shared button primitive.
- Trailing controls are siblings rather than descendants of the anchor or main button.
- The skeleton uses span-compatible skeleton primitives.

Interactive affordances include explicit accessible labels for both trailing-control paths. The main content button receives its interaction semantics from the shared `Button` primitive, while the link receives its navigation semantics from the shared link shim.

## Dependencies and Integration

The implementation is assembled from the OpenFrame OSS Library's shared foundations:

| Dependency area | Usage in Chat Mingo Info Card |
| --- | --- |
| Image and link shims | Render media and navigation consistently across embedded and application hosts. |
| Component sizing | Supplies the shared medium avatar size. |
| Class utility | Merges conditional classes for the card, status, and skeleton. |
| Formatting utility | Computes initials for failed-image fallback. |
| Icon library | Supplies the overflow glyph and accepts host-provided icons. |
| Loading primitives | Provides loading-scope state and skeleton line components. |
| Actions menu | Renders grouped overflow actions. |
| Button primitive | Renders the main click target and trailing controls. |
| Tag primitive | Supplies the status color variants. |

At runtime, the frontend application supplies record-specific data and host decisions. The related chat entity-card and Mingo chat modules in the module tree are integration neighbors, but Chat Mingo Info Card itself remains a focused rendering component rather than a chat-state or transport module.

## Data Flow Across the Frontend

```mermaid
sequenceDiagram
    participant Host as Chat or entity-card host
    participant Card as MingoInfoCard
    participant Scope as Loading scope
    participant UI as Shared UI primitives
    participant User as User
    Host->>Card: Provide title, media, status, and actions
    Card->>Scope: Read ambient loading state
    Scope-->>Card: Loading active or inactive
    alt Loading active
        Card->>UI: Render skeleton primitives
        UI-->>User: Show placeholder card
    else Content available
        Card->>UI: Render media, text, tag, and control
        UI-->>User: Show interactive or static card
        User->>UI: Activate content or trailing action
        UI-->>Host: Invoke navigation or callback
    end
```

The card does not transform or persist the record data. A host owns the data lifecycle and passes the current presentation values into the component. User interactions flow back through the supplied anchor callback, main `onClick`, provider action callback, or menu-group handlers.

## Integration Guidance

Use the card as a leaf presentation component when a host already knows the record's display data. A typical integration should:

1. Supply a stable `title` and, when useful, a `description`.
2. Prefer `imageSrc` for person or organization imagery and provide `imageAlt` for accessible text and fallback initials.
3. Use `icon` for records represented by a glyph rather than an image.
4. Provide `anchorProps` for navigation and use `onClick` only for in-place actions.
5. Use `MingoInfoCardActionProvider` when a host needs to replace generic menu actions with one contextual trailing action.
6. Pass `loading` when the host owns the loading condition, or rely on the loading scope when the card is inside a loading boundary.
7. Keep action labels meaningful because they become button accessible names.

Example usage:

```tsx
<MingoInfoCard
  title={record.name}
  description={record.subtitle}
  imageSrc={record.avatarUrl}
  imageAlt={record.name}
  status={{ label: 'Online' }}
  anchorProps={{ href: record.href }}
/>
```

Example with a host-specific trailing action:

```tsx
<MingoInfoCardActionProvider
  action={{
    icon: <DetachIcon size={20} />,
    label: 'Detach',
    onClick: detachRecord,
  }}
>
  <MingoInfoCard title={record.name} icon={<RecordIcon size={24} />} />
</MingoInfoCardActionProvider>
```

These examples describe the public contracts shown by the supplied source. The exact icon and record types are selected by the consuming host.

## Edge Cases and Invariants

- `imageSrc` wins over `icon`; the icon is ignored when an image source is present.
- A failed image does not remove the card or replace its layout; it reveals the initials fallback.
- An empty `menuGroups` array does not render an overflow trigger.
- A provider action suppresses `menuGroups`.
- `anchorProps` wins over `onClick` for the main content region.
- The trailing control remains outside the main anchor or button.
- A missing image and icon produce a text-only card rather than an empty media box.
- A missing description produces no empty secondary line.
- A missing status produces no status slot in the content region.
- Loading takes precedence over all loaded-content and interaction rendering.
- The shared tag variant defaults to `success` when status is present without an explicit variant.
- The root `className` is applied to either the loaded card or the loading skeleton.

## Maintenance Considerations

Changes to this module should preserve the following contracts:

- Keep the phrasing-only element structure because cards may be inserted inside paragraphs.
- Do not nest the trailing button or menu trigger inside the main link or button.
- Preserve action precedence so host-specific actions remain authoritative.
- Reuse shared tag, button, loading, and sizing primitives instead of duplicating their styles.
- Maintain accessible labels for every trailing action.
- Keep the loaded card and skeleton geometrically aligned to avoid layout shifts.
- Preserve image-error fallback behavior when changing image rendering.

The implementation belongs to the OpenFrame OSS Library, so changes should be made and reviewed against the library source and its published frontend-core artifact before updating consuming application code.

## Source Reference

- [Chat Mingo Info Card implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-info-card.tsx)
