# List Url

The List Url module provides the shared URL builder used to hydrate fetch-mode entity cards. It converts a content-reference type and one or more record identifiers into the exact list or card-hydration endpoint expected by the OpenFrame content hub. It also normalizes the legacy `blog_post_existing` content-reference alias to the canonical `blog_post` type.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in this repository's web application. Its implementation is pure and server-safe: it has no React or browser dependency and returns either a deterministic URL or `null` when a type cannot be fetched.

Source implementation: [list-url.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/list-url.ts)

## Purpose And Scope

List Url centralizes endpoint-shape knowledge that otherwise would have to be duplicated by chat entity-card mappers and embedders. Different content types use different paths, query parameter names, filtering conventions, and limits. For example, ClickUp-backed records use `task_ids`, blog posts use `pageSize`, and program records use `limit` together with `filter=all`.

The module has two public functions:

- `canonicalContentRefType` maps a content-reference type to its canonical registry vocabulary.
- `buildListUrl` creates a batch URL for a supported type, or returns `null` when no safe endpoint is defined.

The builder does not fetch data, encode identifiers, validate response rows, or select a matching row. Those responsibilities remain with the caller's entity-card loading path.

## Role In The Frontend

A fetch-mode entity card begins with a compact record reference such as `record://<type>/<id>`. The chat card loader groups or receives identifiers, asks List Url for the appropriate endpoint, fetches the result, and matches the returned row back to the requested identifier.

```mermaid
flowchart LR
    ChatRef["Compact record reference"] --> CardLoader["Chat entity-card loader"]
    CardLoader --> Canonicalizer["canonicalContentRefType"]
    Canonicalizer --> UrlBuilder["buildListUrl"]
    UrlBuilder --> Endpoint["Type-specific list or hydration endpoint"]
    Endpoint --> CardLoader
    CardLoader --> RenderedCard["Hydrated entity card"]
    UrlBuilder -->|"Unsupported type or empty ids"| NoFetch["No fetch"]
```

A missing or incorrect URL causes the caller to skip the request. Consequently, this utility is part of the card-rendering contract rather than a convenience-only formatter.

## Architecture Overview

List Url uses a small canonicalization layer and a static builder registry. The registry is keyed by canonical `documentType` values. Most entries are functions that receive the identifiers and a reverse-proxy base path, then produce a URL using the endpoint's required query shape.

