# Utils Embed Url Converters

The Utils Embed Url Converters module provides shared, deterministic URL transformations for external services that are rendered inside OpenFrame. It converts Google Sheets, Figma, and published Claude artifact links into supported embed or original-document forms, while preserving useful identifiers and rejecting unsupported Claude links.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by the application. The source file is [embed-url-converters.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-url-converters.ts).

## Module Role

The module sits at the boundary between user-authored external links and embed viewers. Its functions do not fetch documents, authenticate requests, or render frames. Instead, they normalize a URL into one of these forms:

- A provider-specific iframe URL.
- A provider's original editing or viewing URL.
- A self-hosted mirror path for an eligible Claude artifact.
- `null` when a Claude URL cannot safely or correctly be embedded.
- The original input when a Google Sheets or Figma URL does not match a recognized pattern.

```mermaid
flowchart LR
    Input["External URL"] --> Classify["Recognize provider and URL shape"]
    Classify --> Google["Google Sheets converters"]
    Classify --> Figma["Figma converters"]
    Classify --> Claude["Claude artifact converters"]
    Google --> Output["Embed or original URL"]
    Figma --> Output
    Claude --> ClaudeOutput["Embed URL, mirror path, or null"]
```

## Architecture Overview

The module is a small, stateless utility layer. Consumers provide a URL and, for Claude mirroring, a configured storage-view base URL. Provider-specific parsing and output construction remain isolated in this file, allowing embed components and administrative document tooling to share exactly the same conversion rules.

```mermaid
flowchart TD
    Consumer["Embed component or document editor"] --> Converters["Utils Embed Url Converters"]
    Converters --> Sheets["Google Sheets URL forms"]
    Converters --> Figma["Figma URL forms"]
    Converters --> Claude["Claude published artifact forms"]
    Runtime["Endpoints runtime configuration"] --> Mirror["Claude mirror path derivation"]
    Claude --> Mirror
    Sheets --> Viewer["Provider viewer"]
    Figma --> Viewer
    Claude --> Viewer
    Mirror --> Viewer
```

The package is an upstream library dependency of OpenFrame OSS Frontend. The frontend consumes the published `@flamingo-stack/openframe-frontend-core` artifact at the pinned package URL recorded for this application.

## Public Functions

### Google Sheets Converters

#### `toGoogleSheetsEmbedUrl`

`toGoogleSheetsEmbedUrl(url: string): string` converts a Google Sheets document URL into Google's `htmlembed` format.

Behavior:

1. Returns the input unchanged when it already contains `/htmlembed`.
2. Extracts the spreadsheet identifier from `/spreadsheets/d/<id>`.
3. Reads a numeric `gid` from a query or fragment-style parameter such as `?gid=12`, `#gid=12`, or `&gid=12`.
4. Defaults `gid` to `0` when no numeric sheet identifier is present.
5. Returns the input unchanged when no spreadsheet identifier is recognized.
6. Emits a URL with `widget=true`, `chrome=false`, and `headers=false` so the result is suitable for an embedded viewer.

The generated shape is:

```text
https://docs.google.com/spreadsheets/d/<spreadsheet-id>/htmlembed?widget=true&chrome=false&headers=false&gid=<gid>
```

#### `toGoogleSheetsOriginalUrl`

`toGoogleSheetsOriginalUrl(url: string): string` converts a recognized spreadsheet URL into the editable Google Sheets form:

```text
https://docs.google.com/spreadsheets/d/<spreadsheet-id>/edit#gid=<gid>
```

It uses the same spreadsheet ID and `gid` extraction rules as `toGoogleSheetsEmbedUrl`. Unrecognized inputs are returned unchanged.

```mermaid
flowchart TD
    SheetInput["Google Sheets URL"] --> AlreadyEmbed{{"Already htmlembed?"}}
    AlreadyEmbed -->|"yes"| Keep["Return input"]
    AlreadyEmbed -->|"no"| SheetId{{"Spreadsheet ID found?"}}
    SheetId -->|"no"| OriginalInput["Return input"]
    SheetId -->|"yes"| ReadGid["Read numeric gid or use 0"]
    ReadGid --> EmbedForm["Build htmlembed URL"]
    ReadGid --> EditForm["Build edit URL"]
```

