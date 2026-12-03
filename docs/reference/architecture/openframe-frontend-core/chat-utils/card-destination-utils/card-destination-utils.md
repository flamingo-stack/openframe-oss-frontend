# Card Destination Utils

The Card Destination Utils module provides the canonical, framework-independent routing decision for records rendered by chat surfaces. It converts a chat reference and an optional fetched card row into a destination, preserves documentation metadata, identifies the target platform, and determines whether navigation should open in a new tab.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Its implementation is maintained in the [card-destination source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/card-destination.ts).

## Purpose And Scope

A record can appear as a card, a sentence chip, a citation, a source-strip row, or a search result. Without a shared resolver, each surface could interpret the record URL differently or disagree about whether the link belongs to the host application or an external platform.

Card Destination Utils centralizes that decision. It:

- Chooses the record URL from the chat reference or the fetched row.
- Preserves a documentation-tree path from either source.
- Converts the record into the row shape expected by the source-row CTA resolver.
- Delegates URL composition and platform-specific CTA behavior to the shared source-row resolver.
- Marks relative URLs as host-owned routes.
- Computes the new-tab decision for record anchors.
- Represents missing URLs as an intentional non-link state.
- Extracts a human-readable title from a fetched row when a bare reference has only an identifier.

It does not render React components, access the DOM, perform navigation, fetch records, or invent fallback URLs.

## Architectural Context

The module sits at the boundary between record data and navigation presentation. The server supplies the record URL, while the host runtime supplies the context needed to compose the final CTA. UI code consumes the resulting destination rather than repeating URL and tab-target logic.

```mermaid
flowchart LR
    Ref["Chat Reference"] --> Row["recordRowOf"]
    Item["Fetched Card Row"] --> Row
    Row --> CTA["resolveSourceRowCTA"]
    Runtime["Chat Runtime"] --> Context["sourceRowCtxFromRuntime"]
    Context --> CTA
    CTA --> Destination["Card Destination"]
    Runtime --> Target["navLinkTarget"]
    Destination --> Target
    Target --> Anchor["Record Anchor"]
```

The implementation belongs to the shared frontend library rather than to an application-specific page. This allows every host surface to use the same semantics while still allowing the host runtime to determine how a record type is represented.

## Core Data Model

### Card Destination

`CardDestination` is the common result returned by `resolveCardDestination` and embedded in `RecordDestination`.

| Field | Type | Meaning |
| --- | --- | --- |
| `url` | `string \| null` | The final href, or `null` when the record has no link. |
| `targetPlatform` | `string \| null` | The platform identified from the resolved URL. |
| `path` | `string \| null` | Documentation-tree path preserved from the reference or fetched row. |
| `hostRoute` | `boolean` | Whether the href is relative and therefore belongs to the host application. |

A destination with `url: null` is a valid result. It means the record should be displayed without a link; it is not an error and does not trigger a guessed route.

### Card Destination Input

`CardDestinationInput` contains the values needed to resolve a card:

- `chatRef`: the reference used when the card was mounted. It supplies the record type, identifier, title, and possibly a URL or metadata path.
- `item`: an optional fetched row. It can supply the URL, title, name, or metadata path once loading completes.
- `ctx`: the `SourceRowContext` used by the source-row resolver.

The `item` value is typed as `unknown` deliberately. The utility validates the object shape at runtime instead of assuming that every card type has the same row interface.

### Record Destination

`RecordDestination` extends `CardDestination` with:

- `isNewTab`: the resolved tab behavior shared by the anchor and click router.
- `cta`: the complete `SourceRowCTA`, including the composed href and source-row presentation or action metadata.

This is the result intended for a rendered record anchor.

### Record Link Target

`RecordLinkTarget` is the link-only projection of a destination. It requires a non-null URL and retains platform, documentation path, host-route, and new-tab information. The `recordLinkTargetOf` helper converts a nullable destination into either this object or `null`.

## Resolution Pipeline

The utility uses a small pipeline with explicit ownership for each decision.

```mermaid
flowchart TD
    Start["Chat Reference And Optional Row"] --> Url["Select Reference URL Or Fetched URL"]
    Url --> Path["Select Reference Path Or Fetched Path"]
    Path --> Row["Build Source Row Input"]
    Row --> Resolver["Resolve Source Row CTA"]
    Resolver --> HasHref{"Has CTA Href?"}
    HasHref -->|"No"| Empty["Return Non-Link Destination"]
    HasHref -->|"Yes"| Platform["Keep CTA Platform And Href"]
    Platform --> Relative["Check Relative Href"]
    Relative --> Result["Return Destination"]
```

### Step 1: Read The Fetched URL

The private `readFetchedCardUrl` helper accepts an unknown value and returns a URL only when:

1. The value is an object.
2. Its `url` property is a non-empty string.

Otherwise it returns `null`.

