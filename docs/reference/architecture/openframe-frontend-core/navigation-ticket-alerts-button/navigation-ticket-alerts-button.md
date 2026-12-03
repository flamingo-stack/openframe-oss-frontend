# Navigation Ticket Alerts Button

The Navigation Ticket Alerts Button is an attention-only header affordance for unread support-ticket replies. It is supplied by the shared `@flamingo-stack/openframe-frontend-core` package and can be mounted by both the public hub header and the console header. When the signed-in viewer has unread ticket activity, the button displays a life-buoy icon and an unread count. Selecting it opens the ticket with the newest unread reply through the host application's navigation runtime.

The module is implemented in the shared library at [`ticket-alerts-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/ticket-alerts-button.tsx). This repository consumes the library through `@flamingo-stack/openframe-frontend-core` version `0.0.977` from the configured package preview source.

## Purpose And Scope

The Navigation Ticket Alerts Button solves a specific notification problem: support replies mirrored from the HubSpot-backed Help Center must be visible in hosts that do not use the general OpenFrame notifications system. Rather than reusing the notifications bell, the shared component provides one navigation cell that both header shells can host.

Its responsibilities are deliberately narrow:

- Subscribe to optional live ticket state.
- Render only when the viewer is authenticated and unread ticket activity exists.
- Show the total unread update count using the shared unread badge treatment.
- Select the next unread ticket, preferring the live provider's newest target.
- Build the ticket drawer deep link using the shared ticket query-parameter convention.
- Delegate navigation to the host's chat/runtime navigation executor.

It does not fetch ticket data, own the live ticket subscription, render the ticket drawer, or mark tickets as read directly.

## Architectural Position

The component sits at the boundary between shared navigation presentation and host-provided runtime state. The live ticket provider supplies unread state, the navigation utility creates the canonical ticket URL, and the runtime executor performs host-aware navigation.

```mermaid
flowchart LR
    HostHeader["Hub or Console Header"] --> Button["Navigation Ticket Alerts Button"]
    Button --> Live["Optional Ticket Live Provider"]
    Button --> Runtime["Chat Runtime"]
    Button --> LinkBuilder["Ticket Deep-Link Builder"]
    Button --> Header["Shared Header Button"]
    Button --> Badge["Unread Count Badge"]
    Header --> User["Signed-In User"]
    LinkBuilder --> TicketSurface["Host Ticket Surface"]
    Runtime --> TicketSurface
```

### Hosting Contexts

The source documentation identifies two primary mounting paths:

- The site header mounts the component through its `sideActions` slot.
- The console application header enables it through its `showTicketAlerts` behavior.

The `href` prop makes the component reusable for additional hosts. It is a base path, not a complete ticket-specific URL, and may include arbitrary nesting such as a hub, console, or embedded support portal path.

## Core Component

The module's indexed core component is `TicketAlertsButtonProps`. The source file also exports the `TicketAlertsButton` component as both a named export and the default export.

### TicketAlertsButtonProps

| Property | Type | Default | Description |
|---|---|---|---|
| `href` | `string` | Required | Base path for the host's ticket surface. The component appends the canonical `ticket` query parameter when a target ticket is available. |
| `disabled` | `boolean` | Not set | Passed to the shared header button to suppress interaction while retaining the rendered alert affordance. |
| `variant` | `'cell' \| 'compact'` | `'cell'` | Controls the header presentation. `cell` is the normal top-bar cell; `compact` is intended for a navigation sidebar footer. |
| `className` | `string` | Not set | Additional class names passed through the shared class-name utility to the header button. |

The component is a client-side component, so it must be rendered in a client-capable application boundary. It also expects the surrounding application to provide the runtime and, when ticket alerts are desired, a `TicketLiveProvider`.

### Variant Behavior

The variants change presentation rather than alert semantics:

- `cell` uses the standard header-cell sizing and a 24-pixel life-buoy glyph.
- `compact` uses the compact header-button sizing and a 20-pixel life-buoy glyph.
- Both variants use the same unread count, accessibility label, target selection, and click behavior.

## Visibility And State Model

The button is intentionally absent when it has nothing useful to announce. It returns no rendered element in any of these states:

1. No optional ticket-live provider is mounted.
2. The live provider reports that the viewer is not authenticated.
3. The provider reports an unread total of zero.

This behavior makes the existence of the cell itself an attention signal. Once all updates are read, the button disappears instead of remaining as an inactive header control.

```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> Visible: "Provider exists, viewer authenticated, unread total greater than zero"
    Visible --> Hidden: "Provider missing"
    Visible --> Hidden: "Viewer signed out"
    Visible --> Hidden: "Unread total becomes zero"
    Visible --> Visible: "Unread total or next target changes"
```

The implementation uses the optional ticket-live hook rather than requiring the provider. This allows shared headers to render safely in hosts or routes where live ticket state is not installed.

## Data Flow

The live provider is the source of alert state. The component reads three pieces of information from it:

- `authed`: whether the current viewer is signed in.
- `unreadTotal`: the aggregate number displayed in the badge and accessibility label.
- `nextUnreadTicketId`: the ticket selected for the next navigation action.

The target URL is produced by applying the shared `buildTicketOpenHref` convention to the supplied base path. When an unread ticket ID is available, the resulting URL is conceptually `<base>?ticket=<id>`. If the provider has no target ID despite reporting unread activity, the component falls back to the supplied `href`.

```mermaid
flowchart TD
    Provider["Optional Ticket Live Provider"] --> AuthCheck["Check Authentication"]
    Provider --> CountCheck["Read Unread Total"]
    Provider --> Target["Read Next Unread Ticket ID"]
    AuthCheck --> Decision{{"Authenticated and unread activity?"}}
    CountCheck --> Decision
    Decision -->|"No"| Nothing["Render Nothing"]
    Decision -->|"Yes"| Badge["Render Life-Buoy Icon and Count Badge"]
    Target --> Link["Build Ticket Query Link"]
    Link --> Button["Render Clickable Header Button"]
    Badge --> Button
```

## Interaction Flow

A click does not perform ticket mutation inside this component. It calls `executeNavigationImperative` with the host runtime and resolved target. The runtime can therefore implement soft navigation appropriate to the embedding application. The destination ticket surface owns opening the drawer and scrolling to the matching row.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Button as "Ticket Alerts Button"
    participant Live as "Ticket Live Provider"
    participant Builder as "Ticket Link Builder"
    participant Runtime as "Chat Runtime"
    participant Surface as "Ticket Surface"

    User->>Button: "Select alert cell"
    Button->>Live: "Read next unread ticket ID"
    Button->>Builder: "Build base path with ticket query"
    Builder-->>Button: "Resolved ticket URL"
    Button->>Runtime: "Execute imperative navigation"
    Runtime->>Surface: "Navigate to ticket surface"
    Surface-->>User: "Open matching ticket drawer and scroll to row"
```

### Newest-First Navigation

The live provider chooses `nextUnreadTicketId`, which represents the next unread destination. The button does not independently sort or filter tickets. After a ticket is opened and its update is read, the provider can expose another target while the remaining unread count stays visible. A subsequent click then routes to that next target.

## Rendering Details

The rendered control is a shared `HeaderButton` configured with:

- A `LifeBuoyIcon` nested in a relatively positioned inline wrapper.
- An `UnreadCountBadge` displaying `live.unreadTotal`.
- An accessible label in the form `Support tickets — N unread update` or `Support tickets — N unread updates`.
- The selected `cell` or `compact` size.
- The caller's `disabled` and `className` values.
- A click handler that delegates to imperative navigation.

The icon intentionally keeps the standard header coloring supplied by `HeaderButton`. The component communicates urgency through its presence and count badge, not by tinting the life-buoy glyph.

## Dependency Relationships

The component depends on shared library primitives rather than application-local implementations:

| Dependency | Role |
|---|---|
| `useOptionalTicketLive` | Reads optional authentication and unread-ticket state. |
| `useChatRuntime` | Provides the host navigation runtime. |
| `buildTicketOpenHref` | Builds the canonical ticket drawer query link. |
| `executeNavigationImperative` | Executes runtime-aware navigation. |
| `HeaderButton` | Supplies header-cell interaction, sizing, focus, and standard coloring. |
| `LifeBuoyIcon` | Supplies the support-ticket glyph. |
| `UnreadCountBadge` | Displays the unread update count. |
| `cn` | Merges the caller's class name with component classes. |

```mermaid
flowchart TB
    TicketButton["TicketAlertsButton"] --> TicketHook["useOptionalTicketLive"]
    TicketButton --> ChatHook["useChatRuntime"]
    TicketButton --> TicketHref["buildTicketOpenHref"]
    TicketButton --> NavExecutor["executeNavigationImperative"]
    TicketButton --> HeaderPrimitive["HeaderButton"]
    HeaderPrimitive --> Icon["LifeBuoyIcon"]
    HeaderPrimitive --> Count["UnreadCountBadge"]
    TicketButton --> ClassMerge["cn"]
```

## Integration Guidance

A host should provide a base ticket-surface path and render the component inside the application's existing header composition. The surrounding tree should provide the chat runtime. A ticket-live provider is required for the control to become visible, but the optional hook allows the component to remain safe when the provider is absent.

```typescript
import TicketAlertsButton from '@flamingo-stack/openframe-frontend-core/components/navigation/ticket-alerts-button'

<TicketAlertsButton
  href="/support/portal/tickets"
  variant="cell"
/>
```

The import path above illustrates the component role; consumers should use the package's published export map when selecting the exact import specifier for their build.

### Choosing `href`

Use the base path handled by the destination ticket surface, without adding a ticket query manually. This preserves the single-source-of-truth behavior expected by the ticket list and prevents the alert button from inventing a second drawer-state convention.

Suitable base paths can include:

- A hub ticket path.
- A console Help Center ticket path.
- An embedded support portal ticket path.

The component preserves the supplied path's nesting when constructing the deep link.

### Choosing `variant`

Use `cell` in a top navigation bar. Use `compact` when the control is placed in a constrained navigation-sidebar footer alongside account actions. Do not select the compact variant merely to hide the count or change alert behavior; both variants remain functionally identical.

## Accessibility And Interaction Semantics

The button exposes a dynamic `aria-label` that includes the unread total and uses singular or plural wording based on that total. This ensures that the attention-only icon remains understandable without relying on visual interpretation of the badge.

The shared `HeaderButton` remains responsible for the underlying button semantics, focus behavior, and disabled handling. The alert component supplies the semantic destination and count but does not replace those shared interaction conventions.

## Operational Considerations

### Authentication

The component hides itself when `live.authed` is false. Hosts should not attempt to force visibility for signed-out users by supplying a nonzero count; authentication is part of the component's visibility contract.

### Provider Availability

Because the component uses `useOptionalTicketLive`, it can be mounted in a shared header before ticket-live infrastructure is available. In that situation it produces no output and does not attempt to navigate.

### Navigation Ownership

The button only resolves the destination and invokes the runtime. The target ticket surface is responsible for interpreting `ticket=<id>`, opening the drawer, smooth-scrolling to the row, and updating live unread state. Changes to those behaviors should be coordinated with the shared link builder and destination surface rather than implemented locally in this button.

### Notifications Separation

The general notifications bell and this button represent different event sources. OpenFrame-internal events can use the NATS-backed notifications system, while Help Center replies mirrored from the HubSpot domain require the dedicated ticket alert cell. Combining the two would obscure provider boundaries and would not work in hosts that do not mount the notifications system.

## Testing Focus

Tests for an implementation or host integration should cover the following observable behavior:

- No provider renders no button.
- An unauthenticated live state renders no button.
- An authenticated state with zero unread updates renders no button.
- A positive unread total renders the life-buoy icon and count.
- A count of one uses `update`; larger counts use `updates`.
- A supplied `nextUnreadTicketId` produces a ticket deep link.
- A missing target ID falls back to the supplied base `href`.
- Clicking delegates to the runtime navigation executor.
- `disabled` is passed through to the shared header button.
- `cell` and `compact` select the expected button size and icon dimensions.
- Remaining unread activity keeps the control visible after navigating to one ticket.

## Summary

The Navigation Ticket Alerts Button is a small but important integration component. Its presentation is shared, its state is provider-driven, and its navigation is host-aware. The attention-only rendering rule keeps the header quiet when no action is needed, while the unread badge and newest-ticket deep link give signed-in users a direct path to the next support reply.
