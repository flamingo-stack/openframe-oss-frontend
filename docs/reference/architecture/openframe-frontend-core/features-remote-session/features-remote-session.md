# Features Remote Session

The Features Remote Session module provides the shared user interface and interaction contracts for OpenFrame remote-support sessions. It covers the complete session lifecycle: requesting consent, displaying an active session, exchanging chat messages, showing participants and recording state, ending or losing a connection, and reviewing or retaining a recording.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The package version recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The source files documented here are maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session).

## Purpose and Scope

Features Remote Session is a presentation layer. It does not establish the device connection, attach a stream to a canvas, send session decisions to a backend, or own the host application's window manager. Instead, it exposes typed React components and callbacks so an application can supply session state and connect the controls to its transport and orchestration code.

The module has two coordinated surfaces:

- **End-user session surface:** consent, a compact movable session block, chat, the always-visible control indicator, terminal notices, and participant information.
- **Technician and recording surface:** a remote desktop view with display selection, actions, settings, fullscreen controls, technician chat, recording event navigation, ticket assignment, and recording-retention dialogs.

The components use OpenFrame Design System tokens and preserve their DOM structure when switching between normal and fullscreen views. That preservation is important for hosts that attach a live stream or input controller to the supplied screen node.

## Architecture Overview

The module is organized around shared data contracts and composable view primitives. Host applications own network and device behavior, while the library renders state and invokes callbacks for user actions.

```mermaid
flowchart LR
    Host["Host Application"] --> Consent["Remote Access Request"]
    Host --> SessionBlock["Session Block"]
    Host --> Desktop["Remote Desktop View"]
    Host --> Recording["Recording Controls"]
    Consent --> Types["Session Types"]
    SessionBlock --> Types
    Desktop --> Types
    Recording --> Types
    Desktop --> Screen["Live Screen Node"]
    Desktop --> DesktopChat["Technician Chat"]
    SessionBlock --> UserChat["End User Chat"]
    Recording --> Events["Events and Timeline"]
    Types --> Transport["Host Transport and Session State"]
```

### Ownership Boundaries

The host application is responsible for:

- Creating and closing the remote connection.
- Supplying the live screen or canvas through `RemoteDesktopViewProps.screen`.
- Translating `onDecide`, `onEndSession`, `onSend`, settings, display, and action callbacks into API or transport operations.
- Managing fullscreen state and passing `fullscreen` consistently.
- Fetching chat history, participants, recording metadata, events, tickets, and storage usage.
- Deciding when to show dialogs and whether a recording is live, processing, failed, kept, scheduled, or expired.

The module is responsible for:

- Consistent consent and safety messaging.
- Accessible controls, labels, status tags, loading states, and terminal notices.
- Session-window composition, minimization, dragging hooks, chat scrolling, and elapsed-time presentation.
- Recording event positioning and offset formatting.
- Validation-oriented UI behavior such as HTTPS-only organization links, disabled controls during pending decisions, and locked retention dialogs while mutations are in flight.

## Session Data Model

The shared types in [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/types.ts) define the vocabulary used by all surfaces.

- `RemoteSessionParty` identifies the organization, optional organization branding, optional organization site, and optional technician identity.
- `RemoteAccessDecision` is either `APPROVED` or `DENIED`.
- `RemoteSessionChatMessage` distinguishes `technician`, `user`, and `system` messages and carries a `Date` timestamp.
- `RemoteSessionViewer` identifies the host and other watchers. The host is displayed first and receives accent emphasis.
- `RemoteSessionStatus` represents `live`, `processing`, or `failed` recording state.
- `RemoteSessionDialogVariant` represents end confirmation, session-ended, or connection-lost notices.
- `RemoteSessionKeepReason` constrains recording-retention reasons to client dispute, internal review, legal or compliance, and other.
- `RemoteSessionEvent` represents a recording moment using milliseconds from the start.
- `RemoteSessionDragHandlers` carries pointer handlers supplied by a desktop host.

## End-User Access and Session Block

### Consent Card

