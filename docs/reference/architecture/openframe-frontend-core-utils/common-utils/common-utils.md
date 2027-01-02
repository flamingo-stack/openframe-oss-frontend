# Common Utils

Common Utils is a shared utility module from the `@flamingo-stack/openframe-frontend-core` artifact. It provides small, reusable primitives for asynchronous control flow, string and object manipulation, numeric normalization, error presentation, JSON-LD serialization, environment-backed community links, and CSS class composition.

The module is consumed by the OpenFrame OSS Frontend web application through the OpenFrame OSS Library. Its functions are intentionally independent and can be used by UI components, hooks, route-aware utilities, and data-processing code without introducing application-specific state.

## Module Information

| Property | Value |
| --- | --- |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/utils/common.ts` |
| Runtime owner | OpenFrame OSS Library |
| Main consumer | OpenFrame OSS Frontend web application |
| Primary language | TypeScript |
| Core components listed | 8 |
| Additional exports present in the supplied source | `cn`, `errorMessage`, `apiErrorMessage`, `NO_CLIENT_CACHE` |

[View the verified source file in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/common.ts).

## Responsibilities

Common Utils has four closely related responsibilities:

- **Value normalization:** `clamp`, `pick`, and `truncateString` make values predictable for controls, URLs, and compact UI presentation.
- **Serialization and copying:** `serializeJsonLd` and `deepClone` provide narrowly defined JSON-based transformations.
- **Execution helpers:** `delay` supports timers and retry or sequencing flows, while `generateRandomString` produces short non-cryptographic identifiers.
- **Application integration:** `getSlackCommunityJoinUrl` reads a public environment variable and supplies the OpenMSP community fallback; `cn` combines conditional class names and resolves Tailwind conflicts.
- **Error presentation:** `errorMessage` and `apiErrorMessage` safely turn unknown thrown values or API bodies into user-readable text.
- **Query behavior:** `NO_CLIENT_CACHE` gives React Query consumers an explicit zero-staleness option for mutable data.

## Architecture Overview

Common Utils is a leaf-level library module. Most functions are pure and synchronous; the exceptions are `delay`, which schedules a timer, and `getSlackCommunityJoinUrl`, which reads runtime configuration. `cn` delegates class processing to the external `clsx` and `tailwind-merge` packages.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Common["Common Utils"]
    Common --> Values["Value Utilities"]
    Common --> Serialization["Serialization Utilities"]
    Common --> Async["Async Utilities"]
    Common --> Errors["Error Utilities"]
    Common --> Config["Environment Utility"]
    Common --> Styling["Class Name Utility"]
    Styling --> Clsx["clsx"]
    Styling --> Tailwind["tailwind-merge"]
```

The module does not own API requests, persistence, UI state, or domain models. Instead, higher-level modules use its small contracts at boundaries where values need to be normalized, displayed, delayed, copied, or serialized.

## Export Catalog

### Class Name Composition

#### `cn`

`cn(...inputs: ClassValue[])` accepts conditional class-name inputs through `clsx`, then passes the resulting string through `tailwind-merge`. This lets callers express conditional classes while allowing later Tailwind utilities to replace conflicting earlier utilities.

Use `cn` for component class composition rather than manually concatenating strings. Its behavior depends on the conflict rules understood by the installed `tailwind-merge` version.

### Error Handling

#### `errorMessage`

`errorMessage(error: unknown, fallback = 'Something went wrong'): string` safely extracts a message from an unknown caught value. It accepts:

1. An `Error` with a non-empty `message`.
2. A non-empty thrown string.
3. A non-null object whose `message` property is a non-empty string.
4. Any other value, for which it returns the supplied fallback.

The function deliberately avoids assuming that every thrown value is an `Error`. This is important for JavaScript code that can throw strings, plain objects, or other values.

#### `apiErrorMessage`

`apiErrorMessage(payload: unknown, fallback: string): string` formats a failed API response body. When the payload is an object with a non-empty string `error` property, that value takes precedence. Otherwise, the function delegates to `errorMessage`, which also recognizes a `message` property, a string payload, and the fallback.

This supports response bodies shaped like `{ error, code, details }` as well as endpoints that return `{ message }`.

### Timing And Execution

#### `delay`

`delay(ms: number): Promise<void>` returns a promise resolved by `setTimeout` after the requested number of milliseconds. It does not cancel an existing timer, reject on its own, or perform work after resolving.

Typical uses include deliberate pauses between sequential operations, demo flows, and retry orchestration. Cancellation, timeout ownership, and retry limits remain the caller's responsibility.

#### `generateRandomString`

