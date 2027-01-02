# Record Suggestions

## Overview

The Record Suggestions module is a small, server-safe policy module from the OpenFrame frontend core library. It defines which record kinds may appear in the related-content sections at the end of a record page, together with the display limits for same-type records, other record types, and FAQ questions.

The module does not fetch records, render cards, or decide whether a result is visible to a user. Instead, it provides the shared vocabulary that a page host and its server-side suggestion reader can use to request and present related records consistently across library pages and hub pages.

The implementation is maintained in the `@flamingo-stack/openframe-frontend-core` library:

- [Source: `record-suggestions.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/record-suggestions.ts)

## Responsibilities

Record Suggestions has four responsibilities:

1. Define the maximum number of same-kind records shown at the end of a record page.
2. Define the maximum number of records from other kinds.
3. Define the maximum number of FAQ questions in a record's FAQ block.
4. Map a record kind to the ordered set of related kinds that its page may suggest.

The module deliberately leaves the following responsibilities outside its scope:

- Resolving a record kind to a database query.
- Fetching records or FAQ questions.
- Applying authorization, tenant, publication, or availability filters.
- Choosing the final records returned by a server.
- Rendering suggestion sections or loading states.
- Paginating the related-record list.

The source comment describes `RECORD_RELATED_TYPES` as the owner of the page sections' kinds and request shape, while the host that reads suggestions remains responsible for serving the result.

## Module Location and Runtime Context

The module is part of the `openframe-frontend-core` library consumed by the OpenFrame frontend. In the supplied module tree, it appears under `openframe-frontend-core-utils`, alongside other reusable URL, content, and presentation utilities. The module is pure configuration: importing it does not require a browser, network client, or server runtime.

```mermaid
flowchart LR
    RecordPage["Record Page"] --> SuggestionPolicy["Record Suggestions"]
    SuggestionPolicy --> RelatedTypes["RECORD_RELATED_TYPES"]
    SuggestionPolicy --> Limits["Display Limits"]
    RelatedTypes --> ServerReader["Server Suggestion Reader"]
    Limits --> ServerReader
    ServerReader --> RelatedSections["Related Content Sections"]
```

## Public Constants

### `RELATED_SAME_TYPE_COUNT`

`RELATED_SAME_TYPE_COUNT` is set to `10`. It represents the maximum number of records from the current record's own kind. The source describes this as at most a list page and explicitly notes that no pager appears for this list.

### `RELATED_OTHER_TYPES_COUNT`

`RELATED_OTHER_TYPES_COUNT` is set to `3`. It represents the maximum number of records for each other related kind. The constant applies to records outside the current page's own kind; the source does not define the server's selection or ordering algorithm.

### `RECORD_FAQ_COUNT`

`RECORD_FAQ_COUNT` is set to `10`. It represents the maximum number of questions shown in a record's FAQ block.

### `RECORD_RELATED_TYPES`

`RECORD_RELATED_TYPES` is a read-only mapping from a record-kind string to an ordered, read-only list of related record-kind strings:

```typescript
export const RECORD_RELATED_TYPES: Readonly<Record<string, readonly string[]>>
```

The key is the current record kind. The array value is the allowed and ordered related-kind set for that page. In the configured entries, the current record kind is generally listed first when that kind should lead the suggestions.

A record kind that is not present in the map is not rejected by this module. The source comment states that an unnamed page suggests every kind its server may support. Consequently, fallback behavior belongs to the server or host that consumes the mapping rather than to this constant itself.

## Related-Kind Policy

The map is an ordered policy, not merely an unordered relationship graph. Consumers should preserve the array order when constructing requests or sections unless a higher-level contract explicitly says otherwise.

| Current Record Kind | Related Kinds, in Declared Order | Policy Intent |
| --- | --- | --- |
| `blog_post` | `blog_post_existing`, `case_study`, `product_release`, `podcast`, `webinar`, `event`, `onboarding_guide`, `customer_interview` | A post can lead to every configured content kind. |
| `case_study` | `case_study`, `blog_post_existing`, `product_release`, `webinar`, `onboarding_guide`, `customer_interview` | Keeps the current case-study family first, followed by adjacent content. |
| `product_release` | `product_release`, `blog_post_existing`, `case_study`, `webinar`, `onboarding_guide` | Prioritizes releases and related product content. |
| `onboarding_guide` | `blog_post_existing`, `case_study`, `product_release`, `webinar` | Intentionally excludes sibling guides because the page's own section provides them. |
| `podcast` | `podcast`, `blog_post_existing`, `webinar`, `event` | Keeps media and posts together, excluding releases, case studies, and guides. |
| `webinar` | `webinar`, `blog_post_existing`, `case_study`, `podcast`, `event`, `onboarding_guide` | Combines webinar, media, event, and selected educational content. |
| `event` | `event`, `blog_post_existing`, `podcast`, `webinar` | Limits event suggestions to events and adjacent media. |
| `security_advisory` | `security_advisory` | Keeps security stories within their own kind. |
| `customer_interview` | `customer_interview`, `case_study`, `blog_post_existing` | Connects internal hub stories to customer-focused content. |
| `what_i_shipped` | `what_i_shipped`, `how_i_work`, `blog_post_existing`, `case_study`, `product_release`, `podcast`, `webinar` | Combines related People Hub pages with company content. |
| `how_i_work` | `how_i_work`, `ai_prompt`, `what_i_shipped`, `blog_post_existing`, `case_study`, `product_release`, `podcast`, `webinar` | Connects People Hub pages, prompts, and company content. |
| `ai_prompt` | `ai_prompt`, `how_i_work`, `what_i_shipped`, `blog_post_existing`, `case_study`, `product_release`, `podcast`, `webinar` | Connects prompts to People Hub pages and company content. |
| `design_doc` | `case_study`, `customer_interview` | Limits design-document suggestions to two related story families. |
| `recorded_call` | `customer_interview`, `case_study` | Limits recorded-call suggestions to customer stories. |

## People Hub Content Group

The private `PEOPLE_HUB_CONTENT` tuple contains the company-content kinds shared by the People Hub entries:

```typescript
const PEOPLE_HUB_CONTENT = [
  'blog_post_existing',
  'case_study',
  'product_release',
  'podcast',
  'webinar',
] as const
```

It is spread into the `what_i_shipped`, `how_i_work`, and `ai_prompt` policies. Keeping this group private avoids exposing an additional public contract while ensuring that these three entries use the same company-content set.

## Architecture

Record Suggestions sits between a record-page implementation and the host-side suggestion retrieval process. It supplies policy data; it does not own the transport or presentation layers.

```mermaid
flowchart TD
    PageKind["Current Record Kind"] --> PolicyLookup["Policy Lookup"]
    PolicyLookup --> KnownKind["Known Map Entry"]
    PolicyLookup --> UnknownKind["Unlisted Kind"]
    KnownKind --> OrderedKinds["Declared Related Kinds"]
    UnknownKind --> ServerFallback["Server-Defined Fallback"]
    OrderedKinds --> CountRules["Same-Type and Other-Type Limits"]
    ServerFallback --> CountRules
    CountRules --> SuggestionRequest["Suggestion Request"]
    SuggestionRequest --> ServerResult["Server Result"]
    ServerResult --> PageSections["Page Sections"]
```

### Policy Lookup

A consumer starts with the current record kind and checks `RECORD_RELATED_TYPES`. For configured kinds, the resulting array is the explicit policy. For unconfigured kinds, the consumer must follow the host's fallback contract; this module provides no fallback function.

### Request Construction

The related-kind array can be used to construct the server request. The constants provide the section-level bounds:

- Use `RELATED_SAME_TYPE_COUNT` for the current record kind's list.
- Use `RELATED_OTHER_TYPES_COUNT` for each other kind selected by the policy.
- Use `RECORD_FAQ_COUNT` for the FAQ block.

The module does not specify a URL, GraphQL operation, NATS subject, or HTTP method. Those details belong to the consuming application and server contract.

### Result Presentation

A page host may use the ordered policy to create related sections and then render the records returned by the server. Because the module contains no component code, loading, empty, error, and authorization states must be handled by the host.

## Data Flow

```mermaid
sequenceDiagram
    participant Page as Record Page
    participant Policy as Record Suggestions
    participant Host as Suggestion Host
    participant Server as Server Reader
    Page->>Policy: Provide current record kind
    Policy-->>Page: Return ordered related kinds and limits
    Page->>Host: Build suggestion request
    Host->>Server: Request related records and FAQ questions
    Server-->>Host: Return filtered suggestions
    Host-->>Page: Provide sections for rendering
```

The sequence describes the module's intended boundary. The only operation performed by Record Suggestions is reading exported policy values; the network request and response processing are external.

## Design Invariants

### Ordering Is Meaningful

The array order expresses the intended precedence of related kinds. For example, `case_study` begins with `case_study`, while `podcast` begins with `podcast`. Consumers should not alphabetize or otherwise reorder the list unless they intentionally change the product policy.

### Counts Are Explicit and Finite

All three display limits are fixed numeric constants. The source establishes finite sections rather than an open-ended related-content stream:

```text
Same-type records: 10
Other records per kind: 3
FAQ questions: 10
```

### The Server Remains Authoritative

The mapping describes what a page may suggest, not what it must display. The source explicitly leaves what a site may show to the server. Publication status, content availability, permissions, tenant scope, and ranking can therefore reduce or alter the final result.

### Unknown Kinds Are Not Modeled Locally

There is no exported fallback array or normalization function. A new record kind must either be added to `RECORD_RELATED_TYPES` or be handled by the consuming server's fallback behavior. Adding a key is a product-policy change because it affects the page's related-content request shape.

### The Configuration Is Read-Only

The `Readonly<Record<string, readonly string[]>>` type prevents consumers from treating the exported mapping or its arrays as mutable configuration. This supports consistent behavior across page renders and server-side readers.

## Extension Guidance

When adding a record kind:

1. Confirm the canonical record-kind identifier used by the server and page route.
2. Decide whether the page should include its own kind first.
3. Select only related kinds that the relevant host can serve.
4. Add the entry to `RECORD_RELATED_TYPES` in the intended precedence order.
5. Revisit whether the same-type, other-type, or FAQ limits still fit the page experience.
6. Verify the consuming host handles the new kind and its empty or unavailable results.

When changing an existing entry, treat the array as an API-like policy. Removing a kind can remove a section from a page; changing its position can change the request and visual priority; adding a kind can increase the number of server queries or result groups.

## Testing Considerations

The module is deterministic and has no I/O, so tests can focus on policy shape and values:

- Assert the three exported count constants.
- Assert that every expected current record kind has the intended ordered array.
- Assert that People Hub entries contain the shared `PEOPLE_HUB_CONTENT` values in the expected position.
- Assert that restricted policies, such as `security_advisory`, do not accidentally include unrelated kinds.
- Assert that consumers preserve the declared order and apply the correct count to each section.
- Test unknown-kind behavior at the consuming host, because the module itself does not expose fallback logic.

A representative policy assertion can be expressed as follows:

```typescript
expect(RECORD_RELATED_TYPES.security_advisory).toEqual(['security_advisory'])
expect(RECORD_RELATED_TYPES.blog_post[0]).toBe('blog_post_existing')
```

These examples describe the policy contract; the actual test location and framework are owned by the library or application that imports the module.

## Operational Considerations

Record Suggestions has no runtime configuration, environment variables, credentials, network calls, or persistent state. Its operational impact comes indirectly from how consumers translate the policy into requests:

- A longer related-kind list may create more server work.
- A changed count may increase response size and rendering work.
- An unavailable kind should be filtered or represented by the host without causing the entire record page to fail.
- Server-side filtering remains necessary because the client-side policy is not an authorization boundary.

## Summary

Record Suggestions centralizes the related-content rules for record pages. Its public contract consists of three fixed display limits and the ordered `RECORD_RELATED_TYPES` mapping. The module is intentionally pure and server-safe: it defines the policy boundary while leaving data retrieval, filtering, fallback handling, loading states, and rendering to the consuming OpenFrame frontend host and its server.