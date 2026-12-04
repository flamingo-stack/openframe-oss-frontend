# Utils List Url

The Utils List Url module provides the shared, pure URL builder used to hydrate fetch-mode entity cards. It translates a content-reference type and one or more record identifiers into the exact list or card-hydration endpoint expected by the OpenFrame content hub. When no endpoint is defined, it returns `null`, allowing callers to skip the request rather than construct an unsafe or invalid URL.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by the OpenFrame OSS Frontend application. Its implementation is maintained in [`openframe-frontend-core/src/utils/list-url.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/list-url.ts).

## Responsibilities

The Utils List Url module has two public responsibilities:

- `canonicalContentRefType` normalizes legacy content-reference vocabulary to the canonical registry vocabulary.
- `buildListUrl` selects a known endpoint shape, inserts the requested identifiers, applies the optional deployment prefix, and returns either a URL or `null`.

The module deliberately does not perform network requests, encode identifiers, inspect browser state, or render UI. It is safe to import from server-side mappers and from browser embedders.

## Role in the Frontend

Fetch-mode chat cards can contain compact references such as `record://<type>/<id>`. The card loader must expand those references into complete rows. The URL shape is type-specific: some APIs use `ids`, ClickUp-backed APIs use `task_ids`, blog posts use `pageSize`, and program APIs require both `limit` and `filter=all`.

The module centralizes those shapes so the application and the content hub do not maintain divergent copies. The frontend wires the builder through its endpoint configuration, conceptually as follows:

```typescript
endpoints.buildListUrl = (type, ids) => buildListUrl(type, ids, '/content')
```

With the default empty base, the result is hub-relative, such as `/api/roadmap?...`. With a reverse-proxy prefix such as `/content`, the same builder returns `/content/api/roadmap?...`.

## Architecture Overview

```mermaid
flowchart LR
    CardRef["Fetch-mode entity card reference"] --> Dispatcher["Chat card dispatcher"]
    Dispatcher --> Builder["buildListUrl"]
    Builder --> Alias["Canonical type lookup"]
    Alias --> Registry["Endpoint builder registry"]
    Registry --> Url["Type-specific URL"]
    Url --> Fetcher["Card list or hydration fetch"]
    Fetcher --> Match["Match returned row by id"]
    Match --> Card["Rendered entity card"]
    Builder --> Skip["null for unsupported type"]
    Skip --> NoFetch["Fetch disabled"]
```

### Ownership Boundaries

| Concern | Owner | Behavior |
| --- | --- | --- |
| Compact record reference | Chat entity-card flow | Supplies the content-reference type and identifiers. |
| Legacy type normalization | `canonicalContentRefType` and `buildListUrl` | Maps `blog_post_existing` to `blog_post`. |
| Endpoint shape selection | `BUILDERS` and the `marketing_campaign` branch | Selects the exact path and query parameter names. |
| Prefix handling | `buildListUrl` | Prepends `base` without changing endpoint semantics. |
| HTTP request and response parsing | Calling application or hub mapper | Executes the URL and matches returned rows. |
| Unsupported-type behavior | `buildListUrl` | Returns `null`, so the caller performs no fetch. |

## Public API

### `canonicalContentRefType`

```typescript
canonicalContentRefType(contentRefType: string): string
```

This function resolves a content-reference rail vocabulary value to the registry `documentType`. The current compatibility mapping is:

| Input | Result |
| --- | --- |
| `blog_post_existing` | `blog_post` |
| Any other ordinary type | The same value |
| Prototype-like values such as `constructor` | The same value, without prototype lookup |

The implementation uses an own-property check. This is important because directly indexing an ordinary object with a prototype key could return an inherited constructor value and accidentally interpolate a non-string value into a URL.

### `buildListUrl`

```typescript
buildListUrl(
  contentRefType: string,
  ids: string[],
  base?: string,
): string | null
```

The function applies the following sequence:

1. Return `null` when `ids` is empty.
2. Resolve the legacy alias `blog_post_existing` to `blog_post`.
3. Handle `marketing_campaign` through its explicit static branch.
4. Look up the canonical type in the builder registry using an own-property check.
5. Invoke the selected builder with the raw identifier list and base prefix.
6. Return `null` when the type is absent from the registry.

Identifiers are joined with commas exactly as supplied. The implementation intentionally preserves this behavior because the corresponding hub readers and byte-parity tests expect the same query format.

## Endpoint Builder Catalog

The following table describes the endpoint shapes defined by the module. `N` means the number of identifiers in the `ids` array, and `ID_LIST` means the comma-joined identifier string.

### Public List APIs

| Content-reference type | Endpoint shape | Query behavior |
| --- | --- | --- |
| `roadmap_item` | `/api/roadmap` | Uses `task_ids=ID_LIST`. |
| `delivery_item` | `/api/delivery` | Uses `task_ids=ID_LIST`. |
| `internal_task` | `/api/internal-tasks` | Uses `task_ids=ID_LIST`. |
| `blog_post` | `/api/blog/posts` | Uses `ids=ID_LIST&pageSize=N`. |
| `webinar` | `/api/programs/webinars` | Uses `ids=ID_LIST&limit=N&filter=all`. |
| `podcast` | `/api/programs/podcasts` | Uses `ids=ID_LIST&limit=N&filter=all`. |
| `event` | `/api/programs/events` | Uses `ids=ID_LIST&limit=N&filter=all`. |
| `onboarding_guide` | `/api/onboarding-guides` | Uses `ids=ID_LIST&limit=N`. |
| `case_study` | `/api/case-studies` | Uses `ids=ID_LIST&limit=N`. |
| `product_release` | `/api/releases` | Uses `ids=ID_LIST&limit=N`. |
| `customer_interview` | `/api/customer-interviews` | Uses `ids=ID_LIST&limit=N`. |
| `investor_update` | `/api/investor-updates` | Uses `ids=ID_LIST&limit=N`. |
| `faq` | `/api/faqs` | Uses `ids=ID_LIST&limit=N`. |
| `hubspot_ticket_self` | `/api/tickets` | Uses `ids=ID_LIST`; the server scopes results to the session user. |
| `what_i_shipped` | `/api/what-i-shipped` | Uses `ids=ID_LIST&limit=N`. |
| `how_i_work` | `/api/how-i-work` | Uses `ids=ID_LIST&limit=N`. |
| `ai_prompt` | `/api/prompts` | Uses `ids=ID_LIST&limit=N`. |

### Card-Hydration APIs

These entries use endpoints that return complete card-shaped objects even though they are not conventional public list APIs.

| Content-reference type | Endpoint shape |
| --- | --- |
| `github_commit`, `github_commit_public` | `/api/github/commits?ids=ID_LIST` |
| `github_pull_request`, `github_pull_request_public` | `/api/github/pull-requests?ids=ID_LIST` |
| `github_pr_review`, `github_pr_review_public` | `/api/github/reviews?ids=ID_LIST` |
| `slack_message` | `/api/slack-community/messages?ids=ID_LIST` |
| `hubspot_ticket` | `/api/tickets/internal?ids=ID_LIST` |
| `hubspot_ticket_anon` | `/api/tickets/known-issues?ids=ID_LIST` |
| `data_room_doc` | `/api/libraries/data-room/documents?ids=ID_LIST` |
| `policy_doc` | `/api/libraries/company-policies/documents?ids=ID_LIST` |
| `markdown` | `/api/docs/pages?ids=ID_LIST` |
| `financial_kpi` | `/api/financials/kpis?ids=ID_LIST` |
| `cap_table` | `/api/financials/cap-table?ids=ID_LIST` |
| `profit_loss` | `/api/financials/profit-loss?ids=ID_LIST` |
| `balance_sheet` | `/api/financials/balance-sheet?ids=ID_LIST` |
| `cash_flow` | `/api/financials/cash-flow?ids=ID_LIST` |
| `design_doc` | `/api/design-docs?ids=ID_LIST` |
| `product_feature` | `/api/product-features?ids=ID_LIST` |
| `market_proof` | `/api/market-proofs?ids=ID_LIST` |
| `hubspot_company` | `/api/hubspot-companies?ids=ID_LIST` |
| `openframe_tenant` | `/api/openframe-tenants?ids=ID_LIST` |
| `recorded_call` | `/api/recorded-calls?ids=ID_LIST` |
| `ai_digest_story` | `/api/ai-digest/cards?ids=ID_LIST` |
| `site_page` | `/api/site-pages?ids=ID_LIST` |
| `openframe_price` | `/api/openframe-pricing?ids=ID_LIST` |
| `vendor` | `/api/vendors/cards?ids=ID_LIST` |
| `code_rule` | `/api/code-rules/cards?ids=ID_LIST` |
| `code_repo` | `/api/code-graph/repos?ids=ID_LIST` |
| `code_deployment` | `/api/code-graph/deployments?ids=ID_LIST` |
| `code_file` | `/api/code-graph/files?ids=ID_LIST` |
| `code_symbol` | `/api/code-graph/symbols?ids=ID_LIST` |
| `code_duplicate` | `/api/code-graph/duplicates?ids=ID_LIST` |
| `code_impact` | `/api/code-graph/impacts?ids=ID_LIST` |
| `change_set` | `/api/code-graph/change-sets?ids=ID_LIST` |

The code-graph symbol and duplicate identifiers have special upstream conventions: their member separator is rewritten as `~` before identifiers are joined, because the hub's `ids` reader rejects `#`. The URL builder itself does not perform that rewriting; callers provide identifiers in the form expected by the hub.

### Special Cases

| Type or condition | Behavior |
| --- | --- |
| `marketing_campaign` | Uses `/api/admin/marketing/campaigns?ids=ID_LIST&pageSize=N` through a literal branch rather than a dynamic registry entry. |
| Trust-center document type | Uses the imported `TRUST_CENTER_API_PATH` and `TRUST_CENTER_DOCUMENT_TYPE` constants, then appends `?ids=ID_LIST`. The endpoint returns the single trust-center object and the loader matches it back to the requested card. |
| `deleted_data` | No builder. Returns `null` because the referenced row is a tombstone. |
| `video` | No builder. Returns `null` because the identifier represents body-embedded content rather than a backing table row. |
| Unknown type | Returns `null`. |
| Empty identifier list | Returns `null` before type dispatch. |

## Request Flow

```mermaid
sequenceDiagram
    participant Card as Entity Card Loader
    participant Url as Utils List Url
    participant Api as Content API
    participant Match as Row Matcher
    Card->>Url: buildListUrl(type, ids, base)
    Url->>Url: Reject empty ids or normalize alias
    Url->>Url: Select exact endpoint shape
    Url-->>Card: URL or null
    alt URL exists
        Card->>Api: Fetch URL
        Api-->>Card: Full rows or card objects
        Card->>Match: Match returned row by identifier
        Match-->>Card: Hydrated entity card
    else URL is null
        Url-->>Card: No fetch
        Card-->>Card: Render no hydrated card
    end
```

The null path is intentional. A missing endpoint is not converted into a guessed route, which prevents unsupported content types from reaching unrelated APIs.

## Prefix Handling

The `base` argument supports applications deployed behind a reverse proxy or mounted under a content prefix. It is interpolated before `/api`:

```typescript
buildListUrl('roadmap_item', ['a', 'b'])
// '/api/roadmap?task_ids=a,b'

buildListUrl('roadmap_item', ['a', 'b'], '/content')
// '/content/api/roadmap?task_ids=a,b'
```

The builder does not normalize slashes or URL-encode the base. Integrations should provide a prefix in the format expected by their routing layer, normally either an empty string or a leading-slash path.

## Security And Robustness

### Prototype-Safe Dispatch

Both public functions avoid unsafe inherited-object dispatch:

- Alias resolution uses `Object.prototype.hasOwnProperty.call`.
- Builder resolution uses the same own-property check.

Consequently, values such as `constructor` and `__proto__` do not select an inherited object member or invoke an unintended function. They resolve to no builder and produce `null` unless they are explicitly registered.

### Static Administrative Route

The `marketing_campaign` endpoint is kept as a literal conditional branch instead of being dynamically assembled through the builder registry. This preserves the static shape needed for CodeQL to prove that user-controlled dispatch cannot reach the administrative endpoint through an arbitrary registry key.

### No Implicit Fetching

The module is pure and has no browser or React dependencies. It only returns strings or `null`; authentication, authorization, HTTP methods, response validation, and row matching remain the responsibility of the caller and the API.

### Raw Identifier Contract

The builder joins identifiers with commas without encoding them. This is required for parity with the hub's existing list readers, but it means callers must pass identifiers in the hub-compatible representation. New identifier formats should be added only after the corresponding endpoint reader and parity tests are updated.

## Integration Guidance

When integrating the module into an embedder or application:

1. Import `buildListUrl` from the frontend core utility surface.
2. Pass the content-reference type exactly as produced by the card or rail system.
3. Pass all identifiers that should be fetched in one request.
4. Supply the reverse-proxy prefix when the application is mounted below the root.
5. Treat `null` as a no-fetch result.
6. Match returned rows by identifier after the request succeeds.
7. Do not duplicate endpoint strings in application-specific mappers.

A conceptual integration looks like this:

```typescript
import { buildListUrl } from '@flamingo-stack/openframe-frontend-core/utils'

function listApi(type: string, ids: string[]): string | null {
  return buildListUrl(type, ids, '/content')
}
```

## Testing And Change Management

The source comments identify a byte-parity test at `__tests__/list-url.test.ts`. The test protects the migration from the hub's RAG mapper closures by ensuring that each builder preserves the expected path, parameter names, parameter ordering, and count values.

Changes to this module should therefore follow this sequence:

1. Identify the canonical `documentType` and the upstream API reader.
2. Confirm whether the endpoint is a public list API or a card-hydration route.
3. Add or update the builder with the exact path and query shape.
4. Add legacy aliases only when an existing rail or dispatcher vocabulary requires them.
5. Update parity coverage for the corresponding hub mapper.
6. Verify empty identifiers, unknown types, prototype-like keys, prefixed bases, and multiple identifiers.
7. Confirm that the card loader still matches returned rows by the same identifier representation.

## Maintenance Invariants

The following invariants define the module's contract:

- Empty `ids` always produces `null`.
- An unregistered type never produces a fabricated URL.
- `blog_post_existing` and `blog_post` produce the same URL.
- Count parameters equal the number of supplied identifiers where the endpoint requires a count.
- The base prefix appears before `/api` and does not alter the endpoint path.
- ClickUp-backed types use `task_ids`, not `ids`.
- Program types use `filter=all` in addition to `ids` and `limit`.
- `marketing_campaign` remains a static branch.
- Trust-center routing continues to use the imported path and document-type constants.
- URL shapes remain byte-compatible with the hub's mapper implementations.

## Summary

Utils List Url is the boundary between compact entity references and concrete content APIs. Its value is not generic URL concatenation; it is the centralized catalog of non-obvious, type-specific endpoint contracts used by entity-card hydration. By normalizing legacy vocabulary, handling deployment prefixes, protecting registry dispatch, and returning `null` for unsupported records, the module keeps frontend embedders and server-side content mappers aligned without introducing network or UI responsibilities.