`generateRandomString(length = 8): string` builds a string from uppercase letters, lowercase letters, and digits. Each character is selected with `Math.random()`.

The result is suitable for casual UI keys, demo values, and non-sensitive correlation text. It is **not** a cryptographic token, authentication secret, password, or security boundary. Callers requiring unpredictability for security purposes must use a cryptographically secure generator instead.

### String Presentation

#### `truncateString`

`truncateString(str: string, maxLength: number, suffix = '...'): string` returns the original string when its length is within the limit. Otherwise, it returns a prefix followed by the suffix, with the total result targeted to `maxLength` characters.

Because the implementation uses JavaScript string indexing, the length is measured in UTF-16 code units rather than grapheme clusters. Callers displaying user-visible text with complex emoji or combining characters should account for that behavior.

The caller should provide a `maxLength` that is at least as large as the suffix length. The implementation does not separately validate that relationship.

### JSON-LD Serialization

#### `serializeJsonLd`

`serializeJsonLd(schema: unknown): string` calls `JSON.stringify` and replaces every less-than character with the JSON escape sequence `\\u003c`.

This escaping is specifically intended for JSON-LD placed inside a `script` block with an `application/ld+json` type. Without escaping, a user-controlled value containing a closing script sequence could terminate the block early. The output remains valid JSON while making less-than characters inert in HTML parsing.

The function does not provide a general HTML sanitizer and does not change other JSON characters. If the input cannot be serialized by `JSON.stringify`, the underlying serialization behavior applies.

### Object Transformation

#### `deepClone`

`deepClone<T>(obj: T): T` clones a value by serializing it to JSON and parsing the result. The generic return type reflects the intended JSON projection, not preservation of every JavaScript runtime type.

The operation is intentionally lossy:

- `undefined` object members and functions are omitted.
- `Date` values become ISO strings.
- `Map` and `Set` values become empty objects under normal JSON serialization.
- Cyclic structures throw during serialization.
- Non-JSON values follow `JSON.stringify` and `JSON.parse` semantics.

Use `deepClone` only when this JSON projection is acceptable. Use `structuredClone` or a domain-specific copy operation when dates, maps, sets, cycles, prototypes, or other runtime identity matters.

#### `pick`

`pick<T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K>` returns a typed object containing only the requested keys that exist on the source.

The implementation checks property presence with the `in` operator. Therefore, an own or inherited property can be copied, and an existing property whose value is `undefined` is still included. This distinction is useful to callers that use explicit `undefined` or `null`-like signals when writing URL or form state.

### Numeric Normalization

#### `clamp`

`clamp(value: number, min: number, max: number): number` constrains a value to an inclusive interval using `Math.min` and `Math.max`.

Values below `min` become `min`; values above `max` become `max`; values already inside the interval pass through. The function assumes a meaningful range supplied by the caller. It does not normalize `NaN`, swap reversed bounds, or validate numeric inputs.

### Configuration And Policy Constants

#### `getSlackCommunityJoinUrl`

`getSlackCommunityJoinUrl(): string` reads `NEXT_PUBLIC_SLACK_COMMUNITY_JOIN_URL`. When the variable is absent, it logs a warning and returns the configured OpenMSP shared-invite fallback URL.

Because the variable uses the `NEXT_PUBLIC_` prefix, it is intended to be available to browser-facing application code. Deployments can override the destination without changing the library source. Consumers should treat the returned value as a navigational URL, not as a secret.

#### `NO_CLIENT_CACHE`

`NO_CLIENT_CACHE` is the immutable options object `{ staleTime: 0 }`. It is intended to be spread into React Query options for entities that must not be served as fresh from the client cache after mounting.

The constant controls staleness, not every aspect of caching or refetching. Query consumers remain responsible for their query keys, invalidation, retry policy, and lifecycle behavior.

## Data And Control Flows

### Safe Error Message Flow

```mermaid
flowchart TD
    Input["Caught value or API payload"] --> ApiCheck{"Has string error field?"}
    ApiCheck -->|"Yes"| ApiText["Return payload.error"]
    ApiCheck -->|"No"| ErrorCheck{"Recognized message value?"}
    ErrorCheck -->|"Error message"| ErrorText["Return error.message"]
    ErrorCheck -->|"String value"| StringText["Return string"]
    ErrorCheck -->|"Object message"| ObjectText["Return object.message"]
    ErrorCheck -->|"No"| Fallback["Return fallback"]
```

`apiErrorMessage` first checks the API-specific `error` field. Its fallback path through `errorMessage` prevents unsafe direct access to `message` on an unknown response body.

### JSON-LD Serialization Flow

