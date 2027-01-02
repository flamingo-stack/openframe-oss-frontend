# Country Phone Utils

The Country Phone Utils module provides shared country metadata and phone-number helpers for OpenFrame frontend applications. It combines `libphonenumber-js` validation and parsing with the JavaScript internationalization API to support country selectors, country-name lookup, flag rendering, optional phone fields, and E.164 formatting.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` package.

## Module At a Glance

| Concern | Behavior |
| --- | --- |
| Country metadata | Builds ISO country code, English display name, calling code, and flag emoji records |
| Selector ordering | Places the United States, Canada, United Kingdom, and Australia first |
| Country lookup | Supports ISO code lookup, exact English names, and common aliases |
| Flag lookup | Converts a recognized country name into its flag emoji |
| Phone validation | Validates a non-empty number for a supplied country |
| E.164 formatting | Parses valid numbers and falls back to country dial code plus digits |
| Caching | Lazily builds country metadata once and reuses it for subsequent lookups |

## Source And Ownership

The module source is maintained in the OpenFrame OSS Library:

[Country Phone Utils source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/country-phone-utils.ts)

The frontend imports the utility from the `@flamingo-stack/openframe-frontend-core` artifact. The artifact version consumed by this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

Country Phone Utils is a small, stateless utility layer from the caller's perspective. Its only mutable state is a private lazy cache for generated country metadata. Phone parsing and validation are delegated to `libphonenumber-js`; country names come from `Intl.DisplayNames`.

```mermaid
flowchart LR
    Consumer["Frontend Consumer"] --> CountryUtils["Country Phone Utils"]
    CountryUtils --> Metadata["libphonenumber-js Country Metadata"]
    CountryUtils --> Intl["Intl.DisplayNames"]
    CountryUtils --> Cache["Lazy In-Memory Cache"]
    CountryUtils --> Phone["Phone Parsing And Validation"]
    Phone --> Metadata
```

## Country Metadata Model

The `CountryPhoneData` interface is the common record used by country selectors and country lookup helpers.

| Field | Type | Description |
| --- | --- | --- |
| `code` | `CountryCode` | ISO 3166-1 alpha-2 country code as understood by `libphonenumber-js` |
| `name` | `string` | English region name returned by `Intl.DisplayNames`, or the code if no name is available |
| `dialCode` | `string` | International calling code prefixed with `+`, such as `+1` |
| `flag` | `string` | Flag emoji derived from the two-letter country code |

The module obtains the supported country set from `getCountries()`. For every country it obtains the calling code through `getCountryCallingCode()` and the display name through `Intl.DisplayNames(['en'], { type: 'region' })`.

## Country Ordering And Caching

The selector data is divided into two arrays:

1. **Priority countries**: United States (`US`), Canada (`CA`), United Kingdom (`GB`), and Australia (`AU`), in that exact order.
2. **Other countries**: every remaining country, sorted alphabetically by its English display name.

The first call to `getCountryPhoneData()` invokes the metadata builder and stores its result in a module-local cache. Later calls return the same cached object rather than rebuilding display names, calling-code records, and sort order.

```mermaid
flowchart TD
    Request["Request Country Data"] --> Cached{{"Cache Exists?"}}
    Cached -->|"Yes"| ReturnCache["Return Cached Priority And Other Lists"]
    Cached -->|"No"| LoadCodes["Read Supported Country Codes"]
    LoadCodes --> BuildRecords["Build Names, Dial Codes, And Flags"]
    BuildRecords --> Split["Split Priority Countries From Others"]
    Split --> Sort["Sort Other Countries By Name"]
    Sort --> Store["Store Result In Module Cache"]
    Store --> ReturnData["Return Country Data"]
```

## Public API

### `getCountryPhoneData`

Returns an object with two arrays:

- `priority`: the four prioritized countries in configured order.
- `others`: all remaining supported countries sorted by display name.

This is the primary entry point for rendering a country selector. It also initializes the module cache on first use.

### `getCountryByCode`

Accepts a `CountryCode` and returns the matching `CountryPhoneData`, if present. The priority list is searched first, followed by the alphabetized list. An unsupported or absent code produces `undefined` rather than an exception.

### `getCountryByName`

Accepts a country name and performs the following steps:

1. Returns `undefined` for an empty input.
2. Trims leading and trailing whitespace.
3. Performs a case-insensitive normalization.
4. Checks the alias table.
5. Falls back to an exact case-insensitive match against generated English country names.

The alias table covers common abbreviations, alternate spellings, historical or regional names, and localized names. Examples include `USA`, `United States of America`, `UK`, `England`, `Deutschland`, `España`, `Brasil`, `Nippon`, `Bharat`, and `Aotearoa`.

Alias matching is intentionally exact after normalization. The function does not perform fuzzy matching, substring matching, transliteration, or arbitrary locale-aware matching.

### `getFlagFromCountryName`

Resolves a country through `getCountryByName()` and returns its flag emoji. If no country is recognized, it returns `undefined`. This keeps presentation code from needing to understand ISO country codes or flag construction.

### `validatePhoneNumber`

Validates a phone number for a supplied country using `isValidPhoneNumber(phoneNumber, countryCode)`.

An all-whitespace value is treated as valid and returns `true`. This encodes the module's optional-field behavior: required-field checks must be performed separately by the consuming form. Non-empty values are evaluated by `libphonenumber-js` using the supplied country context.

### `formatPhoneE164`

Attempts to parse the input with `parsePhoneNumber(phoneNumber, countryCode)`. When parsing succeeds and the parsed number is valid, it returns the parser's canonical E.164 representation.

For an input that cannot be parsed or validated, the function uses a best-effort fallback:

1. Gets the country's calling code.
2. Removes all non-digit characters from the input.
3. Concatenates the calling code and remaining digits.

For example, a valid United States number can become `+14155552671`. The fallback is not a validation step and may produce a syntactically plausible value for invalid input.

## Processing Flows

### Country Name Resolution

```mermaid
sequenceDiagram
    participant Caller as Frontend Consumer
    participant Resolver as Country Phone Utils
    participant Alias as Alias Table
    participant Data as Country Metadata
    Caller->>Resolver: getCountryByName(name)
    Resolver->>Resolver: Trim and lowercase input
    Resolver->>Alias: Look up normalized alias
    alt Alias found
        Alias-->>Resolver: ISO country code
        Resolver->>Data: Find country by code
    else Alias not found
        Resolver->>Data: Match exact English display name
    end
    Data-->>Resolver: CountryPhoneData or undefined
    Resolver-->>Caller: Country result
