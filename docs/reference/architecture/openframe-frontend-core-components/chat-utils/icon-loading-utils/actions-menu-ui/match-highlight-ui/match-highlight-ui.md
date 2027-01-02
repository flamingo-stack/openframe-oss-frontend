# Match Highlight Ui

The Match Highlight Ui module provides a small, stateless React rendering helper for emphasizing the portion of a search-result label that matches a person's typed query. It is implemented by the OpenFrame Frontend Core library and is consumed by applications in the OpenFrame OSS Frontend ecosystem.

The component preserves the original result text, performs a case-insensitive prefix-oriented match, and wraps only the matching characters in a bold, primary-text span. It is suitable for filtered menus, pickers, and similar list controls where the typed prefix should remain visually discoverable.

## Purpose and Scope

Match Highlight Ui addresses one presentation concern: displaying a text value with a highlighted query match. It does not perform filtering, rank results, manage input state, or fetch data. The caller owns the query and decides which result rows are rendered.

Its matching policy is intentionally narrower than a general substring search:

- A match is accepted when the text begins with the normalized query.
- Otherwise, a match is accepted when the query begins immediately after whitespace, `/`, or `-`.
- Matching is case-insensitive.
- The displayed text keeps its original casing and punctuation.
- Leading and trailing whitespace in the query are ignored.
- An empty or unmatched query returns the original text without an added span.

## Ownership and Runtime Context

The implementation comes from the `@flamingo-stack/openframe-frontend-core` artifact used by the OpenFrame OSS Frontend application. The source is maintained in the OpenFrame OSS Library repository:

[Match Highlight Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/match-highlight.tsx)

The component is part of the shared UI component layer rather than an application-specific search feature. Any caller that supplies a text value and query can use the same rendering and matching behavior.

## Architecture Overview

Match Highlight Ui has no internal state or service boundary. A parent supplies the current result text and query, the component normalizes the query, and the renderer returns either the unchanged string or a fragment containing one styled match span.

```mermaid
flowchart LR
    Caller["Search Result Caller"] -->|"text and query"| MatchHighlight["MatchHighlight"]
    MatchHighlight --> MatchStart["matchStart matching helper"]
    MatchStart --> Decision{{"Match found?"}}
    Decision -->|"No"| Plain["Original text"]
    Decision -->|"Yes"| Fragment["React fragment"]
    Fragment --> Prefix["Unmatched prefix"]
    Fragment --> Highlight["Bold primary-text span"]
    Fragment --> Suffix["Unmatched suffix"]
```

### Component Boundary

The public component is `MatchHighlight`. The `matchStart` function is a private implementation helper used to locate the start index of the match. The component returns a `ReactNode`, which allows the no-match path to return a plain string and the match path to return composed React content.

The implementation has no child module, context, hook, event handler, asynchronous operation, or external data dependency. Its only imported type is `ReactNode` from React.

## Public API

The component accepts a single props object with two required string properties:

| Property | Type | Description |
|---|---|---|
| `text` | `string` | The complete result label or text to render. |
| `query` | `string` | The text typed by the user. It is trimmed and lowercased before matching. |

The effective signature is:

```typescript
function MatchHighlight(props: {
  text: string;
  query: string;
}): ReactNode;
```

The component does not expose configuration for matching delimiters, styling, case sensitivity, or the highlight element. Those behaviors are fixed by the shared implementation.

## Matching and Rendering Flow

The processing sequence is synchronous and deterministic:

1. Trim the query and convert it to lowercase, producing `typed`.
2. If `typed` is empty, skip matching.
3. Otherwise, call `matchStart(text, typed)`.
4. Check whether the returned index is negative.
5. For a negative index, return `text` unchanged.
6. For a non-negative index, split the original text into a prefix, matching segment, and suffix.
7. Render the matching segment inside a `span` with `font-bold text-ods-text-primary`.

```mermaid
flowchart TD
    Start["Receive text and query"] --> Normalize["Trim and lowercase query"]
    Normalize --> Empty{{"Query empty?"}}
    Empty -->|"Yes"| ReturnText["Return original text"]
    Empty -->|"No"| Locate["Locate text prefix or word-prefix match"]
    Locate --> Found{{"Match index is non-negative?"}}
    Found -->|"No"| ReturnText
    Found -->|"Yes"| Split["Split text into prefix, match, and suffix"]
    Split --> Render["Render match with bold primary-text styling"]
```

### Match Location Rules

`matchStart` first lowercases the complete text. It then checks whether the lowercased text starts with the normalized query. This gives an index of `0` for a match at the beginning of the label.

If the text does not begin with the query, the helper escapes regular-expression metacharacters in the query and searches for the query immediately following one of these delimiters:

- Whitespace, represented by `\\s`.
- A forward slash, `/`.
- A hyphen, `-`.