### Step 2: Read The Documentation Path

The private `readDocPath` helper reads `metadata.path` from an unknown source. It accepts only non-empty strings. The reference path takes precedence over the fetched-row path because the reference represents the original document identity and remains available when a card is reconstructed from history.

### Step 3: Build The Source Row

`recordRowOf` creates the `SourceRowInput` consumed by `resolveSourceRowCTA`:

| Source-row field | Value |
| --- | --- |
| `documentType` | `chatRef.type` |
| `id` | `chatRef.id` |
| `title` | `chatRef.title` |
| `externalUrl` | `chatRef.url`, otherwise the fetched row URL |
| `targetPlatform` | `platformOfUrl(externalUrl)` |
| `path` | Reference metadata path, otherwise fetched-row metadata path |

The URL precedence rule is important: a URL already present on the reference wins over a URL returned by the fetched row. If neither source supplies a URL, `externalUrl` is `null`.

### Step 4: Resolve The CTA

The internal `destinationOf` helper passes the normalized row and `SourceRowContext` to `resolveSourceRowCTA`. That resolver owns host-specific URL composition and source-row action behavior.

If the CTA has no `href`, `destinationOf` returns:

```typescript
{
  url: null,
  targetPlatform: null,
  path,
  hostRoute: false,
}
```

If the CTA has an href, the helper copies the CTA href and target platform, preserves the path, and sets `hostRoute` using `isRelativeHref`.

### Step 5: Resolve The Tab Target

`resolveRecordDestination` calls `navLinkTarget` only when a URL exists. It passes the resolved URL, target platform, and the calculated `hostRoute` so the same host-route interpretation is available to both rendering and click handling.

When no URL exists, `isNewTab` is `false`. This prevents a non-link result from acquiring navigation behavior.

## Public API

### `readFetchedCardTitle`

```typescript
readFetchedCardTitle(item: unknown): string | null
```

Reads a display title from a fetched row. It checks `title` first and `name` second. Only non-empty strings are accepted, and accepted values are trimmed.

This is useful when a bare record reference has an identifier but no human title. Returning `null` preserves the distinction between an absent title and a title that happens to be an empty string.

### `recordRowOf`

```typescript
recordRowOf(input: {
  chatRef: ChatRef;
  item?: unknown;
}): SourceRowInput
```

Normalizes reference and fetched-row data into the source-row input used by the shared CTA resolver. It does not resolve a final href itself.

### `resolveCardDestination`

```typescript
resolveCardDestination(input: CardDestinationInput): CardDestination
```

Resolves the destination for a card using the supplied source-row context. It returns URL, platform, documentation path, and host-route information, but does not compute a new-tab decision.

Use this when a consumer needs the destination itself and already owns or does not need anchor target behavior.

### `resolveRecordDestination`

```typescript
resolveRecordDestination(
  row: SourceRowInput,
  runtime: ChatRuntime,
): RecordDestination
```

Resolves a record destination from an already normalized source row and chat runtime. It combines source-row CTA resolution with the shared new-tab policy.

This is the canonical operation for record-anchor behavior because it returns both the CTA and the navigation target decision.

### `recordLinkTargetOf`

```typescript
recordLinkTargetOf(
  destination: Omit<RecordLinkTarget, 'url'> & { url: string | null },
): RecordLinkTarget | null
```

Converts a nullable destination into a link target only when `url` is truthy. It is a small boundary helper for components that should render a link only when a usable destination exists.

## Navigation Semantics

### Host Routes And External URLs

The server URL is expected to be absolute at the source boundary. The host's composer may turn it into a relative href when the record belongs inside the host application. `isRelativeHref` identifies that result, and `hostRoute` records the outcome.

This distinction matters because a relative href is a route owned by the host. The click router should keep it inside the host application, including embedded modes. An absolute URL may instead target an external platform and can be subject to the shared new-tab policy.

```mermaid
flowchart TD
    Href["Resolved CTA Href"] --> Relative{"Relative Href?"}
    Relative -->|"Yes"| Host["hostRoute = true"]
    Relative -->|"No"| External["hostRoute = false"]
    Host --> Router["Host Click Router"]
    External --> Policy["Shared New-Tab Policy"]
    Policy --> Router
```

### Missing URLs

The module intentionally does not create a fallback route from a record type or identifier. When neither the reference nor fetched row can produce a CTA href, the result remains a non-link. Consumers should use the nullable URL or `recordLinkTargetOf` to avoid rendering a navigable anchor.

### Consistent Tab Decisions

The `isNewTab` result is calculated with the same `hostRoute` value that navigation receives. This prevents a rendered anchor from advertising one behavior while the click router applies another.

## Processing Scenarios

### Fetched Record With A URL