```

### Phone Validation And Formatting

```mermaid
flowchart TD
    Input["Phone Number And Country Code"] --> Validate["validatePhoneNumber"]
    Validate --> Empty{{"Input Is Blank?"}}
    Empty -->|"Yes"| ValidOptional["Return True For Optional Field"]
    Empty -->|"No"| LibraryValidation["Delegate To libphonenumber-js"]
    LibraryValidation --> ValidationResult["Return Boolean"]
    Input --> Format["formatPhoneE164"]
    Format --> Parse["Parse And Validate Number"]
    Parse --> Parsed{{"Valid Parsed Number?"}}
    Parsed -->|"Yes"| Canonical["Return Canonical E.164 Value"]
    Parsed -->|"No"| Digits["Strip Non-Digit Characters"]
    Digits --> Fallback["Prefix Country Calling Code"]
    Fallback --> BestEffort["Return Best-Effort E.164-Like Value"]
```

## Flag Emoji Generation

The private `countryCodeToFlag()` helper converts each character in an ISO alpha-2 code into a regional indicator symbol. It uppercases the code, maps each letter from `A` through `Z` into the Unicode regional-indicator range, and joins the two symbols.

The generated result is presentation data. It does not verify that a code is a valid country code; valid codes are supplied by the `getCountries()` metadata set and by successful country lookup.

## Dependency Responsibilities

| Dependency | Responsibility in This Module |
| --- | --- |
| `libphonenumber-js` | Supplies supported country codes, calling codes, phone parsing, and phone validity rules |
| `Intl.DisplayNames` | Supplies English country or region names from ISO region codes |
| JavaScript Unicode support | Produces regional-indicator flag emoji characters |
| Module-local cache | Avoids repeatedly rebuilding immutable-looking country selector data |

## Integration Guidance

### Country Selectors

Use `getCountryPhoneData()` when a selector needs both prioritized and alphabetized options. Display the `name`, `dialCode`, and `flag` fields while retaining `code` as the form value.

The returned data is shared through the module cache. Consumers should treat it as read-only and avoid mutating either array or its records.

### Country Names From External Data

Use `getCountryByName()` or `getFlagFromCountryName()` when external or stored data may contain common aliases. Do not assume that a country label is already an ISO code, and do not duplicate the alias table in application code.

### Form Validation

Use `validatePhoneNumber()` for country-aware phone validation. Because blank input is intentionally accepted, combine it with a required-field rule when a phone number is mandatory.

### Persistence And Interchange

Use `formatPhoneE164()` before sending a valid phone number to a service that expects international format. Callers should validate first when correctness is required, because the fallback path strips punctuation and prefixes digits even when the original value is invalid.

## Edge Cases And Failure Behavior

- Empty country names return `undefined` from `getCountryByName()`.
- Country-name matching ignores surrounding whitespace and letter casing.
- Alias lookup precedes exact display-name lookup, so aliases provide stable handling for common alternate names.
- Unknown country names produce `undefined`; they do not throw.
- Unknown country codes produce `undefined` from `getCountryByCode()`.
- Blank phone values are valid by design because the module treats the field as optional.
- Invalid or unparsable phone values may still receive a fallback result from `formatPhoneE164()`.
- `Intl.DisplayNames` is configured for English, so generated names are not localized by the user's current locale.
- Flag emoji rendering depends on platform emoji support. The underlying `flag` value remains a Unicode string even when a platform displays it differently.

## Testing Considerations

Tests for consumers of Country Phone Utils should cover:

- Priority ordering of `US`, `CA`, `GB`, and `AU`.
- Alphabetical ordering of countries outside the priority group.
- Stable reuse of generated metadata after the first call.
- ISO code lookup for priority and non-priority countries.
- Case-insensitive names, whitespace trimming, and representative aliases.
- Undefined results for empty or unknown country names.
- Flag generation for recognized country names.
- Blank phone validation as an accepted optional value.
- Valid and invalid country-specific phone numbers.
- Canonical E.164 formatting for valid numbers.
- Best-effort fallback behavior for malformed input.

## Design Boundaries

Country Phone Utils deliberately does not:

- Enforce that a phone field is required.
- Perform fuzzy country-name search.
- Localize country names beyond English.
- Guarantee that the fallback output from `formatPhoneE164()` is a valid phone number.
- Persist phone numbers or country selections.
- Make network requests.

These boundaries keep the module deterministic and suitable for use in forms, display components, and data-mapping code while leaving policy decisions to the consuming application.