### Figma Converters

#### `toFigmaEmbedUrl`

`toFigmaEmbedUrl(url: string, opts?: { slidesView?: 'present' | 'browse' }): string` converts supported Figma URLs to the `embed.figma.com` host.

Recognized Figma URL types are:

- `design`
- `file`
- `proto`
- `board`
- `slides`
- `deck`

The output embed type is selected as follows:

| Input type | Embed type |
| --- | --- |
| `proto` | `proto` |
| `slides` or `deck` with `slidesView: 'present'` or no option | `deck` |
| `slides` or `deck` with `slidesView: 'browse'` | `slides` |
| `design`, `file`, or `board` | `design` |

The converter preserves an optional title slug and existing query parameters. It adds `embed-host=flamingo` unless the caller already supplied an `embed-host` parameter. When `NEXT_PUBLIC_FIGMA_CLIENT_ID` is set, it also adds that value as `client-id` unless a client ID is already present.

Already embedded URLs are returned unchanged when they contain either `embed.figma.com` or `figma.com/embed`.

For an unrecognized URL, the function falls back to the generic Figma embed endpoint and passes the original URL through the encoded `url` query parameter:

```text
https://www.figma.com/embed?embed-host=flamingo&url=<encoded-original-url>
```

#### `isFigmaSlidesUrl`

`isFigmaSlidesUrl(url: string): boolean` identifies Figma slide or deck URLs. It accepts the `www.figma.com` and `embed.figma.com` host forms and checks for `/slides/<id>` or `/deck/<id>` paths. Empty input returns `false`.

#### `toFigmaOriginalUrl`

`toFigmaOriginalUrl(url: string): string` removes embed-host differences and query parameters for the original-link representation:

- For `embed.figma.com` URLs, it replaces the host with `www.figma.com` and removes the query string.
- For all other inputs, it removes the query string and otherwise preserves the input.

```mermaid
flowchart TD
    FigmaInput["Figma URL"] --> Embedded{{"Already an embed URL?"}}
    Embedded -->|"yes"| Preserve["Return input"]
    Embedded -->|"no"| MatchFigma{{"Recognized Figma path?"}}
    MatchFigma -->|"yes"| SelectType["Select design, proto, deck, or slides"]
    SelectType --> AddParams["Preserve query and add embed parameters"]
    AddParams --> FigmaEmbed["Return embed.figma.com URL"]
    MatchFigma -->|"no"| GenericEmbed["Return generic Figma embed URL"]
```

### Claude Artifact Converters

#### `toClaudeEmbedUrl`

`toClaudeEmbedUrl(url: string | null | undefined): string | null` returns an embeddable URL only for published Claude artifacts:

- `claude.ai/public/artifacts/<id>`
- `claude.ai/public/artifacts/<id>/embed`
- `claude.site/artifacts/<id>`
- `claude.site/artifacts/<id>/embed`

The result is normalized to:

```text
https://claude.ai/public/artifacts/<id>/embed
```

The function returns `null` for empty input, malformed URLs, unsupported hosts, and Claude Code artifact URLs such as `claude.ai/code/artifact/<id>`. This distinction is intentional: published artifacts expose the provider-supported embedding route, while Claude Code artifact pages are not treated as frameable content.

#### `toClaudeMirrorPath`

`toClaudeMirrorPath(url: string | null | undefined, storageViewBaseUrl: string | null | undefined): string | null` derives a self-hosted mirror path for Claude artifact content.

It accepts artifact IDs only from these paths:

- `claude.ai/code/artifact/<uuid>`
- `claude.ai/public/artifacts/<uuid>`
- `claude.site/artifacts/<uuid>`

The artifact ID must be a UUID. When both the URL and storage-view base are valid, the result is:

```text
<storage-view-base>/design-briefs/<lowercase-uuid>.html
```

