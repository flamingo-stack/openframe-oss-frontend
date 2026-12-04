# Hooks Use Meeting Booking

The Hooks Use Meeting Booking module provides the data layer for the meeting scheduler. It combines month-scoped availability queries with a guarded booking mutation, exposing a small stateful API that scheduler views can use without implementing transport, caching, loading, or duplicate-submit behavior themselves.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by the web application. Source: [use-meeting-booking.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-meeting-booking.ts).

## Purpose and Scope

Hooks Use Meeting Booking is responsible for:

- Loading availability for one meeting link and one calendar-month offset.
- Reusing previously visited months through the React Query cache.
- Refetching availability whenever a cached month is shown again because availability is treated as live data.
- Supporting first-paint availability supplied by a host as `initialAvailability`.
- Suppressing data fetching while a loading scope owns the scheduler's loading presentation.
- Submitting a booking through the host proxy.
- Converting transport failures and unrecognized server error codes into typed booking results.
- Preventing concurrent booking submissions, including submissions dispatched within the same event tick.
- Providing a recovery action for a slot that becomes unavailable before booking.

The hook does not render a calendar, time list, form, confirmation page, or error card. Those presentation responsibilities belong to the meeting scheduler surface, including the `HubSpotMeetingScheduler` component in the same frontend-core library.

## Architectural Context

The hook is a client-side adapter between scheduler UI components, React Query, and host-proxied meeting endpoints. The host supplies a `QueryClientProvider`; the library deliberately does not create one internally.

```mermaid
flowchart LR
    Scheduler["Meeting Scheduler UI"] --> Hook["useMeetingBooking"]
    Hook --> Query["React Query"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Proxy["Host Content Proxy"]
    Proxy --> Availability["GET /api/meetings/availability"]
    Proxy --> Booking["POST /api/meetings/book"]
    Hook --> Loading["Loading Scope"]
    Hook --> Schema["Meeting Booking Schema"]
```

### Runtime Dependencies

| Dependency | Responsibility |
| --- | --- |
| React | Stores the selected month, tracks the active meeting link, and closes the synchronous submit race window. |
| `@tanstack/react-query` | Caches availability, manages query status, performs mutations, and exposes invalidation. |
| `useLoadingScope` | Indicates that an enclosing loading scope owns the initial loading experience. |
| `contentFetch` | Routes requests through the host's embed-auth adapter when one is registered, otherwise uses the browser fetch implementation. |
| Meeting booking schema | Supplies availability, confirmation, and typed booking error contracts. |
| HubSpot meetings convention | Supplies the maximum supported month offset used to clamp navigation. |

## Core Components

### `BookingResult`

`BookingResult` is the normalized result returned by `book` and by the booking mutation. It has the following shape:

- `ok`: Indicates whether the booking was accepted.
- `confirmation`: Present for successful bookings and shaped as a `BookingConfirmation`.
- `code`: Present for failures and restricted to the library's `MeetingBookingErrorCode` values.
- `message`: An optional server-provided or local recovery message.

A failed request is represented as data rather than a rejected promise. This lets the scheduler choose recovery UI by error code without requiring every caller to wrap the booking operation in exception handling.

### `meetingAvailabilityKey`

`meetingAvailabilityKey` creates the canonical React Query key for one availability cell:

```typescript
meetingAvailabilityKey(apiBaseUrl, meetingId, monthOffset)
```

The resulting key contains:

1. The fixed namespace `meeting-availability`.
2. The API base URL.
3. The meeting identifier.
4. The non-negative month offset.

The function is exported so host applications can prefetch a month or invalidate a month after an external booking event without reproducing the key format.

### `useMeetingBooking`

`useMeetingBooking` accepts:

```typescript
useMeetingBooking({
  meetingId: string,
  apiBaseUrl?: string,
  initialAvailability?: MeetingAvailability,
})
```

`apiBaseUrl` defaults to an empty string, allowing the host to use same-origin API paths. `initialAvailability` is optional and is accepted only when its `meetingId` matches the requested meeting.

## Availability Model

Availability is fetched per meeting link and per month offset. The `MeetingAvailability` payload contains:

