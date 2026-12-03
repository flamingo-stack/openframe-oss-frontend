# Iso Countries

The Iso Countries module provides the frontend's canonical set of ISO 3166-1 alpha-2 country codes and converts those codes into alphabetically ordered English display options. It also exposes a type guard for validating country-code input before it is sent to backend services.

The module is intentionally small and self-contained. It uses a literal, compile-time country-code list as the source of truth and the runtime `Intl.DisplayNames` API for labels, avoiding a separate translated country-name catalogue.

## Module Location

- **Source file:** [`apps/web/src/lib/iso-countries.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/iso-countries.ts)
- **Core component:** `CountryOption`
- **Primary exports:** `IsoCountryCode`, `CountryOption`, `countryOptions`, and `isIsoCountryCode`

## Responsibilities

The Iso Countries module has four responsibilities:

1. Define the officially assigned ISO 3166-1 alpha-2 codes accepted by the application.
2. Derive the `IsoCountryCode` union type directly from that list.
3. Create `{ value, label }` options suitable for country selectors.
4. Validate arbitrary strings with a type predicate that narrows them to `IsoCountryCode`.

It does not provide telephone dialling metadata, localized country names, network access, persistence, or backend integration.

## Architecture Overview

The module consists of one immutable code list, one option model, one lazy derived-value cache, and two public functions.

```mermaid
flowchart TD
    Codes["ISO 3166-1 alpha-2 code list"] --> Type["IsoCountryCode union type"]
    Codes --> Validator["isIsoCountryCode"]
    Codes --> Builder["countryOptions"]
    Builder --> DisplayNames["Intl.DisplayNames English region labels"]
    DisplayNames --> Sorter["English label sort"]
    Sorter --> Cache["Module-level options cache"]
    Cache --> Consumers["Country selector consumers"]
    Validator --> Consumers
```

## Core Types

### Iso Country Code

`IsoCountryCode` is derived from the `ISO_COUNTRY_CODES` tuple:

```typescript
type IsoCountryCode = (typeof ISO_COUNTRY_CODES)[number];
```

Because the source array is declared with `as const`, each entry remains a string literal rather than widening to `string`. The resulting union therefore represents exactly the codes present in the list.

This design keeps runtime validation and compile-time validation aligned. Adding or removing a code requires changing one list, after which both the type and runtime membership check reflect the change.

### Country Option

`CountryOption` is the selector-oriented representation of a country:

```typescript
interface CountryOption {
  value: IsoCountryCode;
  label: string;
}
```

- `value` is a validated ISO alpha-2 code.
- `label` is the English region name returned by `Intl.DisplayNames`, with the code used as a fallback when no name is available.

## Country Code Catalogue

The module defines the complete set of officially assigned ISO 3166-1 alpha-2 codes and explicitly avoids codes that are only useful for other domains. In particular, it does not reuse the phone-number region list, because that list can include non-country dialling regions such as `AC`, `TA`, and `XK`.

The backend accepts this same country-code domain through its shared-plane country validation. Keeping the frontend list constrained to ISO country codes prevents selector values from drifting into telephone-region identifiers or other application-specific aliases.

The code list is ordered by code in the source file for maintainability. User-facing options are ordered separately by English display label.

## Option Generation

### Lazy Construction

`countryOptions()` builds its result on first invocation:

1. Check the module-level `options` cache.
2. Return the cached array immediately when it already exists.
3. Create `Intl.DisplayNames` for English regions with `fallback: 'code'`.
4. Map every ISO code to a `CountryOption`.
5. Sort options by their English labels with `localeCompare`.
6. Store and return the resulting array.

```mermaid
sequenceDiagram
    participant Consumer
    participant Options as "countryOptions"
    participant Cache as "Options cache"
    participant Intl as "Intl.DisplayNames"

    Consumer->>Options: Request country options
    Options->>Cache: Check cached options
    alt Cache is empty
        Options->>Intl: Create English region formatter
        Options->>Intl: Resolve each country label
        Options->>Options: Map and sort by label
        Options->>Cache: Store sorted options
    else Cache is populated
        Cache-->>Options: Return existing options
    end
    Options-->>Consumer: Return CountryOption array
```

### Label Resolution

The formatter is initialized with:

```typescript
new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' })
```

This means labels come from the JavaScript runtime rather than from a manually maintained translation table. `names.of(code) ?? code` provides an additional defensive fallback for an absent result.

### Ordering

The returned array is sorted by `label` using English locale comparison:

```typescript
(a, b) => a.label.localeCompare(b.label, 'en')
```

Consumers therefore receive a presentation-ready alphabetical list rather than the source code ordering.

## Validation Flow

`isIsoCountryCode(code)` performs an exact membership check against the literal code list:

```typescript
export function isIsoCountryCode(code: string): code is IsoCountryCode {
  return (ISO_COUNTRY_CODES as readonly string[]).includes(code);
}
```

The return type is a TypeScript type predicate. When the function returns `true`, TypeScript can treat the input as `IsoCountryCode` within that control-flow branch.

```mermaid
flowchart LR
    Input["Arbitrary string"] --> Check["isIsoCountryCode"]
    Check -->|"member"| Valid["IsoCountryCode narrowed"]
    Check -->|"not a member"| Invalid["Reject or request correction"]
    Valid --> Backend["Use as country value"]
```

The check is case-sensitive and does not normalize input. Values such as `us`, `USA`, or strings containing whitespace are not accepted unless they exactly match an entry in the list.

## Caching And Mutability

The module stores the generated array in a module-level variable:

```typescript
let options: CountryOption[] | null = null;
```

The cache has these properties:

- Construction occurs at most once per loaded module instance.
- Repeated calls avoid repeating label resolution and sorting.
- The cache is process-local and is recreated when the module is reloaded.
- The returned array is not frozen by the module. Consumers should treat it as shared read-only data and avoid mutating it in place.

The implementation does not require asynchronous initialization, so option generation is synchronous and can be used directly during component setup or form configuration.

## Data And Dependency Flow

The module has no application-service or network dependencies. Its only runtime dependency is the standard JavaScript internationalization API.

```mermaid
flowchart TD
    Source["ISO_COUNTRY_CODES"] --> Mapping["Code-to-option mapping"]
    Runtime["JavaScript Intl runtime"] --> Mapping
    Mapping --> Sorting["English locale sorting"]
    Sorting --> Shared["Cached CountryOption array"]
    Shared --> UI["Country picker or form"]
    Source --> Guard["Exact membership guard"]
    Guard --> InputValidation["Input validation"]
```

## Usage Patterns

### Populate A Country Selector

```typescript
import { countryOptions } from '@/lib/iso-countries';

const countries = countryOptions();

// Example selector data shape:
// { value: 'CA', label: 'Canada' }
```

The import alias shown above is illustrative of a source-level import. The module itself does not prescribe a particular UI component or selector implementation.

### Validate Before Submission

```typescript
import { isIsoCountryCode } from '@/lib/iso-countries';

function prepareCountry(value: string) {
  if (!isIsoCountryCode(value)) {
    throw new Error('Invalid ISO country code');
  }

  return value;
}
```

Validation should happen at boundaries where values originate outside the typed application model, such as form input, URL parameters, imported data, or API responses.

## Integration Considerations

### Backend Compatibility

The code list is deliberately constrained to ISO 3166-1 alpha-2 country codes because backend validation rejects values outside that set. Callers should not substitute a phone-region list or add local aliases without coordinating the backend contract.

### Localization

The current implementation always requests English labels. The `CountryOption` type keeps `label` as a string, so a future localized implementation could change the formatter locale without changing selector consumers. Any such change should preserve the stable `value` codes and should define whether sorting follows the selected locale.

### Runtime Support

`Intl.DisplayNames` must be available in the target browser or JavaScript runtime. If the supported runtime matrix includes an environment without this API, a compatibility strategy must be added at the application boundary; the current module does not include a polyfill or alternate label catalogue.

### Invalid And Missing Labels

The formatter uses the country code as its fallback. This ensures every code produces a usable option even if the runtime cannot resolve a display name. The fallback does not change validation: a code is valid only if it appears in the canonical list.

## Performance Characteristics

- **Initial option generation:** O(n) label mapping plus O(n log n) sorting, where `n` is the number of country codes.
- **Subsequent `countryOptions()` calls:** O(1) cache lookup, excluding any consumer-side work.
- **Code validation:** O(n) membership search using `includes` over the fixed country list.
- **Memory:** One cached array of option objects per loaded module instance.

For the fixed-size country catalogue, the linear validation check is simple and adequate. A set could improve asymptotic lookup time, but it would introduce another runtime representation that could drift from the tuple unless carefully maintained.

## Testing Guidance

Tests for this module should verify the contract rather than a particular runtime's full list of localized names:

1. `isIsoCountryCode` accepts representative assigned codes.
2. `isIsoCountryCode` rejects lowercase, three-letter, blank, and non-country values.
3. `countryOptions()` returns one option for every canonical code.
4. Every option value passes `isIsoCountryCode`.
5. Labels are non-empty and options are sorted using English ordering.
6. Repeated calls return the cached result according to the module's current caching behavior.
7. The fallback remains usable when a runtime cannot resolve a display name.

Tests should avoid assuming that a country label is identical across all ICU/runtime versions unless the test environment explicitly fixes that runtime data.

## Maintenance Guidelines

When changing the country catalogue:

- Update the literal list, not a separately generated type.
- Confirm that the code is an officially assigned ISO 3166-1 alpha-2 code.
- Check backend acceptance before adding or removing a value.
- Preserve the distinction between countries and telephone dialling regions.
- Add or update tests for the changed membership and option output.
- Keep source ordering stable by country code; presentation ordering is handled by `countryOptions()`.

## Summary

The Iso Countries module is a canonical country-value boundary for the frontend. Its literal ISO code tuple provides both runtime membership data and a compile-time union, while `Intl.DisplayNames` supplies English labels without shipping a separate name catalogue. Lazy caching makes selector data inexpensive to reuse, and the type-predicate validator keeps untrusted strings aligned with the backend's accepted country domain.
