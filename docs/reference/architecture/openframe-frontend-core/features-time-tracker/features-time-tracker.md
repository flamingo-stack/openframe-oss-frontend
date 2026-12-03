# Features Time Tracker

The Features Time Tracker module provides a host-controlled time-entry experience for OpenFrame technicians. It combines a context provider, a header trigger, a popover panel, and a display-only elapsed-time hook. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application.

The module deliberately keeps business state outside the shared UI library. The host supplies ticket and customer options, the current tracking state, previously logged entries, loading flags, and callbacks for every mutation or navigation action. The shared components render that state and emit user intent.

## Module Scope

The module contains four source files:

| Source file | Responsibility |
| --- | --- |
| `time-tracker-context.tsx` | Provides availability, open state, and host-supplied tracker data through React context. |
| `time-tracker-header-button.tsx` | Renders the header affordance, live clock, Radix Popover, backdrop, and layout coordination. |
| `time-tracker-panel.tsx` | Renders tracking controls, ticket and customer selection, notes, recent entries, and navigation actions. |
| `types.ts` | Defines the tracker status, option, entry, callback, and host-data contracts. |
| `use-tracker-clock.ts` | Derives a formatted `HH:MM:SS` display value from the current status and elapsed-time inputs. |

The implementation source is maintained in the OpenFrame OSS Library:

- [Time tracker context](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/time-tracker/time-tracker-context.tsx)
- [Time tracker header button](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/time-tracker/time-tracker-header-button.tsx)
- [Time tracker panel](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/time-tracker/time-tracker-panel.tsx)
- [Time tracker types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/time-tracker/types.ts)
- [Tracker clock hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/time-tracker/use-tracker-clock.ts)

## Architecture Overview

The module follows a controlled-component architecture. The host owns persistence and domain behavior, while the shared module owns presentation, local open state, validation feedback, and the once-per-second clock subscription.

```mermaid
flowchart LR
    Host["Host application"] --> Provider["TimeTrackerProvider"]
    Provider --> Context["TimeTrackerContext"]
    Context --> Header["TimeTrackerHeaderButton"]
    Context --> Panel["TimeTrackerPanel"]
    Header --> Clock["useTrackerClock"]
    Panel --> Clock
    Panel --> Ticket["Ticket and customer inputs"]
    Panel --> Actions["Start, pause, resume, cancel, submit"]
    Ticket --> Host
    Actions --> Host
    Host --> Backend["Time tracking backend"]
```

### Responsibilities by Layer

- **Host integration layer:** Fetches and searches tickets and customers, resolves avatar URLs, stores notes and selections, persists start or pause transitions, submits completed entries, and supplies navigation handlers.
- **Context layer:** Exposes the host data together with `isOpen`, `open`, `close`, and `toggle`. It can make the feature unavailable without changing the React element tree.
- **Presentation layer:** Renders the header control and panel, maps status to controls and visual tags, performs lightweight submit validation, and closes the popover before invoking full-page navigation callbacks.
- **Clock layer:** Calculates a display value from `accumulatedMs` and the current running segment. It does not persist time and is not the source of truth.

## Runtime Data Flow

The host should treat `TimeTrackerData` as the authoritative state contract. User actions travel upward through callbacks; updated props flow back down on the next render.

```mermaid
sequenceDiagram
    participant Host as "Host application"
    participant Provider as "TimeTrackerProvider"
    participant Header as "Header button"
    participant Panel as "Time tracker panel"
    participant Clock as "Tracker clock"

    Host->>Provider: Provide status, options, entries, and callbacks
    Provider->>Header: Expose tracker context
    Header->>Clock: Supply status and elapsed-time inputs
    Header->>Panel: Render panel when popover opens
    Panel->>Host: Emit selection, note, and lifecycle callbacks
    Host->>Host: Persist or fetch updated tracker state
    Host->>Provider: Re-render with authoritative state
    Provider->>Panel: Reflect the new status and values
```

## Context And Availability

`TimeTrackerProviderProps` extends the complete `TimeTrackerData` contract and adds `children`, `defaultOpen`, and `enabled`.

### Provider Behavior

- `defaultOpen` initializes the local popover state and defaults to `false`.
- `open`, `close`, and `toggle` are stable callbacks backed by local React state.
- `enabled` defaults to `true`. When it is `false`, the provider remains mounted but publishes `null` through context.
- Keeping the provider mounted while changing `enabled` avoids replacing the element type in the application shell. This prevents React from tearing down and remounting descendants when a feature flag or entitlement becomes available.
- The provider does not create a timer interval. That work belongs to `useTrackerClock`, which keeps per-second updates local to the surfaces displaying the clock.

### Required And Optional Consumers

- `useTimeTracker` returns the context value and throws a descriptive error if used outside an enabled provider.
- `useOptionalTimeTracker` returns the context value or `null`. The header button uses this form so it can render nothing when the feature is unavailable.

