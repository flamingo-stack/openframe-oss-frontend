# JSON Presentation

The Json Presentation module formats and presents log payloads in the Log Details experience. It connects the payload-selection behavior in `DetailsSection` with JSON formatting and syntax-token metadata used by the JSON panel. The module supports loading states, ordinary log details, script-run input/output payloads, malformed detail text, and syntax-aware display of JSON values.

## Purpose and Scope

Json Presentation has two responsibilities:

- Select which payloads should be presented as cards in the Log Details view.
- Convert JSON-compatible values into consistently formatted text and colour-bearing tokens for presentation.

The module does not retrieve log data. `DetailsSection` receives an optional `LogEntry`, while payload interpretation is delegated to `splitLogDetails`. Rendering is delegated to `JsonPanel`.

## Architecture Overview

```mermaid
flowchart TD
    LogDetails["Log Details Page"] --> DetailsSection["DetailsSection"]
    DetailsSection --> LoadingScope["Loading Scope"]
    DetailsSection --> SplitDetails["splitLogDetails"]
    DetailsSection --> JsonPanel["JsonPanel"]
    SplitDetails --> PayloadCards["Input and Output Cards"]
    JsonPanel --> FormatJson["formatJson"]
    FormatJson --> TokenizeJson["tokenizeJson"]
    TokenizeJson --> JsonToken["JsonToken Metadata"]
    JsonToken --> SyntaxView["Syntax-Coloured JSON"]
```

`DetailsSection` is the orchestration boundary. It decides whether to show a loading skeleton, one details card, or separate input and output cards. The JSON presentation utilities provide the stable text and token representation that a panel can render.

## Components

### DetailsSection Props

`DetailsSectionProps` defines the input contract for the section:

- `logDetails?: LogEntry | null` — the log entry to display.
- An absent value represents a loading or unavailable state.
- A `null` value is treated the same as an unavailable log entry.

The section owns the loading decision rather than requiring its caller to provide a separate loading flag. This keeps the payload cards consistent while the surrounding log record is being resolved.

[View `DetailsSectionProps` in the source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/log-details/components/details-section.tsx)

### DetailsSection

`DetailsSection` coordinates the presentation flow:

1. It calls `useLoadingScope` to determine whether the page is still loading.
2. If loading, or if `logDetails` is absent, it renders one `JsonPanel` titled `Details` with a `null` value and `loading` enabled.
3. Otherwise, it calls `splitLogDetails(logDetails)`.
4. If the splitter returns an input payload, it renders an `Input` panel first.
5. It always renders the returned output payload using the splitter's `outputTitle`.

For ordinary logs, the output title is `Details`. For script-run payloads, the output title is `Output`, and the input is displayed separately. The component therefore preserves a predictable card order: input, when present, followed by output or details.

### JsonToken

`JsonToken` is the syntax-highlighting data model. Each token contains:

- `type` — one of `key`, `string`, `scalar`, or `punct`.
- `text` — the text to display for that token.

The tokenizer intentionally separates semantic content from punctuation:

| Token Type | Meaning | Example Content |
| --- | --- | --- |
| `key` | Object property name without surrounding quotes | `status` |
| `string` | String value without surrounding quotes | `healthy` |
| `scalar` | Number, boolean, or `null` | `true` |
| `punct` | Quotes, braces, brackets, commas, colons, whitespace, and line breaks | `:` |

Quotes remain punctuation so the renderer can colour only the property name or string value. Indentation and line breaks also remain punctuation, preserving the layout produced by `formatJson`.

[View `JsonToken` in the source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/log-details/utils/json-highlight.ts)

### `formatJson`

`formatJson(value: unknown): string` creates the canonical display and copy representation:

- It calls `JSON.stringify` with an indentation width of two spaces.
- It accepts any value at the TypeScript boundary.
- It returns an empty string when `JSON.stringify` produces `undefined`.

Using one formatter for both display-oriented JSON text and copying keeps whitespace and nesting consistent across JSON panels.

### `tokenizeJson`

`tokenizeJson(json: string): JsonToken[]` scans formatted JSON and returns an ordered token stream. Its regular expression recognises:

- Quoted strings, including escaped characters.
- Quoted property names followed by a colon.
- Signed integers and decimal numbers.
- Exponent notation.
- `true`, `false`, and `null`.

Text between recognised matches is emitted as `punct`. The function is deliberately defensive: it does not throw if given text outside the normal `formatJson` output. It colours recognised lexemes and preserves all other input as punctuation.

## Payload Selection

The payload-selection behavior is supplied by `splitLogDetails`. Its result contains `input`, `output`, and `outputTitle` fields. The Json Presentation module consumes that result but does not duplicate its parsing rules.

```mermaid
flowchart TD
    Start["Log Entry"] --> HasDetails{{"Has details text?"}}
    HasDetails -->|"No"| Fallback["Use fallback details"]
    HasDetails -->|"Yes"| Parse["Parse details as JSON"]
    Parse -->|"Parse fails"| RawFallback["Use fallback details and raw text"]
    Parse -->|"Parse succeeds"| ScriptShape{{"Has result.input?"}}
    ScriptShape -->|"No"| SingleCard["One Details payload"]
    ScriptShape -->|"Yes"| Separate["Separate input from result"]
    Fallback --> DetailsCard["Details card"]
    RawFallback --> DetailsCard
    SingleCard --> DetailsCard
    Separate --> InputCard["Input card"]
    Separate --> OutputCard["Output card"]
```

