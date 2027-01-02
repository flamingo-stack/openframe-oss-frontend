# Embed Url Converters

The Embed Url Converters module provides deterministic URL transformation utilities for external documents and interactive artifacts. It lives in the OpenFrame frontend core library and is consumed at runtime by the web application through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The module covers three integration families:

- Google Sheets, where editable or shared spreadsheet links become compact HTML embed links and can also be normalized back to an editable URL.
- Figma, where design, prototype, board, slide, and deck links become Figma embed URLs while preserving relevant query parameters.
- Claude artifacts, where published artifact links become supported iframe URLs and eligible artifact identifiers can be mapped to a self-hosted mirror path.

The implementation is intentionally small and side-effect free. Each converter accepts a URL-like string, applies a narrowly scoped pattern, and returns either a transformed URL, the original URL, or `null` where framing or mirroring is not supported.

## Module Context

The module is implemented in the OpenFrame OSS Library rather than in this frontend repository. The source consumed by this application is available at [embed-url-converters.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-url-converters.ts).

The frontend application consumes the library's npm artifact at version `0.0.1124` from the configured package preview registry. The converters therefore form a shared boundary between host application behavior and reusable embed components.

```mermaid
flowchart LR
    HostApp["OpenFrame Web Application"] --> CorePackage["OpenFrame Frontend Core"]
    CorePackage --> Converter["Embed Url Converters"]
    Converter --> Google["Google Sheets"]
    Converter --> Figma["Figma"]
    Converter --> Claude["Claude Artifacts"]
    Converter --> Mirror["Configured Storage View"]
```

## Responsibilities and Non-Responsibilities

### Responsibilities

- Recognize supported URL shapes for Google Sheets, Figma, and published Claude artifacts.
- Generate service-specific embed URLs without performing network requests.
- Preserve selected identifiers and query parameters needed by the target service.
- Add the configured Figma host marker and optional client identifier.
- Validate Claude artifact identifiers before constructing a self-hosted mirror path.
- Return safe fallback values when a URL is unsupported or malformed.

### Non-Responsibilities

- Fetching, downloading, or caching remote documents.
- Authenticating with Google, Figma, or Claude.
- Verifying that a remote URL exists or that the caller has permission to view it.
- Rendering an iframe or choosing the surrounding UI.
- Ingesting Claude artifacts into the self-hosted mirror. The mirror path generated here must match the separate ingest convention described in the source comments.

## Architecture Overview

The module is a pure transformation layer. Callers provide a source URL and, for Claude mirroring, an optional runtime storage base URL. The functions do not share mutable state and do not call sibling utilities.

```mermaid
flowchart TD
    Input["Source URL"] --> Family["Select Service Family"]
    Family --> Sheets["Google Sheets Converters"]
    Family --> FigmaConverters["Figma Converters"]
    Family --> ClaudeConverters["Claude Converters"]
    Sheets --> SheetsResult["Embed URL or Original URL"]
    FigmaConverters --> FigmaResult["Embed URL or Fallback Embed URL"]
    ClaudeConverters --> ClaudeResult["Embed URL, Mirror Path, or Null"]
```

The module has no direct dependency on a transport client or browser API. Its only external runtime input is `process.env.NEXT_PUBLIC_FIGMA_CLIENT_ID`, used opportunistically when constructing a Figma embed URL.

## Public API

| Function | Input | Result | Primary use |
| --- | --- | --- | --- |
| `toGoogleSheetsEmbedUrl` | `string` | `string` | Convert a spreadsheet URL to Google Sheets HTML embed mode |
| `toGoogleSheetsOriginalUrl` | `string` | `string` | Normalize a spreadsheet URL to editable mode |
| `toFigmaEmbedUrl` | `string`, optional slides view | `string` | Convert Figma links into `embed.figma.com` URLs |
| `isFigmaSlidesUrl` | `string` | `boolean` | Detect Figma slide or deck links |
| `toFigmaOriginalUrl` | `string` | `string` | Remove Figma embed host and query parameters |
| `toClaudeMirrorPath` | nullable URL and nullable base URL | `string | null` | Derive a self-hosted HTML mirror path for eligible Claude artifacts |
| `toClaudeEmbedUrl` | nullable URL | `string | null` | Convert published Claude artifact links to the supported embed route |