This makes the normal integration pattern unconditional: mount the provider around the relevant shell and pass `enabled` from the host's feature, session, or entitlement state.

## Header Button And Popover

`TimeTrackerHeaderButton` is the module's entry point in global navigation. It accepts `className`, `disabled`, `variant`, `popoverSide`, and `popoverAlign`.

### Trigger Variants

- **`cell`:** The standard top-bar cell. When tracking or paused, it shows the elapsed clock from medium breakpoints upward and expands to a minimum width of 144 pixels.
- **`compact`:** A compact navigation-sidebar cell with a 20-pixel icon. It never widens; an active clock is available through the tooltip instead.

The trigger uses the shared `HeaderButton` and a clock-history icon. Status affects the icon and timer tone: active tracking uses the accent treatment, while paused tracking uses the secondary text treatment.

### Popover Positioning And Layout Coordination

The panel is rendered in a Radix Popover rather than a modal or drawer.

- The default side is `bottom`.
- Alignment defaults to `end` for the standard cell and `start` for the compact variant.
- `popoverSide="right"` is useful for compact buttons inside the navigation sidebar.
- Collision padding is derived from viewport padding so the panel remains usable near mobile edges.
- The panel is constrained to 460 pixels wide and the available viewport width.
- When used inside `AppLayout`, the backdrop is portaled into the main-area container. The header and navigation sidebar remain interactive.
- Outside `AppLayout`, the backdrop covers the viewport.
- The button registers a stable drawer handle with app-layout coordination. Opening the tracker notifies the coordinator, and opening another coordinated drawer can close the tracker.
- A virtual Radix anchor measures the sidebar edge for compact sidebar placement.

The header button returns `null` when no optional tracker context is available, so hosts do not need conditional mounting around the button itself.

## Panel Behavior

`TimeTrackerPanel` receives `TimeTrackerData`, plus `onClose` and an optional `className`. It is a controlled presentation surface with a small amount of local UI state.

### Status And Lifecycle Controls

The three statuses are:

| Status | Display | Primary action |
| --- | --- | --- |
| `ready` | `Ready to Track` grey tag and zero or accumulated time | Start tracking |
| `tracking` | `Tracking` success tag and live clock | Pause tracking |
| `paused` | `Paused` warning tag and static accumulated clock | Resume tracking |

While a session is active, the panel also exposes `Cancel Entry`. The finish action is available for active sessions and invokes `onSubmit` only when the entry has content.

The lifecycle callback responsibilities remain with the host:

- `onStart` starts a new session.
- `onPause` pauses the current running segment.
- `onResume` resumes a paused session.
- `onCancel` discards the in-progress session.
- `onSubmit` finishes and saves the session.

`isStarting` disables the start or resume control during an in-flight transition. `isSubmitting` disables the finish control during submission.

### Ticket And Customer Selection

The ticket field always renders and is populated from `ticketOptions`. Its selected value is `selectedTicketId`, and changes are emitted through `onSelectedTicketChange`.

When `onSelectedCustomerChange` is supplied, a customer autocomplete renders beside the ticket field. This opt-in behavior allows hosts without an organization or customer concept to use the same panel unchanged.

Customer options include an optional resolved `imageUrl`. The panel renders the URL through a square avatar and uses the customer label as fallback text. `customerLocked` disables the customer field when the host derives the customer from another selection, such as the selected ticket.

Search behavior is host-driven:

- When `onTicketSearch` is present, client-side filtering is disabled and input changes invoke the callback.
- When `onCustomerSearch` is present, customer filtering is likewise delegated to the host.
- `ticketsLoading` and `customersLoading` expose asynchronous search state in the corresponding autocomplete.

### Notes And Submit Validation

The notes field is controlled by `notes` and `onNotesChange`. Notes are optional when a ticket is selected, and a ticket is optional when notes contain non-whitespace content.

On submit, the panel checks:

```text
selectedTicketId is present OR notes.trim() is not empty
```

If neither is present, it keeps the session active, marks both relevant fields invalid, and shows the messages `Required if no notes added` and `Required if no ticket assigned`. The validation marker resets when the session returns to `ready`, so a later session starts without stale errors.

### Recent Entries And Navigation

The panel renders at most the first three `lastEntries`.

Each row shows:

- A pre-formatted duration label.
- A pre-formatted date label.
- The entry title.
- An optional description.
- An action button that invokes `onEntryClick` when supplied.

If there are no entries, the panel shows a `No time logged` empty state. Optional footer actions are:

- `onManualEntry`: closes the panel, then opens the host's manual-entry flow.
- `onOpenMyTime`: closes the panel, then opens the normal My Time view.
- `onOpenMyTimeMenu`: is wired to the split-button secondary action and is intended for opening My Time in a new view.

