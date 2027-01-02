# Tag Filter Url

The Tag Filter Url module provides the shared URL contract for tag-filtered lists in OpenFrame. It defines the `tags` query parameter, parses comma-separated tag slugs, serializes tag slugs, and creates links that select one tag.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The consuming frontend uses these helpers so tag badges and list views use one consistent query-parameter spelling and representation.

## Purpose

Tag Filter Url centralizes three related operations:

- **Read** tag slugs from a nullable query-parameter value.
- **Write** a list of tag slugs as a comma-separated parameter value.
- **Build** a list URL that filters by one tag.

The canonical query parameter is `tags`. A filtered list therefore has the following general shape:

```text
/path/to/list?tags=email-security,firewall
```

Keeping this contract in one module prevents individual list implementations and tag badges from inventing different parameter names or serialization rules.

## Module Architecture

Tag Filter Url is a small, stateless utility module. It has no application state, network calls, framework lifecycle, or persistence layer. Each exported function transforms its inputs directly into a string array or URL string.

```mermaid
flowchart LR
    Consumer["List View or Tag Badge"] --> Reader["tagSlugsFromUrl"]
    Consumer --> Writer["tagSlugsToUrl"]
    Consumer --> Linker["tagFilterHref"]
    Reader --> Contract["tags Query Parameter Contract"]
    Writer --> Contract
    Linker --> Contract
```

### Core Components

| Component | Responsibility | Input | Output |
|---|---|---|---|
| `TAG_FILTER_PARAM` | Declares the canonical query-parameter name. | None | `tags` |
| `tagSlugsFromUrl` | Parses a nullable comma-separated parameter value, trims entries, removes empty entries, and deduplicates slugs. | `string`, `null`, or `undefined` | `string[]` |
| `tagSlugsToUrl` | Serializes tag slugs in their existing order. | Readonly string array | `string` |
| `tagFilterHref` | Builds a URL for a list filtered by one slug. | Base path and slug | `string` |

## Data Flow

The normal read path starts with a URL query parameter and ends with a normalized array suitable for list filtering. The write path starts with selected slugs and produces the parameter value used in a URL.

```mermaid
flowchart TD
    Address["Browser Address"] --> Parameter["tags Parameter"]
    Parameter --> Parse["tagSlugsFromUrl"]
    Parse --> Normalize["Trim, Remove Empty Values, Deduplicate"]
    Normalize --> FilterState["List Filter State"]
    FilterState --> Serialize["tagSlugsToUrl"]
    Serialize --> UpdatedParameter["Updated tags Parameter"]
    UpdatedParameter --> UpdatedAddress["Updated Browser Address"]
```

## Query Parameter Contract

### Parameter Name

`TAG_FILTER_PARAM` is the single source of truth for the parameter name and is set to `tags`.

Consumers should use this contract rather than repeating the literal parameter name in separate list, badge, or navigation implementations.

### Value Format

The value is a comma-separated sequence of tag slugs:

```text
email-security,firewall
```

`tagSlugsToUrl` joins the provided array with a comma. It does not trim, deduplicate, filter, encode, sort, or otherwise transform the supplied values.

### Parsing Behavior

`tagSlugsFromUrl` applies the following normalization steps:

1. Treat `null` and `undefined` as an empty value.
2. Split the value on commas.
3. Trim whitespace from each resulting item.
4. Remove empty items.
5. Remove duplicate slugs while preserving the first occurrence order.

Examples:

| Input | Result |
|---|---|
| `email-security,firewall` | `[`email-security`, `firewall`]` |
| ` email-security , firewall ` | `[`email-security`, `firewall`]` |
| `firewall,,email-security,firewall` | `[`firewall`, `email-security`]` |
| `null` | `[]` |
| `undefined` | `[]` |
| `''` | `[]` |

The parser compares slugs as strings. It does not lowercase values, decode percent escapes, validate a slug vocabulary, or normalize punctuation.

## Component Interaction

Tag badges generally use `tagFilterHref` to create a link for an individual tag. List views use `tagSlugsFromUrl` when reading the current address and `tagSlugsToUrl` when writing selected filter state.

```mermaid
sequenceDiagram
    participant Badge as Tag Badge
    participant HrefBuilder as tagFilterHref
    participant Browser as Browser Address
    participant List as Filtered List
    participant Read as tagSlugsFromUrl
    participant Write as tagSlugsToUrl

    Badge->>HrefBuilder: Provide base path and tag slug
    HrefBuilder-->>Badge: Return URL with tags parameter
    Badge->>Browser: Navigate to filtered URL
    Browser->>List: Render with query parameter
    List->>Read: Parse tags value
    Read-->>List: Return unique trimmed slugs
    List->>Write: Serialize selected slugs
    Write-->>List: Return comma-separated value
    List->>Browser: Apply updated URL state
```

## Function Reference

### `tagSlugsFromUrl`

```typescript
function tagSlugsFromUrl(value: string | null | undefined): string[]
```

Converts a URL parameter value into a normalized list of tag slugs.

Important properties:

- Always returns a new array.
- Never returns empty strings.
- Preserves the first-seen order of unique slugs.
- Accepts missing values without throwing.
- Performs no slug vocabulary validation.

