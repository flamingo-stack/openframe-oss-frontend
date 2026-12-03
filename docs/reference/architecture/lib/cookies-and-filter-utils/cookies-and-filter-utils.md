# Cookies And Filter Utils

## Overview

The Cookies And Filter Utils module provides two small, browser-facing utility areas used across the OpenFrame web application:

- Cookie access through `apps/web/src/lib/cookies.ts`.
- Shared filter-option normalization and deduplication through `apps/web/src/lib/filter-utils.ts`.

The module keeps browser persistence and filter-shaping behavior in predictable, reusable boundaries. Cookie operations are deliberately best effort, while filter operations are deterministic and defensive against missing or inconsistent backend data.

## Responsibilities

| Area | Responsibility | Primary Component |
| --- | --- | --- |
| Cookie access | Read and serialize browser cookies without exposing `document.cookie` parsing to callers | `CookieAttributes`, `readCookie`, `writeCookie` |
| Filter modeling | Represent a selectable filter value consistently across screens | `FilterOption` |
| Filter normalization | Convert organization payload variants into filter options | `transformOrganizationFilters` |
| Filter deduplication | Preserve the first occurrence of each option identifier | `deduplicateFilterOptions` |

## Architecture Overview

The module has no internal runtime dependency between its cookie and filter utilities. They are grouped because both are lightweight cross-screen helpers in the shared library, but they serve separate concerns.

```mermaid
flowchart LR
    Consumer["Web Screen Or Shared Hook"] --> CookieApi["Cookie Utilities"]
    Consumer --> FilterApi["Filter Utilities"]
    CookieApi --> Browser["Browser Cookie Jar"]
    FilterApi --> Normalize["Normalize Organization Payload"]
    Normalize --> Deduplicate["Deduplicate By ID"]
    Deduplicate --> FilterOptions["FilterOption Array"]
```

## Component Relationships

```mermaid
flowchart TD
    CookieAttributes["CookieAttributes"] --> WriteCookie["writeCookie"]
    WriteCookie --> CookieJar["document.cookie"]
    CookieJar --> ReadCookie["readCookie"]
    ReadCookie --> CookieValue["Decoded Cookie Value"]

    OrganizationPayload["Organization Payload"] --> Transform["transformOrganizationFilters"]
    Transform --> FilterOption["FilterOption"]
    FilterOption --> Deduplicate["deduplicateFilterOptions"]
    Deduplicate --> UniqueOptions["Unique Filter Options"]
```

## Cookie Utilities

### Purpose

The cookie utilities are the single owner of client-side cookie parsing and serialization for this area of the application. Callers interact with typed functions rather than constructing cookie strings or parsing `document.cookie` themselves.

The implementation is browser-only. When executed where `document` is unavailable, reads return `undefined` and writes do nothing. This makes the functions safe to import from code that may be evaluated during server-side rendering or other non-browser execution.

### Cookie Attributes

`CookieAttributes` describes the input to `writeCookie`:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Cookie name. |
| `value` | `string` | Yes | Raw value. The writer URL-encodes it. |
| `domain` | `string` | No | Cookie domain, including a leading dot when sharing across subdomains is required. |
| `maxAgeSeconds` | `number` | Yes | Lifetime supplied as the `Max-Age` attribute. |
| `path` | `string` | No | Cookie path. Defaults to `/`. |
| `sameSite` | `lax \| strict \| none` | No | Same-site policy. Defaults to `lax`. |
| `secure` | `boolean` | No | Adds the `Secure` attribute when true. |

The value is intentionally documented as raw input: `writeCookie` encodes it, and `readCookie` decodes the matching result.

### Reading Cookies

`readCookie(name)` performs the following steps:

1. Return `undefined` when no browser document exists.
2. Escape regular-expression metacharacters in the requested name.
3. Search `document.cookie` for a cookie boundary followed by the requested name.
4. Return the URL-decoded value when a match exists.
5. Return `undefined` when the cookie is absent.

The boundary-aware lookup prevents a request for one name from accidentally matching a cookie whose name merely contains it.

### Writing Cookies

`writeCookie(attributes)` serializes the supplied attributes into a browser cookie string:

- The name and URL-encoded value are written first.
- `Path=/` is used unless another path is supplied.
- `Max-Age` always comes from `maxAgeSeconds`.
- `SameSite=Lax` is used unless another supported policy is supplied.
- `Domain` is included only when provided.
- `Secure` is included only when explicitly enabled.

Cookie assignment is guarded by a `try`/`catch`. Browser restrictions, sandboxing, or a full cookie jar therefore do not propagate an exception to the caller. Cookie state is treated as a convenience or cache, not as the authoritative source of application state.

### Cookie Data Flow

```mermaid
sequenceDiagram
    participant Caller as "Application Caller"
    participant Utility as "Cookie Utility"
    participant Browser as "Browser Cookie Jar"

    Caller->>Utility: writeCookie(attributes)
    Utility->>Utility: Encode value and serialize attributes
    Utility->>Browser: Assign document.cookie
    Browser-->>Utility: Browser accepts or rejects write
    Caller->>Utility: readCookie(name)
    Utility->>Browser: Read document.cookie
    Browser-->>Utility: Cookie string
    Utility->>Utility: Match name and decode value
    Utility-->>Caller: string or undefined
```

### Cookie Operational Constraints