- `meetingId`: The meeting link or scheduling identifier represented by the payload.
- `monthOffset`: The calendar offset represented by the payload.
- `hasMore`: Whether later calendar ranges are available.
- `durationsMs`: Offered meeting durations in milliseconds.
- `slotsByDurationMs`: Slot start times, represented as epoch milliseconds and grouped by duration.
- `formFields`: Dynamic fields required by the booking form.
- `legalConsent`: The meeting provider's consent copy when consent is enabled, otherwise `null`.
- `hosts`: An optional display-only host projection. It does not expose host email addresses or busy-time data.

The hook does not transform the payload. It returns the server-shaped availability object so the scheduler can derive date cells, duration choices, time choices, dynamic fields, legal consent, and host presentation from one response.

## Availability Query Lifecycle

The query key changes when the API base URL, meeting identifier, or month offset changes. React Query therefore maintains separate cache entries for each meeting and month.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Loading: "Query enabled"
    Loading --> Available: "Availability response succeeds"
    Loading --> Failed: "Availability response fails"
    Available --> Revalidating: "Month is shown again"
    Revalidating --> Available: "Fresh response succeeds"
    Revalidating --> Failed: "Refresh fails"
    Failed --> Loading: "Query retries through caller navigation"
    Available --> Idle: "Loading scope disables query"
```

### Live Data and Staleness

The query uses a zero-millisecond stale time. This is intentional:

- A cached month can render immediately when revisited.
- React Query still considers that cached value stale and refetches it.
- A slot that was removed by the organizer or consumed elsewhere is less likely to remain selectable.
- The hook never uses `placeholderData: keepPreviousData`, because slots from the previous month must not appear under the newly selected month.

The result is a deliberate split between visual continuity and data correctness: the calendar can remain derived from the selected date while the time column waits for the month-specific payload.

### Initial Availability Seeding

A host may provide `initialAvailability` for server-rendered or otherwise preloaded first paint. The seed is used only when both conditions hold:

- Its `meetingId` matches the hook's `meetingId`.
- Its `monthOffset` matches the currently selected month.

The seed is stamped as infinitely old by setting its update time to zero. It can therefore render immediately while still triggering a network refresh. If the meeting link changes, the seed from the previous link is not reused.

### Loading Scope Behavior

When `useLoadingScope` reports that a loading scope is active, the availability query is disabled. The scheduler's loading components are expected to render the appropriate skeleton state. This avoids duplicate fetching and prevents the data hook from competing with a parent-controlled loading transition.

## Month Navigation

The hook initializes `monthOffset` from a matching initial payload or from zero. `setMonthOffset` clamps every requested value to the range supported by the HubSpot meetings convention:

- Values below zero resolve to zero.
- Values beyond the configured maximum resolve to the maximum.
- Valid values are stored as the active month offset.

Changing `meetingId` resets the offset to zero. The reset uses a layout effect so the availability query observes the new meeting's first month in the same commit rather than briefly querying the new meeting at the previous meeting's month.

```mermaid
flowchart TD
    Input["Requested Month Offset"] --> Clamp["Clamp to Supported Range"]
    Clamp --> Key["Build Availability Query Key"]
    Key --> Query["Fetch Meeting Availability"]
    LinkChange["Meeting ID Changes"] --> Reset["Reset Offset to Zero"]
    Reset --> Key
```

## Booking Flow

Booking uses a React Query mutation with `retry: false`. The operation is a write, so retrying an ambiguous response could create a second booking. The hook therefore makes the scheduler responsible for deciding whether and when to offer a manual retry.

```mermaid
sequenceDiagram
    participant Visitor
    participant Scheduler
    participant Hook
    participant Proxy
    participant BookingService
    Visitor->>Scheduler: Select slot and submit form
    Scheduler->>Hook: book(payload)
    Hook->>Hook: Acquire submit token
    Hook->>Proxy: POST /api/meetings/book
    Proxy->>BookingService: Forward booking request
    BookingService-->>Proxy: Confirmation or typed failure
    Proxy-->>Hook: HTTP response
    Hook->>Hook: Normalize response
    Hook-->>Scheduler: BookingResult
    Scheduler-->>Visitor: Confirmation or recovery UI
