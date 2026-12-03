# Meeting Scheduler

The Meeting Scheduler module provides a white-label meeting-booking experience for OpenFrame applications. It is implemented by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. The module supports a searchable directory of meeting links, a two-panel booking card, an optional modal arrangement, dynamic attendee forms, timezone-aware slot selection, consent handling, bot-protection signals, booking recovery, and a terminal confirmation state.

The implementation is UI-only with respect to HubSpot. Availability and booking data cross a host-owned proxy boundary; the browser does not receive HubSpot credentials or call HubSpot directly.

## Source And Ownership

The Meeting Scheduler components documented here are supplied by the OpenFrame OSS Library:

- [Meeting Scheduler entry point](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/meeting-scheduler/index.tsx)
- [Booking form](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/meeting-scheduler/booking-form.tsx)
- [Slot picker](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/meeting-scheduler/slot-picker.tsx)
- [Meeting-booking schema](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/schemas/meeting-booking-schema.ts)

The frontend consumes the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded by the repository dependency graph. The repository itself publishes the `openframe_console` Cargo artifact, but the Meeting Scheduler UI is delivered through the frontend library rather than through that Rust artifact.

## Purpose And Responsibilities

The module has four primary responsibilities:

1. **Discover meeting types** through `MeetingSchedulerDirectory`, including audience labels, host previews, duration summaries, next-available times, pagination, loading states, and empty or error states.
2. **Collect a booking slot** through `HubSpotMeetingScheduler`, which coordinates availability, duration, timezone, calendar navigation, and time-chip selection.
3. **Collect attendee details** through `BookingForm`, which renders built-in identity fields, link-declared questions, legal consent, optional host consent, validation, form rescue, and humanity signals.
4. **Complete and communicate the booking** through `Confirmation`, error recovery, optional fallback navigation, and the modal wrapper `MeetingSchedulerModal`.

## Architecture Overview

The module is a client-rendered orchestration layer around reusable design-system primitives and schemas from the OpenFrame OSS Library.

```mermaid
flowchart LR
    Directory["Meeting Scheduler Directory"] -->|"selects a link"| Scheduler["HubSpot Meeting Scheduler"]
    Scheduler --> Context["Context Panel"]
    Scheduler --> Slots["Slot Picker"]
    Scheduler --> Form["Booking Form"]
    Scheduler --> Confirmation["Confirmation"]
    Scheduler --> Proxy["Host Booking Proxy"]
    Proxy -->|"GET availability"| Availability["Meeting Availability"]
    Proxy -->|"POST booking"| Booking["Booking Result"]
    Booking --> Confirmation
    Schema["Meeting Booking Schema"] --> Scheduler
    Schema --> Form
    Schema --> Slots
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `MeetingSchedulerDirectory` | Fetches or receives scheduling links, flattens purpose groups, renders stable-height rows, and paginates links. |
| `HubSpotMeetingScheduler` | Owns the booking state machine, availability lifecycle, timezone resolution, flow variants, error handling, and composition of the booking card. |
| `SchedulerContextPanel` | Displays host identity, meeting title, description, duration choices, timezone selection, and the single back edge. |
| `SchedulerModalHeader` | Provides the compact modal-specific version of host, duration, and timezone context. |
| `HostIdentity` | Renders one to three host rows or an avatar stack and host count for larger teams. |
| `SlotPicker` | Renders a controlled month calendar and timezone-aware time chips. |
| `BookingForm` | Validates and submits attendee details and dynamically declared meeting questions. |
| `BookingContextSummary` | Displays read-only context collected by the page before the form. |
| `Confirmation` | Displays the booked title, localized time, duration, and invite notice. |
| `MeetingSchedulerModal` | Wraps the scheduler in a modal and closes it after a successful booking. |

## Runtime Data Flow

The browser communicates only with a host proxy. The proxy owns the integration with HubSpot and is responsible for authentication, rate limiting, bot verification, and translating upstream responses into the library schemas.

```mermaid
sequenceDiagram
    participant Visitor
    participant UI as "Meeting Scheduler"
    participant Proxy as "Host Proxy"
    participant HubSpot

    Visitor->>UI: Open directory or booking page
    UI->>Proxy: GET /api/meetings
    Proxy->>HubSpot: Read published meeting links
    HubSpot-->>Proxy: Link directory data
    Proxy-->>UI: Scheduling links
    Visitor->>UI: Select meeting link
    UI->>Proxy: GET /api/meetings/availability
    Proxy->>HubSpot: Read availability and form metadata
    HubSpot-->>Proxy: Slots, hosts, fields, consent
    Proxy-->>UI: Meeting availability
    Visitor->>UI: Choose duration, timezone, day, and time
    Visitor->>UI: Submit attendee details
    UI->>Proxy: POST /api/meetings/book
    Proxy->>HubSpot: Create meeting booking
    HubSpot-->>Proxy: Confirmation or booking error
    Proxy-->>UI: Booking result
    UI-->>Visitor: Confirmation or recovery state
