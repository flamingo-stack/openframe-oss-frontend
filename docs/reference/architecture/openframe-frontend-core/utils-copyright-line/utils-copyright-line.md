# Utils Copyright Line

The Utils Copyright Line module provides the shared formatter for footer copyright text. It is implemented in the OpenFrame Frontend Core library and is executed by applications that consume that library, including this repository's web application.

The module contains one pure utility, `copyrightLine`, which normalizes a legal name, supplies the current calendar year when no year is provided, and produces a complete copyright sentence without duplicating punctuation.

## Module Role

Utils Copyright Line belongs to the utility layer of the `@flamingo-stack/openframe-frontend-core` artifact. It has no UI, network, storage, or framework dependencies. Consumers can use it from any footer or legal-information surface that needs consistent copyright wording.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame Frontend Core"]
    Core --> Utility["Utils Copyright Line"]
    Utility --> Footer["Footer copyright text"]
```

The implementation is supplied by the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/copyright-line.ts). The frontend consumes the library through the pinned package artifact recorded for this repository.

## Public API

### `copyrightLine`

```typescript
copyrightLine(legalName: string, year?: number): string
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `legalName` | `string` | Required | The legal owner name. Leading and trailing whitespace is removed. |
| `year` | `number` | `new Date().getFullYear()` | The year displayed in the result. Supplying a value makes the result deterministic. |

The returned string follows this shape:

```text
© <year> <legal name>. All rights reserved.
```

If the trimmed legal name already ends in `.`, `!`, or `?`, the formatter does not add another period before `All rights reserved.`.

## Processing Flow

```mermaid
flowchart TD
    Start["Receive legal name and optional year"] --> Trim["Trim leading and trailing whitespace"]
    Trim --> Year["Use supplied year or current calendar year"]
    Year --> Punctuation{"Name ends with punctuation?"}
    Punctuation -->|"Yes: period, exclamation mark, or question mark"| NoPeriod["Do not add a separator period"]
    Punctuation -->|"No"| AddPeriod["Add a separator period"]
    NoPeriod --> Compose["Compose copyright sentence"]
    AddPeriod --> Compose
    Compose --> Result["Return formatted line"]
```

## Formatting Behavior

The function performs three operations:

1. **Name normalization** — `legalName.trim()` removes whitespace at both ends of the legal name. Internal whitespace and all other characters are preserved.
2. **Year resolution** — the default parameter evaluates to the current year when the caller omits `year`.
3. **Sentence assembly** — the function prefixes the copyright symbol and year, appends the normalized name, conditionally adds a period, and finishes with `All rights reserved.`.

### Examples

```typescript
copyrightLine("Flamingo AI, Inc.", 2026)
// "© 2026 Flamingo AI, Inc. All rights reserved."

copyrightLine("OpenFrame", 2026)
// "© 2026 OpenFrame. All rights reserved."

copyrightLine("  Example Labs!  ", 2026)
// "© 2026 Example Labs! All rights reserved."
```

The examples use an explicit year so their output remains stable in documentation and tests. When omitted, the year is derived from the runtime's local date.

## Component Interaction

Utils Copyright Line is intentionally self-contained. Its only inputs are scalar values supplied by the caller, and its only output is a string.

```mermaid
sequenceDiagram
    participant Footer as Footer component
    participant Copyright as copyrightLine
    Footer->>Copyright: legalName, optional year
    Copyright->>Copyright: trim name
    Copyright->>Copyright: resolve year
    Copyright->>Copyright: check terminal punctuation
    Copyright-->>Footer: formatted copyright string
    Footer->>Footer: render returned text
```

There is no asynchronous work, mutation, exception handling, external request, or shared state in the formatting path.

## Edge Cases and Contracts

- **Whitespace:** Leading and trailing whitespace is removed before punctuation is checked and before output is assembled.
- **Existing terminal punctuation:** A name ending in `.`, `!`, or `?` is treated as already sentence-terminated, preventing a double period.
- **Empty names:** An empty string, or a string containing only whitespace, is not rejected by this utility. It produces a structurally formatted line with an empty name. Validation of required legal-name content belongs to the caller or the owning configuration layer.
- **Year values:** The function accepts the supplied numeric value as-is. It does not validate calendar ranges, integer-ness, or whether the year is in the past or future.
- **Unicode and symbols:** The name is otherwise preserved, so legal names may contain Unicode characters and punctuation that are not terminal `.`, `!`, or `?` characters.
- **Runtime date:** The default year comes from `new Date().getFullYear()` at call time, using the runtime's local calendar year.

## Architecture and Dependencies

| Layer | Responsibility | Dependency Direction |
| --- | --- | --- |
| Application footer | Chooses when and where to display the line | Calls Utils Copyright Line |
| OpenFrame Frontend Core | Publishes the shared utility | Contains Utils Copyright Line |
| Utils Copyright Line | Formats a legal notice | Depends only on JavaScript and TypeScript runtime primitives |

The repository ecosystem identifies `@flamingo-stack/openframe-frontend-core` as an upstream npm dependency of OpenFrame OSS Frontend. The utility therefore runs as library code assembled into the consuming application rather than as a standalone service.

```mermaid
flowchart TD
    Input["Legal name and optional year"] --> Format["copyrightLine"]
    Format --> Output["Copyright sentence"]
    Output --> Surface["Footer or legal-information surface"]
    Format -.-> Runtime["Date runtime for default year"]
```

## Maintenance Guidance

When changing this module:

- Preserve the stable output contract unless all consuming footer surfaces are intentionally migrated.
- Keep punctuation handling aligned with the single-owner legal-name assumption documented in the source.
- Use an explicit year in unit tests and examples to avoid tests changing at the start of a new calendar year.
- Add coverage for whitespace trimming, names ending in each supported terminal punctuation mark, omitted years, explicit years, and empty input if the caller contract changes.
- Avoid introducing UI, localization, or application configuration concerns into this low-level formatter. Those concerns should remain at the calling surface or in a separately designed utility.

## Summary

Utils Copyright Line is a small, deterministic formatter with one runtime-dependent default: the current year. Its central invariant is that the output contains one correctly placed separator between the legal name and `All rights reserved.`, even when the name already ends with sentence punctuation.