- JavaScript-written cookies may be subject to browser retention limits.
- A cookie that must outlive Safari's seven-day cap cannot be made durable by this utility alone; it requires a server `Set-Cookie` response.
- The utility does not provide server-side cookie access.
- Callers should define fallback behavior when a cookie cannot be read or written.
- Sensitive or authoritative values should not depend solely on client-writable cookies.

## Filter Utilities

### Purpose

The filter utilities establish a common representation for table and list filters used by screens such as devices and logs. They handle two recurring integration problems:

1. Backend responses can contain duplicate entries for the same filter value.
2. Different endpoints can represent organizations using different field names.

### Filter Option

`FilterOption` is the normalized filter shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable identity used for deduplication. |
| `label` | `string` | Human-readable text shown in the filter UI. |
| `value` | `string` | Value submitted or used by filtering logic. |

The interface is intentionally small, and `deduplicateFilterOptions` supports subtypes through its generic type parameter. This allows callers to retain additional fields while receiving the same deduplication behavior.

### Deduplicating Filter Options

`deduplicateFilterOptions(options)` returns a new array containing the first option encountered for each `id`.

Behavior for each input category:

- `undefined` and `null` return an empty array.
- Non-array values are rejected defensively and return an empty array.
- An empty array returns an empty array.
- Duplicate identifiers are removed.
- The first occurrence wins, so the original order of unique identifiers is retained.
- Additional properties on subtype options are preserved.

The implementation uses a `Map<string, T>`, giving the operation linear expected complexity in the number of options and avoiding mutation of the caller's array.

### Transforming Organization Filters

`transformOrganizationFilters(organizations)` accepts organization records from multiple backend shapes:

- Logs-style records such as `{ id, name }`.
- Devices-style records such as `{ value, label, count }`.

Each record is normalized according to these rules:

| Normalized Field | Selection Rule |
| --- | --- |
| `id` | `org.id`, then `org.value`, then `system`. |
| `label` | `System` when `org.name` is the literal string `null`; otherwise `org.name`, then `org.label`, then `Unknown`. |
| `value` | `org.id`, then `org.value`, then `system`. |

The resulting records are passed through `deduplicateFilterOptions`, so normalization and uniqueness are completed in one operation. Missing, null, or non-array input returns an empty array.

### Filter Normalization Flow

```mermaid
flowchart TD
    Input["Backend Organization Records"] --> Guard["Validate Array Input"]
    Guard --> Mapping["Select ID, Label, And Value"]
    Mapping --> SystemLabel["Map Literal Null Name To System"]
    SystemLabel --> Dedup["Deduplicate By ID"]
    Dedup --> Output["Normalized FilterOption Array"]
    Guard --> Empty["Empty FilterOption Array"]
```

## Typical Usage Patterns

### Writing A Scoped Cookie

```typescript
import { writeCookie } from './cookies';

writeCookie({
  name: 'organization-context',
  value: 'org-123',
  maxAgeSeconds: 60 * 60 * 24,
  path: '/',
  sameSite: 'lax',
  secure: true,
});
```

The caller supplies raw data and policy choices; the utility handles encoding and serialization.

### Reading Optional Cookie State

```typescript
import { readCookie } from './cookies';

const organizationId = readCookie('organization-context');
if (organizationId) {
  // Use the value as optional client-side context.
}
```

A missing cookie and a non-browser execution environment are represented by the same `undefined` result.

### Normalizing Organization Data

```typescript
import { transformOrganizationFilters } from './filter-utils';

const options = transformOrganizationFilters([
  { id: 'org-1', name: 'Acme' },
  { value: 'org-1', label: 'Acme' },
  { value: 'org-2', label: 'Other', count: 4 },
]);
```

The result contains one option for `org-1` and one for `org-2`, with the first normalized representation retained for the duplicate identifier.

## Error Handling And Invariants

### Cookie Invariants

- Cookie reads never throw because of missing `document`.
- Cookie writes never expose assignment failures to callers.
- Cookie values written by this utility are URL-encoded and decoded symmetrically.
- Cookie policy defaults are stable: root path and lax same-site behavior.

### Filter Invariants

- Public filter functions return arrays, including for invalid or absent input.
- Every returned option has string `id`, `label`, and `value` fields.
- Deduplication is based only on `id`.
- The first occurrence is authoritative when duplicate identifiers are encountered.
- Organization transformation does not mutate the input records or input array.

## Testing And Maintenance Guidance

Tests for this module should cover:

- Browser and non-browser cookie execution.
- Cookie names containing regular-expression metacharacters.
- URL encoding and decoding of spaces, punctuation, and Unicode values.
- Default and explicit cookie attributes.
- Cookie assignment failures.
- Missing and malformed filter input.
- Duplicate filter identifiers and first-item preservation.
- Organization records using each supported field shape.
- The literal `null` organization name mapping to `System`.
- Fallback labels and fallback `system` identifiers.
- Preservation of extra fields on `FilterOption` subtypes.

When changing either utility, preserve its boundary role: callers should not need to know browser cookie syntax, and individual screens should not need to repeat organization-field fallback or deduplication logic.

## Source Components

- `openframe-oss-frontend.apps.web.src.lib.cookies::CookieAttributes`, implemented in `apps/web/src/lib/cookies.ts`.
- `openframe-oss-frontend.apps.web.src.lib.filter-utils::FilterOption`, implemented in `apps/web/src/lib/filter-utils.ts`.
- `readCookie` and `writeCookie`, implemented alongside `CookieAttributes`.
- `deduplicateFilterOptions` and `transformOrganizationFilters`, implemented alongside `FilterOption`.
