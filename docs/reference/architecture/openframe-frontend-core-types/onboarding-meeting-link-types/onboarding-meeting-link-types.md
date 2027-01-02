# Onboarding Meeting Link Types

The Onboarding Meeting Link Types module defines the typed contract and query behavior used by the onboarding “Book a call” experience. It retrieves the scheduling-link directory from the content service, selects the most appropriate HubSpot meeting link for OpenFrame users, and exposes loading and empty states to the consuming UI.

The module is intentionally small: it does not render the meeting directory or manage a booking form. Instead, it provides a stable, reusable result containing one link or `null`.

## Module Location

The implementation is located at [`use-onboarding-meeting-link.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/onboarding/components/book-call/use-onboarding-meeting-link.ts).

## Responsibilities

The module has four responsibilities:

1. **Fetch the scheduling directory** from the content endpoint through the authenticated embed fetch utility.
2. **Cache the directory** with React Query so onboarding and other booking surfaces can share one request.
3. **Select one link** for the onboarding audience, with a safe fallback when content changes.
4. **Expose UI-ready state** through `OnboardingMeetingLinkResult`, distinguishing loading from an empty directory.

It does not own the HubSpot embed, audience-directory presentation, booking confirmation, or endpoint definition.

## Architecture Overview

The module connects the onboarding UI to shared frontend-core schemas and utilities. The endpoint is supplied by the application’s help-center endpoint map, while the response and link shapes come from the shared meeting-booking schema.

```mermaid
flowchart LR
    OnboardingPromo["Onboarding Book a Call Promo"] --> Hook["useOnboardingMeetingLink"]
    Hook --> Query["useSchedulingLinks"]
    Query --> Endpoint["EP.meetings"]
    Query --> Fetch["embedAuthedFetch"]
    Fetch --> ContentHub["Content Meeting Directory"]
    ContentHub --> Payload["SchedulingLinksPayload"]
    Payload --> Selector["pickOnboardingLink"]
    Selector --> Result["OnboardingMeetingLinkResult"]
    Result --> OnboardingPromo
    Schema["Shared Meeting Booking Schema"] --> Payload
```

## Core Contract

### Onboarding Meeting Link Result

`OnboardingMeetingLinkResult` is the public type returned by `useOnboardingMeetingLink`:

| Field | Type | Meaning |
| --- | --- | --- |
| `link` | `SchedulingLink \| null` | The selected meeting link, or `null` while data is loading or no link is available. |
| `isLoading` | `boolean` | `true` while React Query is still waiting for the scheduling directory to settle. |

The nullable `link` is deliberate. Consumers must not treat a missing link as an error by itself because it can represent either an in-progress request or a directory with no usable scheduling links. `isLoading` provides the distinction.

### Shared Response Types

The module imports `SchedulingLink` and `SchedulingLinksPayload` from `@flamingo-stack/openframe-frontend-core/schemas/meeting-booking-schema`.

The implementation relies on the payload having:

- A `purposes` collection.
- A purpose identifier in `group.purpose`.
- A `links` collection for each purpose group.
- A `SchedulingLink` value at each link position.

The module does not duplicate or transform the shared link shape. This keeps the booking contract owned by the shared frontend-core package while the onboarding-specific audience choice remains local to the application.

## Selection Behavior

The private `pickOnboardingLink` function applies a two-stage selection policy:

1. Find the purpose whose slug is `openframe-users` and return its first link.
2. If that purpose is absent or has no first link, return the first link from any group containing at least one link.
3. If the payload is absent, has no purposes, or contains no links, return `null`.

The preferred purpose is represented by the `ONBOARDING_PURPOSE` constant. The label is content-managed, so the fallback prevents a rename in the content hub from silently removing the onboarding promotion.

```mermaid
flowchart TD
    Start["Scheduling payload received"] --> HasPayload{{"Payload available?"}}
    HasPayload -->|"No"| Empty["Return null"]
    HasPayload -->|"Yes"| Preferred["Find openframe-users purpose"]
    Preferred --> PreferredLink{{"Preferred group has a first link?"}}
    PreferredLink -->|"Yes"| UsePreferred["Return preferred first link"]
    PreferredLink -->|"No"| AnyGroup["Find first non-empty group"]
    AnyGroup --> AnyLink{{"Fallback link available?"}}
    AnyLink -->|"Yes"| UseFallback["Return fallback first link"]
    AnyLink -->|"No"| Empty
```

## Query Lifecycle

`useSchedulingLinks` uses `useQuery` with the following configuration:

| Setting | Value | Purpose |
| --- | --- | --- |
| Query key | `['scheduling-links', EP.meetings]` | Identifies the directory request and allows related booking surfaces to share its cache entry. |
| `staleTime` | Five minutes | Avoids repeatedly fetching content that is unlikely to change during a short user session. |
| Request cache | `no-store` | Prevents a missing endpoint response from being pinned by the browser or an intermediate cache. |
| Query result | `SchedulingLinksPayload \| null` | Uses `null` for an intentional 404 or 410 “no directory” response. |

The query function calls `embedAuthedFetch(EP.meetings, { cache: 'no-store' })`. The authenticated embed fetch is required because the content gateway role-gates the `/content/**` surface.

```mermaid
sequenceDiagram
    participant Promo as Onboarding Promo
    participant Hook as useOnboardingMeetingLink
    participant Query as React Query
    participant Fetch as embedAuthedFetch
    participant Hub as Content Hub

    Promo->>Hook: Request meeting link
    Hook->>Query: Read scheduling-links cache
    alt Cache is fresh
        Query-->>Hook: Cached payload
    else Request is needed
        Query->>Fetch: GET EP.meetings with no-store
        Fetch->>Hub: Authenticated content request
        Hub-->>Fetch: Directory response
        Fetch-->>Query: Response
        Query-->>Hook: Payload, null, or error
    end
    Hook->>Hook: Select preferred or fallback link
    Hook-->>Promo: link and isLoading
```

## HTTP Response Handling

The query function treats responses according to their meaning:

- **HTTP 200-range success:** Parse and return the response JSON as `SchedulingLinksPayload`.
- **HTTP 404 or 410:** Return `null`. These statuses indicate that the hub currently offers no scheduling directory, so the promotional UI can degrade without creating a persistent query error.
- **Any other non-success response:** Throw an error containing the status code. React Query can then apply its retry behavior rather than permanently hiding the promotion after a transient failure.

The explicit `no-store` request option is important for the 404/410 path. A cached missing response could otherwise suppress later requests after scheduling links are restored.

## Public Hook Behavior

`useOnboardingMeetingLink` composes the query and selector:

1. It calls `useSchedulingLinks`.
2. It passes the query data to `pickOnboardingLink`.
3. It returns the selected link and `query.isPending` as `isLoading`.

The resulting states are:

| Query state | `link` | `isLoading` | Consumer interpretation |
| --- | --- | --- | --- |
| Initial request | `null` | `true` | Keep the loading state or defer rendering the booking action. |
| Successful preferred match | First `openframe-users` link | `false` | Render the onboarding booking action. |
| Successful fallback match | First link from another non-empty group | `false` | Render a generic available onboarding call. |
| Successful empty directory | `null` | `false` | Hide or disable the booking action without treating it as a runtime failure. |
| 404 or 410 | `null` | `false` | Treat scheduling as unavailable. |
| Other request failure | Query error, with no selected link | Query-managed state | Allow the surrounding UI or error policy to handle the failure. |

## Dependency Relationships

### Application Dependencies

- `EP.meetings` from the help-center endpoint module supplies the content endpoint used by the query.
- `useOnboardingMeetingLink` is located within the onboarding book-call feature and is intended for the onboarding promotion.

### Shared Package Dependencies

- `SchedulingLink` and `SchedulingLinksPayload` come from `@flamingo-stack/openframe-frontend-core/schemas/meeting-booking-schema`.
- `embedAuthedFetch` comes from `@flamingo-stack/openframe-frontend-core/utils`.
- `useQuery` comes from `@tanstack/react-query`.

```mermaid
classDiagram
    class OnboardingMeetingLinkResult {
        +SchedulingLink link
        +boolean isLoading
    }
    class SchedulingLinksPayload {
        +PurposeGroup[] purposes
    }
    class PurposeGroup {
        +string purpose
        +SchedulingLink[] links
    }
    class SchedulingLink {
        +meeting URL and metadata
    }
    class useSchedulingLinks {
        +query SchedulingLinksPayload or null
    }
    class useOnboardingMeetingLink {
        +OnboardingMeetingLinkResult result
    }

    useOnboardingMeetingLink --> useSchedulingLinks
    useSchedulingLinks --> SchedulingLinksPayload
    SchedulingLinksPayload --> PurposeGroup
    PurposeGroup --> SchedulingLink
    useOnboardingMeetingLink --> OnboardingMeetingLinkResult
    OnboardingMeetingLinkResult --> SchedulingLink
```

## Integration Guidance

A consuming component should use both fields from the hook rather than inferring loading from `link`:

```typescript
const { link, isLoading } = useOnboardingMeetingLink();

if (isLoading) {
  // Keep the booking action in a loading state or defer it.
}

if (!isLoading && link) {
  // Render the booking action using the selected link.
}

if (!isLoading && !link) {
  // Omit or disable the promotion because no scheduling link is available.
}
```

The consumer should not independently fetch `/content/api/meetings`, search for `openframe-users`, or hard-code a HubSpot URL. Those decisions belong to this module so that caching, authentication, content fallback, and audience selection remain consistent.

## Operational Considerations

### Content Management

The preferred audience slug is content-managed. If the hub changes the `OpenFrame Users` slug without updating this module, the fallback still selects the first available link. This favors a usable generic booking destination over removing the onboarding call entirely.

### Authentication

The request uses `embedAuthedFetch` rather than an unauthenticated browser fetch because the content gateway protects the meeting directory. Authentication failures are not converted into an empty result; they follow the non-success error path and remain observable to the query layer.

### Caching

React Query considers the result fresh for five minutes. The underlying request uses `cache: 'no-store'`, which prevents browser or intermediary caching from masking changes to the scheduling directory, especially recovery from a 404 or 410 response.

### Resilience

The module is resilient to three content variations:

- The preferred purpose is missing.
- The preferred purpose exists but has no links.
- All purpose groups are empty.

Only the last case produces a settled `null` result without a query error. Transport or server failures remain errors so they can be retried and diagnosed.

## Testing Focus

Tests for this module should cover behavior rather than implementation details. The important cases are:

1. A preferred `openframe-users` group returns its first link.
2. A preferred group without links falls back to the first link in another non-empty group.
3. A payload with no usable links returns `null`.
4. An undefined or null query payload returns `null` without throwing.
5. A 404 response resolves to `null`.
6. A 410 response resolves to `null`.
7. Other non-success responses throw an error containing the status code.
8. The query uses the meetings endpoint and `no-store` caching.
9. The public hook exposes the query pending state as `isLoading`.

## Maintenance Notes

When changing this module:

- Preserve the shared `SchedulingLink` and `SchedulingLinksPayload` types unless the shared schema changes first.
- Keep the query key aligned with other consumers of the scheduling directory.
- Retain the 404/410 distinction from retryable or unexpected failures.
- Keep the preferred purpose slug and fallback behavior documented if content-management conventions change.
- Avoid moving endpoint or authentication logic into the consuming presentation component.
