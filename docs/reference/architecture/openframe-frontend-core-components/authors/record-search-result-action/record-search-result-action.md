# Record Search Result Action

The Record Search Result Action module is a pure TypeScript decision layer for search-result selection. It converts a `SearchResult` and the active chat runtime into one of four typed actions: same-tab navigation, new-tab navigation, an Ask-AI entity drill-in, or a no-op.

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. Its source is [`resolve-search-result-action.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/resolve-search-result-action.ts).

## Purpose And Scope

Search results can represent either:

- A record with an explicit destination URL.
- A record reference without a URL.
- An item that cannot be acted on safely.

`resolveSearchResultAction` normalizes those cases so the caller can use a single switch over `SearchResultAction`. The resolver does not render UI, perform navigation, send telemetry, or invoke React hooks.

## Public API

### `SearchResultAction`

`SearchResultAction` is a discriminated union with four variants:

| Kind | Required data | Meaning |
| --- | --- | --- |
| `navigate-same-tab` | `href`, `targetPlatform` | Open the resolved destination in the current tab. |
| `navigate-new-tab` | `href`, `targetPlatform` | Open the resolved destination in a new tab or window according to the navigation policy. |
| `ask-ai` | `detail.source`, `detail.ref` | Ask the chat experience to open or investigate the referenced record by identity. |
| `noop` | None | Do nothing because no safe or actionable destination exists. |

The navigation variants may also contain `hostRoute`. This optional flag preserves the routing mode selected by the record-destination resolver. The `targetPlatform` field is a platform identifier when the destination is recognized, otherwise `null`.

### `resolveSearchResultAction`

```typescript
resolveSearchResultAction(
  result: SearchResult,
  source: string,
  runtime: ChatRuntime | null | undefined,
): SearchResultAction
```

Parameters:

- `result`: The selected search result. The resolver reads `result.title` and optional metadata.
- `source`: The logical source label included in Ask-AI details when a record reference is synthesized.
- `runtime`: The chat runtime in which the search operates. A missing runtime selects the standalone navigation path for URL-bearing results.

The function is pure for the same inputs: it returns an action object without changing application state or causing side effects.

## Resolution Order

The resolver deliberately checks inputs in this order:

1. **URL present**: Resolve a navigation action.
2. **Record reference present**: Resolve an Ask-AI action from the record type and identifier.
3. **No actionable data**: Return `noop`.

A URL takes precedence over a record reference. This ensures that a result containing both fields follows the destination behavior used by cards, chips, and citations rather than bypassing that destination.

```mermaid
flowchart TD
    Start["Selected Search Result"] --> ReadMeta["Read Result Metadata"]
    ReadMeta --> HasUrl{{"Non-empty URL?"}}
    HasUrl -->|"Yes"| HasRuntime{{"Chat Runtime Available?"}}
    HasRuntime -->|"No"| SafeUrl["Validate URL With safeHref"]
    SafeUrl --> Safe{{"Safe URL?"}}
    Safe -->|"No"| NoopUrl["Return noop"]
    Safe -->|"Yes"| StandaloneTarget["Apply Standalone Navigation Policy"]
    HasRuntime -->|"Yes"| ResolveDestination["Resolve Record Destination"]
    ResolveDestination --> DestinationUrl{{"Destination URL Exists?"}}
    DestinationUrl -->|"No"| NoopDestination["Return noop"]
    DestinationUrl -->|"Yes"| RuntimeTarget["Apply Runtime Navigation Policy"]
    StandaloneTarget --> NavigationKind["Choose Same-Tab Or New-Tab"]
    RuntimeTarget --> NavigationKind
    HasUrl -->|"No"| HasRecord{{"Record Reference Present?"}}
    HasRecord -->|"Yes"| AskAi["Create ask-ai Action"]
    HasRecord -->|"No"| NoopMissing["Return noop"]
```

## URL-Bearing Results

When `metadata.url` is a non-empty string, the function treats the result as navigable.

### Outside A Chat Runtime

When `runtime` is `null` or `undefined`, the resolver:

1. Passes the URL through `safeHref`.
2. Returns `noop` if the URL is rejected.
3. Determines the target platform with `platformOfUrl`.
4. Calls `navLinkTarget` with a null runtime.
5. Maps the returned `isNewTab` decision to `navigate-new-tab` or `navigate-same-tab`.

The returned `href` is the navigation-ready value from `navLinkTarget`, not necessarily the original URL string.

### Inside A Chat Runtime

When a runtime exists, the resolver builds a record-destination request containing:

- A source repository derived from the parsed record type, when available.
- The document type and record identifier, when available.
- The result title.
- The original URL as `externalUrl`.
- The platform identified from the original URL.

It passes that request to `resolveRecordDestination`. If no destination URL is returned, the result is `noop`. Otherwise, the resolver:

1. Extracts the destination URL, host-route flag, target platform, and new-tab decision.
2. Calls `navLinkTarget` with the runtime and destination details.
3. Returns a navigation action whose kind matches `destination.isNewTab`.
4. Preserves `hostRoute` only when the destination resolver supplied it.

This two-stage process is intentional. Destination resolution determines what should open, while navigation-target resolution determines the executor-facing `href` and routing shape.

## Record-Reference Results

If no URL is available, the function attempts to parse `metadata.sourceId` with `parseRecordHref`.

A successfully parsed reference produces:

```typescript
{
  kind: 'ask-ai',
  detail: {
    source,
    ref: {
      type: record.type,
      id: record.id,
      title: result.title,
      url: null,
    },
  },
}
```

The `url: null` value makes the action an identity-based drill-in rather than a direct link. The caller receives the original `source` value, so it can preserve the search context or source attribution when handing the reference to the chat experience.

## No-Op Cases

The resolver returns `noop` when:

- A URL is present but `safeHref` rejects it outside a chat runtime.
- A runtime destination resolver cannot produce a destination URL.
- No URL exists and `metadata.sourceId` cannot be parsed as a record reference.
- The result metadata is absent or does not contain an actionable value.

Returning a typed no-op keeps safety and missing-data handling in the resolver rather than requiring every result-row caller to duplicate it.

## Architecture And Dependencies

The module coordinates existing platform utilities instead of implementing URL parsing, routing, or destination policy itself.

```mermaid
flowchart LR
    SearchRow["Record Search Result Row"] --> Resolver["resolveSearchResultAction"]
    SearchResult["SearchResult"] --> Resolver
    Runtime["ChatRuntime"] --> Resolver
    Resolver --> ParseHref["parseRecordHref"]
    Resolver --> SafeHref["safeHref"]
    Resolver --> Platform["platformOfUrl"]
    Resolver --> TableId["defaultTableIdForDocumentType"]
    Resolver --> Destination["resolveRecordDestination"]
    Resolver --> NavTarget["navLinkTarget"]
    Resolver --> Action["SearchResultAction"]
    Action --> Executor["Caller Navigation Or Ask-AI Executor"]
```

| Collaborator | Role In This Module |
| --- | --- |
| `SearchResult` | Supplies the selected result title and optional metadata. |
| `ChatRuntime` | Selects chat-aware destination and navigation behavior when present. |
| `parseRecordHref` | Parses `sourceId` into a record type and identifier. |
| `platformOfUrl` | Identifies the platform associated with a URL. |
| `defaultTableIdForDocumentType` | Maps a parsed document type to the source repository/table identifier used for destination resolution. |
| `resolveRecordDestination` | Reuses the canonical record destination policy for chat results. |
| `safeHref` | Rejects unsafe standalone URLs before navigation decisions are made. |
| `navLinkTarget` | Produces the executor-facing `href` and navigation target decision. |
| `ChatRef` | Defines the record reference shape embedded in an Ask-AI action. |

These collaborators are implemented in the shared frontend core artifact. The Record Search Result Action module only orchestrates them and does not duplicate their policies.

## End-To-End Interaction

```mermaid
sequenceDiagram
    participant User as "User"
    participant Row as "Search Result Row"
    participant Resolver as "Action Resolver"
    participant Policy as "Destination And Navigation Policies"
    participant Executor as "Action Executor"
    User->>Row: "Select result"
    Row->>Resolver: "resolveSearchResultAction(result, source, runtime)"
    Resolver->>Resolver: "Inspect URL and sourceId"
    alt "URL and runtime present"
        Resolver->>Policy: "Resolve record destination"
        Policy-->>Resolver: "Destination URL and routing flags"
        Resolver->>Policy: "Build navigation target"
        Policy-->>Resolver: "Executor href and target"
    else "URL without runtime"
        Resolver->>Policy: "Validate URL and build standalone target"
        Policy-->>Resolver: "Executor href and target"
    else "Record reference without URL"
        Resolver->>Resolver: "Create Ask-AI reference action"
    else "No actionable data"
        Resolver->>Resolver: "Create noop action"
    end
    Resolver-->>Row: "Typed SearchResultAction"
    Row->>Executor: "Execute selected action"
```

## Caller Contract

The caller should branch on `action.kind` and treat the returned object as data. A representative handling shape is:

```typescript
const action = resolveSearchResultAction(result, source, runtime)

switch (action.kind) {
  case 'navigate-same-tab':
    // Navigate using action.href and action.targetPlatform.
    break
  case 'navigate-new-tab':
    // Open action.href according to the application's navigation executor.
    break
  case 'ask-ai':
    // Pass action.detail.source and action.detail.ref to the chat action flow.
    break
  case 'noop':
    // Keep the result row inert.
    break
}
```

The executor should not infer a different destination or repeat URL classification. In the runtime-aware path, the resolver has already preserved the destination resolver's `hostRoute` and new-tab decision.

## Invariants And Design Decisions

- **URL precedence**: A usable URL wins over a record reference on the same result.
- **Canonical destinations**: Runtime-aware results go through `resolveRecordDestination`, keeping search behavior aligned with cards, chips, and citations.
- **Standalone safety**: Results outside chat are validated with `safeHref` before navigation policy is applied.
- **Decision consistency**: The runtime-aware path feeds the same destination data into target construction that it uses to choose the action kind.
- **No side effects**: The resolver does not navigate, mutate state, render components, or emit telemetry.
- **Typed branching**: The discriminated union makes unsupported or partially populated action states explicit.
- **Graceful degradation**: Missing metadata and unresolved destinations become `noop` rather than throwing or producing an unsafe link.

## Operational Data Flow

```mermaid
flowchart TD
    Metadata["Result Metadata"] --> UrlField["metadata.url"]
    Metadata --> SourceField["metadata.sourceId"]
    UrlField --> UrlPath["URL Resolution Path"]
    SourceField --> RecordPath["Record Reference Path"]
    UrlPath --> Standalone["safeHref When No Runtime"]
    UrlPath --> RuntimePath["resolveRecordDestination When Runtime Exists"]
    Standalone --> NavAction["Navigation Action"]
    RuntimePath --> NavAction
    RecordPath --> AskAction["Ask-AI Action"]
    UrlPath --> MissingDestination["Unresolved Destination"]
    RecordPath --> MissingRecord["Unparseable Reference"]
    MissingDestination --> Noop["noop"]
    MissingRecord --> Noop
```

## Testing Guidance

Tests for this module should focus on the decision table rather than rendering behavior:

| Scenario | Expected result |
| --- | --- |
| Safe URL with no runtime and same-tab policy | `navigate-same-tab` with the policy-produced `href`. |
| Safe URL with no runtime and new-tab policy | `navigate-new-tab` with the policy-produced `href`. |
| Unsafe URL with no runtime | `noop`. |
| URL with runtime and a resolved destination | Navigation action matching `destination.isNewTab`. |
| URL with runtime but no resolved destination | `noop`. |
| No URL with parseable `sourceId` | `ask-ai` with source, type, identifier, title, and null URL. |
| No URL with missing or invalid `sourceId` | `noop`. |
| URL and parseable `sourceId` together | URL path takes precedence. |

Because the function is pure, these cases can be tested with plain input objects and mocked collaborator policies. No browser, React renderer, navigation side effect, or telemetry harness is required.

## Maintenance Notes

When changing this module, preserve the boundary between decision and execution. New action kinds should be added only when the caller contract and all action executors support them. Changes to URL safety, platform detection, destination selection, or navigation target construction should generally be made in their owning shared utilities so search results remain consistent with other record surfaces.

The implementation source remains the authoritative reference for signatures and exact field types: [`resolve-search-result-action.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/resolve-search-result-action.ts).