```

The exact proxy contract is host-owned and is not redefined in this file. The components expect the `MeetingAvailability`, `SchedulingLink`, `BookingConfirmation`, and booking-error schemas exported by the library.

## Booking State Machine

The default `slot-first` flow starts with the calendar, moves to attendee details after a slot is chosen, and ends at confirmation. The opt-in `details-first` flow collects details before showing the calendar and submits when the visitor chooses a slot.

```mermaid
stateDiagram-v2
    [*] --> Slot
    Slot --> Details: "slot-first selects a time"
    Details --> Slot: "back"
    Slot --> DetailsFirstCalendar: "details-first continues"
    DetailsFirstCalendar --> Details: "back"
    DetailsFirstCalendar --> Submitting: "slot submits frozen details"
    Details --> Submitting: "slot-first submits"
    Submitting --> Confirmed: "booking accepted"
    Submitting --> Slot: "slot taken"
    Submitting --> Details: "validation or email error"
    Submitting --> Slot: "temporary or availability error"
    Confirmed --> Slot: "book another"
```

### Flow Presets

`SCHEDULER_FLOW_PRESETS` centralizes the differences between the two supported flows:

- `slot-first`: initial step `slot`, submit label `Confirm Booking`, and the standard scheduler height.
- `details-first`: initial step `details`, submit label `Continue`, and explanatory footer copy. The form validates and freezes its payload and humanity signals before the calendar is shown.

The state machine also resets when `meetingId` changes. This prevents a selected day, slot, confirmation, or stashed form payload from leaking into a different meeting link.

## Availability And Slot Selection

`useMeetingBooking` supplies availability, loading flags, month offset state, refetching, and booking operations to the entry component. A supplied `initialAvailability` is an SSR seed, not permanent truth: the module refetches after mount because scheduling availability is volatile.

### Duration

The first duration is selected by default without an extra wizard step. When several durations are available, the context panel or modal header renders duration buttons. Changing duration clears the selected day and slot because the available times are duration-dependent.

### Timezone

Timezone resolution is deliberately post-hydration to keep server and client first paint deterministic:

1. A visitor selection in the timezone control has highest priority.
2. `displayTimezone`, when supplied by the host, is the next priority.
3. The browser's resolved IANA timezone is used as the fallback.

Epoch milliseconds remain the wire representation. The timezone affects presentation only: calendar day grouping, time labels, summaries, and confirmation text.

### Calendar And Times

`SlotPicker` keeps the calendar mounted during month refetches. The calendar remains visible but disables days until the new availability arrives; only the time-chip region uses a loading skeleton. The picker:

- Groups epoch-millisecond slots by `dayKeyInZone`.
- Restricts navigation to the supported month range.
- Disables dates with no slots.
- Auto-selects the first available day in the visible month when the parent has no valid selection.
- Sorts times chronologically.
- Uses a bounded time-chip scroller on narrow layouts and a column scroller on larger layouts.
- Offers a direct next-month action when the visible month is fully booked.

The selected slot is cleared when the month or duration changes. In `details-first`, a synchronous in-flight ref prevents a second slot click from creating a duplicate booking request before React renders `isSubmitting`.

## Attendee Form

`BookingForm` is schema-driven. Built-in fields include email, first name, and last name. Additional fields come from the meeting link's normalized form metadata and are rendered using a control registry keyed by supported field type.

Supported control families include:

- Text and textarea fields.
- Decimal number fields with canonical wire formatting.
- Phone fields with trimming.
- Native date fields.
- Select and radio choices.
- Multiple checkbox values serialized with the schema's separator.
- Boolean checkbox questions.
- Choice questions rendered as one-tap chips when the host requests chips and the option count is within the six-option limit.

The same schema drives live validity and submit validation. This means a host-owned submit button cannot become enabled under rules that differ from the actual submit path.

### Field Layout And Overrides

Hosts can provide `fieldRows` to rearrange fields without replacing the form implementation. Row normalization removes unknown or duplicate slots, rebalances shortened rows, and appends unplaced required built-ins so a layout cannot silently omit identity fields.

`fieldCopy` changes drawn labels and placeholders only. It does not change the question name, validation rule, submitted value, or server contract. `optionalFields` narrows optional link-declared questions while required questions remain mandatory.

### Consent

The form supports two distinct consent mechanisms:

- **Host consent** is a host-supplied client-side gate. Its value is carried as `hostConsent` for the host route to strip and is not treated as a HubSpot consent record.
- **HubSpot legal consent** is rendered from the availability response, including processing copy, communication checkboxes, required flags, and privacy-policy text. The copy is rendered in the order supplied by the link.

Consent metadata is reconciled when availability is refreshed. Existing choices are preserved by communication type identifier, while newly introduced consent choices default to unchecked.

### Bot Protection And Form Rescue

At submit time, the form combines its values with:

- The host-provided honeypot field.
- Elapsed-time and other humanity signals from `useHumanitySignals`.
- Optional form-rescue fields and attempt identifiers.
- Booking context when the slot is submitted directly.

In `details-first`, humanity signals are captured before the form unmounts and are reused when the visitor chooses a slot. After a `SLOT_TAKEN` response, the default flow resets timing signals so a legitimate retry is not mistaken for an overly fast submission.

Form rescue is opt-in. When enabled, an accepted booking completes the rescue attempt even if the details form has already unmounted.

## Context And Presentation Components

`BookingContextSummary` shows read-only tags representing choices made above the booking form. A `BookingContextSlot` can reserve the maximum expected number of lines from first paint, preventing layout movement while context loads or changes. Empty context displays the supplied empty-state copy across the reserved area.

`HostIdentity` renders individual avatar rows for up to three hosts. Larger teams use a stacked avatar presentation and a count. Its loading state preserves the same host-row footprint.

`SchedulerContextPanel` is the stable left or top side of the card. It owns the single back affordance so the meaning of Back does not change location as the action panel moves between calendar, form, and confirmation. After a slot is chosen, duration controls become a static duration line and the timezone control is retained where the layout has room to display it.

`SchedulerModalHeader` provides the equivalent compact arrangement for the modal layout. The modal places the timezone beneath the host strip and keeps the selected duration visible while the visitor completes the form.

## Loading And Layout Stability

The module treats loading as a first-class visual state rather than replacing the page with an unrelated spinner. Loading scopes and co-located skeletons preserve:

- Directory row dimensions and pagination space.
- Context panel and modal header footprints.
- Calendar structure while availability is refetched.
- Form rows, labels, consent blocks, and submit controls.
- Fixed desktop card heights and internal scrolling regions.

`MEETING_SCHEDULER_H` defines the standard card dimensions, while `MEETING_SCHEDULER_DETAILS_FIRST_H` defines the details-first boxed stages. The details-first form itself is allowed to grow naturally so declared questions and consent content are not clipped inside an inner scroller.

## Directory Behaviour

`MeetingSchedulerDirectory` accepts either host-fetched `initialData` or performs a client-side request through `contentFetch`. It flattens purpose groups into rows and links each row to `bookingBasePath/{slug}`.

Each row can show:

- Meeting title and description.
- Available durations.
- Team classification.
- Audience badge.
- Host avatar stack.
- A hydration-safe next-available label.
- A keyboard-accessible chevron affordance.

The directory reserves space for a full page of rows and a fixed pagination slot. This prevents layout shifts during loading, page changes, short final pages, and pagination refetches. `includeAll` enables a full-portal view in which non-conforming links are grouped under the appropriate fallback purpose.

## Modal Behaviour

`MeetingSchedulerModal` is a 600-pixel-wide modal wrapper around the scheduler's `modal` layout. It accepts a resolved `SchedulingLink`, avoids fetching the directory a second time, and shows the scheduler while the link is loading.

In modal mode:

- The host strip, duration controls, and timezone row appear above the calendar.
- The calendar and time list share the modal card.
- Continue moves from the selected slot to the details form.
- The details form's submit button is rendered in the modal footer and associated with the form by `formId`.
- Cancel is available on narrow layouts.
- A successful booking shows a success toast, invokes `onBooked`, and closes the modal.

## Error And Fallback Handling

The scheduler fails closed when native rendering cannot faithfully represent the link. This occurs when a required question has no supported control or when consent metadata is malformed. In that case, `SchedulerDegradedCard` replaces the flow and may expose the supplied `fallbackUrl` through an `Open in HubSpot` action.

Booking errors are handled by category:

- `SLOT_TAKEN` returns the visitor to the calendar, refreshes availability, and displays an inline warning above the picker.
- Validation and invalid-email errors show a toast and, in `details-first`, return to the repopulated form.
- Temporary availability errors, meeting limits, and removed links show an error toast without duplicating the message inline.
- An in-flight duplicate request is ignored rather than surfaced as a second failure.

Hosts should mount the library toaster when using the scheduler, because non-slot booking failures intentionally use toast-only presentation.

## Accessibility And Interaction Guarantees

The implementation preserves several accessibility and interaction invariants:

- Form controls expose required and invalid state through native or ARIA attributes.
- Field errors are associated with their controls through the shared field primitives.
- Choice labels and radio identifiers are generated per option.
- Loading shells are inert and hidden from interaction.
- Directory rows use links and visible focus rings.
- Timezone selection uses a searchable IANA-zone control with live GMT offsets.
- A selected slot shows the loading state on the exact time chip being submitted.
- The single back edge has a stable position across booking steps.

## Integration Checklist

When embedding the Meeting Scheduler, provide:

1. A stable `meetingId` from the scheduling-link directory.
2. A host proxy implementing the availability and booking requests expected by the library schemas.
3. Optional `initialAvailability` or `initialData` for SSR and host-fetched rendering.
4. A valid `fallbackUrl` if the host wants an escape hatch for links that cannot be rendered natively.
5. A mounted toaster for toast-based booking errors.
6. `displayTimezone` only when the host intentionally pins presentation to a particular IANA zone.
7. `detailsFormProps` for serializable form layout, consent, field-copy, context, or optional-field customization.
8. `detailsForm` only when a thin wrapper around `BookingForm` is required; replacing the form contract removes built-in validation and bot-protection guarantees.
9. `onBooked` and `onStageChange` when the surrounding page needs booking lifecycle signals.

## Operational Boundaries

The Meeting Scheduler is a frontend integration boundary, not the source of truth for availability or booking policy. The proxy and upstream scheduling service remain authoritative for:

- Current availability and slot races.
- Meeting limits and removed links.
- Email validation policy.
- Consent persistence.
- Bot verification and rate limiting.
- Booking creation and calendar invite delivery.

The UI must therefore treat availability as volatile, preserve server error codes, and refresh after conflicts rather than assuming that a displayed slot is still bookable.
