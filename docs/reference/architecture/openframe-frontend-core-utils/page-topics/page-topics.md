# Page Topics

The Page Topics module defines the canonical topic vocabulary used to associate pages and page sections with contextual content such as FAQs, quick actions, and assistant prompts. It is a small, dependency-free utility module from the OpenFrame Frontend Core library, consumed by the OpenFrame OSS Frontend application.

The module turns browser or server paths into stable topic strings, accounts for applications that mount hub pages below a host prefix, and resolves the most specific matching topic for a page.

**Source:** [Page Topics implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/page-topics.ts) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

Page Topics provides one shared addressing rule for every surface that offers content “for this page.” Instead of maintaining a separate route-to-topic map, content records are tagged with the path of the page they describe.

The module supports two kinds of topics:

- **Page topics**, such as `/pricing` or `/blog/my-post`.
- **Section topics**, such as `/pricing#ai-token-rates`, combining a page path with an anchor.

A page topic can cover the page itself and descendants. A section topic is exact and covers only the same page and anchor. The matching algorithm prefers the deepest available page tag, allowing a general list-page tag to act as a fallback for an untagged detail page.

## Architecture Overview

Page Topics is a leaf utility. It has no imports and contains all normalization, validation, addressing, and matching rules locally. The application receives the utility through the pinned OpenFrame Frontend Core package dependency.

```mermaid
flowchart LR
    Host["OpenFrame OSS Frontend host"] --> Core["OpenFrame Frontend Core artifact"]
    Core --> Topics["Page Topics utility"]
    Topics --> Address["Canonical page address"]
    Topics --> Query["Page and section topic queries"]
    Query --> Content["FAQs, quick actions, assistant context"]
    Tags["Content tags"] --> Query
```

The utility is published as part of `@flamingo-stack/openframe-frontend-core`. The repository ecosystem records the consumed package as the prerelease artifact at version `0.0.1124`. The module is therefore library code executed by the frontend rather than an application-owned routing service.

## Topic Model

### Canonical Page Paths

A canonical page path has these properties:

- It begins with `/`.
- Query strings and hash fragments are removed before path normalization.
- Empty path segments are removed.
- Percent-encoded segments are decoded when possible.
- Each segment is lowercased.
- Trailing slashes are removed.
- An empty path becomes `/`.

For example, `/Blog/My-Post/?x=1` becomes `/blog/my-post`. Malformed percent escapes do not throw; the affected segment is retained as written and then lowercased.

### Host Mounts and Hub Topics

`pageAddressFor` returns the normalized address while preserving the host mount. `pageTopicFor` returns the topic that the mounted hub page asks for.

With `basePath: '/help-center'`:

| Input path | Page address | Page topic |
| --- | --- | --- |
| `/help-center` | `/help-center` | `/` |
| `/help-center/roadmap` | `/help-center/roadmap` | `/roadmap` |
| `/devices` | `/devices` | `/devices` |

A path outside the configured mount is not rewritten. The mount is removed only when the normalized path is exactly the base path or is beneath it.

### Page and Section Topics

`sectionTopicFor` appends a trimmed, lowercased section string to the page topic. It is intended for known anchors, for example `/pricing#ai-token-rates`.

`normalizeTopic` is the validation boundary for untrusted or persisted tag values. It:

1. Rejects non-string values.
2. Trims surrounding whitespace.
3. Requires a value to begin with `/`.
4. Separates the page and optional section at the first `#`.
5. Normalizes the page through `pageTopicFor` using default mount behavior.
6. Accepts section anchors only when they start with a lowercase letter or digit and contain no more than 64 characters from `a-z`, `0-9`, `_`, and `-`.

`sectionTopicFor` itself does not apply the section-anchor regular expression. Callers that accept external or stored values should use `normalizeTopic` when validation is required.

## Component Responsibilities

| Component | Responsibility | Result |
| --- | --- | --- |
| `PageTopicOptions` | Describes the optional host mount | `basePath?: string` |
| `pageAddressFor` | Normalizes a host-visible pathname | Canonical path including any mount |
| `pageTopicFor` | Converts a pathname into the hub topic space | Canonical page topic |
| `sectionTopicFor` | Adds an anchor to a page topic | Page topic with `#section` |
| `splitTopic` | Separates page and section portions | `{ page, section }` |
| `isPagePathTopic` | Performs the lightweight topic-prefix check | Boolean based on a leading `/` |
| `normalizeTopic` | Validates and canonicalizes a topic value | Canonical topic or `null` |
| `topicMatchesPath` | Tests whether a tag applies to a place | Boolean |
| `topicCandidates` | Builds lookup keys from most specific to broadest | Ordered topic array |
| `deepestTopic` | Selects the longest matching tag | Matching tag or `null` |