On mobile, a dedicated full-width `Close` button is shown. On larger screens, the panel also provides a top-right close icon.

## Data Contracts

The host-facing types are defined in `types.ts`.

### Status And Option Types

`TimeTrackerStatus` is the union `ready | tracking | paused`.

`TimeTrackerTicketOption` contains an `id` and display `label`.

`TimeTrackerCustomerOption` contains an `id`, display `label`, and an optional fully resolved `imageUrl`. The shared UI does not resolve or fetch avatar URLs.

### Entry Type

`TimeTrackerEntry` contains an `id`, pre-formatted `durationLabel`, pre-formatted `dateLabel`, `title`, and an optional `description`. Formatting belongs to the host, allowing the consuming application to apply its locale and time-zone policy before rendering.

### Time And Persistence Boundary

`runningSince` is an epoch-millisecond timestamp for the current running segment and is meaningful only while the status is `tracking`.

`accumulatedMs` is the elapsed time accumulated before the current segment, including time from earlier running segments when a session has been paused and resumed.

The backend remains authoritative. The shared module only derives a display value and emits lifecycle intent; it does not call APIs, write storage, reconcile server state, or calculate billable policy.

## Elapsed-Time Calculation

`useTrackerClock` returns a formatted `HH:MM:SS` string.

```mermaid
flowchart TD
    Start["Receive status and elapsed inputs"] --> Active{"Status is tracking?"}
    Active -->|"No"| Static["Use accumulatedMs"]
    Active -->|"Yes"| Live["Add now minus runningSince"]
    Static --> Format["Clamp at zero and format HH:MM:SS"]
    Live --> Format
    Format --> Display["Render clock label"]
```

Implementation characteristics:

- It seeds `now` from `Date.now()`.
- It subscribes to a one-second interval only while `status` is `tracking`.
- The effect also performs an immediate tick when tracking begins, avoiding a stale display for up to one second.
- The interval is cleared when tracking stops or the running segment changes.
- Paused and ready states do not maintain an interval and display `accumulatedMs`.
- Negative calculated time is clamped to zero.
- Hours, minutes, and seconds are left-padded to two digits.

Because the clock state is local to each clock consumer, the provider and host are not forced to re-render once per second merely to update a label.

## Integration Sequence

A typical host integration follows this order:

1. Mount `TimeTrackerProvider` at a stable application-shell position.
2. Pass the host's current `TimeTrackerData` and `enabled` state.
3. Render `TimeTrackerHeaderButton` in the header or sidebar.
4. Implement ticket and customer searches in `onTicketSearch` and `onCustomerSearch`.
5. Update controlled selections and notes from their callbacks.
6. Persist lifecycle callbacks in the host and re-render with server-confirmed state.
7. Supply navigation callbacks for manual entry, My Time, and recent-entry details.

The provider should remain mounted when availability changes. Set `enabled` to `false` instead of conditionally replacing the provider subtree.

## Dependency And Delivery Context

This application consumes the time tracker from the `@flamingo-stack/openframe-frontend-core` artifact published by the OpenFrame OSS Library. The pinned package reference recorded for this repository is:

```text
https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977
```

The time tracker is a UI-only feature within that artifact. The consuming application supplies the domain integration, while the shared package supplies the React components, contracts, and clock behavior described here.

## Operational Considerations

- **Server authority:** Do not treat the local clock as persisted truth. Reconcile start, pause, resume, cancel, and submit results through host state.
- **Search ownership:** Provide loading flags and server-side search callbacks when option lists are remote or large.
- **Stable mounting:** Keep the provider in place across feature-flag changes to preserve the application shell.
- **Customer derivation:** Use `customerLocked` when customer selection must follow the selected ticket or another host-owned relationship.
- **Navigation cleanup:** The panel closes before optional navigation callbacks run, preventing an open popover from surviving a route or view transition.
- **Responsive layout:** Use `variant="compact"` in narrow sidebar affordances and configure `popoverSide` when the panel should open beside, rather than over, the navigation rail.

## Testing Focus

Tests for an integration should cover:

- The provider publishes context when enabled and publishes no usable context when disabled.
- `useTimeTracker` fails clearly outside the provider, while `useOptionalTimeTracker` returns `null`.
- The header button renders nothing without context and reflects ready, tracking, and paused states when context is present.
- Starting, pausing, resuming, cancelling, and submitting invoke the corresponding host callbacks.
- Submit validation accepts either a ticket or non-whitespace notes and rejects an empty entry.
- Customer controls render only when the customer change callback is supplied, respect locking, and forward search input.
- Only three recent entries are displayed, and navigation callbacks close the panel before running.
- The clock updates while tracking, remains static while paused, clears its interval on status changes, and formats values as `HH:MM:SS`.
- Popover placement and backdrop behavior work both inside and outside the application layout.