```mermaid
flowchart TD
    Input["Content-reference type, ids, optional base"] --> AliasMap["Legacy alias map"]
    AliasMap --> SpecialCase{"marketing_campaign?"}
    SpecialCase -->|"Yes"| AdminBranch["Static marketing campaigns URL"]
    SpecialCase -->|"No"| BuilderGuard["Own-property builder lookup"]
    BuilderGuard --> Supported{"Builder exists?"}
    Supported -->|"Yes"| BuilderFunction["Selected type builder"]
    Supported -->|"No"| NullResult["Return null"]
    BuilderFunction --> UrlResult["Return deterministic URL"]
    AdminBranch --> UrlResult
    Input --> EmptyGuard{"ids is empty?"}
    EmptyGuard -->|"Yes"| NullResult
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `ALIASES` | Stores compatibility mappings from legacy content-reference names to canonical types. |
| `canonicalContentRefType` | Exposes alias resolution to callers that compare rail vocabulary with registry entity types. |
| `BUILDERS` | Defines the endpoint path and query parameters for supported fetch-mode types. |
| `buildListUrl` | Applies empty-input handling, the non-RAG special case, safe registry lookup, and URL construction. |
| `TRUST_CENTER_API_PATH` and `TRUST_CENTER_DOCUMENT_TYPE` | Supply the trust-center route and registry key used by the trust-center builder. |

## Canonicalization

The only currently defined legacy alias is:

| Input type | Canonical type | Result |
| --- | --- | --- |
| `blog_post_existing` | `blog_post` | Uses the blog-post list builder. |
| Any other string | The same string | Looks up the string without modification. |

Both public functions use the same alias behavior. `canonicalContentRefType` uses an own-property check so values such as `constructor` cannot resolve through the JavaScript object prototype. `buildListUrl` applies the alias before looking up a builder and independently guards the registry lookup with `hasOwnProperty`.

## URL Construction Rules

All builder functions receive the raw identifier array and join it with commas. The implementation intentionally preserves the endpoint contract, including the exact parameter names and the absence of per-identifier encoding.

The optional `base` argument is prepended to the API path:

- The default empty base produces hub-relative paths such as `/api/roadmap?...`.
- A reverse-proxy prefix such as `/content` produces `/content/api/roadmap?...`.
- The caller is responsible for supplying a correctly formatted base prefix.

### Public List Endpoints

| Content-reference types | Endpoint shape | Count parameter or filter |
| --- | --- | --- |
| `roadmap_item` | `/api/roadmap?task_ids=...` | Uses `task_ids`. |
| `delivery_item` | `/api/delivery?task_ids=...` | Uses `task_ids`. |
| `internal_task` | `/api/internal-tasks?task_ids=...` | Uses `task_ids`. |
| `blog_post` | `/api/blog/posts?ids=...` | Adds `pageSize` equal to the number of identifiers. |
| `webinar`, `podcast`, `event` | `/api/programs/<type>s?ids=...` | Adds `limit` and `filter=all`. |
| `onboarding_guide` | `/api/onboarding-guides?ids=...` | Adds `limit`. |
| `case_study` | `/api/case-studies?ids=...` | Adds `limit`. |
| `product_release` | `/api/releases?ids=...` | Adds `limit`. |
| `customer_interview` | `/api/customer-interviews?ids=...` | Adds `limit`. |
| `investor_update` | `/api/investor-updates?ids=...` | Adds `limit`. |
| `faq` | `/api/faqs?ids=...` | Adds `limit`. |
| `what_i_shipped` | `/api/what-i-shipped?ids=...` | Adds `limit`. |
| `how_i_work` | `/api/how-i-work?ids=...` | Adds `limit`. |
| `ai_prompt` | `/api/prompts?ids=...` | Adds `limit`. |
| `security_advisory` | `/api/stories?ids=...` | Adds `pageSize`. |

### Card-Hydration Endpoints

Several types do not use a conventional public list resource. They use per-object card-hydration routes while retaining the same `?ids=` batch interface:

- GitHub records: `github_commit`, `github_commit_public`, `github_pull_request`, `github_pull_request_public`, `github_pr_review`, and `github_pr_review_public.
- Collaboration and support records: `slack_message`, `hubspot_ticket`, `hubspot_ticket_anon`, and `hubspot_ticket_self`.
- Library and finance records: `data_room_doc`, `policy_doc`, `markdown`, `financial_kpi`, `cap_table`, `profit_loss`, `balance_sheet`, and `cash_flow`.
- Product and customer records: `design_doc`, `product_feature`, `market_proof`, `bug_hunter_issue`, `market_segment`, `hubspot_company`, `openframe_tenant`, `recorded_call`, and `ai_digest_story`.
- Public and directory records: `site_page`, `openframe_price`, `vendor`, and the trust-center document type.
- Code-intelligence records: `code_rule`, `code_repo`, `code_deployment`, `code_file`, `code_symbol`, `code_duplicate`, `code_impact`, and `change_set`.

These routes are deliberately kept in the central registry so callers do not need to infer or replicate endpoint shapes.

### Special Cases And Unsupported Types

`marketing_campaign` is handled by a literal branch rather than a dynamic registry entry. It returns the admin campaigns endpoint with `ids` and `pageSize`. Keeping this branch static preserves the security analysis that prevents user-controlled dynamic dispatch from reaching the admin endpoint.

The builder returns `null` for:

- An empty identifier array.
- An unknown or unsupported content-reference type.
- Types intentionally without a backing row, such as `deleted_data` and `video`.
- Prototype-like keys that are not own properties of the builder registry.

The `github_pr` example is also unsupported as written; callers must use one of the explicitly registered pull-request types.

## Public API

### `canonicalContentRefType`

```typescript
function canonicalContentRefType(contentRefType: string): string
```

Returns the canonical registry type for a content-reference vocabulary value. It is useful when a caller needs to compare a rail group key with a registry entity type without defining a second alias table.

Example:

```typescript
const type = canonicalContentRefType('blog_post_existing');
// type === 'blog_post'
```

### `buildListUrl`

```typescript
function buildListUrl(
  contentRefType: string,
  ids: string[],
  base = '',
): string | null
```

Builds a URL for all supplied identifiers. The function returns `null` instead of fabricating a route when the input cannot be safely mapped to a known endpoint.

Examples:

