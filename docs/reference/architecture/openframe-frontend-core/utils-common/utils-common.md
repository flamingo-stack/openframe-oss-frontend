# Utils Common

The Utils Common module is the low-level utility layer for the shared OpenFrame frontend core library. It provides small, reusable operations for styling, error normalization, asynchronous timing, random identifiers, string presentation, JSON-LD serialization, JSON-compatible cloning, environment-based community links, numeric bounds, and typed object projection.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications such as `apps/web` in OpenFrame OSS Frontend. The source of truth is [`common.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/common.ts).

## Purpose and Scope

Utils Common centralizes behavior that would otherwise be duplicated across feature modules and applications:

- Normalize class-name inputs and Tailwind utility conflicts.
- Convert unknown thrown values and failed API payloads into safe user-facing messages.
- Defer work without repeating timer-to-Promise boilerplate.
- Create non-cryptographic random strings for ordinary UI or temporary identifiers.
- Truncate display strings while preserving a caller-selected suffix.
- Serialize JSON-LD so less-than characters cannot terminate an HTML script context.
- Clone values through an intentionally lossy JSON projection.
- Resolve the OpenMSP Slack invitation URL from public configuration with a fallback.
- Clamp numeric values to an inclusive range.
- Select a typed subset of object properties while preserving explicitly present `undefined` values.
- Provide explicit React Query configuration for mutable data that must not remain fresh in the client cache.

The module is deliberately general-purpose. Domain-specific concerns such as date formatting, URL parsing, platform identity, Markdown processing, and search-parameter handling belong in their dedicated utility modules rather than here.

## Architecture Overview

Utils Common sits at the boundary between shared library code and feature-level consumers. Most functions are pure and synchronous; `delay` is the exception because it schedules a timer. `getSlackCommunityJoinUrl` reads process configuration and may emit a warning when configuration is absent.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame frontend core"]
    Core --> Common["Utils Common"]
    Common --> Styling["Class composition"]
    Common --> Safety["Error and JSON-LD safety"]
    Common --> Data["JSON data operations"]
    Common --> Timing["Timing and identifiers"]
    Common --> Config["Runtime configuration"]
```

## Component Inventory

The module tree identifies eight primary components. The source file also exports supporting helpers and a cache policy constant; they are documented below because they are present in the supplied implementation.

| Component | Role | Side effects |
| --- | --- | --- |
| `cn` | Combines class values and resolves conflicting Tailwind classes | None |
| `errorMessage` | Extracts a readable message from an unknown caught value | None |
| `apiErrorMessage` | Extracts an API error string and falls back to general error normalization | None |
| `delay` | Resolves a Promise after a duration | Schedules a timer |
| `generateRandomString` | Generates an alphanumeric random string | Uses `Math.random` |
| `truncateString` | Limits a string and appends a suffix when needed | None |
| `serializeJsonLd` | Produces JSON text safe for embedding in an HTML JSON-LD context | None |
| `deepClone` | Clones JSON-serializable data through serialization | May throw for unsupported or cyclic data |
| `getSlackCommunityJoinUrl` | Reads the public Slack invitation URL or uses the configured fallback | Reads environment; may warn |
| `clamp` | Restricts a number to an inclusive interval | None |
| `pick` | Copies selected, present keys into a typed object | None |
| `NO_CLIENT_CACHE` | Shared React Query option for mutable data | None |

## Class Name Composition

### `cn`

`cn(...inputs)` accepts `ClassValue` inputs from `clsx` and passes the resulting class string through `twMerge`. This gives callers a compact way to support conditional classes while allowing later Tailwind utilities to replace conflicting earlier utilities.

The implementation has two stages:

1. `clsx` converts strings, arrays, objects, and other supported class values into one class string.
2. `twMerge` resolves Tailwind conflicts in that string.

```typescript
const className = cn(
  'rounded px-3 text-sm',
  isActive && 'bg-blue-600 text-white',
  'text-gray-700',
);
```

Use `cn` for presentation composition. It does not validate arbitrary CSS class names and should not be treated as a security sanitizer.

## Error Normalization

### `errorMessage`

`errorMessage(error, fallback)` accepts `unknown`, which matches TypeScript's safe catch-variable behavior. It checks the following shapes in order:

1. An `Error` with a non-empty `message`.
2. A non-empty string thrown directly.
3. A non-null object whose `message` property is a non-empty string.
4. The supplied fallback, which defaults to `Something went wrong`.

This avoids assuming that every thrown value is an `Error`. It is appropriate for rendering or logging a human-readable message after a failed operation.

### `apiErrorMessage`

`apiErrorMessage(payload, fallback)` is intended for failed API response bodies. It first accepts an object with a non-empty string `error` property, matching the platform's common error response shape. If that is not available, it delegates to `errorMessage`, which also supports string and `message`-based payloads.

```typescript
try {
  await saveRecord();
} catch (error) {
  setError(errorMessage(error));
}

if (!response.ok) {
  const payload: unknown = await response.json();
  throw new Error(apiErrorMessage(payload, 'The request failed'));
}
```

Both helpers return strings and never expose an arbitrary object directly to a caller that expects text.

## Timing and Identifier Helpers

### `delay`

`delay(ms)` returns a `Promise<void>` that resolves after `ms` milliseconds. It is useful for retry spacing, demonstrations, and controlled transitions. It does not cancel an existing timer and does not reject on its own.

### `generateRandomString`

`generateRandomString(length = 8)` samples from uppercase letters, lowercase letters, and decimal digits. The requested length controls the number of characters; the default is eight.

Because it uses `Math.random`, it is not suitable for passwords, authentication tokens, reset tokens, cryptographic identifiers, or any value whose unpredictability is a security requirement. Use a cryptographically secure generator for those cases.

## String Presentation

### `truncateString`

`truncateString(str, maxLength, suffix = '...')` returns the original string when its length is within the limit. Otherwise, it returns the first `maxLength - suffix.length` characters followed by the suffix.

Callers should ensure that `maxLength` is compatible with the suffix length. If the limit is shorter than the suffix, the implementation's substring behavior can produce a result that does not fit the intuitive maximum. This helper counts JavaScript string code units rather than grapheme clusters, so visual characters represented by multiple code units may be split.

## Safe JSON-LD Serialization

### `serializeJsonLd`

`serializeJsonLd(schema)` calls `JSON.stringify` and replaces every `<` character with the JSON escape sequence `\\u003c`. JSON remains valid after this replacement, while a stored value containing `</script>` cannot prematurely close an HTML script context.

This function is the single serialization boundary for JSON-LD in the supplied implementation. Call it when producing JSON-LD text for a renderer rather than calling `JSON.stringify` directly.

```typescript
const jsonLd = serializeJsonLd({
  '@context': 'https://schema.org',
  name: userSuppliedName,
});
```

The helper serializes data; it does not validate a schema, remove unsafe URLs, or sanitize values for other output contexts.

## JSON Data Operations

### `deepClone`

`deepClone<T>(obj)` performs a `JSON.stringify` followed by `JSON.parse`. The result is intentionally a JSON projection of the input:

- `undefined` object members and functions are dropped.
- `Date` values become ISO strings.
- `Map` and `Set` values become empty objects under ordinary JSON serialization.
- Cyclic graphs throw.
- Non-JSON values can be changed or omitted.

Use it only when those semantics are acceptable. Use `structuredClone` or a domain-specific copy operation when prototypes, dates, maps, sets, typed arrays, or cycles must be preserved.

### `pick`

`pick(source, keys)` returns a typed object containing only keys that are actually present in `source`. The `key in source` check is intentional: a property whose value is `undefined` is still copied if the property exists. This distinction is useful to URL-state writers and patch builders where an explicit `undefined` can represent a removal signal before later normalization.

```typescript
type Filters = {
  query?: string;
  page?: number;
  status?: string;
};

const filters: Filters = { query: 'router', page: undefined };
const subset = pick(filters, ['query', 'page']);
```

The helper does not deep-clone selected values and does not mutate the source object.

## Environment-Based Community Link

### `getSlackCommunityJoinUrl`

`getSlackCommunityJoinUrl()` reads `NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL`. When the variable is absent, it logs a warning and returns the OpenMSP shared invitation URL embedded in the implementation. When present, it returns the configured value unchanged.

This supports deployment-specific invitation links while keeping a usable default. Since the variable is public configuration, it must not contain a secret. Consumers that render the returned value as a link should still apply their normal URL validation and rendering rules.

## Numeric Bounds and Cache Policy

### `clamp`

`clamp(value, min, max)` returns the value constrained to the inclusive interval from `min` to `max`:

- Values below `min` become `min`.
- Values above `max` become `max`.
- Values inside the interval are unchanged.

It is shared for calculations such as step, page, and contrast ranges. The helper does not reorder invalid bounds, so callers should provide a meaningful `min` and `max` relationship.

### `NO_CLIENT_CACHE`

`NO_CLIENT_CACHE` is the immutable React Query option object `{ staleTime: 0 }`. It documents the policy that mutable entities, including entities that scheduled work can rewrite, should be refetched on mount rather than treated as fresh client-cache data.

Spreading the constant makes the policy explicit at a hook call site:

```typescript
const query = useQuery({
  queryKey: ['mutable-record', recordId],
  queryFn: fetchRecord,
  ...NO_CLIENT_CACHE,
});
```

A zero stale time does not itself cancel requests or prevent all cache storage. It marks the data stale immediately; the surrounding query configuration still determines refetch and lifecycle behavior.

## Typical Data Flow

The following flow illustrates how a feature can combine several Utils Common helpers without making the module responsible for feature-specific orchestration.

```mermaid
flowchart TD
    Input["Feature input"] --> Validate["Feature validation"]
    Validate --> Select["pick selected fields"]
    Select --> Bounds["clamp numeric values"]
    Bounds --> Present["truncate display text"]
    Present --> Classes["cn presentation classes"]
    Validate --> Error["errorMessage or apiErrorMessage"]
    Validate --> JsonLd["serializeJsonLd structured metadata"]
```

## Error Handling Flow

```mermaid
sequenceDiagram
    participant Feature
    participant API
    participant Common
    Feature->>API: Send request
    API-->>Feature: Response
    alt response succeeds
        Feature->>Feature: Continue with data
    else response fails
        Feature->>API: Read response body
        API-->>Feature: Unknown payload
        Feature->>Common: apiErrorMessage(payload, fallback)
        Common-->>Feature: Safe display string
    end
```

## Usage Guidance

### Prefer the Shared Helper

Use the module when the behavior is generic and already matches the required contract. In particular, avoid introducing local variants of clamping, error extraction, class merging, JSON-LD serialization, or typed key selection.

### Keep Domain Rules Outside the Module

Do not add entity-specific formatting, API endpoint construction, route rules, or feature flags here merely because they are convenient. Such logic increases coupling and makes a low-level utility harder to reuse safely.

### Treat Input Contracts Explicitly

- Pass JSON-compatible values to `deepClone`.
- Do not use `generateRandomString` for security-sensitive values.
- Pass a sensible non-negative duration to `delay`.
- Ensure truncation limits account for the suffix.
- Validate or constrain environment-provided URLs at the consuming boundary.
- Use `serializeJsonLd` for JSON-LD output, not as a general-purpose HTML sanitizer.

## Testing Considerations

Tests for Utils Common should cover both ordinary and boundary behavior:

- Class conflict resolution and conditional class inputs for `cn`.
- `Error`, string, object, null, and unknown values for `errorMessage`.
- `error`, `message`, and fallback API payload shapes for `apiErrorMessage`.
- Timer resolution for `delay`.
- Default and explicit lengths for `generateRandomString`.
- Short strings, exact limits, suffixes, and very small limits for `truncateString`.
- Less-than characters and embedded closing-tag text for `serializeJsonLd`.
- Dates, omitted values, maps, sets, and cycles for `deepClone`.
- Present `undefined` keys versus absent keys for `pick`.
- Configured and missing environment values for `getSlackCommunityJoinUrl`.
- Lower, upper, and in-range values for `clamp`.
- Explicit spreading and stale behavior for `NO_CLIENT_CACHE`.

## Dependency and Ownership Boundary

Utils Common is supplied by the upstream OpenFrame OSS Library artifact consumed by OpenFrame OSS Frontend. The source file header identifies the upstream repository and commit, so implementation changes should be reviewed in that library rather than copied into this application repository.

The module uses the styling utilities imported by the source file for `cn`; their versions and package ownership are determined by the upstream library's manifest. This documentation does not infer versions that are not present in the supplied component record.

## Maintenance Notes

When changing a helper's behavior, preserve its narrow contract and update callers and tests in the upstream library. Pay particular attention to the security boundary in `serializeJsonLd`, the lossy contract of `deepClone`, the explicit-property behavior of `pick`, and the distinction between a stale query and an absent query cache.