The delimiter itself is not included in the returned match index. Consequently, a query can highlight the beginning of a later word or path-like segment while leaving its separator untouched.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Component as "MatchHighlight"
    participant Helper as "matchStart"
    participant Renderer as "React renderer"
    Caller->>Component: "Pass text and query"
    Component->>Component: "Trim and lowercase query"
    Component->>Helper: "Find start index"
    Helper-->>Component: "Index or -1"
    alt "No match or empty query"
        Component-->>Renderer: "Original text"
    else "Match found"
        Component-->>Renderer: "Prefix, styled match, and suffix"
    end
```

## Component Interaction

The component is designed to sit below a search or filtering control. The parent typically performs filtering and then passes the same query into each visible row. Match Highlight Ui does not need to know how the query was produced or what data structure owns the result.

```mermaid
flowchart TD
    Input["User query input"] --> Filter["Caller filters result collection"]
    Filter --> Row["Result row renders label"]
    Row --> HighlightCall["MatchHighlight text and query"]
    HighlightCall --> Label["Label with optional highlighted prefix"]
```

This separation keeps responsibilities clear:

- The input control owns user interaction.
- The filtering layer owns result inclusion.
- The result row owns layout and surrounding metadata.
- Match Highlight Ui owns only match detection and inline emphasis.

## Styling Behavior

When a match is found, only the matching characters receive the following class names:

```text
font-bold text-ods-text-primary
```

The prefix and suffix are returned as ordinary text nodes, so their existing surrounding styles continue to apply. The component does not add a wrapper around the entire label and does not alter the text content.

Because the matching span is generated only for a successful match, an unchanged result has no additional element introduced by this component. Styling outside the component can therefore treat the no-match and match cases as the same logical label.

## Edge Cases and Examples

The examples below describe the behavior of the implementation. The highlighted portion represents the text rendered in the styled span.

| Text | Query | Result |
|---|---|---|
| `Customers` | `cus` | **Cus**tomers |
| `OpenFrame / Devices` | `dev` | OpenFrame / **Dev**ices |
| `billing-settings` | `set` | billing-**set**tings |
| `Ticket Search` | `  sea  ` | Ticket **Sea**rch |
| `Knowledge Base` | `xyz` | Knowledge Base |
| `OpenFrame` | empty query | OpenFrame |

The component preserves original casing. For example, a query of `dev` can match `Devices`, but the rendered match remains `Dev` rather than being converted to lowercase.

The query is escaped before it is inserted into the regular expression used for non-initial matches. Characters such as `.`, `+`, `*`, `?`, parentheses, brackets, and backslashes are therefore treated as literal query characters rather than regular-expression operators.

## Performance Characteristics

The implementation performs a small amount of synchronous string processing for each rendered result:

- Lowercase conversion of the full text for matching.
- Query normalization and regular-expression escaping.
- A prefix check followed, when needed, by one regular-expression search.
- At most three text segments in the match case.

It does not allocate application state, subscribe to updates, perform I/O, or schedule work. In a large result list, callers remain responsible for controlling the number of rendered rows and for avoiding unnecessary parent re-renders where appropriate.

## Integration Guidance

Use Match Highlight Ui when:

- A list is already filtered by a typed query.
- The label should remain readable in its original form.
- The matching behavior should prefer the beginning of the label or a word-like segment after a supported delimiter.
- Shared OpenFrame text styling should be used without duplicating markup.

Do not use it as a general-purpose substring highlighter when matches may occur in the middle of arbitrary words. It intentionally highlights only a text prefix or a prefix after whitespace, `/`, or `-`.

A caller should pass the same query used for filtering so that the visible emphasis corresponds to the result set. If a caller needs different delimiters, fuzzy matching, multiple highlighted ranges, or custom styling, that behavior must be implemented outside this component or supplied by another component.

## Testing Considerations

Tests or manual verification should cover:

- A match at index `0`.
- A match after whitespace.
- A match after `/`.
- A match after `-`.
- Case-insensitive matching with original-case output.
- Leading and trailing query whitespace.
- Empty queries.
- Queries containing regular-expression metacharacters.
- Unmatched queries.
- Text in which the query appears only in the middle of a word, which should not be highlighted unless it also begins after a supported delimiter.

The most important observable contract is that no-match and empty-query cases return the original text, while successful matches preserve the complete text and add emphasis only around the matched characters.

## Dependency Summary

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend application"] -->|"uses"| Artifact["openframe-frontend-core artifact"]
    Artifact --> Component["MatchHighlight component"]
    Component --> React["ReactNode type"]
    Component --> Styles["ODS text utility classes"]
```

The component is supplied by the `@flamingo-stack/openframe-frontend-core` package. At runtime, its behavior is limited to React rendering and class-name application; it does not call the NATS, chat, API, or data-access modules listed elsewhere in the broader module tree.

## Maintenance Notes

Keep the following invariants intact when changing the implementation:

- Normalize only the query for matching; preserve the original `text` for output.
- Escape the query before constructing the regular expression.
- Keep supported boundary characters explicit so filtering and highlighting remain predictable.
- Avoid adding state or data fetching to this presentation helper.
- Preserve the no-match behavior of returning the original text.
- Apply emphasis only to the matched query-length slice.
