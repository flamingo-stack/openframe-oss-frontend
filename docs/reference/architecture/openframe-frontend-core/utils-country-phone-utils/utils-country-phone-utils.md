# Utils Country Phone Utils

The Utils Country Phone Utils module provides shared country and telephone-number utilities for frontend applications. It combines `libphonenumber-js` metadata with the browser `Intl.DisplayNames` API to produce country selector data, resolve country names and aliases, render flag emojis, validate country-specific phone numbers, and format numbers as E.164 values.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose And Scope

The Utils Country Phone Utils module centralizes country and phone behavior that would otherwise be duplicated across forms and profile flows. Its responsibilities are:

- Build a complete country catalog from `libphonenumber-js`.
- Keep the United States, Canada, United Kingdom, and Australia at the top of country selectors.
- Provide English country names through `Intl.DisplayNames`.
- Convert ISO 3166-1 alpha-2 codes into flag emojis.
- Resolve exact country names and a curated set of common aliases.
- Validate non-empty phone values for a selected country.
- Format valid numbers into E.164 notation.
- Provide a fallback formatted value when parsing or validation cannot produce an E.164 result.

It does not persist phone numbers, call a backend service, or own any form state.

## Architecture Overview

The module is a small, synchronous utility layer. Country metadata is loaded lazily on the first catalog or lookup request and retained in a module-level cache. Phone parsing and validation are delegated to `libphonenumber-js`.

```mermaid
flowchart LR
    App["Frontend Form or Selector"] --> Utils["Utils Country Phone Utils"]
    Utils --> Catalog["Country Catalog Cache"]
    Utils --> IntlApi["Intl.DisplayNames"]
    Utils --> PhoneLib["libphonenumber-js"]
    Catalog --> App
    IntlApi --> Catalog
    PhoneLib --> Catalog
    PhoneLib --> Utils
```

### Source And Dependency Boundary

The source of this module is maintained in the OpenFrame Frontend Core library:

