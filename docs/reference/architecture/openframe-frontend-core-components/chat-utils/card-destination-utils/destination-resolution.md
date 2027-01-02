# Destination Resolution

The Destination Resolution module provides the single, framework-independent link decision for records rendered by OpenFrame chat surfaces. It converts a chat reference and, when available, its fetched row into a source-row CTA, then applies host navigation policy to produce the URL, destination platform, document path, host-route classification, and new-tab behavior used by record anchors.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through `@flamingo-stack/openframe-frontend-core`. The source of truth is [`card-destination.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/card-destination.ts).

## Purpose and Scope

A record can appear in several places, including a card, record chip, citation, source row, or search result. Without a shared resolver, those surfaces could disagree about whether a record is internal or external, which host route to use, or whether a link should open in a new tab.

Destination Resolution centralizes that decision. It is deliberately free of React and DOM dependencies, so callers can use the same behavior while rendering different surfaces.

The module is responsible for:

- Combining a `ChatRef` with an optional fetched record row.
- Selecting the record URL and document path.
- Converting the record into the input expected by the source-row CTA resolver.
- Resolving the CTA through the host's `SourceRowContext`.
- Classifying relative URLs as host-owned routes.
- Applying host navigation policy and new-tab behavior.
- Returning `null` or a non-link result when no destination URL exists.

It does not fetch records, render anchors, perform navigation, or decide how a host-specific record page is implemented.

## Architectural Position

Destination Resolution sits below record presentation and above the host navigation policy. The card or record surface provides the reference and fetched row, while `resolveSourceRowCTA` determines the actionable destination and `navLinkTarget` applies host and external-navigation rules.

```mermaid
flowchart LR
    ChatSurface["Chat Surface"] --> Destination["Destination Resolution"]
    Destination --> RowResolver["Source Row CTA Resolver"]
    RowResolver --> CTA["Source Row CTA"]
    Destination --> Navigation["Host Navigation Policy"]
    Navigation --> Target["Record Link Target"]
    Target --> Anchor["Record Anchor"]
    ChatSurface -->|"ChatRef and fetched row"| Destination
```

The module belongs to the `card-destination` utility area under chat utilities. Its immediate neighboring concerns are the source-row CTA resolver, navigation-anchor properties, relative-link classification, and chat runtime context.

## Core Data Model

### `CardDestination`

`CardDestination` is the basic resolved destination shape:

| Field | Meaning |
| --- | --- |
| `url` | The resolved URL, or `null` when the record is not linkable. |
| `targetPlatform` | The platform inferred from the URL, or `null`. |
| `path` | The document-tree path used by in-app document navigation, or `null`. |
| `hostRoute` | Whether the URL is a relative route owned by the host application. |

This shape is returned by `resolveCardDestination`, which intentionally stops before adding a new-tab decision.

### `RecordDestination`

`RecordDestination` extends `CardDestination` with:

- `isNewTab`, the navigation decision shared by the rendered anchor and click router.
- `cta`, the complete `SourceRowCTA` returned by the source-row resolver.

`resolveRecordDestination` returns this shape for record surfaces that need both destination metadata and CTA behavior.

### `RecordLinkTarget`

`RecordLinkTarget` is the final anchor-oriented shape. It always contains a non-null URL and includes the platform, document path, host-route flag, and new-tab decision. The helper `recordLinkTargetOf` converts a nullable destination into either this shape or `null`.

## Public Components

### `recordRowOf`

`recordRowOf({ chatRef, item })` normalizes the two possible record representations into a `SourceRowInput`.

Its selection rules are:

1. Use `chatRef.url` when present.
2. Otherwise read a non-empty `url` string from the fetched `item`.
3. Use `metadata.path` from `chatRef` first.
4. Otherwise use `metadata.path` from the fetched `item`.
5. Copy `chatRef.type`, `chatRef.id`, and `chatRef.title` into the row input.
6. Infer `targetPlatform` from the selected URL with `platformOfUrl`.

The resulting row contains `externalUrl`, even when the URL is a host-relative route. The name reflects the source-row resolver's input contract rather than implying that every URL is external.

### `readFetchedCardTitle`

`readFetchedCardTitle(item)` returns the first usable value among `item.title` and `item.name`. A value must be a string with non-whitespace content, and the returned value is trimmed.

The helper returns `null` for missing, non-object, empty, or non-string values. It is intended to replace an opaque record identifier with a human-readable title after the fetched row loads. It does not mutate the row or the chat reference.

### `resolveCardDestination`

`resolveCardDestination({ chatRef, item, ctx })` is the compact card-level API:

1. Normalize the reference and fetched row with `recordRowOf`.
2. Resolve the row CTA with `resolveSourceRowCTA`.
3. Return the CTA's `href`, platform, and path.
4. Mark `hostRoute` by testing whether the CTA href is relative.

When the CTA has no `href`, the result is `{ url: null, targetPlatform: null, path, hostRoute: false }`. A document path may still be preserved even when the current row has no link.

### `resolveRecordDestination`

`resolveRecordDestination(row, runtime)` is the full record-navigation API. It performs the same CTA resolution and then calls `navLinkTarget` with the URL, target platform, and current host-route classification.

The navigation decision can change the URL through `linkAddress` and can update the document path through `docPathFor`. The returned `isNewTab` value is therefore the result of the host's navigation policy, not a simple property of the original URL.

The runtime also allows a host to own the relevant page. In that case, a record can remain in the host application rather than being treated as an external destination.

### `hostRecordTarget`

`hostRecordTarget(href, runtime)` handles a host-named record page, such as a device or script page. It invokes the same `navLinkTarget` policy used for source-row destinations, classifies relative URLs as host routes, and returns a `RecordLinkTarget` with no target platform or document path.

This keeps host-specific pages consistent with generic record links without requiring them to manufacture a `SourceRowInput`.

### `recordLinkTargetOf`

`recordLinkTargetOf(destination)` is a nullable adapter. It returns a `RecordLinkTarget` when `destination.url` is truthy and returns `null` otherwise. The helper prevents callers from rendering an anchor for a record that has no destination.

## Resolution Flow

```mermaid
flowchart TD
    Start["Record Reference Arrives"] --> Row["Build Source Row"]
    Row --> RefUrl{{"Reference URL present?"}}
    RefUrl -->|"Yes"| UseRef["Use chatRef.url"]
    RefUrl -->|"No"| ItemUrl["Read item.url"]
    UseRef --> Path["Read document path"]
    ItemUrl --> Path
    Path --> CTA["Resolve Source Row CTA"]
    CTA --> HasHref{{"CTA href present?"}}
    HasHref -->|"No"| NoLink["Return null destination"]
    HasHref -->|"Yes"| Relative["Classify relative host route"]
    Relative --> CardMode{{"Card-only result?"}}
    CardMode -->|"Yes"| CardResult["Return CardDestination"]
    CardMode -->|"No"| Policy["Apply host navigation policy"]
    Policy --> Final["Return RecordDestination"]
```

## URL and Path Precedence

The module uses separate precedence rules for URLs and document paths.

### URL Precedence

The reference URL wins over a fetched row URL:

```text
selectedUrl = chatRef.url ?? item.url
```

The fetched URL is used only when the reference has no URL. This supports bare record references that are resolved after their card row loads, while preserving an authoritative URL already supplied by the chat source.

### Document Path Precedence

The document path follows the same preference order:

```text
selectedPath = chatRef.metadata.path ?? item.metadata.path
```

A path is retained independently from the URL. This is important for records shown again from history, where the reference can carry enough document-tree information to open the host's document viewer even if the fetched row has no URL.

## Navigation Semantics

### Relative Versus Absolute URLs

The CTA href is classified with `isRelativeHref`:

- A relative href is marked as `hostRoute: true`.
- An absolute href is marked as `hostRoute: false`.
- A missing href produces `hostRoute: false` and no link.

The source comments establish the safety invariant: the server supplies absolute URLs, while a relative URL is a route composed by the host. The classification is passed into navigation policy rather than inferred again by each caller.

### New-Tab Decisions

`resolveRecordDestination` uses `navLinkTarget` exactly once for the final destination. The resulting decision drives both the anchor's target behavior and the click router, preventing those paths from disagreeing.

`resolveCardDestination` does not apply this decision and therefore does not expose `isNewTab`. This keeps card-level resolution focused on where a card points, while record anchors use the richer API when they must decide how to open it.

### Host-Owned Pages

A host-owned record page is resolved with `hostRecordTarget`. It uses the same navigation policy as a generic source-row destination, but supplies `null` as the target platform and document path because the host already names the page directly.

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as Chat Surface
    participant Resolver as Destination Resolution
    participant Row as Source Row Resolver
    participant Runtime as Chat Runtime
    participant Policy as Navigation Policy
    participant Anchor as Record Anchor

    Surface->>Resolver: Provide ChatRef and optional item
    Resolver->>Resolver: Build SourceRowInput
    Resolver->>Row: resolveSourceRowCTA(row, context)
    Row-->>Resolver: Return CTA and href
    alt No href
        Resolver-->>Surface: Return nullable destination
    else Href exists
        Resolver->>Runtime: Read host navigation context
        Resolver->>Policy: Apply navLinkTarget
        Policy-->>Resolver: Return address, path, target, and route mode
        Resolver-->>Surface: Return RecordDestination
        Surface->>Anchor: Render resolved link target
    end
```

## Edge Cases and Invariants

### Missing or Invalid Fetched Rows

The URL and title readers accept `unknown` values and first verify that the value is an object. Invalid rows do not throw. A missing row URL falls back to the reference URL, and a missing title returns `null`.

### Empty Strings

`readFetchedCardUrl` ignores empty strings. `readFetchedCardTitle` ignores strings that contain only whitespace and trims usable titles. The destination resolver therefore does not treat an empty fetched value as a valid link or display title.

### Bare Record References

A bare reference can have `url: null`. If its fetched row later provides a URL, `recordRowOf` can resolve the destination without changing the original reference. If neither source provides a URL, the result remains non-linkable.

### Missing CTA

The row resolver may return a CTA without an href. This is a first-class no-link state, not an exception. Callers should use the nullable result from `recordLinkTargetOf` or check `url` before rendering an anchor.

### Document Path Without a URL

The path is preserved in the card destination even when no href exists. Consumers should not assume that `path` implies a clickable URL.

### Consistent Surface Behavior

All record surfaces should use the same destination functions rather than independently concatenating URLs or reimplementing new-tab rules. This is the central invariant of the module.

## Integration Guidance

A typical integration follows this sequence:

1. Obtain the `ChatRef` used to mount the record surface.
2. Pass the fetched record row when one exists.
3. Build or obtain the `SourceRowContext` from the current chat runtime.
4. Use `resolveCardDestination` for a destination-only card decision.
5. Use `resolveRecordDestination` when rendering a record link that needs CTA metadata and tab behavior.
6. Use `hostRecordTarget` for a host-named page.
7. Convert nullable destinations with `recordLinkTargetOf` before rendering an anchor.

The module should remain a pure utility boundary. Fetching, presentation, click handling, and route ownership belong to the calling surface or its host runtime.

## Operational Dependencies

The module relies on these library contracts:

- `ChatRuntime` supplies host navigation state.
- `ChatRef` supplies record identity, type, title, optional URL, and optional metadata path.
- `SourceRowInput` and `SourceRowContext` define the row resolver contract.
- `resolveSourceRowCTA` determines the record CTA and href.
- `platformOfUrl` derives a platform from a URL.
- `isRelativeHref` identifies host-relative routes.
- `navLinkTarget` applies host and external navigation policy.
- `linkAddress` produces the final address.
- `docPathFor` produces the final document path.

These are imported from the OpenFrame frontend core library; Destination Resolution orchestrates them and does not duplicate their policy.

## Testing Considerations

Tests for this module should focus on observable decision boundaries rather than rendering details:

- Reference URL takes precedence over fetched row URL.
- Fetched row URL resolves a bare reference.
- Reference document path takes precedence over fetched row path.
- `title` takes precedence over `name`, with trimming and null handling.
- Missing or malformed rows do not throw.
- A missing CTA href produces a non-link destination.
- Relative CTA hrefs are marked as host routes.
- `resolveRecordDestination` applies navigation policy and returns the resulting new-tab decision.
- `hostRecordTarget` uses the same policy for host-named pages.
- `recordLinkTargetOf` returns `null` for a missing URL.

Because the implementation contains no React or DOM code, these cases can be tested as pure function behavior with controlled row, context, and runtime inputs.

## Summary

Destination Resolution is the common navigation boundary for chat records. It normalizes references and fetched rows, delegates CTA selection to the source-row resolver, preserves document metadata, classifies host routes, and applies one shared navigation policy. Its pure APIs ensure that cards, chips, citations, source rows, and search results can open the same record consistently across normal and embedded host modes.