`RemoteAccessRequestCard` in [`remote-access-request-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-access-request-card.tsx) is the end user's consent surface. It identifies the requesting organization, shows its logo or the OpenFrame fallback mark, explains that the technician can view the screen and control the mouse and keyboard, and optionally displays a recording notice.

The card invokes `onDecide('DENIED')` or `onDecide('APPROVED')`. The `deciding` prop identifies the decision in flight, shows loading on the matching button, and disables both choices until the host resolves the operation. If a decision cannot be sent, `error` replaces the normal message that the user can end the session. Organization websites are displayed for context but can only be opened when the server-provided value starts with `https://`.

### Session Block and Minimization

[`remote-session-block.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-block.tsx) supplies the movable 440-pixel session window:

- `RemoteSessionBlockFrame` provides the card, optional expanded height, child content, and a **Hide this Block** bar. Its forwarded ref exposes the rendered surface to hosts that size a native or desktop window.
- `RemoteSessionSummary` shows the technician or organization, elapsed time, recording state, viewers, **Open Chat**, and **End Session** actions.
- `RemoteSessionChatPanel` replaces the summary with the end-user chat view while preserving the host-owned draft.
- `RemoteSessionMinimizedChip` represents the hidden state and restores the block through `onExpand`.
- `RemoteSessionEndButton` standardizes the red-accented end-session action.

The summary and chat panel accept `RemoteSessionDragHandlers`. The host can attach these handlers to the header and visible drag glyph so the block can be moved without transferring window-management responsibilities into the component library.

### Chat and Participant Presentation

`RemoteSessionChatPanel` keeps the newest message visible as messages change, renders system notices separately, and clears a trimmed draft after invoking `onSend`. The composer is disabled while `ready` is false and communicates the connection state through its placeholder. A send error is rendered above the composer.

The desktop-side `RemoteDesktopChatPanel` in [`remote-desktop-chat-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-desktop-chat-panel.tsx) filters system notices because the end-user panel owns the joined-chat indication. It supports a side-column variant and an overlay variant for fullscreen mode. Its `onSend` callback returns a promise; resolving `false` lets the host retain the draft when delivery fails.

`RemoteDesktopChatMessageRow` in [`remote-desktop-chat-message-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-desktop-chat-message-row.tsx) gives technician messages a 24-pixel avatar and accent-colored name, while user messages use a secondary-colored name. It shares the same row structure for loaded and skeleton states and formats timestamps in the viewer's local time.

### Viewers, Branding, and Time

The reusable pieces in [`remote-session-parts.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-parts.tsx) provide:

- `RemoteSessionScope`, which pins remote-session surfaces to the desktop OpenFrame spacing and typography scale.
- `RemoteSessionOrgLogo`, which uses organization branding when available and the OpenFrame mark otherwise.
- `RemoteSessionRecordingTag` and `RemoteSessionStatusRow`, which combine recording state and viewer presence.
- `RemoteSessionDragger`, which exposes the visible drag affordance.
- `formatRemoteSessionElapsed` and `useRemoteSessionTimer`, which render elapsed time as `m:ss` or `h:mm:ss` and update once per second.

`RemoteSessionViewers` in [`remote-session-viewers.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-viewers.tsx) renders an avatar stack and an accessible dropdown. The host is ordered first and ringed with the accent color, the signed-in viewer is labeled `(you)`, and overflow is summarized as `+N`.

### Safety Indicator and Terminal State

[`remote-session-overlay.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-overlay.tsx) provides the always-visible warning boundary. `RemoteSessionBorder` is pointer-transparent and uses the fixed warning token, while `RemoteSessionPill` gives the user an immediate **End Session** action.

`RemoteSessionDialog` in [`remote-session-dialog.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-dialog.tsx) handles terminal transitions:

- `end-confirm` warns that the technician will lose access immediately and disables closing while the end request is pending.
- `session-ended` reports that the organization's technician disconnected.
- `connection-lost` reports that the organization lost its connection.

## Remote Desktop Technician Surface

`RemoteDesktopView` in [`remote-desktop-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-desktop-view.tsx) composes the technician's device header, screen, optional chat panel, actions, settings, display selection, fullscreen mode, and host-owned dialogs.

The `screen` prop is deliberately a `ReactNode`. The host supplies the live canvas or stream status overlays, and the view never attempts to understand the remote-connection protocol. The normal layout places chat beside the screen. Fullscreen changes the outer positioning and uses `RemoteDesktopFullscreenToolbar`, while the screen wrapper and chat remain in the same component tree. This prevents a fullscreen toggle from remounting the stream canvas or losing the chat draft and scroll position.

The loading path is also self-contained. A loading scope or `loading` prop renders a device-header skeleton and an empty black screen, and omits the host's screen, chat, and dialog children until the device is ready.

`RemoteDesktopFullscreenToolbar` in [`remote-desktop-fullscreen-toolbar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-desktop-fullscreen-toolbar.tsx) adds compact overlay controls for display selection, chat, actions, exiting fullscreen, and settings. The host still owns all corresponding state transitions.

```mermaid
sequenceDiagram
    participant Host as "Host Application"
    participant View as "RemoteDesktopView"
    participant Screen as "Live Screen Node"
    participant Chat as "Desktop Chat"
    Host->>View: Pass device, menus, screen, and state
    View->>Screen: Render without replacing the screen node
    Host->>View: Set fullscreen true
    View->>Screen: Keep screen node mounted
    View->>Chat: Render chat as overlay variant
    Host->>View: Handle settings, display, action, and chat callbacks
```

## Recording Status, Events, and Retention

### Status and Storage

`RemoteSessionStatusTag`, `RemoteSessionExpiry`, and `RemoteSessionStorageAlert` are defined in [`remote-session-status.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-status.tsx).

- Status tags map `live` to a pulsing critical tag, `processing` to a warning tag, and `failed` to an error tag.
- Expiry presentation distinguishes no expiry, an expired recording, a scheduled expiry, and a kept recording with keeper and reason.
- Storage alerts explain whether the current session is not being recorded or whether new device sessions cannot be recorded because tenant storage is full.

The live indicator respects reduced-motion preferences by disabling its pulse animation when requested by the user agent.

### Event Navigation

[`remote-session-events.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-events.tsx) provides two synchronized recording-navigation primitives:

- `RemoteSessionEventList` renders an ordered list with event time, title, optional detail, and active-event styling. Selecting an event calls `onSelect` so the host can seek the player.
- `RemoteSessionTimelineMarkers` places clickable markers at each event's fraction of the recording duration. Events beyond the duration are pinned to the end, and no markers are rendered for a non-positive duration.
- `formatRemoteSessionOffset` formats offsets as `mm:ss` until the first hour, then `h:mm:ss`.

### Keep and Release Workflows

`KeepRecordingModal` and `ReleaseKeepingModal` in [`remote-session-keep-modals.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-keep-modals.tsx) manage the recording-retention UI without owning the mutation.

`KeepRecordingModal` resets its selection every time it opens, requires a reason, requires non-empty trimmed text for `OTHER`, and limits that description to 500 characters. It returns a `KeepRecordingSelection` with a nullable description. While pending, the modal cannot be dismissed and the controls are disabled.

`ReleaseKeepingModal` explains who kept the recording, why, its tickets, and the new expiry. If the original expiry has passed, it explains the three-day grace period and amber state. Releasing restores normal expiry behavior but does not delete the recording immediately.

### Ticket Association

[`remote-session-ticket-modals.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/remote-session/remote-session-ticket-modals.tsx) contains the recording-ticket association dialogs. `AssignTicketModal` supports multi-select, optional server-side search, loading, and preservation of selected ticket titles when a search replaces the options. `UnassignTicketModal` clearly states that unlinking does not change the ticket. Both prevent dismissal during pending mutations.

## Typical Session Flow

```mermaid
flowchart TD
    Start["Remote Access Requested"] --> Consent["Show Consent Card"]
    Consent --> Decision{"User Decision"}
    Decision -->|"Declined"| Declined["End Access Request"]
    Decision -->|"Approved"| Connect["Host Connects Device"]
    Connect --> Active["Show Session Block and Safety Border"]
    Active --> Chat["Open Session Chat"]
    Active --> Minimize["Hide or Minimize Block"]
    Minimize --> Active
    Active --> EndRequest["Request End Session"]
    EndRequest --> Confirm["Show End Confirmation"]
    Confirm --> Ended["End Access and Show Notice"]
    Connect --> Lost["Connection Lost"]
    Lost --> LostNotice["Show Connection Lost Notice"]
    Active --> Record["Record Session Events"]
    Record --> Retain["Keep, Release, or Expire Recording"]
```

## Loading, Accessibility, and Failure Behavior

The components consistently use loading scopes and skeletons rather than replacing a loaded layout with unrelated markup. Chat rows preserve their structure while loading, remote desktop loading announces the region, and chat history distinguishes loading from an intentionally empty conversation.

Important interaction guarantees include:

- Decision buttons lock together while approval or denial is pending.
- End-session confirmations disable cancellation while the request is pending.
- Keep, release, assign, and unassign dialogs cannot close during their mutations.
- Consent organization links reject non-HTTPS schemes before invoking the host callback.
- Session event markers and event rows expose labels, current state, and button semantics.
- Participant lists provide a combined accessible label and identify the host and signed-in viewer.
- The safety border does not intercept pointer events, so it cannot block the underlying screen controls.
- Reduced motion is respected by the live recording indicator.

## Integration Guidance

When integrating the module, keep orchestration outside the shared components:

1. Build a `RemoteSessionParty` from the authenticated session or access request.
2. Render `RemoteAccessRequestCard` and persist the decision result in the host state.
3. Once connected, render `RemoteSessionBlockFrame` with either `RemoteSessionSummary` or `RemoteSessionChatPanel`.
4. Render `RemoteSessionBorder` and `RemoteSessionPill` around the controlled screen.
5. For technician workflows, pass the live screen node to `RemoteDesktopView` and provide the matching `side` or `overlay` chat variant.
6. Keep fullscreen state in the host and pass `onEnterFullscreen` and `onExitFullscreen` callbacks.
7. Feed recording metadata into the status, events, retention, and ticket-association components.
8. Render terminal dialogs from host-owned session state so connection, mutation, and navigation events remain authoritative.

The module intentionally exposes callbacks instead of assuming a particular REST, GraphQL, WebSocket, NATS, or native-window implementation. This allows OpenFrame OSS Frontend to adapt the same presentation components to its device, session, and recording transports while preserving consistent remote-support behavior.