## Data Flow

The same functions can run during a server read and in the browser. This avoids separate topic logic for initial rendering, hydration, client navigation, and interactive content queries.

```mermaid
flowchart TD
    Path["Browser or server pathname"] --> AddressFn["pageAddressFor"]
    Path --> TopicFn["pageTopicFor"]
    Mount["Optional basePath"] --> TopicFn
    TopicFn --> PageTopic["Canonical page topic"]
    PageTopic --> SectionFn["sectionTopicFor when an anchor is selected"]
    SectionFn --> SectionTopic["Canonical section topic"]
    PageTopic --> Candidates["topicCandidates"]
    SectionTopic --> Candidates
    Candidates --> Lookup["Content lookup"]
    Stored["Stored tag"] --> Normalize["normalizeTopic"]
    Normalize --> Valid["Validated topic"]
    Valid --> Match["topicMatchesPath"]
    Lookup --> Match
    Match --> Deepest["deepestTopic"]
    Deepest --> Result["Most specific applicable content"]
```

## Matching Semantics

### Page Tags

A page tag covers:

- The page named by the tag.
- Descendant pages below that path.
- All sections of those pages.

For example, `/blog` matches `/blog` and `/blog/my-post`, but not `/blogger`. The boundary slash prevents prefix collisions.

The root tag `/` is special: it covers only the home page `/`, not every page beneath it. This prevents a home-page tag from unexpectedly becoming a global fallback.

### Section Tags

A tag containing an anchor matches only when both the page and section are identical. A section tag does not inherit to child pages and does not match a page without a section.

A page tag still covers the page's sections and the sections of descendant pages. Thus a page-level record can be used as a fallback when no exact section tag exists.

### Deepest Match

`deepestTopic` iterates over the supplied tags and keeps the matching tag with the greatest string length. In normal canonical topic data, this selects the most specific page or section tag. It returns `null` when no tag matches.

Because matching functions compare their inputs as supplied, callers should normalize topic values and the requested place consistently before matching. `topicCandidates` is designed for hosts that first normalize the requested place and then query from the most specific candidate outward.

## Lookup Strategy

`topicCandidates` produces the lookup order expected by a content host:

- For `/blog/my-post`, it returns `/blog/my-post`, `/blog`, then `/`.
- For `/pricing#ai-token-rates`, it returns the exact section first, followed by `/pricing`, then `/`.
- For `/`, it returns only `/`.
- For a value that does not begin with `/`, it returns `[]`.

This ordering lets a data source use exact section content first, then page content, then ancestor-page content. `deepestTopic` provides the equivalent selection operation when all tags are already available in memory.

```mermaid
flowchart TD
    Place["Requested place"] --> CandidateFn["topicCandidates"]
    CandidateFn --> Exact["Exact section or page"]
    Exact -->|"No result"| Parent["Nearest parent page"]
    Parent -->|"No result"| Ancestor["Broader ancestor"]
    Ancestor -->|"No result"| Home["Home page fallback"]
    Exact -->|"Result"| Selected["Selected content"]
    Parent -->|"Result"| Selected
    Ancestor -->|"Result"| Selected
    Home -->|"Result"| Selected
```

## Process Flows

### Resolving a Page Topic

```mermaid
flowchart TD
    Start["Receive pathname"] --> NormalizePath["Normalize path"]
    NormalizePath --> HasBase{{"basePath configured?"}}
    HasBase -->|"No"| UsePath["Use normalized path"]
    HasBase -->|"Yes"| AtBase{{"Path equals mount?"}}
    AtBase -->|"Yes"| Home["Use /"]
    AtBase -->|"No"| UnderBase{{"Path is under mount?"}}
    UnderBase -->|"Yes"| Strip["Remove mount prefix"]
    UnderBase -->|"No"| UsePath
    Strip --> Topic["Return page topic"]
    UsePath --> Topic
    Home --> Topic
```

### Validating a Stored Topic

```mermaid
flowchart TD
    Value["Candidate value"] --> StringCheck{{"Is it a string?"}}
    StringCheck -->|"No"| Reject["Return null"]
    StringCheck -->|"Yes"| Trim["Trim whitespace"]
    Trim --> PathCheck{{"Starts with /?"}}
    PathCheck -->|"No"| Reject
    PathCheck -->|"Yes"| Split["Split page and optional section"]
    Split --> PageNormalize["Normalize page topic"]
    PageNormalize --> HasSection{{"Section present?"}}
    HasSection -->|"No"| AcceptPage["Return page topic"]
    HasSection -->|"Yes"| AnchorCheck{{"Anchor matches allowed pattern?"}}
    AnchorCheck -->|"No"| Reject
    AnchorCheck -->|"Yes"| AcceptSection["Return page topic and anchor"]
```

