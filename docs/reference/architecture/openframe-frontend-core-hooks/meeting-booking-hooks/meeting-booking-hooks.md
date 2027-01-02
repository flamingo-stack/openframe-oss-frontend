# Meeting Booking Hooks

The Meeting Booking Hooks module provides the data layer for the meeting scheduler used by the OpenFrame frontend. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by the host application rather than implemented directly in this repository.

The module coordinates month-scoped availability queries, live revalidation, month navigation, booking submission, and typed recovery states. It deliberately keeps transport and cache behavior inside a React hook so scheduler components can focus on rendering dates, times, forms, consent copy, and confirmation states.

Source implementation: [use-meeting-booking.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-meeting-booking.ts)

## Module Scope

The Meeting Booking Hooks module exports three primary contracts:

- `BookingResult`, the normalized result returned by a booking attempt.
- `meetingAvailabilityKey`, the canonical React Query key for one meeting link and month.
- `useMeetingBooking`, the hook that exposes availability, navigation, refetching, and booking operations.

The implementation also exports the `BOOKING_IN_FLIGHT_MESSAGE` sentinel used when a second booking is attempted while the first is still pending.

## Responsibilities

The hook is responsible for:

1. Reading availability through the host proxy at `/api/meetings/availability`.
2. Caching availability independently for each meeting link and month offset.
3. Seeding the first render with optional server-provided availability.
4. Clamping month navigation to the supported range.
5. Resetting the month to the current month when the meeting link changes.
6. Revalidating availability without replacing the visible calendar with a different month’s data.
7. Posting booking payloads to `/api/meetings/book`.
8. Normalizing transport and server failures into `MeetingBookingErrorCode` values.
9. Preventing concurrent booking submissions, including same-tick re-entrant calls.

It does not mount a `QueryClientProvider`, render scheduler UI, or define the host proxy. The host application supplies the query provider and the `apiBaseUrl` configuration.

## Architecture Overview

The module sits between scheduler presentation components and host-proxied meeting APIs. React Query owns request state and caching, while `contentFetch` supplies the transport path that preserves embedded-host authentication behavior.

```mermaid
flowchart TD
    SchedulerUI["Meeting Scheduler UI"] --> MeetingHook["useMeetingBooking"]
    MeetingHook --> ReactQuery["React Query"]
    MeetingHook --> ContentFetch["contentFetch"]
    ReactQuery --> AvailabilityCache["Month Availability Cache"]
    ContentFetch --> HostProxy["Host Proxy"]
    HostProxy --> AvailabilityEndpoint["Availability Endpoint"]
    HostProxy --> BookingEndpoint["Booking Endpoint"]
    MeetingHook --> BookingMutation["Booking Mutation"]
    BookingMutation --> ContentFetch
```

### Runtime Ownership

| Concern | Owner | Behavior |
| --- | --- | --- |
| Scheduler rendering | Host scheduler components | Reads the hook’s returned state and chooses calendar, time, form, error, or confirmation UI. |
| Availability query state | React Query | Tracks data, pending state, fetching state, errors, and cache entries. |
| Availability transport | `contentFetch` and host proxy | Sends authenticated requests using the configured `apiBaseUrl`. |
| Availability freshness | `useMeetingBooking` | Uses a zero stale time so every displayed month is revalidated. |
| Booking transport | React Query mutation and `contentFetch` | Sends one non-retried `POST` request. |
| Duplicate-submit protection | `submittingRef` | Rejects re-entrant calls before they reach the mutation transport. |

## Public Contracts

### `BookingResult`

`BookingResult` always resolves as a value rather than exposing a rejected booking promise to the scheduler:

```typescript
interface BookingResult {
  ok: boolean;
  confirmation?: BookingConfirmation;
  code?: MeetingBookingErrorCode;
  message?: string;
}
```

Successful results set `ok` to `true` and include a `BookingConfirmation`. Failed results set `ok` to `false` and include a typed error code when available. A human-readable message may be present for server-provided errors.