```mermaid
flowchart TD
    Schema["JSON-LD schema value"] --> Stringify["JSON.stringify"]
    Stringify --> Escape["Replace less-than characters"]
    Escape --> SafeJson["Serialized JSON-LD text"]
    SafeJson --> ScriptBlock["application/ld+json block"]
```

The escaping step is deliberately centralized in Common Utils so callers do not each need to reproduce the script-termination protection.

### Value Normalization Flow

```mermaid
flowchart LR
    RawValue["Raw value"] --> Clamp["clamp"]
    RawValue --> Pick["pick"]
    RawValue --> Truncate["truncateString"]
    Clamp --> Normalized["Normalized output"]
    Pick --> Normalized
    Truncate --> Normalized
```

These functions do not share mutable state. A caller selects the transformation appropriate to its boundary: numeric bounds, object shape, or visible string length.

## Usage Patterns

### Compose Tailwind Classes

```typescript
const className = cn(
  'rounded border px-3 py-2',
  isActive && 'border-blue-500',
  disabled && 'cursor-not-allowed opacity-50',
);
```

### Present Unknown Failures

```typescript
try {
  await saveRecord();
} catch (error: unknown) {
  showToast({ kind: 'error', message: errorMessage(error) });
}
```

### Format An API Failure

```typescript
const body: unknown = await response.json();
if (!response.ok) {
  throw new Error(apiErrorMessage(body, 'The request failed'));
}
```

### Preserve A Selected Object Shape

```typescript
const query = pick(filters, ['status', 'cursor'] as const);
```

### Apply A No-Cache Query Policy

```typescript
const query = useQuery({
  queryKey: ['mutable-record', recordId],
  queryFn: fetchRecord,
  ...NO_CLIENT_CACHE,
});
```

### Serialize Structured Metadata

```typescript
const jsonLd = serializeJsonLd({
  '@context': 'https://schema.org',
  name: userProvidedName,
});
```

## Operational Considerations

- Keep `generateRandomString` away from authentication, authorization, CSRF, password-reset, and other security-sensitive workflows.
- Prefer `serializeJsonLd` over direct `JSON.stringify` when serialized data is embedded in a JSON-LD script block.
- Treat `deepClone` as a JSON-only copy, not as a universal clone.
- Validate the relationship between `maxLength` and `suffix.length` before calling `truncateString` when limits are user-configurable.
- Supply finite numeric values and an ordered range to `clamp` when the result feeds pagination, layout, or contrast calculations.
- Use the Slack URL environment variable for deployment-specific destinations and verify that the configured value is an appropriate public navigation target.
- Spread `NO_CLIENT_CACHE` intentionally for mutable entities; it expresses a freshness policy but does not replace query invalidation.

## Dependency And Ownership Boundaries

Common Utils belongs to the shared frontend library rather than to an application route. The application consumes the library artifact at the pinned package version recorded for OpenFrame OSS Frontend. The source link above points to the library repository because that repository owns the implementation.

The module has only two direct package-level styling dependencies in the supplied source: `clsx` for conditional class-name flattening and `tailwind-merge` for Tailwind conflict resolution. The remaining utilities use platform or language primitives such as promises, timers, JSON serialization, environment access, and numeric operators.

## Testing Guidance

Tests for this module should cover both normal values and boundary contracts:

- `errorMessage`: `Error`, string, object with a message, empty message, null, and arbitrary values.
- `apiErrorMessage`: API `error`, API `message`, string payload, malformed payload, and fallback behavior.
- `delay`: resolution after the requested timer and behavior for zero or negative values as defined by the runtime timer API.
- `generateRandomString`: default and explicit lengths, including zero, and allowed character membership.
- `truncateString`: short strings, exact limits, suffix length, and Unicode edge cases.
- `serializeJsonLd`: nested less-than characters and values containing a script-closing sequence.
- `deepClone`: nested JSON values and documented lossy cases.
- `pick`: selected keys, missing keys, inherited properties, and present `undefined` values.
- `clamp`: lower bound, upper bound, in-range values, and invalid numeric inputs if callers may provide them.
- `getSlackCommunityJoinUrl`: configured environment value and fallback behavior.
- `cn`: conditional values and conflicting Tailwind utilities.
- `NO_CLIENT_CACHE`: immutable shape and `staleTime` value.

## Summary

Common Utils is the shared boundary layer for small but security- and behavior-sensitive operations in the frontend. It centralizes class merging, safe error extraction, delayed execution, non-secure random text, bounded values, typed key selection, JSON-based cloning, JSON-LD escaping, environment-backed community links, and explicit no-stale-query configuration. Keeping these behaviors in one library module gives application code consistent contracts while making their limitations visible to maintainers.