```typescript
buildListUrl('roadmap_item', ['a', 'b']);
// '/api/roadmap?task_ids=a,b'

buildListUrl('blog_post_existing', ['a', 'b']);
// '/api/blog/posts?ids=a,b&pageSize=2'

buildListUrl('roadmap_item', ['a', 'b'], '/content');
// '/content/api/roadmap?task_ids=a,b'

buildListUrl('github_pr', ['a']);
// null
```

## Request And Hydration Flow

```mermaid
sequenceDiagram
    participant Card as Entity Card Loader
    participant Url as List Url
    participant Hub as Content Hub API
    participant Match as Row Matcher
    Card->>Url: Provide content type and record ids
    Url-->>Card: Return endpoint URL or null
    alt URL exists
        Card->>Hub: Fetch batch endpoint
        Hub-->>Card: Return rows
        Card->>Match: Match rows to requested ids
        Match-->>Card: Return hydrated card data
    else URL is null
        Url-->>Card: Skip network request
        Card-->>Card: Render no-fetch or empty state
    end
```

The URL builder does not guarantee that the API returns every requested row. In particular, self-scoped ticket URLs can omit records that do not belong to the current session user. The caller must treat the response as a filtered result and perform identifier matching after the request.

## Security And Robustness

The implementation includes several deliberate safeguards:

1. **No dynamic endpoint interpolation:** Endpoint paths are selected from static builder functions. The content-reference type selects a known function but cannot become part of a path directly.
2. **Prototype-safe lookup:** Own-property checks prevent prototype names from being treated as builders.
3. **Explicit admin handling:** The marketing campaign route is a literal branch, keeping the admin endpoint outside generic dynamic dispatch.
4. **Fail-closed behavior:** Empty identifiers and unknown types return `null`, allowing callers to disable fetching rather than issue a guessed request.
5. **Server-safe implementation:** The module uses only string and array operations plus imported constants, so it can be used by server-side mappers and browser-side embedders alike.
6. **Self-scope preservation:** `hubspot_ticket_self` uses the ticket list endpoint and relies on server-side session filtering rather than attempting to expose another user's records through client-side URL construction.

## Maintenance And Testing Guidance

The builder registry is a compatibility boundary. When an endpoint changes, update the corresponding builder and its parity coverage together. The source implementation describes a byte-parity test that compares these builders with the hub mapper `listApi` closures; that test should remain authoritative for paths, parameter names, parameter ordering, and count values.

When adding a content-reference type:

1. Confirm that a backing list or card-hydration endpoint exists.
2. Identify whether it expects `ids`, `task_ids`, `pageSize`, `limit`, or another fixed parameter shape.
3. Add a static builder keyed by the canonical `documentType`.
4. Add coverage for one identifier, multiple identifiers, a reverse-proxy base, and an empty identifier array.
5. Add or update the legacy alias only if the rail vocabulary genuinely differs from the registry vocabulary.
6. Verify the caller matches returned rows by identifier and handles partial results.

Avoid replacing the registry with a generic path convention. The module exists because endpoint shapes are not uniform, and silently guessing a URL can make a card disappear without producing a useful client-side error.

## Dependencies And Integration Boundary

List Url is part of the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its direct source-level dependency is the trust-center type module, which supplies the trust-center document-type key and API path constants. The runtime integration is through the web application's chat entity-card fetching path and the content hub APIs represented by the static builders.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["openframe-frontend-core package"]
    CorePackage --> ListUrl["List Url"]
    ListUrl --> ChatLoader["Chat entity-card loader"]
    ListUrl --> ContentApis["Content hub APIs"]
    ListUrl --> TrustTypes["Trust-center type constants"]
```

The module publishes no network client and has no downstream response model. Consumers should treat its output as an endpoint contract and keep transport, authentication, response parsing, and row matching in their own layers.

## Operational Summary

| Concern | Behavior |
| --- | --- |
| Input | Content-reference type, non-empty identifier list, optional base prefix. |
| Output | A deterministic batch URL or `null`. |
| Canonicalization | `blog_post_existing` becomes `blog_post`. |
| Batching | Identifiers are joined with commas and passed to the endpoint's expected parameter. |
| Proxy support | The base prefix is placed before `/api`. |
| Unknown types | Fail closed with `null`. |
| Fetching | Not performed by this module. |
| Response matching | Performed by the entity-card caller. |
| Browser dependency | None. |