The nullable results use `null` to signal that a Claude URL cannot safely or legitimately be framed or mirrored. Google Sheets and Figma functions instead use string fallbacks so callers can continue displaying or opening the supplied URL.

## Google Sheets Conversion

### `toGoogleSheetsEmbedUrl`

`toGoogleSheetsEmbedUrl(url)` performs the following steps:

1. Returns the input unchanged when it already contains `/htmlembed`.
2. Extracts a spreadsheet identifier from `/spreadsheets/d/<id>`.
3. Reads a numeric `gid` from a URL fragment or query string. The accepted forms include `#gid=123`, `?gid=123`, and `&gid=123`.
4. Defaults the worksheet identifier to `0` when no numeric `gid` is present.
5. Builds a Google Sheets HTML embed URL with `widget=true`, `chrome=false`, and `headers=false`.
6. Returns the original input when no spreadsheet identifier is found.

The generated shape is:

```text
https://docs.google.com/spreadsheets/d/<spreadsheet-id>/htmlembed?widget=true&chrome=false&headers=false&gid=<gid>
```

The converter does not preserve unrelated query parameters. It preserves only the spreadsheet identifier and the numeric worksheet identifier required by the generated embed URL.

### `toGoogleSheetsOriginalUrl`

`toGoogleSheetsOriginalUrl(url)` uses the same spreadsheet and `gid` extraction logic, but produces an editable URL:

```text
https://docs.google.com/spreadsheets/d/<spreadsheet-id>/edit#gid=<gid>
```

Unlike the embed converter, it does not have a special-case check for an existing embed URL. It can normalize any URL containing a recognizable spreadsheet path. Unsupported input is returned unchanged.

### Google Sheets Flow

```mermaid
flowchart TD
    SheetInput["Google Sheets URL"] --> ExistingEmbed{{"Already contains htmlembed?"}}
    ExistingEmbed -->|"Yes"| KeepEmbed["Return input unchanged"]
    ExistingEmbed -->|"No"| SheetId{{"Spreadsheet ID found?"}}
    SheetId -->|"No"| KeepSheet["Return input unchanged"]
    SheetId -->|"Yes"| ReadGid["Read numeric gid or use 0"]
    ReadGid --> EmbedSheet["Build HTML embed URL"]
    SheetInput --> OriginalSheet["Original URL converter"]
    OriginalSheet --> EditableSheet["Build edit URL with gid"]
```

## Figma Conversion

### `toFigmaEmbedUrl`

`toFigmaEmbedUrl(url, opts)` handles already embedded links, recognized Figma paths, and unknown URLs.

#### Existing Embed URLs

The function returns the input unchanged when it contains either `embed.figma.com` or `figma.com/embed`. This makes repeated conversion idempotent for the supported embed forms.

#### Recognized Figma Paths

The recognized path families are:

- `design`
- `file`
- `proto`
- `board`
- `slides`
- `deck`

The converter extracts the file key, an optional title slug, and the existing query string. It maps the source path to an embed type as follows:

| Source path | Embed type |
| --- | --- |
| `proto` | `proto` |
| `slides` or `deck` with `slidesView: 'browse'` | `slides` |
| `slides` or `deck` by default | `deck` |
| `design`, `file`, or `board` | `design` |

The title slug is preserved as a path suffix. Existing query parameters are retained. If `embed-host` is absent, the converter adds `embed-host=flamingo`. If `NEXT_PUBLIC_FIGMA_CLIENT_ID` is set and `client-id` is absent, it adds that client identifier.

The recognized output shape is:

```text
https://embed.figma.com/<embed-type>/<file-key>/<optional-title-slug>?<query-parameters>
```

#### Unknown URLs

For a URL that does not match the recognized Figma path pattern, the function constructs Figma's generic embed endpoint and places the complete input URL in its `url` query parameter:

```text
https://www.figma.com/embed?embed-host=flamingo&url=<encoded-source-url>
```

The fallback guarantees a string result but does not establish that the supplied URL is a Figma URL.

### `isFigmaSlidesUrl`

