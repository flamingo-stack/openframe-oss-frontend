# Slash Dispatch Utils

Slash Dispatch Utils is the portable chat-side utility layer for slash-command dispatch in `@flamingo-stack/openframe-frontend-core`. It defines the safe portion of the command-override wire contract, validates client-supplied lookup and retrieval inputs, formats re-runnable singular lookups, and builds server-trusted instructions for Discuss actions.

The module is intentionally smaller than the hub-side slash-command dispatcher. It does not resolve command configuration, select retrieval tables, or perform retrieval itself. Instead, it provides the shared types and deterministic text helpers needed by chat request handling and chat presentation surfaces.

The implementation is maintained in the OpenFrame OSS Library artifact. See the [source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/slash-dispatch-utils.ts).

## Purpose and Scope

The module has four related responsibilities:

1. **Define the wire boundary.** `WireCommandOverride` describes the fields that a chat client may send.
2. **Validate untrusted input.** `parseWireCommandOverride` retains only structurally valid entity filters and retrieval-query overrides.
3. **Normalize chat text.** `sanitizeTitleForChat` and `formatSingularLookupInvocation` make titles and slash invocations safe and predictable for visible chat text.
4. **Represent server dispatch state.** `CommandOverride`, `extractEntityIdFilter`, and `buildDiscussAddendum` support server-side routing and single-record Discuss responses.

The module is a utility boundary, not a complete slash-command engine. The full hub parser and dispatcher remain responsible for command configuration, static command definitions, document-source configuration, administrative types, retrieval-table configuration, and server-side policy enforcement.

## Position in the System

Slash Dispatch Utils belongs under the chat utility layer of `openframe-frontend-core`, which is consumed by applications such as OpenFrame OSS Frontend. The module has no imports in the supplied implementation and keeps its validation constants local so the wire validator remains portable.

```mermaid
flowchart LR
    Client["Chat client"] --> Request["Chat request body"]
    Request --> Wire["parseWireCommandOverride"]
    Wire --> Override["Validated wire override"]
    Override --> Route["Chat route or dispatcher"]
    Route --> Retrieval["Retrieval and privacy filters"]
    Route --> Discuss["Discuss response"]
    Core["openframe-frontend-core"] --> Utils["Slash Dispatch Utils"]
    Utils --> Wire
    Utils --> Format["Chat text formatting helpers"]
    Format --> Surface["Chat surfaces"]
```

The library dependency is pinned by this application through the `@flamingo-stack/openframe-frontend-core` package artifact. The module's behavior is therefore part of the shared library contract rather than an application-specific implementation.

## Architecture Overview

The module separates client-controlled data from server-composed dispatch instructions:

```mermaid
flowchart TD
    Input["Untrusted commandOverride"] --> Parse["parseWireCommandOverride"]
    Parse -->|"Valid entityIdFilter"| Entity["Validated table and row id"]
    Parse -->|"Valid retrievalQueryOverride"| Query["Validated retrieval query"]
    Parse -->|"No valid fields"| Null["null"]
    Entity --> Extract["extractEntityIdFilter"]
    Entity --> Addendum["buildDiscussAddendum"]
    Extract --> Lookup["Single-record retrieval path"]
    Addendum --> Prompt["Server-trusted Discuss instructions"]
    Query --> Search["Retrieval query override"]
```

`WireCommandOverride` deliberately excludes `systemPromptAddendum`. Accepting arbitrary addendum text from a request would allow a client to bypass the server's prompt-policy boundary. `buildDiscussAddendum` is instead called after the route has accepted and checked an entity filter, using values that the server trusts.

## Data Model

### WireCommandOverride

`WireCommandOverride` is the client-facing subset of a command override:

| Field | Type | Meaning | Validation |
| --- | --- | --- | --- |
| `entityIdFilter` | `{ tableId: string; id: string }` | Requests a specific row by table and identifier | `tableId` must match the table-id pattern and length cap; `id` must match the wire identifier pattern and length cap |
| `retrievalQueryOverride` | `string` | Supplies a replacement retrieval query | Must be non-empty and no longer than the configured query cap |

Both fields are optional, but the parser returns `null` when neither field survives validation. Unknown fields are ignored because the parser copies only the explicitly supported fields into a new output object.

### CommandOverride

`CommandOverride` is the broader dispatch result used by server-side chat context construction. Its fields are:

