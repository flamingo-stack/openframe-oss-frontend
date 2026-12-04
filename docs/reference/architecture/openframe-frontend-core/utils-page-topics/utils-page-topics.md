# Utils Page Topics

The Utils Page Topics module defines the canonical addressing and matching rules for page-scoped content. It turns browser paths into stable topics that can be shared by FAQs, quick actions, assistant surfaces, and other “for this page” experiences. The module is a zero-import utility: server code and browser code can resolve the same topic values without maintaining a route-to-topic registry.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source implementation is available in [`page-topics.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/page-topics.ts).

## Purpose and Scope

Utils Page Topics establishes one vocabulary for four related operations:

- Converting a URL pathname into the page address displayed or stamped by a host.
- Removing an optional host mount, such as `/help-center`, from the topic a page asks for.
- Adding and parsing section anchors.
- Finding the most specific page or section tag that applies to a location.

A topic is either a normalized page path, such as `/devices`, or that path followed by a constrained section anchor, such as `/pricing#ai-token-rates`. Bare words and unrelated tag formats are intentionally not treated as topics.

## Architectural Role

The module sits below page-level providers and presentation components. A provider can use the pure functions here to derive the current page address, request the correct content topic, and select the most specific matching tag. The utility itself has no knowledge of routing libraries, network clients, storage, or UI state.

```mermaid
flowchart TD
    BrowserPath["Browser Path"] --> Address["pageAddressFor"]
    BrowserPath --> PageTopic["pageTopicFor"]
    BrowserPath --> SectionTopic["sectionTopicFor"]
    PageTopic --> TopicQuery["Topic Query"]
    SectionTopic --> TopicQuery
    TopicQuery --> Candidates["topicCandidates"]
    TaggedRows["Tagged Content Rows"] --> Match["topicMatchesPath"]
    Candidates --> Match
    Match --> Deepest["deepestTopic"]
    Deepest --> Surface["FAQ or Quick Action Surface"]
```

The surrounding frontend-core package also exposes page-topic context primitives, including `PageTopicsProvider`, `usePageAddress`, `usePageTopic`, and `usePageTopicStamp`. Those primitives can provide React integration, while Utils Page Topics supplies the path and tag semantics used by the integration.

## Topic Model

### Page Topics

A page topic is a path with these normalization rules:

1. Query strings and hash fragments are removed from the pathname before path comparison.
2. Empty path segments are discarded.
3. Each remaining segment is URI-decoded. If decoding fails, the original segment is retained so address generation does not throw.
4. Segments are lowercased.
5. The result has a leading slash and no trailing slash.
6. An empty result is represented by `/`.

For example, `/Blog/My-Post/?x=1` becomes `/blog/my-post`. A host-mounted page may have a different page address and page topic: `/help-center/roadmap` has the address `/help-center/roadmap`, but with `basePath: '/help-center'` its topic is `/roadmap`.

### Section Topics

A section topic combines a page topic and an anchor using `#`:

```text
/page-topic#section-anchor
```

Section anchors are accepted by `normalizeTopic` only when they begin with a lowercase letter or digit after lowercasing and contain no more than 64 characters from letters, digits, hyphens, and underscores. Section matching is exact: a section tag applies only to the same page and the same anchor.

### Coverage and Specificity

A page tag covers its own page, descendant pages, and sections on those pages. For example, `/blog` covers `/blog` and `/blog/my-post`, while `/` covers only the home page. The home page is deliberately not treated as a parent of every route.

A section tag does not cover a whole page or another section. If a page has both `/blog` and `/blog/my-post` tags, the deeper tag wins for `/blog/my-post`. If no deeper tag exists, the page inherits the nearest applicable ancestor tag.

```mermaid
flowchart LR
    Home["/"] --> Blog["/blog"]
    Blog --> Post["/blog/my-post"]
    Post --> PostSection["/blog/my-post#details"]
    BlogTag["Tag: /blog"] -.-> Blog
    BlogTag -.-> Post
    BlogTag -.-> PostSection
    PostTag["Tag: /blog/my-post"] -.-> Post
    PostTag -.-> PostSection
    SectionTag["Tag: /blog/my-post#details"] -.-> PostSection
```

## Core API

### `PageTopicOptions`

`PageTopicOptions` currently contains one optional property:

- `basePath`: the path under which a host mounts the hub's pages. The mounted prefix is removed when deriving a page topic, but is retained by `pageAddressFor`.

The base path is normalized using the same path rules as a pathname. A base path of `/` behaves as if no mount were configured.

### `pageAddressFor`

`pageAddressFor(pathname)` returns the normalized page address while preserving the host's mount path. It is appropriate for a stamp or display value that should identify the actual page location.

Examples:

| Input | Result |
| --- | --- |
| `/Help-Center/FAQs/?x=1` | `/help-center/faqs` |
| `/devices/` | `/devices` |
| `/` | `/` |

### `pageTopicFor`

`pageTopicFor(pathname, options)` returns the topic requested by a page. When `basePath` is absent, it is the normalized pathname. When the pathname equals the base path, the result is `/`; when the pathname is below the base path, the prefix is removed.

| Pathname | `basePath` | Topic |
| --- | --- | --- |
| `/pricing` | omitted | `/pricing` |
| `/help-center/roadmap` | `/help-center` | `/roadmap` |
| `/help-center` | `/help-center` | `/` |
| `/devices` | `/help-center` | `/devices` |

A path outside the configured mount is left unchanged rather than being forced under the mount.

### `sectionTopicFor`

`sectionTopicFor(pathname, section, options)` derives the page topic first and appends the trimmed, lowercased section string. This helper is intended for callers that already have a known section anchor. Unlike `normalizeTopic`, it does not validate the anchor against the section-anchor pattern.

Callers that accept untrusted or externally stored values should normalize or validate the resulting topic before using it as a tag or query key.

### `splitTopic`

`splitTopic(topic)` separates the first `#` into:

- `page`: the substring before the first hash.
- `section`: the substring after the first hash, or `null` when there is no hash.

It is a structural splitter, not a validator. It does not normalize the page, lowercase the anchor, or reject malformed values.

### `normalizeTopic`

`normalizeTopic(value)` returns a canonical topic or `null`.

Its behavior is deliberately defensive:

- Non-string values return `null`.
- Leading and trailing whitespace is removed.
- Values must begin with `/` according to `isPagePathTopic`.
- Page-only topics are normalized through `pageTopicFor`.
- Section anchors are lowercased and accepted only when they match the section-anchor pattern.
- Invalid anchors and unsupported values return `null`.

Because the page portion is passed through `pageTopicFor`, a value such as `/Blog/My-Post/?x=1` normalizes to `/blog/my-post`.

### `isPagePathTopic`

`isPagePathTopic(tag)` performs the module's lightweight topic-kind check: it returns `true` when the value starts with `/`. It does not establish that the rest of the value is a normalized page path or a valid section topic.

Use `normalizeTopic` when canonical validity is required. Use `isPagePathTopic` when the matching functions need to reject clearly unrelated, bare-word tags.

### `topicMatchesPath`

`topicMatchesPath(tag, place)` determines whether a tag applies to a page or section location.

The matching rules are:

- If either value does not start with `/`, the result is `false`.
- A page tag matches its own page, descendant pages, and sections on those pages.
- The root page tag `/` matches only `/` and does not match every route.
- A section tag matches only when both the page and section are identical.
- A section tag never matches a whole-page location.

The function compares the supplied strings as written after splitting them. It does not call `normalizeTopic`, so callers should pass normalized values when case and encoding consistency matters.

### `topicCandidates`

`topicCandidates(place)` returns the tag values that may apply to a location, ordered from deepest to broadest. For a page it returns the page and its ancestor paths. For a section it returns the complete section topic first, followed by the page and its ancestors.

Examples:

| Place | Candidates |
| --- | --- |
| `/blog/my-post` | `/blog/my-post`, `/blog`, `/` |
| `/blog/my-post#details` | `/blog/my-post#details`, `/blog/my-post`, `/blog`, `/` |
| `/` | `/` |
| `blog` | `[]` |

The function expects the place to already be in topic form. A host should normalize the current location before calling it.

### `deepestTopic`

`deepestTopic(tags, path)` scans an iterable of tags and returns the longest tag that matches the supplied page or section path. It returns `null` when no tag applies.

The length comparison expresses specificity for the module's path-shaped topic format: a more deeply nested page or a section topic has a longer representation than its ancestors. If multiple matching tags have equal length, the first matching tag encountered is retained.

## Page Resolution Flow

The typical page-content lookup flow is:

```mermaid
sequenceDiagram
    participant Page as Page Surface
    participant Topics as Utils Page Topics
    participant Store as Tagged Content Store
    participant Surface as Content Surface
    Page->>Topics: pageTopicFor(pathname, basePath)
    Topics-->>Page: normalized page topic
    Page->>Topics: sectionTopicFor(pathname, anchor, options)
    Topics-->>Page: section topic when needed
    Page->>Topics: topicCandidates(place)
    Topics-->>Page: deepest-first candidate topics
    Page->>Store: query rows by candidate topics
    Store-->>Page: tagged rows
    Page->>Topics: deepestTopic(tags, place)
    Topics-->>Page: most specific matching tag
    Page->>Surface: render resolved content
```

This design lets a list page provide a fallback topic for a record page. A record-specific tag can later override that inherited content without changing route configuration.

## Normalization and Matching Invariants

The following invariants are important when extending or consuming the module:

- Path normalization is segment-aware. Encoded slashes are decoded inside a segment rather than treated as new path separators during the same pass.
- Malformed percent escapes do not cause `pageAddressFor` or `pageTopicFor` to throw.
- The root path is a special case for both normalization and coverage. It is a page, not a universal wildcard.
- Query and hash text in a pathname is discarded by path normalization. A section hash should be represented explicitly through `sectionTopicFor` or a canonical section topic.
- `normalizeTopic` is the validation boundary for values from external data.
- `splitTopic`, `isPagePathTopic`, and `topicMatchesPath` are intentionally low-level and do not fully canonicalize their inputs.
- `topicCandidates` returns `[]` for a non-topic place instead of attempting to reinterpret it.
- `deepestTopic` prefers specificity by string length and preserves first-match behavior for equal-length matches.

## Operational Considerations

### Host Mounts

A host that embeds or mirrors pages under a prefix must pass that prefix consistently to `pageTopicFor` and `sectionTopicFor`. The address and topic are intentionally different in this case: the address identifies the host-visible route, while the topic identifies the mirrored hub page.

### Stored Tags

Tags should be written in canonical topic form. Before persisting or querying a tag supplied by an administrator or content system, use `normalizeTopic` and reject `null`. This prevents malformed anchors, inconsistent casing, and non-path labels from entering the topic index.

### Section Compatibility

Section anchors should be stable identifiers rather than display text. Renaming an anchor changes the topic and therefore changes which tagged content is selected. The accepted alphabet and 64-character limit also make topics suitable for URL fragments and simple indexed lookups.

### Server and Browser Consistency

Because the module contains pure functions and no runtime-specific imports, the same normalization and matching behavior can be used during server rendering, browser hydration, and client-side navigation. This avoids discrepancies where a server-selected FAQ differs from the client-selected quick action.

## Testing Guidance

Tests for Utils Page Topics should cover at least these cases:

- Uppercase paths, trailing slashes, query strings, and encoded path segments.
- Malformed percent-encoded segments and the guarantee that normalization does not throw.
- Root-page behavior and the fact that `/` does not match `/devices`.
- Mounted pages at the mount root, below the mount, and outside the mount.
- Valid, invalid, mixed-case, overlong, and whitespace-padded section anchors.
- Exact section matching versus page-level inheritance.
- Candidate ordering from a deeply nested page or section to the root.
- Inheritance from a list-page tag and replacement by a deeper record-page tag.
- `deepestTopic` behavior with generators or other iterables and equal-length matches.

## Related Frontend-Core Concepts

The module is part of the frontend-core utility layer and complements, rather than replaces, the page-topic context layer:

- `PageTopicsProvider` can expose resolved topic information to component trees.
- `usePageAddress` can represent the normalized host-visible address.
- `usePageTopic` can represent the topic after a host mount is removed.
- `usePageTopicStamp` can expose a topic value suitable for content tagging or diagnostics.
- `PageTopicLabel` can present page-topic metadata in the UI.

These concepts are listed in the provided module tree. Their implementation details belong to their respective frontend-core modules; this document focuses on the pure addressing and matching rules in Utils Page Topics.

## Source And Artifact Ownership

- Runtime source: [`page-topics.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/page-topics.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consuming application: OpenFrame OSS Frontend

Changes to the canonical topic contract should be coordinated with every producer of page tags and every surface that queries them. A change to normalization or anchor validation can alter content visibility even when route declarations remain unchanged.