```

### Booking Payload

The hook accepts a `Record<string, unknown>` payload and serializes it as JSON with a `Content-Type: application/json` header. Payload construction is intentionally left to the scheduler because it combines the selected slot, duration, visitor form fields, and any consent values represented by the availability response.

### Success Handling

Any successful HTTP response produces:

```typescript
{
  ok: true,
  confirmation: responseJson as BookingConfirmation
}
```

The confirmation contract includes the meeting identifier, title, start time in epoch milliseconds, and duration in milliseconds.

### Error Normalization

For a non-success response, the hook reads the JSON body when possible. If the body contains a recognized error code, that code is returned. If the code is missing or unknown, the result falls back to `TEMPORARILY_UNAVAILABLE`. A string `error` field is passed through as `message` when available.

Network failures, response parsing failures, and other exceptions also produce `TEMPORARILY_UNAVAILABLE`. The mutation function is typed so it does not expose rejected booking errors to callers.

## Duplicate-Submit Protection

The hook has two complementary submission guards:

1. React Query's `isPending` state describes the mutation's visible lifecycle.
2. `submittingRef` synchronously locks the first call before awaiting the mutation.

The ref is required because a second call can be dispatched in the same event tick before React Query has caused a render that reflects `isPending`. Each submission receives a unique token. The `finally` block clears the lock only when the token still owns it, preventing an older completion from clearing a newer lock.

A re-entrant call returns a validation result with the sentinel message `Already submitting`. This is a local control-flow result, not a server booking error.

## Slot-Race Recovery

A visitor may select a slot that becomes unavailable before the booking request reaches the service. The returned `refetchAvailability` callback invalidates the active month query so the scheduler can reload current slots.

Invalidation is best effort. If invalidation itself fails, the hook leaves the existing grid visible rather than blanking the scheduler. The caller can decide whether to display a retry affordance, a conflict message, or both.

```mermaid
flowchart TD
    Select["Visitor Selects Slot"] --> Submit["Submit Booking"]
    Submit --> Result{{"Booking Accepted?"}}
    Result -->|"Yes"| Confirm["Show Confirmation"]
    Result -->|"No, Slot Conflict"| Invalidate["Invalidate Active Month"]
    Invalidate --> Refresh["Refetch Availability"]
    Refresh --> Choose["Select a Current Slot"]
    Result -->|"No, Other Failure"| Recover["Show Code-Specific Recovery UI"]
```

## Returned API

`useMeetingBooking` returns a readonly object with the following properties:

| Property | Meaning |
| --- | --- |
| `availability` | Current `MeetingAvailability`, or `null` before data is available. |
| `isLoadingAvailability` | The query has not produced a result for the current month. |
| `isFetchingAvailability` | Any availability request is in flight, including silent revalidation of cached data. |
| `availabilityError` | The availability query error message, or `null`. |
| `monthOffset` | The clamped active month offset. |
| `setMonthOffset` | Callback that changes the active month within the supported range. |
| `refetchAvailability` | Best-effort invalidation callback for the active month. |
| `book` | Async guarded booking function accepting a JSON-compatible record. |
| `isSubmitting` | Whether the React Query booking mutation is pending. |

The distinction between `isLoadingAvailability` and `isFetchingAvailability` is important. The former is appropriate for an empty times column; the latter can indicate a background refresh while already-rendered data remains usable.

## Request and Cache Flow

```mermaid
flowchart LR
    Inputs["Meeting ID, API Base, Month"] --> Key["meetingAvailabilityKey"]
    Key --> Cache["React Query Cache"]
    Cache -->|"Cached month renders immediately"| Calendar["Calendar and Times UI"]
    Cache -->|"Zero stale time"| FetchAvailability["Fetch Availability"]
    FetchAvailability --> ContentFetch["contentFetch"]
    ContentFetch --> HostAuth["Optional Embed Auth Adapter"]
    HostAuth --> AvailabilityEndpoint["Availability Endpoint"]
    AvailabilityEndpoint --> Cache
    Cache --> Calendar