1. `recordRowOf` uses the reference URL when present, otherwise the fetched row URL.
2. `platformOfUrl` identifies the target platform.
3. `resolveSourceRowCTA` composes the CTA.
4. The destination carries the CTA href and platform.
5. `resolveRecordDestination` computes the new-tab decision.

### Bare Record Reference During Loading

1. The reference supplies type, identifier, title, and possibly a metadata path.
2. The fetched item is absent, so no fetched URL or title is available.
3. The resolver returns a link only if the reference itself supplies enough information for the CTA resolver.
4. Missing information remains nullable rather than being fabricated.

### Historical Record With A Documentation Path

1. The reference may have no URL because it was restored as a bare record.
2. `readDocPath` checks the reference metadata before the fetched row.
3. The path is retained even if the row has no URL.
4. The host documentation viewer can use the path when the surrounding navigation system supports it.

### Row With A Name Instead Of A Title

`readFetchedCardTitle` checks `title` first and then `name`. This accommodates record sources that use different human-label fields while avoiding identifier-only labels when the fetched row has a better display value.

## Component Relationships

```mermaid
classDiagram
    class CardDestination {
        +string url
        +string targetPlatform
        +string path
        +boolean hostRoute
    }
    class CardDestinationInput {
        +ChatRef chatRef
        +unknown item
        +SourceRowContext ctx
    }
    class RecordDestination {
        +boolean isNewTab
        +SourceRowCTA cta
    }
    class RecordLinkTarget {
        +string url
        +string targetPlatform
        +string path
        +boolean hostRoute
        +boolean isNewTab
    }
    CardDestination <|-- RecordDestination
    RecordDestination --> RecordLinkTarget
    CardDestinationInput --> CardDestination
```

The utility depends on shared library concepts rather than UI components:

- `ChatRef` supplies the record identity and reference metadata.
- `SourceRowInput` and `SourceRowContext` define the source-row resolver boundary.
- `resolveSourceRowCTA` composes the source-row CTA.
- `platformOfUrl` identifies a platform from a URL.
- `isRelativeHref` identifies host-owned routes.
- `navLinkTarget` applies the shared target policy.
- `ChatRuntime` supplies runtime information used to construct source-row context and determine navigation behavior.

## Invariants And Design Rules

The following invariants should be preserved when changing the module:

1. **One destination policy:** all record surfaces should use the same destination resolver rather than implementing their own URL rules.
2. **Reference URL precedence:** `chatRef.url` wins over a fetched-row URL.
3. **Reference path precedence:** `chatRef.metadata.path` wins over a fetched-row path.
4. **No fabricated links:** missing URLs produce `null`, not a guessed route.
5. **Runtime-aware CTA resolution:** destination composition must continue through `resolveSourceRowCTA` and the appropriate runtime context.
6. **Host-route consistency:** `hostRoute` must be derived from the exact href returned by the CTA resolver.
7. **Shared tab policy:** `isNewTab` must be calculated through `navLinkTarget` with the same host-route value used by navigation.
8. **Runtime shape checks:** helpers receiving `unknown` must continue validating object and string shapes before reading fields.
9. **Pure utility boundary:** the module should remain free of React, DOM, side effects, data fetching, and direct navigation.

## Testing Considerations

Tests for this module should cover behavior rather than implementation details. At minimum, verify:

- A reference URL takes precedence over a fetched-row URL.
- A fetched-row URL is used when the reference URL is absent.
- Empty, non-string, null, and primitive `item` values do not throw.
- Reference metadata paths take precedence over fetched-row paths.
- A missing URL yields `url: null`, `hostRoute: false`, and no new-tab behavior.
- Relative CTA hrefs set `hostRoute` to `true`.
- Absolute CTA hrefs set `hostRoute` to `false`.
- `targetPlatform` comes from the resolved CTA for linked destinations.
- `readFetchedCardTitle` prefers a trimmed `title` over `name`.
- Blank titles and names are ignored.
- `recordLinkTargetOf` returns `null` for a missing URL and preserves all fields for a valid URL.
- `resolveRecordDestination` passes the resolved host-route status into the new-tab policy.

## Operational Boundaries

Card Destination Utils is a library utility and has no independent runtime configuration, network calls, persistence, or delivery process. Its behavior is determined by the input reference, fetched row, source-row context, and chat runtime supplied by its caller.

The module is distributed as part of `@flamingo-stack/openframe-frontend-core`, which the OpenFrame OSS Frontend application consumes from the OpenFrame OSS Library artifact. Changes to the source library can therefore affect every application surface that renders record destinations.

## Summary

Card Destination Utils is the single pure decision point for record destinations in chat experiences. It normalizes record data, delegates CTA composition to the shared source-row resolver, preserves documentation paths, distinguishes host routes from external links, and keeps new-tab behavior aligned with the click router. Its nullable result model and strict input checks make missing or partially loaded records safe to display without inventing navigation behavior.