### Ordinary Log Details

If `details` is missing, invalid JSON, or does not have the expected script-run shape, the section presents one `Details` card. A successfully parsed JSON value is used directly as the card payload.

### Script-Run Details

When the parsed value is an object whose `result` is also an object containing an `input` property:

- `input` is removed from the result object and shown in a separate `Input` card.
- Remaining result properties stay under `result` when any remain.
- The complete transformed object is shown in an `Output` card.
- An empty result object is removed rather than rendered as an empty `result` member.

This transformation makes the request supplied to a script and the script's returned information visually distinct without discarding other top-level fields.

## Data Flow

```mermaid
sequenceDiagram
    participant Page as Log Details Page
    participant Section as DetailsSection
    participant Splitter as splitLogDetails
    participant Panel as JsonPanel
    participant Formatter as formatJson
    participant Tokenizer as tokenizeJson

    Page->>Section: Provide optional LogEntry
    Section->>Section: Check loading scope and log availability
    Section->>Splitter: Split available log details
    Splitter-->>Section: Return input, output, and title
    Section->>Panel: Render selected payload card
    Panel->>Formatter: Format payload with two-space indentation
    Formatter-->>Panel: Return JSON text
    Panel->>Tokenizer: Tokenize formatted JSON
    Tokenizer-->>Panel: Return ordered JsonToken list
    Panel-->>Page: Render formatted and syntax-coloured payload
```

## Presentation States

### Loading or Missing Log

While the loading scope is active, or while no `LogEntry` is available, `DetailsSection` renders a single `Details` panel with `value={null}` and loading enabled. The panel is responsible for drawing its own skeleton according to the component comment.

### Loaded Log With One Payload

A normal loaded log produces one panel. Its title is `Details`, even when the underlying details text had to fall back because it was missing or malformed.

### Loaded Script Run

A script-run payload can produce two panels. The input panel appears only when the splitter returns an input value. The output panel is always rendered and uses the title `Output`.

### Empty or Unsupported Values

The formatter's return type is always a string. Values that stringify to `undefined` become an empty string, while the tokenizer preserves unrecognised text as punctuation instead of failing. This gives the presentation layer a stable failure mode for unexpected input.

## Syntax Tokenization Model

```mermaid
flowchart LR
    Value["Unknown Value"] --> Pretty["Two-Space JSON Text"]
    Pretty --> Scan["Regex Scan"]
    Scan --> Key["Key Tokens"]
    Scan --> String["String Tokens"]
    Scan --> Scalar["Scalar Tokens"]
    Scan --> Punct["Punctuation Tokens"]
    Key --> TokenStream["Ordered Token Stream"]
    String --> TokenStream
    Scalar --> TokenStream
    Punct --> TokenStream
    TokenStream --> Renderer["JSON Panel Renderer"]
```

The scanner tracks the end of the previous match. Before every recognised lexeme, it emits the intervening text as punctuation. After the final match, it emits the remaining suffix. Consequently, no characters are silently dropped, including whitespace, delimiters, and line breaks.

For quoted lexemes, the tokenizer emits the opening quote as punctuation, the unquoted content as either `key` or `string`, the closing quote as punctuation, and the optional key colon as punctuation. Bare numeric and boolean-like lexemes are emitted as `scalar` tokens.

## Integration Boundaries

- **Log Details page:** supplies the optional `LogEntry` and owns the broader page lifecycle.
- **Loading scope:** tells `DetailsSection` whether to show its loading representation.
- **Payload splitter:** interprets the backend `details` field and defines input/output card boundaries.
- **JsonPanel:** renders each card and consumes the selected value, formatted text, or token stream.
- **Log entry types:** provide the `LogEntry` shape used by the section and splitter.

The module is presentation-focused. Data retrieval, GraphQL response handling, and log payload extraction belong to the neighboring Log Details stages rather than to Json Presentation itself.

## Operational Considerations

### Preserve Formatting Consistency

Use `formatJson` rather than calling `JSON.stringify` independently in a panel or consumer. The two-space indentation is part of the module's visual and copy behavior.

### Preserve Token Order

Consumers should render the returned `JsonToken[]` in order. The list contains punctuation needed to reconstruct the formatted document, so filtering punctuation would remove indentation, delimiters, or line breaks.

### Treat Input as Untrusted Display Data

The tokenizer returns text and token categories; it does not execute or interpret values. A renderer should treat `text` as display content and apply the appropriate escaping rules for its rendering technology.

### Keep Payload Semantics in the Splitter

Changes to what qualifies as a script-run payload, how fallback details are built, or how `result.input` is transformed should be made in `splitLogDetails`. `DetailsSection` should continue to consume its returned `input`, `output`, and `outputTitle` contract.

## Source References

- [`DetailsSection` and `DetailsSectionProps`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/log-details/components/details-section.tsx)
- [`JsonToken`, `formatJson`, and `tokenizeJson`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/log-details/utils/json-highlight.ts)
- [`splitLogDetails`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/log-details/utils/split-log-details.ts)