```

## Integration Requirements

A host integrating the hook should:

1. Mount the scheduler beneath a React Query `QueryClientProvider`.
2. Pass a stable `meetingId` for the scheduling link currently being displayed.
3. Pass `apiBaseUrl` when the meeting endpoints are not same-origin.
4. Pass a matching `initialAvailability` only when it represents the initial meeting and month.
5. Treat `availability` as month-scoped data and avoid displaying old time slots under a new month caption.
6. Use `isFetchingAvailability` for refresh indicators and `isLoadingAvailability` for empty-state or skeleton decisions.
7. Handle `BookingResult.code` explicitly, including the local `VALIDATION` result used for re-entrant submissions.
8. Call `refetchAvailability` when a booking response indicates that the selected slot is no longer available.
9. Avoid adding client-side retries around `book`, because the hook intentionally disables mutation retries.
10. Keep request authentication at the host boundary. Embedded applications receive authentication through `contentFetch` when an embed-auth adapter is registered.

## Failure Modes and Recovery

| Situation | Hook behavior | Recommended scheduler behavior |
| --- | --- | --- |
| Availability request fails | Sets `availabilityError`; no availability result is returned for the failed request. | Preserve the date context and offer a refresh or navigation action. |
| Cached month is revisited | Shows cached data and immediately revalidates it. | Distinguish background fetching from an empty initial load. |
| Meeting link changes | Resets the month offset to zero. | Reset calendar navigation and render the new link's first month. |
| Booking returns a recognized error | Returns `ok: false` with the typed code. | Select code-specific messaging and recovery UI. |
| Booking returns an unknown error code | Maps the response to `TEMPORARILY_UNAVAILABLE`. | Show generic temporary-failure recovery. |
| Network or JSON failure during booking | Returns `TEMPORARILY_UNAVAILABLE`; does not reject. | Allow a deliberate user-initiated retry. |
| Booking called while another booking is pending | Returns `VALIDATION` with `Already submitting`. | Keep the form disabled or ignore the local duplicate result. |
| Selected slot is taken before booking | Booking failure can be followed by `refetchAvailability`. | Invalidate the current month and ask the visitor to choose again. |

## Design Decisions

### Why React Query Owns Availability

Availability is a server resource with a meaningful identity: meeting link plus month. React Query expresses that identity directly in the key, retains previously visited months, exposes independent loading and fetching states, and supports targeted invalidation. A local effect and state pair would need to recreate these behaviors and would tend to re-fetch and re-skeletonize months when visitors page backward.

### Why Previous-Month Data Is Not Used as Placeholder Data

Previous-month slots are semantically invalid for the current month. Keeping them visible during a query transition could make dates appear bookable when they do not belong to the displayed calendar. The hook instead keeps the calendar structure available while allowing the time selection area to remain inert until current-month data arrives.

### Why Booking Errors Are Values

A booking may fail for expected business reasons such as a conflict, validation problem, or temporary provider issue. Returning a typed result makes these outcomes part of the scheduler contract and avoids conflating expected booking outcomes with programming exceptions.

### Why Booking Is Never Retried

A retryable POST can create duplicate meetings if the first request succeeded but its response was lost. The hook treats the absence of automatic retries as a safety property and relies on the synchronous submit lock to prevent duplicate dispatches from the client.

## Testing and Maintenance Considerations

Tests and future changes should verify:

- Query keys differ for different API bases, meeting identifiers, and month offsets.
- Month offsets are clamped at both boundaries.
- A link change resets the offset before the next query observes it.
- A matching initial payload renders immediately and is still revalidated.
- A nonmatching initial payload is ignored.
- Loading scopes disable the availability query.
- Cached months can render while silent revalidation is reported through `isFetchingAvailability`.
- Booking mutations are not retried.
- Unknown, malformed, and network booking failures map to `TEMPORARILY_UNAVAILABLE`.
- A same-tick second booking call is rejected with `VALIDATION` and `Already submitting`.
- An earlier booking completion cannot release a newer submit lock.
- Availability invalidation targets only the active meeting and month.

The hook is part of the published frontend-core artifact, so changes to its returned object, query key, endpoint contract, or error code mapping should be treated as integration-sensitive API changes for every host scheduler.