- [country-phone-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/country-phone-utils.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Repository pin recorded for this application: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The application repository does not duplicate the implementation. Changes to behavior should therefore be made in the library source and then consumed through an updated library artifact.

## Core Data Model

### CountryPhoneData

`CountryPhoneData` is the normalized record returned by country lookup and catalog functions.

| Property | Type | Description |
| --- | --- | --- |
| `code` | `CountryCode` | ISO-style alpha-2 country code accepted by `libphonenumber-js`. |
| `name` | `string` | English display name from `Intl.DisplayNames`, falling back to the code when unavailable. |
| `dialCode` | `string` | International calling code with a leading plus sign, such as `+1`. |
| `flag` | `string` | Flag emoji derived from the two-letter country code. |

The `CountryCode` type comes from `libphonenumber-js`, which also supplies the supported country set and calling-code metadata.

## Country Catalog Construction

`getCountryPhoneData()` lazily calls the internal catalog builder. The builder performs these steps:

1. Creates an English region-name formatter using `Intl.DisplayNames`.
2. Reads all supported country codes from `libphonenumber-js`.
3. Converts each code into a `CountryPhoneData` record.
4. Places `US`, `CA`, `GB`, and `AU` in the priority list, in that fixed order.
5. Removes those priority codes from the remaining list.
6. Sorts the remaining records alphabetically by English country name.
7. Stores the resulting `{ priority, others }` object in `_cache`.

```mermaid
flowchart TD
    Start["First Catalog Request"] --> DisplayNames["Create English Region Names"]
    DisplayNames --> Codes["Read Supported Country Codes"]
    Codes --> Records["Build CountryPhoneData Records"]
    Records --> Priority["Extract US, CA, GB, AU"]
    Records --> Remaining["Filter Remaining Countries"]
    Remaining --> Sort["Sort By English Name"]
    Priority --> Result["Return Priority And Others"]
    Sort --> Result
    Result --> Cache["Store Module Cache"]
```

Subsequent calls return the cached object and do not rebuild the catalog. The cache is initialized only when a caller requests catalog or lookup data, rather than when the module is imported.

## Public API

### `getCountryPhoneData`

Returns the complete country catalog split into two arrays:

```typescript
{
  priority: CountryPhoneData[];
  others: CountryPhoneData[];
}
```

Use `priority` for the first section of a country selector and `others` for the alphabetized remainder. The function returns the module-level cached object after initialization.

### `getCountryByCode`

Accepts a `CountryCode` and searches the priority list first, followed by the alphabetized list. It returns the matching `CountryPhoneData` record or `undefined` when no record is found.

Because the argument is typed as `CountryCode`, callers should pass a code supported by `libphonenumber-js`. The function itself does not normalize arbitrary strings into country codes.

### `getCountryByName`

Accepts a country name and performs the following resolution sequence:

1. Returns `undefined` for an empty or whitespace-only input.
2. Lowercases and trims the supplied name.
3. Checks the alias table.
4. Resolves an alias to an ISO code and looks up that code.
5. If no alias matches, compares the normalized input with the exact English display names.
6. Returns `undefined` when neither an alias nor an exact display name matches.

Alias support includes common forms such as `USA`, `United States of America`, `UK`, `England`, `Deutschland`, `España`, `Brasil`, `UAE`, `Aotearoa`, `Czechia`, `Nippon`, and `Republic of Ireland`. Alias matching is case-insensitive after trimming, but it is not fuzzy matching: misspellings and partial names are not resolved unless explicitly listed.

### `getFlagFromCountryName`

Resolves a country name through `getCountryByName` and returns its flag emoji. It returns `undefined` when the name cannot be resolved.

This function is intended for display. It should not be used as the source of truth for country identity; use the resolved `code` when a form or API payload needs a country value.

### `validatePhoneNumber`

Validates a phone number for a supplied country code using `libphonenumber-js`.

- Whitespace-only input returns `true`, treating the phone field as optional.
- Any non-empty input is passed to `isValidPhoneNumber` with the supplied country code.
- Formatting, storage, and error-message generation are outside this function's scope.

The optional-field behavior is deliberate. Callers that require a phone number must add a required-field check before or alongside this utility.

### `formatPhoneE164`

Attempts to parse a phone number with the supplied country code and returns `parsed.format('E.164')` when the parsed number is valid. A typical result is `+14155552671`.

If parsing throws, parsing returns no value, or the parsed number is invalid, the function falls back to:

1. Obtaining the country's calling code.
2. Removing every non-digit character from the input.
3. Concatenating the calling code and remaining digits.

The fallback is intentionally permissive and does not guarantee that the resulting string is a valid telephone number. Callers should normally validate before formatting and should treat the fallback as normalization rather than proof of validity. In particular, callers should avoid passing a full international number together with a country code when relying on the fallback, because the fallback prepends the calling code to all extracted digits.

## Component Interaction

The public functions share the country catalog but divide responsibilities between lookup and phone operations.

```mermaid
sequenceDiagram
    participant Form as Frontend Form
    participant Utils as Utils Country Phone Utils
    participant Intl as Intl DisplayNames
    participant Phone as libphonenumber-js
    Form->>Utils: Request country catalog
    Utils->>Intl: Resolve English region names
    Utils->>Phone: Read countries and calling codes
    Phone-->>Utils: Country metadata
    Intl-->>Utils: Display names
    Utils-->>Form: Priority and alphabetized records
    Form->>Utils: Validate or format phone number
    Utils->>Phone: Parse or validate with country code
    Phone-->>Utils: Parsed result or validity
    Utils-->>Form: Boolean or E.164 string
```

## Typical Usage Flow

A country-aware form generally uses the utilities in this order:

```mermaid
flowchart TD
    Load["Load Country Options"] --> Select["User Selects Country"]
    Select --> Resolve["Keep Country Code"]
    Resolve --> Input["User Enters Phone Number"]
    Input --> Optional{{"Value Empty?"}}
    Optional -->|"Yes"| Accept["Optional Field Is Valid"]
    Optional -->|"No"| Validate["Validate For Selected Country"]
    Validate --> Valid{{"Valid Number?"}}
    Valid -->|"No"| Error["Show Form Error"]
    Valid -->|"Yes"| Format["Format As E.164"]
    Format --> Submit["Submit Normalized Value"]
```

A selector can render `flag`, `name`, and `dialCode`, while retaining `code` as its stable value. A phone input should use that code for validation and formatting rather than attempting to infer the country from a flag or display name.

## Design Decisions And Invariants

### Priority Ordering

The priority order is fixed as United States, Canada, United Kingdom, and Australia. These records are not alphabetized, and they are excluded from `others` to prevent duplicates.

### English Display Names

Country names are generated at runtime using the browser's `Intl.DisplayNames` implementation with the `en` locale. A missing display name falls back to the country code, ensuring every metadata record remains renderable.

### Flag Generation

Flag emojis are generated from the two letters in the country code using regional indicator Unicode code points. The helper uppercases its input before conversion, so the generated flag does not depend on the casing returned by metadata.

### Lazy Caching

Country metadata is computed once per module instance. This avoids repeatedly constructing `Intl.DisplayNames`, reading country metadata, calculating flags, and sorting the full catalog during renders.

### Alias Precedence

Aliases are checked before exact display-name matching. This allows names that do not match the English `Intl.DisplayNames` output, or names that represent a regional or colloquial variant, to resolve consistently.

## Error Handling And Edge Cases

- Empty country names return `undefined` from `getCountryByName` and `getFlagFromCountryName`.
- Unknown country names return `undefined`; the utilities do not guess.
- Empty phone values are valid according to `validatePhoneNumber` because the phone field is treated as optional.
- Invalid phone values return `false` from `validatePhoneNumber`.
- Parsing exceptions in `formatPhoneE164` are swallowed and handled by the digit-extraction fallback.
- The fallback may produce a non-valid or semantically incorrect number, so it should not replace validation.
- Country calling codes are obtained from the external phone metadata and are not maintained manually in this module.
- Flag rendering depends on emoji support in the target platform; the underlying country code remains available when flags are not visually supported.

## Testing And Maintenance Guidance

When changing this module, verify the following behavior:

- The four priority countries remain first and in the documented order.
- Priority countries do not appear in `others`.
- Remaining countries are ordered by their generated English names.
- Country lookup is case-insensitive and trims surrounding whitespace.
- Representative aliases resolve to the intended country code, including `USA`, `UK`, and localized names such as `España`.
- Unknown and empty names return `undefined`.
- Valid numbers pass country-specific validation, while invalid numbers fail.
- Empty phone values retain the optional-field behavior.
- Valid numbers format to E.164.
- Invalid or unparsable values follow the documented fallback behavior.
- The catalog is built lazily and reused on later requests.

Changes to calling-code or phone-number semantics should generally be delegated to the `libphonenumber-js` dependency rather than reimplemented locally. Changes to aliases, priority ordering, display policy, or fallback behavior belong in the OpenFrame Frontend Core source file linked above.

## Runtime Dependencies

| Dependency | Role |
| --- | --- |
| `libphonenumber-js` | Supplies country codes, calling codes, parsing, and country-aware validation. |
| `Intl.DisplayNames` | Supplies English region names in environments that implement the standard internationalization API. |

The module has no network dependency and does not require application configuration.