`isFigmaSlidesUrl(url)` returns `false` for an empty string. Otherwise, it checks for `figma.com/slides/<key>` or `figma.com/deck/<key>` on either the regular or embed host. It is a syntactic classifier, not a remote resource check.

The predicate is useful when a caller needs to choose slide-oriented presentation behavior before invoking `toFigmaEmbedUrl`. It does not inspect the `slidesView` option and does not validate the file key beyond the alphanumeric pattern used by the regular expression.

### `toFigmaOriginalUrl`

`toFigmaOriginalUrl(url)` removes query parameters from every input. When the input contains `embed.figma.com`, it also replaces that host with `www.figma.com`. It does not reconstruct a source URL from the generic `www.figma.com/embed?url=...` fallback form; that fallback is returned with its query string removed.

This behavior is intentionally lossy. The function is appropriate for converting the module's direct embed URLs back to a clean Figma host URL, not for recovering arbitrary source URLs from all possible Figma embed forms.

### Figma Flow

```mermaid
flowchart TD
    FigmaInput["Figma URL"] --> ExistingFigma{{"Already an embed URL?"}}
    ExistingFigma -->|"Yes"| KeepFigma["Return input unchanged"]
    ExistingFigma -->|"No"| RecognizedFigma{{"Recognized Figma path?"}}
    RecognizedFigma -->|"Yes"| MapType["Map source path to embed type"]
    MapType --> PreserveQuery["Preserve query and add host or client settings"]
    PreserveQuery --> BuildFigma["Build embed.figma.com URL"]
    RecognizedFigma -->|"No"| GenericFigma["Build generic Figma embed URL with encoded source"]
```

## Claude Artifact Conversion

### `toClaudeEmbedUrl`

`toClaudeEmbedUrl(url)` accepts only published Claude artifact URL shapes:

- `https://claude.ai/public/artifacts/<id>`
- `https://claude.ai/public/artifacts/<id>/embed`
- `https://claude.site/artifacts/<id>`
- `https://claude.site/artifacts/<id>/embed`

The host comparison is case-insensitive. The returned URL is always normalized to:

```text
https://claude.ai/public/artifacts/<id>/embed
```

The function returns `null` for empty input, malformed URLs, Claude Code artifact paths, and all other hosts or paths. The restriction is deliberate: the supported published artifact embed route has the required framing behavior, while unsupported Claude paths must not be presented as embeddable merely because they contain an artifact-like identifier.

The function accepts word, digit, underscore, and hyphen characters in the public artifact identifier. It does not call Claude or follow redirects; the `claude.site` mapping is based on the known redirect-compatible URL convention.

### `toClaudeMirrorPath`

`toClaudeMirrorPath(url, storageViewBaseUrl)` derives a self-hosted mirror path only when both inputs are present and the URL contains a validated UUID artifact identifier.

Supported source paths are:

- `claude.ai/code/artifact/<uuid>`
- `claude.ai/public/artifacts/<uuid>`
- `claude.site/artifacts/<uuid>`

The host is compared case-insensitively. The UUID is validated against the canonical hexadecimal UUID shape, lowercased, and appended to the configured storage base after removing one trailing slash. The output shape is:

```text
<storage-view-base>/design-briefs/<lowercase-uuid>.html
```

The function returns `null` when the URL is absent, the storage base is absent, the artifact identifier is missing or invalid, or URL parsing fails. It does not verify that the mirror file exists. The generated path must remain synchronized with the library's separate artifact ingest and audit convention.

### Claude Flow

```mermaid
flowchart TD
    ClaudeInput["Claude URL"] --> ParseClaude["Parse URL and normalize host"]
    ParseClaude --> Published{{"Published artifact path?"}}
    Published -->|"Yes"| ClaudeEmbed["Return claude.ai public embed URL"]
    Published -->|"No"| ClaudeNoEmbed["Return null"]
    ParseClaude --> MirrorId{{"Eligible UUID artifact path?"}}
    MirrorId -->|"No"| ClaudeNoMirror["Return null"]
    MirrorId -->|"Yes"| BasePresent{{"Storage view base present?"}}
    BasePresent -->|"No"| ClaudeNoMirror
    BasePresent -->|"Yes"| MirrorPath["Build design-briefs UUID HTML path"]
```