The hook maps unknown server codes and transport failures to `TEMPORARILY_UNAVAILABLE`. A re-entrant booking call is represented as `VALIDATION` with the `Already submitting` sentinel message; this is a concurrency signal for the scheduler, not a server validation failure.

### `meetingAvailabilityKey`

The key is a tuple containing the API base URL, meeting identifier, and month offset:

```typescript
meetingAvailabilityKey(apiBaseUrl, meetingId, monthOffset)
// ['meeting-availability', apiBaseUrl, meetingId, monthOffset]
```

This key prevents availability from different hosts, meeting links, or months from sharing cache entries. Hosts can use the exported function to prefetch or invalidate the exact month represented by the scheduler.

### `useMeetingBooking` Options

```typescript
type UseMeetingBookingOptions = {
  meetingId: string;
  apiBaseUrl?: string;
  initialAvailability?: MeetingAvailability;
};
```

- `meetingId` identifies the meeting link or meeting definition sent to the host API.
- `apiBaseUrl` prefixes both API routes. It defaults to an empty string, allowing same-origin requests.
- `initialAvailability` optionally supplies server-rendered availability for the matching meeting and month.

## Returned State And Operations

| Return value | Meaning |
| --- | --- |
| `availability` | Current `MeetingAvailability`, or `null` before data is available. |
| `isLoadingAvailability` | No availability data is ready for the current query. |
| `isFetchingAvailability` | Any availability request is in flight, including background revalidation. |
| `availabilityError` | React Query’s availability error message, or `null`. |
| `monthOffset` | Current bounded month offset. |
| `setMonthOffset(offset)` | Moves to a month after clamping the value to the supported range. |
| `refetchAvailability()` | Invalidates the current month so it can be fetched again. |
| `book(payload)` | Performs a booking and resolves to a normalized `BookingResult`. |
| `isSubmitting` | Indicates that the React Query booking mutation is pending. |

The distinction between `isLoadingAvailability` and `isFetchingAvailability` is intentional. A cached calendar can remain visible while a silent request updates it, so presentation code can show a narrow loading treatment around time selection instead of replacing the entire scheduler.

## Availability Query Lifecycle

Availability is requested with a GET query containing the meeting identifier and month offset:

```text
/api/meetings/availability?meeting=<meetingId>&monthOffset=<monthOffset>
```

The query uses the following behavior:

- The query key is unique per host, meeting, and month.
- The query is disabled while the host loading scope is active.
- The query uses `staleTime: 0`, because availability is live and a cached month must be checked when it is shown again.
- The query does not use previous-month placeholder data. A previous month’s slots must never appear under the current month’s calendar.
- An optional matching seed is displayed immediately and marked as old, causing an immediate revalidation.
- A failed revalidation does not deliberately blank the existing card; the previously available grid can remain visible as a best-effort fallback.

```mermaid
sequenceDiagram
    participant UI as Scheduler UI
    participant Hook as Meeting Hook
    participant Query as React Query
    participant Proxy as Host Proxy
    participant API as Availability API

    UI->>Hook: Select meeting or month
    Hook->>Query: Read key for host, meeting, month
    Query->>Proxy: GET availability with signal
    Proxy->>API: Forward authenticated request
    API-->>Proxy: Meeting availability
    Proxy-->>Query: JSON response
    Query-->>Hook: Data and request state
    Hook-->>UI: Calendar and time-column state
```

### Availability Payload

`MeetingAvailability` contains the data needed by the scheduler, including:

- `meetingId` and `monthOffset` identifying the response cell.
- `hasMore` for month navigation decisions.
- `durationsMs`, the offered meeting durations in milliseconds.
- `slotsByDurationMs`, a map from duration to bookable epoch-millisecond start times.
- `formFields`, the fields required by the booking form.
- `legalConsent`, the whitelisted consent copy when consent is enabled, or `null` otherwise.
- Optional display-only `hosts` information. The contract intentionally excludes host email addresses and busy-time data.