## API Reference

### `PageTopicOptions`

```typescript
interface PageTopicOptions {
  basePath?: string;
}
```

`basePath` identifies the path under which a host mounts hub pages. It is normalized using the same path rules as a pathname.

### `pageAddressFor(pathname)`

Returns the normalized host-visible path. It removes query and hash portions and canonicalizes path segments, but does not remove a host mount.

### `pageTopicFor(pathname, options?)`

Returns the canonical page topic. With no mount, this is the normalized pathname. With a mount, the mount itself maps to `/` and descendants have the mount prefix removed.

### `sectionTopicFor(pathname, section, options?)`

Returns the page topic followed by `#` and the trimmed, lowercased section value. Use this for known section identifiers; use `normalizeTopic` to validate arbitrary input.

### `splitTopic(topic)`

Splits at the first `#`. A page-only value returns a `null` section. The function does not normalize or validate the input.

### `normalizeTopic(value)`

Returns a canonical page or section topic, or `null` for an invalid value. This is the appropriate boundary for data loaded from APIs, content stores, or user-controlled locations.

### `topicMatchesPath(tag, place)`

Returns `true` when a topic tag applies to a page or section place. Invalid non-path values match nothing. Page tags use ancestor coverage; section tags require exact page and anchor equality.

### `topicCandidates(place)`

Returns ordered lookup candidates from the exact place toward its page ancestors. Invalid non-path values produce an empty array.

### `deepestTopic(tags, path)`

Returns the longest matching tag from an iterable, or `null`. It is useful when tags are already materialized and a separate ordered lookup is unnecessary.

## Usage Examples

### Normalize a Mounted Page

```typescript
const address = pageAddressFor('/Help-Center/Roadmap/?view=active');
// '/help-center/roadmap'

const topic = pageTopicFor('/Help-Center/Roadmap/?view=active', {
  basePath: '/help-center',
});
// '/roadmap'
```

### Build a Section Topic

```typescript
const topic = sectionTopicFor('/pricing', ' AI-Token-Rates ');
// '/pricing#ai-token-rates'
```

### Validate and Match Content Tags

```typescript
const tag = normalizeTopic('/blog/My-Post/');
// '/blog/my-post'

const appliesToDetail = tag !== null && topicMatchesPath(tag, '/blog/my-post');
// true

const candidates = topicCandidates('/blog/my-post#comments');
// ['/blog/my-post#comments', '/blog/my-post', '/blog', '/']
```

### Select the Most Specific Tag

```typescript
const selected = deepestTopic(
  ['/blog', '/blog/my-post', '/'],
  '/blog/my-post',
);
// '/blog/my-post'
```

## Integration Guidance

- Use `pageAddressFor` when displaying or recording the host-visible page address.
- Use `pageTopicFor` for content lookup keys and tags when a host mount may exist.
- Pass the same `basePath` configuration wherever mounted pages resolve topics.
- Normalize externally sourced tags before matching or persisting them.
- Prefer `topicCandidates` for ordered data-source queries and `deepestTopic` for in-memory tag selection.
- Treat `/` as home-only, not as a global topic.
- Keep section anchors within the documented lowercase identifier convention.
- Do not introduce a second route-to-topic map; the page path is the canonical identity.

## Edge Cases and Invariants

- Query strings and fragments in a pathname are discarded by path normalization.
- Trailing slashes do not create distinct page topics.
- Percent-decoding is best effort and never throws for malformed escapes.
- The root page is represented by `/`.
- A mount path is removed only for the mount itself and descendants beneath it.
- A similarly prefixed path outside the mount, such as `/help-centerish`, is not rewritten.
- Page coverage is segment-aware, so `/blog` does not cover `/blogger`.
- Section matching is exact and case-normalized only when the topic is validated or constructed through the public normalization helpers.
- Invalid non-path tags are inert: they match no place, including themselves.

## Testing Considerations

Tests for consumers of Page Topics should cover both canonical output and fallback behavior:

1. Mixed case, trailing slashes, query strings, hashes, and encoded path segments.
2. The home page and a mounted hub root.
3. Descendant paths inside and outside a mount.
4. Parent-page coverage and segment-boundary behavior.
5. Exact section matching and page-level fallback for sections.
6. Invalid values, malformed escapes, and invalid section anchors.
7. Candidate ordering from an exact section through ancestor pages.
8. Ties or duplicate tags supplied to `deepestTopic`.

## Runtime and Dependency Context

Page Topics is supplied by the OpenFrame Frontend Core library consumed by this application. Its implementation is a zero-import leaf, so it does not depend on the NATS client, UI components, hooks, schemas, or application state. Its inputs and outputs are plain strings and a small options interface, which makes it suitable for server-side reads, browser navigation, and shared content-query code.