This function is appropriate at the boundary where a query parameter becomes application filter state.

### `tagSlugsToUrl`

```typescript
function tagSlugsToUrl(slugs: readonly string[]): string
```

Converts an array of slugs into the parameter value by joining entries with commas.

The function accepts readonly arrays, so callers can pass immutable filter state without copying it first. Because it performs no normalization, callers that need canonical output should parse or normalize their values before serialization.

### `tagFilterHref`

```typescript
function tagFilterHref(basePath: string, slug: string): string
```

Creates the address of a list filtered by one tag using the canonical `tags` parameter.

For example:

```typescript
const href = tagFilterHref('/knowledge-base', 'email-security')
// /knowledge-base?tags=email-security
```

The function appends `?tags=` directly to `basePath`. It does not inspect or merge an existing query string, add additional filters, or URL-encode the slug. Callers should provide a path that is suitable for this form and a slug in the expected URL-safe representation.

## Process Flows

### Reading Filter State

```mermaid
flowchart TD
    Start["Receive Query Parameter"] --> Missing{{"Value Missing?"}}
    Missing -->|"Yes"| Empty["Use Empty String"]
    Missing -->|"No"| Present["Use Provided String"]
    Empty --> Split["Split on Commas"]
    Present --> Split
    Split --> Trim["Trim Each Slug"]
    Trim --> RemoveEmpty["Remove Empty Slugs"]
    RemoveEmpty --> Unique["Keep First Occurrence of Each Slug"]
    Unique --> Result["Return String Array"]
```

### Creating a Single-Tag Link

```mermaid
flowchart TD
    Base["Base Path"] --> Compose["Append ?tags="]
    Slug["Tag Slug"] --> Compose
    Compose --> Link["Filtered List URL"]
```

## Integration Guidance

### Use the Shared Parameter Name

Use `TAG_FILTER_PARAM` when a consumer needs to address the query parameter programmatically. This keeps read and write paths aligned with tag badges and other filtered lists.

### Normalize at the Input Boundary

Parse external URL values with `tagSlugsFromUrl` before applying them to filter state. This handles missing values, incidental whitespace, duplicate entries, and empty comma-separated segments consistently.

### Serialize Existing State Explicitly

Use `tagSlugsToUrl` when converting selected filter state back to a URL value. Remember that serialization is intentionally simple and preserves the input array exactly, including ordering and duplicate values.

### Use `tagFilterHref` for Single-Tag Navigation

Use `tagFilterHref` when a UI element needs to navigate to a list filtered by one tag. The helper guarantees that the canonical `tags` parameter is used.

## Edge Cases and Limitations

- **Existing query strings:** `tagFilterHref` always inserts `?tags=` and does not merge with an existing query string. A caller with an existing query string must construct or adapt the base path appropriately.
- **Encoding:** None of the three functions calls an encoder. Slugs should already be in the representation expected by the surrounding routing layer.
- **Case sensitivity:** Parsing does not lowercase slugs. Different casing remains distinct.
- **Whitespace:** Parsing trims whitespace, but serialization does not.
- **Duplicate handling:** Parsing removes duplicates, while serialization preserves duplicates supplied by the caller.
- **Ordering:** Parsing preserves the first occurrence order. Serialization preserves the input order.
- **Validation:** The module does not confirm that a slug exists or belongs to a supported tag set. Validation belongs to the list or domain layer that consumes the parsed state.
- **Additional parameters:** The module models only the `tags` parameter. Pagination, sorting, search, and other filters remain the responsibility of their respective URL contracts.

## Dependency and Runtime Context

Tag Filter Url is part of the OpenFrame OSS Library's frontend-core utility set and is consumed by the OpenFrame OSS Frontend application through the pinned `@flamingo-stack/openframe-frontend-core` package. It is a pure TypeScript utility, so its runtime behavior is independent of React, browser history APIs, network clients, and NATS.

The source implementation is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/tag-filter-url.ts).

## Testing Considerations

Tests for consumers of Tag Filter Url should cover both URL boundaries and list behavior:

- Missing, empty, and whitespace-only parameter values.
- Multiple comma-separated slugs.
- Whitespace around slugs.
- Empty segments between commas.
- Duplicate slugs and preservation of first-seen order.
- Serialization order and readonly input arrays.
- Single-tag links generated from a base path.
- Behavior when a caller supplies an already-qualified slug.
- Interaction with other query parameters at the consumer boundary, because merging is not provided by this module.

A useful invariant for normalized values is that parsing produces a list with no empty strings and no repeated entries. Serialization then provides the comma-separated representation of the selected state.

## Summary

Tag Filter Url defines the canonical URL behavior for tag-filtered lists:

- `tags` is the shared query-parameter name.
- `tagSlugsFromUrl` converts a nullable comma-separated value into unique, trimmed slugs.
- `tagSlugsToUrl` joins slugs without additional transformation.
- `tagFilterHref` creates a single-tag filtered-list address.

Together, these helpers provide a small, predictable boundary between URL strings, tag filter state, and tag-based navigation.