| Field | Type | Role |
| --- | --- | --- |
| `retrievalScope` | `string[]` | Restricts retrieval to configured scope values |
| `systemPromptAddendum` | `string` | Server-generated prompt instructions; never accepted from the wire parser |
| `retrievalQueryOverride` | `string \| null` | Replaces the default retrieval query |
| `entityLookup` | `{ tableId: string; value: string; matchFields: string[] }` | Performs a singular lookup through configured match fields |
| `entityIdFilter` | `{ tableId: string; id: string }` | Selects one known row by primary key |
| `browseScope` | `string[]` | Bypasses full-text search for configured list commands |
| `presentation` | `string` | Carries a presentation hint; the hub may narrow it to its own union |

`entityIdFilter` has higher precedence than `entityLookup` and `retrievalQueryOverride` for the inline object-card Discuss path. The retrieval layer must still apply the table's privacy filter.

## Validation Rules

`parseWireCommandOverride` accepts an `unknown` value and returns either a newly constructed `WireCommandOverride` or `null`.

The validator applies these rules:

- The top-level value must be a non-null object.
- `entityIdFilter` must be an object containing valid `tableId` and `id` strings.
- `tableId` must use lowercase letters, digits, and hyphens, begin with a lowercase letter, and remain within its maximum length.
- `id` may contain ASCII letters, digits, periods, underscores, colons, slashes, and hyphens, subject to its maximum length.
- `retrievalQueryOverride` must be a non-empty string within its maximum length.
- Invalid fields are discarded independently. For example, a valid query can survive an invalid entity filter.
- The result is `null` if all supported fields are missing or invalid.
- `systemPromptAddendum` is not copied, regardless of whether it appears on the input object.

The implementation's current limits are 60 characters for a table identifier, 200 characters for an entity identifier, and 2,000 characters for a retrieval-query override. These limits are paired with the following regular expressions:

| Input | Pattern |
| --- | --- |
| `tableId` | `^[a-z][a-z0-9-]*$` |
| `id` | `^[A-Za-z0-9._:/-]+$` |

These checks are shape and size validation, not authorization. A valid table and row identifier must still be checked against configured retrieval permissions and privacy filters downstream.

## Function Reference

### `parseWireCommandOverride`

`parseWireCommandOverride(raw: unknown): WireCommandOverride | null`

Parses the request-body `commandOverride` value. It uses defensive runtime checks rather than trusting TypeScript casts, creates a fresh output object, and returns only the accepted fields.

Use this function at the request boundary before passing client data into dispatch or retrieval logic. Do not use a truthy check alone as validation: an object can be present while containing malformed nested values.

### `sanitizeTitleForChat`

`sanitizeTitleForChat(value: string | null | undefined): string`

Converts a nullable title to a trimmed string and collapses runs of carriage returns, newlines, and tabs into one space. This prevents imported row titles from breaking the layout of a visible prompt or introducing confusing line boundaries into a generated lookup invocation.

The function is a presentation normalizer. It does not escape markup, authorize a value, or perform general-purpose HTML or Markdown sanitization.

### `formatSingularLookupInvocation`

`formatSingularLookupInvocation(cmdId: string, value?: string | null): string`

Builds the user-visible form of a singular lookup:

```text
/<cmd> "<value>"
```

When the normalized value is empty, it returns only `/<cmd>`, which represents a browse-style or argument-free invocation to the downstream parser. Non-empty values are enclosed in double quotes. Backslashes are escaped before double quotes so a trailing backslash cannot consume the closing quote during a later parser pass.

```typescript
const message = formatSingularLookupInvocation('devices', 'Room "A"')
// /devices "Room \"A\""
```

The command identifier is inserted as supplied. Callers should obtain it from trusted command configuration rather than treating this helper as command-id validation.

### `extractEntityIdFilter`

`extractEntityIdFilter(override: CommandOverride | null | undefined, expectedTableId?: string): { tableId: string; id: string } | null`

Reads the `entityIdFilter` from a possibly absent command override. It returns `null` when the override, filter, table identifier, or row identifier is missing. When `expectedTableId` is provided, it also requires an exact table-id match.

This helper narrows the broader `CommandOverride` structure before a route constructs a single-record retrieval operation. It does not validate the wire regular expressions and does not replace authorization or privacy checks.

### `buildDiscussAddendum`

`buildDiscussAddendum(args: { tableId: string; id: string }): string`

Creates the server-only system-prompt addendum for a Discuss action. The addendum instructs the chat system to:

- Focus on the one requested record.
- State plainly when privacy filtering yields no rows.
- Open with the record name and exact record link.
- Include a compact identifier tag, truncated to 24 characters plus an ellipsis when necessary.
- Show the record as a card before writing the answer.
- Surface every non-empty field present in the retrieved record without inventing missing fields.
- Use a link-and-identifier opener, one framing sentence, and a compact field list.

