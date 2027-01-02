# Copyright Line

The Copyright Line module provides the shared footer-copy formatter used by OpenFrame frontend applications. It converts a legal name and year into a single sentence with a copyright symbol and the standard “All rights reserved.” suffix.

The implementation is supplied by the **OpenFrame OSS Library** dependency, artifact `@flamingo-stack/openframe-frontend-core`, rather than being defined locally in this repository. The frontend consumes that library at version `0.0.1124` through the package preview dependency recorded for this application.

## Purpose

Copyright Line centralizes a small but important presentation rule:

- Prefix the supplied year with `©`.
- Remove leading and trailing whitespace from the legal name.
- Avoid adding a second sentence-ending punctuation mark when the legal name already ends in `.`, `!`, or `?`.
- Append `All rights reserved.`.

This keeps footer text consistent across surfaces and prevents names such as `Flamingo AI, Inc.` from rendering with a doubled period.

## Module Ownership and Location

| Item | Details |
| --- | --- |
| Module | Copyright Line |
| Export | `copyrightLine` |
| Runtime package | `@flamingo-stack/openframe-frontend-core` |
| Library source | [`copyright-line.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/copyright-line.ts) |
| Local role | Consumes the library utility from frontend applications |
| Side effects | None |
| External I/O | None |

## Architecture Overview

Copyright Line is a leaf-level formatting utility. Application code supplies a legal name and optionally a year, and the utility returns a ready-to-render string. It does not fetch configuration, access browser APIs, mutate state, or depend on another OpenFrame utility.

```mermaid
flowchart LR
    App["Frontend application"] -->|"legal name and optional year"| Utility["copyrightLine utility"]
    Utility -->|"formatted footer string"| Footer["Footer presentation"]
    Library["OpenFrame OSS Library"] -->|"provides implementation"| Utility
```

The utility is part of the frontend-core library surface consumed by this repository. Its behavior is therefore shared by applications that use the same library export, while the Copyright Line module itself remains independent of application routing and UI component implementations.

## Public API

### `copyrightLine`

```typescript
copyrightLine(legalName: string, year: number = new Date().getFullYear()): string
```

| Parameter | Type | Behavior |
| --- | --- | --- |
| `legalName` | `string` | The organization or rights holder name. Leading and trailing whitespace is removed before formatting. |
| `year` | `number` | The year displayed in the result. If omitted, the function uses the current year at call time. |
| Return value | `string` | A complete copyright sentence suitable for footer presentation. |

The default year is evaluated when the function is called, so a caller that omits the year automatically follows the runtime calendar year. Passing a year explicitly makes the output deterministic and is preferable for snapshot tests or historical content.

## Formatting Algorithm

The implementation follows four ordered steps:

1. Trim the legal name.
2. Test whether the trimmed name ends in `.`, `!`, or `?`.
3. Add a period only when the name does not already have sentence-ending punctuation.
4. Assemble the copyright symbol, year, name, optional punctuation, and fixed rights-reservation text.

```mermaid
flowchart TD
    Start["Receive legal name and optional year"] --> Trim["Trim legal name"]
    Trim --> Punctuation{{"Name ends with period, exclamation mark, or question mark?"}}
    Punctuation -->|"Yes"| NoPeriod["Use no additional period"]
    Punctuation -->|"No"| AddPeriod["Use an additional period"]
    NoPeriod --> Assemble["Assemble copyright sentence"]
    AddPeriod --> Assemble
    Assemble --> Result["Return formatted string"]
```

## Output Contract

The returned value has this shape:

```text
© <year> <trimmed legal name><optional period> All rights reserved.
```

The optional period belongs to the legal-name portion. The final period after `All rights reserved.` is always present.

### Examples

| Input | Result |
| --- | --- |
| `copyrightLine("Flamingo AI, Inc.", 2026)` | `© 2026 Flamingo AI, Inc. All rights reserved.` |
| `copyrightLine("OpenFrame", 2026)` | `© 2026 OpenFrame. All rights reserved.` |
| `copyrightLine("OpenFrame?", 2026)` | `© 2026 OpenFrame? All rights reserved.` |
| `copyrightLine("  OpenFrame  ", 2026)` | `© 2026 OpenFrame. All rights reserved.` |
| `copyrightLine("OpenFrame")` | `© <current year> OpenFrame. All rights reserved.` |

The function does not otherwise normalize, rewrite, or validate the legal name. Internal spacing, capitalization, commas, and other characters remain the caller’s responsibility.

## Data Flow

The module has no persistence or network flow. Its complete data flow is an in-memory transformation from two scalar inputs to one string.

```mermaid
sequenceDiagram
    participant App as Frontend application
    participant Formatter as Copyright Line utility
    participant View as Footer view
    App->>Formatter: Provide legal name and optional year
    Formatter->>Formatter: Trim name and inspect final punctuation
    Formatter-->>App: Return copyright sentence
    App->>View: Render returned sentence
```

## Component Interaction

Copyright Line interacts with only its caller and the rendering surface. It does not call APIs, repositories, storage adapters, date-formatting helpers, or other frontend services.

```mermaid
flowchart TD
    Caller["Caller"] --> Input["legalName and year"]
    Input --> CopyrightLine["copyrightLine"]
    CopyrightLine --> TrimName["String trim"]
    CopyrightLine --> EndsCheck["Final punctuation check"]
    TrimName --> Output["Copyright sentence"]
    EndsCheck --> Output
    Output --> Renderer["Footer renderer"]
```

## Behavior Details

### Whitespace Handling

The legal name is trimmed before both punctuation inspection and output assembly. Consequently, whitespace after a period does not prevent the period from being recognized as the name’s final punctuation.

### Punctuation Handling

The punctuation check is anchored to the end of the trimmed name and recognizes exactly three endings: `.`, `!`, and `?`. Other trailing characters are not treated as sentence-ending punctuation by this utility, so the function adds a period when the name ends with another character.

### Year Handling

When no year argument is supplied, the function uses `new Date().getFullYear()`. An explicitly supplied number is inserted into the result without additional range checking or conversion.

### Empty Names

The function accepts a `string` and does not reject an empty or whitespace-only value. After trimming, such an input produces a syntactically assembled string with an empty name field. Callers that require a non-empty legal name should validate it before calling the utility.

## Error and Side-Effect Model

Copyright Line is synchronous and deterministic for a fixed name and year. It has no declared error handling because the implementation performs only string operations and template interpolation.

The only time-dependent behavior is the default year. Supplying `year` removes that source of variability. The function does not modify the input string, global state, browser storage, the DOM, or network resources.

## Integration Guidance

Use Copyright Line at the boundary where footer copy is assembled rather than duplicating the punctuation rule in individual components. A caller should:

1. Obtain the authoritative legal name from the application’s branding or legal configuration.
2. Pass an explicit year when rendering a historical or test fixture.
3. Pass the returned string to the footer or other text presentation component.
4. Avoid adding another period after the returned value, because the utility already supplies the final sentence punctuation.

```typescript
const footerText = copyrightLine(legalName, year)
```

The example shows the formatting boundary only; the legal-name source and the footer component are application concerns outside this module.

## Testing Considerations

Tests for consumers of Copyright Line should cover the observable contract rather than reimplementing its internals. Useful cases include:

- A name without terminal punctuation, which receives a period before `All rights reserved.`.
- A corporate name ending in `.`, which must not receive a second period.
- Names ending in `!` and `?`, which must also avoid an added period.
- Leading and trailing whitespace, which must be removed.
- An omitted year, using a controlled clock or a result assertion that accounts for the current year.
- An explicit year, which should appear unchanged in the output.
- An empty or whitespace-only name, if the calling application permits that input.

Because the implementation is pure, a table-driven test suite can exercise these cases without browser setup, network mocks, or storage fixtures.

## Operational Boundaries

Copyright Line intentionally does not decide:

- Which organization is the legal rights holder.
- Whether a legal notice is required on a particular surface.
- Which year a product or document should display.
- How the resulting text is styled, localized, linked, or positioned.
- Whether an input legal name is valid for compliance purposes.

Those policies belong to the calling application or its legal and branding configuration. Copyright Line only applies the shared output format.

## Source Reference

The implementation and its inline behavior note are maintained in the OpenFrame OSS Library source file [`copyright-line.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/copyright-line.ts).