The hook treats this payload as opaque scheduler data and does not transform slot times or form definitions.

## Month Navigation And Meeting Changes

The initial month is derived from `initialAvailability` only when its `meetingId` matches the requested `meetingId`. Otherwise, the hook starts at offset zero.

`setMonthOffset` clamps offsets to the range from zero through `MAX_MONTH_OFFSET`. Negative values therefore resolve to the first month, and values beyond the supported horizon resolve to the final supported month.

When `meetingId` changes, a layout effect resets the month to zero. The layout timing ensures that the availability query observes the new meeting’s reset offset in the same commit, rather than briefly requesting the new meeting at the previous meeting’s month.

```mermaid
flowchart TD
    Start["Meeting ID or month changes"] --> LinkChanged{{"Meeting link changed?"}}
    LinkChanged -->|"Yes"| Reset["Reset month offset to zero"]
    LinkChanged -->|"No"| Clamp["Clamp requested offset"]
    Reset --> Key["Build availability key"]
    Clamp --> Key
    Key --> Query["Query meeting and month"]
    Query --> Render["Render calendar and times state"]
```

## Booking Flow

Booking is modeled as a mutation because it changes server state. The mutation is configured with `retry: false`; replaying a booking request could create an unintended duplicate meeting.

The `book` wrapper adds a synchronous identity lock around `mutateAsync`. A bare `isPending` check is insufficient because two event handlers can run before React Query updates observable state. The wrapper creates a unique token for each accepted submission, rejects any call while a token exists, and clears the lock only if the completing call still owns that token.

```mermaid
sequenceDiagram
    participant UI as Scheduler UI
    participant Hook as Meeting Hook
    participant Mutation as Booking Mutation
    participant Proxy as Host Proxy
    participant API as Booking API

    UI->>Hook: Submit booking payload
    Hook->>Hook: Acquire submit token
    alt Another submission is active
        Hook-->>UI: Return validation sentinel
    else Lock acquired
        Hook->>Mutation: Start mutateAsync
        Mutation->>Proxy: POST booking payload
        Proxy->>API: Forward request without retry
        API-->>Proxy: Success or typed error
        Proxy-->>Mutation: JSON response
        Mutation-->>Hook: Normalize BookingResult
        Hook->>Hook: Release owned token
        Hook-->>UI: Return booking result
    end
```

The booking request uses:

```text
POST /api/meetings/book
Content-Type: application/json
```

The request body is the scheduler-provided payload. The hook does not construct or validate individual form fields; the host scheduler and API contract provide that responsibility.

## Error Normalization

The mutation catches both HTTP-level failures and transport exceptions. Its normalization rules are:

1. A successful HTTP response becomes `{ ok: true, confirmation }`.
2. A known response `code` becomes the corresponding `MeetingBookingErrorCode`.
3. An unknown response code becomes `TEMPORARILY_UNAVAILABLE`.
4. A non-string server error is omitted from `message`.
5. A network, parsing, or `contentFetch` exception becomes `TEMPORARILY_UNAVAILABLE`.
6. The mutation never retries.

This gives the scheduler stable recovery branches without requiring it to catch rejected booking promises.

## Recovery And Revalidation

`refetchAvailability` invalidates the exact current-month query. The primary use case is a slot conflict: a slot can be available when rendered but taken by another visitor before submission.

The invalidation is best effort. If invalidation itself fails, the current grid is not intentionally discarded. The scheduler can continue presenting the last known availability while the surrounding host decides how to communicate the degraded state.

A typical recovery flow is:

```mermaid
flowchart TD
    Select["Visitor selects slot"] --> Submit["Submit booking"]
    Submit --> Outcome{{"Booking accepted?"}}
    Outcome -->|"Yes"| Confirm["Show confirmation"]
    Outcome -->|"Slot conflict"| Invalidate["Invalidate current month"]
    Invalidate --> Reload["Fetch live availability"]
    Reload --> Choose["Visitor chooses an available slot"]
    Outcome -->|"Other typed error"| Recover["Show scheduler recovery UI"]
```