The function removes a trailing slash from the configured base before joining the path. It returns `null` when either input is absent, the URL cannot be parsed, the host and path do not match an accepted artifact form, or the artifact identifier is not a UUID.

The storage-view base is supplied by the runtime endpoint configuration. This keeps mirror routing host-overridable and allows hosts without a configured proxy to omit the mirror leg entirely.

```mermaid
flowchart TD
    ClaudeInput["Claude URL and storage-view base"] --> Inputs{{"Both values present?"}}
    Inputs -->|"no"| NoMirror["Return null"]
    Inputs -->|"yes"| Parse["Parse URL and normalize host"]
    Parse --> Artifact{{"Accepted artifact path and UUID?"}}
    Artifact -->|"no"| NoMirror
    Artifact -->|"yes"| Join["Join base and design-briefs path"]
    Join --> MirrorPath["Return lowercase UUID HTML path"]
```

## End-To-End Processing

The converters are pure with respect to their explicit inputs. The only ambient configuration read by this module is `NEXT_PUBLIC_FIGMA_CLIENT_ID`, which affects Figma embed URL construction when the caller has not already supplied a client ID.

```mermaid
sequenceDiagram
    participant Consumer as Embed Consumer
    participant Converter as URL Converter
    participant Runtime as Runtime Configuration
    participant Viewer as Embed Viewer
    Consumer->>Converter: Provide external URL
    Converter->>Converter: Parse provider-specific path
    Converter->>Runtime: Read Figma client ID or storage-view base when needed
    Runtime-->>Converter: Optional configuration
    Converter-->>Consumer: Embed URL, original URL, mirror path, or null
    Consumer->>Viewer: Render supported result
```

## Input And Output Invariants

| Area | Recognized input | Output on success | Output on unsupported input |
| --- | --- | --- | --- |
| Google Sheets embed | `/spreadsheets/d/<id>` | Google `htmlembed` URL | Original input |
| Google Sheets original | `/spreadsheets/d/<id>` | Google `/edit#gid=` URL | Original input |
| Figma embed | Supported Figma path or any fallback URL | Figma embed URL | Generic Figma embed URL |
| Figma slide detection | Figma `/slides/<id>` or `/deck/<id>` | `true` | `false` |
| Figma original | Any string | Query-free original form | Query-free input |
| Claude embed | Published Claude artifact | Claude `/embed` URL | `null` |
| Claude mirror | Accepted Claude artifact UUID plus base URL | Self-hosted `.html` path | `null` |

## Error Handling And Safety

The module deliberately avoids throwing for normal URL-conversion failures:

- Google Sheets and Figma converters return a usable fallback string when their input does not match a provider-specific pattern.
- Claude converters catch URL parsing errors and return `null`.
- Claude mirror paths are generated only from validated UUIDs, preventing arbitrary path text from being appended to the configured storage base.
- Query parameters are parsed with `URLSearchParams` for Figma URLs rather than concatenated manually.
- Existing provider embed URLs are preserved where the converter can identify them, avoiding repeated conversion.

These utilities do not validate whether a remote document exists or whether the provider will permit framing. Provider-side access controls, allowed embed domains, authentication, and iframe policies remain the responsibility of the viewer and the external service.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between published Claude artifacts and Claude Code artifact URLs.
2. Keep the UUID validation and lowercase mirror filename convention synchronized with the mirror-ingest implementation.
3. Preserve existing query parameters when extending Figma conversion behavior.
4. Keep `gid` handling consistent between Google Sheets embed and original URL functions.
5. Treat `null` from Claude functions as an explicit unsupported-or-unavailable result, not as an empty URL.
6. Update consumers and tests when adding a provider or changing a URL shape.

## Dependency And Ownership

The Utils Embed Url Converters module is not implemented directly in the OpenFrame OSS Frontend application. It is assembled from the upstream `@flamingo-stack/openframe-frontend-core` library, which publishes the shared implementation used by the application's embed surfaces. The source reference above is pinned to the library commit represented by the supplied component metadata.