## End-to-End Interaction

The utilities are normally called by an embed-aware component or editor. The component chooses the converter based on the external service, receives a deterministic result, and then decides whether to render, open, or fall back to the original content.

```mermaid
sequenceDiagram
    participant Caller as Embed Consumer
    participant Converter as Embed Url Converters
    participant Service as External Service
    participant Storage as Storage View Proxy
    Caller->>Converter: Provide source URL
    alt Google Sheets
        Converter-->>Caller: Return htmlembed or edit URL
        Caller->>Service: Render or open generated URL
    else Figma
        Converter-->>Caller: Return embed URL with parameters
        Caller->>Service: Render generated embed URL
    else Published Claude artifact
        Converter-->>Caller: Return supported public embed URL
        Caller->>Service: Render artifact embed
    else Claude mirror path requested
        Converter-->>Caller: Return derived mirror path or null
        Caller->>Storage: Request mirror when path exists
    end
```

## Behavioral Invariants

- Reapplying `toGoogleSheetsEmbedUrl` to an HTML embed URL does not change it.
- Reapplying `toFigmaEmbedUrl` to an embed host URL does not change it.
- Google Sheets worksheet selection defaults consistently to `gid=0`.
- Figma recognized URLs always receive `embed-host=flamingo` unless the caller already supplied an `embed-host` parameter.
- A supplied Figma `client-id` is never overwritten by `NEXT_PUBLIC_FIGMA_CLIENT_ID`.
- Claude embed conversion is restricted to published artifact routes.
- Claude mirror paths are produced only from UUID-backed artifact URLs and a configured storage base.
- Malformed URLs do not throw from the Claude helpers; they return `null`.
- No converter performs network I/O, mutates the input, or changes global configuration.

## Operational Considerations

### Configuration

Figma client identification is optional. When `NEXT_PUBLIC_FIGMA_CLIENT_ID` is unavailable, recognized Figma URLs still receive a valid embed URL containing the default `embed-host` marker. A caller-provided `client-id` takes precedence over the environment value.

Claude mirror support is also optional. The caller must provide `storageViewBaseUrl`; when it is absent, the mirror leg is disabled by returning `null`.

### Security and URL Handling

The converters do not treat a syntactically valid URL as trusted content. Callers remain responsible for origin policy, iframe permissions, authentication, and safe rendering. The Claude mirror helper narrows its output by validating both the hostname and UUID path shape before producing a frame source.

The Figma fallback uses `encodeURIComponent` for the complete source URL. This prevents the source URL's delimiters from being interpreted as parameters of the outer generic embed URL.

### Error and Fallback Behavior

Google Sheets and Figma conversion functions are designed to preserve a usable string result. Unsupported Google Sheets input is returned unchanged, while unsupported Figma input is wrapped in Figma's generic embed endpoint. Claude helpers use `null` because their callers need to distinguish a supported frame or mirror from an unsupported artifact route.

## Testing Guidance

Tests for this module should focus on URL-shape boundaries rather than network behavior:

- Google Sheets IDs with and without `gid` values, including fragment and query placement.
- Existing Google Sheets HTML embed URLs.
- Figma design, prototype, board, slide, and deck paths.
- Figma slide presentation versus browse mode.
- Existing Figma embed URLs and generic fallback encoding.
- Existing query parameters, existing `embed-host`, and existing `client-id` values.
- Empty and malformed Claude URLs.
- Published Claude URLs on both supported hosts, with and without `/embed`.
- Rejection of Claude Code URLs by `toClaudeEmbedUrl`.
- Valid and invalid UUIDs for `toClaudeMirrorPath`.
- Storage bases with and without a trailing slash.

Because the implementation is pure, these cases can be tested without browser APIs, service mocks, or HTTP fixtures. The source file is the authoritative contract for exact regular expressions and output formatting.

## Source Reference

The implementation and source-level comments are maintained in the OpenFrame OSS Library:

- [embed-url-converters.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-url-converters.ts)

This module documentation describes the seven exported components listed in the module tree and the behavior visible in that pinned source revision.