## Loading Scope Integration

The hook reads `useLoadingScope`. When the hook is inside an active loading scope, the availability query is disabled. This allows the scheduler’s loading boundary to own initial skeleton rendering without the hook initiating a competing request.

Once the loading scope is inactive, React Query can execute the query using the current meeting, month, and optional seed. This arrangement keeps loading presentation and data fetching coordinated while preserving the same hook contract for embedded and non-embedded hosts.

## Dependency Relationships

```mermaid
flowchart LR
    Library["openframe-frontend-core library"] --> Hook["Meeting Booking Hooks"]
    Hook --> React["React state and effects"]
    Hook --> Tanstack["TanStack React Query"]
    Hook --> Loading["Loading Scope"]
    Hook --> Schema["Meeting Booking Schemas"]
    Hook --> Fetch["Embed Content Fetch"]
    Hook --> Convention["HubSpot Meeting Convention"]
    Fetch --> Host["Host API Proxy"]
```

The implementation comes from the OpenFrame OSS Library artifact consumed by this frontend. Its pinned dependency in this repository is `@flamingo-stack/openframe-frontend-core` version `0.0.1124` from the package preview registry. The source file linked above is the authoritative implementation reference for this module.

## Integration Requirements

A host integrating the hook must provide:

- A React Query `QueryClientProvider` around the scheduler and hook.
- A meeting identifier accepted by the host’s meeting endpoints.
- An availability endpoint at the host-proxied `/api/meetings/availability` route.
- A booking endpoint at the host-proxied `/api/meetings/book` route.
- `contentFetch` authentication support when the scheduler is embedded.
- A scheduler component that handles the returned typed booking codes and availability states.

The library does not create a query provider. Omitting the provider causes `useQueryClient` and the query hooks to fail at runtime.

## Operational Invariants

The following invariants are important when changing the module:

- Availability cache entries must remain separated by API base URL, meeting identifier, and month offset.
- Availability must not reuse a previous month as placeholder data.
- Availability should be revalidated whenever a month is displayed.
- Booking requests must not be retried automatically.
- A second booking must be rejected before it reaches the network, including same-tick submissions.
- Changing the meeting identifier must return navigation to month zero.
- Initial availability must only seed the matching meeting and month.
- Booking failures must resolve as typed `BookingResult` values rather than rejected mutation promises.
- The host proxy remains the transport boundary so embedded authentication is inherited consistently.

## Testing Considerations

Tests for this module should cover behavior rather than implementation details:

- Matching `initialAvailability` renders immediately and is revalidated.
- A seed for a different meeting is ignored.
- Month offsets are clamped at both boundaries.
- Changing `meetingId` resets the month before the next availability query.
- Different meeting IDs and month offsets produce independent query keys.
- The loading scope disables availability fetching.
- A background refetch reports `isFetchingAvailability` without requiring `isLoadingAvailability` to remain true.
- Known API error codes are preserved.
- Unknown API codes, malformed responses, and transport failures normalize to `TEMPORARILY_UNAVAILABLE`.
- A second `book` call returns the in-flight sentinel and does not invoke the transport.
- A failed booking does not trigger a retry.
- The submit lock is released after success and after failure.
- A stale completion cannot clear a newer submission token.
- `refetchAvailability` targets only the current meeting and month.

## Maintenance Notes

The most sensitive changes are those that affect cache identity, request freshness, or booking idempotency. Any change to the query key, stale-time policy, mutation retry policy, or submit lock should be reviewed together with the scheduler’s recovery UI and the host API behavior.

The module is intentionally small because it delegates presentation to the scheduler and shared transport concerns to the OpenFrame OSS Library. Keep meeting-specific data contracts in the meeting-booking schema and keep host authentication in `contentFetch` rather than duplicating either concern inside the hook.