The function does not retrieve the row or verify that the row exists. Its callers must invoke it only after request validation and server-side authorization or privacy enforcement are in place.

## End-to-End Flows

### Wire Override Flow

```mermaid
sequenceDiagram
    participant Chat as Chat client
    participant Route as Chat route
    participant Parser as Wire parser
    participant Search as Retrieval layer
    Chat->>Route: Send commandOverride
    Route->>Parser: parseWireCommandOverride(raw)
    Parser-->>Route: Validated fields or null
    alt Entity filter accepted
        Route->>Search: Apply table, id, and privacy filter
        Search-->>Route: Filtered record result
    else Query override accepted
        Route->>Search: Search with replacement query
        Search-->>Route: Search result
    else No valid override
        Route->>Search: Use normal command dispatch
        Search-->>Route: Default result
    end
    Route-->>Chat: Render chat response
```

### Discuss Flow

```mermaid
flowchart TD
    Card["Inline object card"] --> Known["Known table and row id"]
    Known --> Wire["Wire entityIdFilter"]
    Wire --> Validate["Parse and narrow filter"]
    Validate --> Privacy["Run configured privacy filter"]
    Privacy -->|"Record available"| Prompt["Build Discuss addendum"]
    Privacy -->|"No visible record"| Plain["Explain zero visible rows"]
    Prompt --> Show["Show record card"]
    Show --> Answer["List every present non-empty field"]
    Plain --> Answer
```

The important ordering is that the addendum is composed after the route has accepted the entity filter, while the retrieval layer remains responsible for privacy. The prompt text cannot grant access to a row that retrieval has filtered out.

## Security and Reliability Considerations

### Prompt Injection Boundary

The wire type intentionally omits `systemPromptAddendum`. A client can request a lookup or query override within the wire contract, but it cannot submit arbitrary system instructions through this module. `buildDiscussAddendum` should remain a server-side operation and should use server-trusted table and identifier values.

### Privacy and Authorization

Regex validation confirms that values have an allowed shape; it does not prove that the caller may access the referenced record. Downstream retrieval must continue to apply the configured table `searchFilter` and any other tenant, role, or row-level access rules.

### Quoting and Re-runnability

The order of escaping in `formatSingularLookupInvocation` is significant: backslashes are escaped before double quotes. Reversing that order can create an escaped closing quote when the downstream slash parser interprets backslash escapes.

### Output and Field Completeness

The Discuss addendum directs the response generator to enumerate fields that are actually present and non-empty. Callers and prompt authors should preserve this behavior: do not synthesize fields, values, or record links that were not returned by retrieval.

## Testing Guidance

Tests for this module should cover the boundary cases that define its contract:

- `null`, primitives, arrays, and empty objects passed to `parseWireCommandOverride`.
- Valid and invalid table identifiers, including uppercase characters, leading digits, punctuation, and length boundaries.
- Valid and invalid row identifiers, including disallowed whitespace and length boundaries.
- Empty, overlong, and valid retrieval queries.
- Inputs containing valid and invalid fields together.
- Attempts to pass `systemPromptAddendum` through the wire object.
- Titles containing repeated newlines, tabs, carriage returns, surrounding whitespace, and nullish values.
- Singular lookup values containing quotes, backslashes, trailing backslashes, and control characters.
- Empty lookup values and `null` lookup values.
- Missing overrides and expected-table mismatches in `extractEntityIdFilter`.
- Long identifiers in `buildDiscussAddendum`, including the 24-character display truncation.

A useful invariant is that parsing never returns an unsupported property and never mutates the supplied input object.

## Maintenance Notes

Validation constants are duplicated in the portable library subset so the client-side or shared wire validator does not need to import the hub's server-only configuration modules. When changing a wire regex or length cap, update every corresponding server-side validator and its tests together; otherwise clients and the hub can disagree about whether a request is valid.

The module should remain dependency-light. Server-only command configuration, retrieval-table metadata, and administrative types belong in the hub-side dispatcher rather than being introduced into this portable utility file.

## Summary

Slash Dispatch Utils is the contract and text-safety seam between chat clients, slash-command dispatch, and single-record Discuss flows. Its central design choices are:

- accept only a small, explicitly copied wire subset;
- validate shape and length before dispatch;
- keep arbitrary prompt addenda off the wire;
- preserve privacy enforcement in retrieval;
- escape singular lookup values in parser-compatible order; and
- generate deterministic, field-complete Discuss instructions from server-trusted identifiers.
