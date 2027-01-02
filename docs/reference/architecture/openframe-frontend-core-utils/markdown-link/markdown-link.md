# Markdown Link

The Markdown Link module provides a server-safe, framework-independent representation and formatting layer for links edited in Markdown content. It lets an editor discover the link surrounding a selection, expose the link as editable fields, preserve supported authored SEO attributes, and serialize the result back to either Markdown or an HTML anchor.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). The OpenFrame OSS Frontend consumes that package at the pinned preview version `0.0.1124`.

## Purpose and Scope

Markdown Link solves the mismatch between two link representations:

- Followed links use Markdown syntax such as `[OpenFrame](https://openframe.ai)`.
- Links with authored SEO attributes use an HTML anchor because Markdown has no standard attribute syntax, for example `<a href="https://example.com" rel="sponsored">Example</a>`.

The module reads both representations but only emits HTML when an authored `rel` token is present. A link with no authored SEO tokens remains Markdown. This preserves existing content instead of rewriting it unless an editor changes the link.

The implementation is deliberately independent of React and the browser DOM. It can therefore be used by editor logic, server-side rendering, content processing, and other TypeScript code that needs consistent link semantics.

## Architecture Overview

The module has three logical layers:

1. **Rel-token normalization** — filters and orders the SEO tokens that the author is allowed to control.
2. **Selection parsing** — searches Markdown and HTML-anchor syntax to identify the link containing a selection or caret.
3. **Serialization** — escapes values and chooses Markdown or HTML output based on the normalized authored tokens.

```mermaid
flowchart TD
    EditorInput["Editor Text and Selection"] --> SelectionParser["findMarkdownLinkAt"]
    SelectionParser --> MarkdownParser["Markdown Link Parser"]
    SelectionParser --> HtmlParser["HTML Anchor Parser"]
    MarkdownParser --> LinkFields["MarkdownLinkFields"]
    HtmlParser --> LinkFields
    LinkFields --> RelHelpers["authoredRelTokens and isNofollowRel"]
    LinkFields --> Formatter["formatMarkdownLink"]
    RelHelpers --> RendererRel["renderedLinkRel"]
    Formatter --> StoredContent["Serialized Link Content"]
    RendererRel --> RenderedAnchor["Renderer rel Attribute"]
```

## Public Types and Functions

### Authored Rel Tokens

The module recognizes exactly three author-controlled SEO tokens:

- `nofollow` asks search engines not to follow the link.
- `ugc` identifies user-generated content.
- `sponsored` identifies advertising or sponsored placement.

`authoredRelTokens` accepts a whitespace-delimited string, an array of strings, `null`, or `undefined`. It lowercases and trims the supplied values, removes duplicates through a set, discards unsupported tokens, and returns the supported tokens in the module's canonical order:

```typescript
const AUTHORED_LINK_REL_TOKENS = ['nofollow', 'ugc', 'sponsored'] as const

authoredRelTokens('SPONSORED nofollow external')
// ['nofollow', 'sponsored']
```

The public `AuthoredLinkRel` type is the union of the three accepted token values. This keeps editor state and serialized output limited to the rel values the module understands.

### `isNofollowRel`

`isNofollowRel(rel)` is a convenience predicate. It uses the same normalization as `authoredRelTokens` and returns `true` only when the normalized result contains `nofollow`.

Because unsupported values are ignored, an input containing only unrelated rel tokens returns `false`.

### `renderedLinkRel`

`renderedLinkRel(authoredRel, opensInNewTab)` produces the `rel` value intended for a rendered link:

1. Keep supported authored SEO tokens in canonical order.
2. Append `noopener noreferrer` when the link opens in a new tab.
3. Return the tokens separated by spaces.
4. Return `undefined` when neither authored tokens nor new-tab protection is required.

The function does not treat `noopener` or `noreferrer` as authored SEO state. Those values are renderer-added safety tokens controlled by `opensInNewTab`.

```typescript
renderedLinkRel(['sponsored'], true)
// 'sponsored noopener noreferrer'

renderedLinkRel(undefined, false)
// undefined
```

### `MarkdownLinkFields`

`MarkdownLinkFields` is the editable link model:

```typescript
interface MarkdownLinkFields {
  text: string
  url: string
  rel: AuthoredLinkRel[]
}
```

The `rel` array is empty for a followed link. It contains only normalized authored SEO tokens, not renderer-added new-tab tokens.

### `MarkdownLinkMatch`

`MarkdownLinkMatch` extends `MarkdownLinkFields` with the source range occupied by the complete link:

```typescript
interface MarkdownLinkMatch extends MarkdownLinkFields {
  start: number
  end: number
}
```

The range uses JavaScript string offsets. `start` is inclusive and `end` is exclusive, so the original link text is available as `text.slice(start, end)`.

### `findMarkdownLinkAt`

`findMarkdownLinkAt(text, selectionStart, selectionEnd?)` returns the link containing the entire selection, or `null` when no supported link contains it.

Important selection rules:

- The two selection offsets are normalized with `Math.min` and `Math.max`, so reversed selections are supported.
- Omitting `selectionEnd` treats the input as a caret position.
- A caret counts when it touches the link boundary because containment is inclusive at both ends.
- The complete selection must fit inside one link. A selection spanning only part of a link and outside content does not match.
- HTML anchors are checked before Markdown links.

### `formatMarkdownLink`

`formatMarkdownLink({ text, url, rel })` serializes editable link fields:

- If `rel` contains no supported authored token, it returns Markdown.
- If `rel` contains one or more supported tokens, it returns an HTML anchor with a normalized `rel` attribute.
- If `text` is empty, the URL becomes the visible label.

The formatter escapes the label and URL for the selected representation. It does not add new-tab behavior because that decision belongs to the renderer and `renderedLinkRel`.

## Input Recognition

### Markdown Links

The Markdown recognizer accepts inline links in these forms:

```text
[OpenFrame](https://openframe.ai)
[OpenFrame](<https://openframe.ai/path with spaces> "OpenFrame")
```

Its intended matching behavior is:

- It requires a link label in square brackets followed by a destination in parentheses.
- It excludes image syntax by rejecting a preceding exclamation mark.
- It accepts escaped characters in link text, including escaped brackets.
- It allows optional whitespace around the destination.
- It accepts an optional double-quoted title.
- It captures the destination up to whitespace or a closing parenthesis.

Markdown links always return an empty `rel` array because the Markdown form has no authored rel attribute in this module's format.

### HTML Anchors

The HTML recognizer accepts one anchor at a time and reads its attributes and text. Attribute names are case-insensitive, and `href` and `rel` values may use double quotes, single quotes, or unquoted values.

The parser decodes these entities in the extracted text, URL, and rel attribute:

- `&quot;`
- `&#39;`
- `&lt;`
- `&gt;`
- `&amp;`

The first closing anchor marker terminates the match. Nested anchors are not treated as valid nested structures, consistent with HTML's prohibition on nested anchors.

The parser does not attempt to build a general HTML document model. It is a focused recognizer for the stored anchor form used by the editor and sanitizer pipeline.

## Escaping and Serialization Rules

### Markdown Output

Before Markdown serialization, the formatter:

- Escapes backslashes, opening brackets, closing brackets, and less-than signs in the visible label.
- Percent-encodes whitespace in the URL.
- Percent-encodes opening and closing parentheses in the URL.
- Uses the URL as the label when the supplied text is empty.

These rules prevent the label from closing the Markdown link early and prevent URL characters from changing the link's structural delimiters.

### HTML Output

When authored rel tokens are present, the formatter emits an anchor and escapes:

- Ampersands, quotes, less-than signs, and greater-than signs in the `href` attribute.
- Ampersands, less-than signs, and greater-than signs in the visible text.

Only normalized authored tokens are emitted in `rel`, in canonical order. Unsupported input tokens are not copied into the stored output.

The function is a serializer, not a sanitizer. Consumers should continue to apply the repository's content sanitization policy when rendering authored content.

## Link Editing Flow

The typical editor interaction is selection-driven:

```mermaid
sequenceDiagram
    participant User as "User"
    participant Editor as "Markdown Editor"
    participant LinkModule as "Markdown Link"
    participant Store as "Content Store"
    User->>Editor: "Select link text or place caret"
    Editor->>LinkModule: "findMarkdownLinkAt(text, start, end)"
    LinkModule-->>Editor: "MarkdownLinkMatch or null"
    User->>Editor: "Edit label, URL, or authored rel"
    Editor->>LinkModule: "formatMarkdownLink(fields)"
    LinkModule-->>Editor: "Markdown or HTML anchor"
    Editor->>Store: "Persist changed content"
```

The parser returns the original range, allowing the editor to replace exactly the matched source segment rather than reconstructing surrounding content. If no link is found, the editor can leave the selection unchanged or open a create-link flow without relying on this module to invent a range.

## Serialization Decision Flow

```mermaid
flowchart TD
    Fields["MarkdownLinkFields"] --> HasRel{{"Supported authored rel tokens?"}}
    HasRel -->|"No"| MarkdownLabel["Escape Markdown label"]
    MarkdownLabel --> MarkdownUrl["Encode whitespace and parentheses in URL"]
    MarkdownUrl --> MarkdownResult["Return [label](url)"]
    HasRel -->|"Yes"| HtmlHref["Escape href attribute"]
    HtmlHref --> HtmlText["Escape anchor text"]
    HtmlText --> RelOrder["Normalize and order rel tokens"]
    RelOrder --> HtmlResult["Return HTML anchor"]
```

## Component Interaction and Responsibilities

| Component | Responsibility | Key invariant |
| --- | --- | --- |
| `authoredRelTokens` | Normalize author-controlled rel values | Output contains only `nofollow`, `ugc`, and `sponsored` in canonical order |
| `isNofollowRel` | Query normalized SEO state | `true` only when `nofollow` survives normalization |
| `renderedLinkRel` | Combine authored SEO state with renderer safety state | `noopener noreferrer` is added only for a new-tab link |
| `findMarkdownLinkAt` | Locate and decode a link around a selection | The complete selection must be contained by the returned range |
| `formatMarkdownLink` | Escape and serialize link fields | Authored rel state selects HTML, otherwise Markdown |
| `MarkdownLinkFields` | Represent editable fields | `rel` contains authored tokens only |
| `MarkdownLinkMatch` | Represent fields plus source location | `start` and `end` identify the full source link |

## Integration Boundaries

The Markdown Link module sits between editor state and content rendering:

```mermaid
flowchart LR
    Editor["Markdown Editor"] -->|"selection and source text"| Discovery["findMarkdownLinkAt"]
    Discovery -->|"editable fields"| Dialog["Link Editing Dialog"]
    Dialog -->|"updated fields"| Format["formatMarkdownLink"]
    Format -->|"stored Markdown or anchor"| Content["Persisted Content"]
    Content -->|"rendered link state"| Rel["renderedLinkRel"]
    Rel -->|"rel attribute policy"| Renderer["Content Renderer"]
```

### Editor Boundary

An editor should use `findMarkdownLinkAt` to populate a dialog or toolbar. It should preserve `start` and `end` while the edit is active if it intends to replace the original source segment.

### Persistence Boundary

The editor should pass the dialog's complete `MarkdownLinkFields` to `formatMarkdownLink`. The resulting string is the module's canonical representation for the edited link. Existing links are not automatically migrated merely because they were read.

### Rendering Boundary

A renderer can call `renderedLinkRel` when it knows whether the final link opens in a new tab. This keeps authored SEO intent separate from runtime security behavior. The module does not itself render DOM nodes or decide target behavior.

## Edge Cases and Expected Behavior

- **Empty label:** The URL is used as the label.
- **Unsupported rel values:** They are discarded during normalization.
- **Mixed-case rel values:** They are treated case-insensitively and returned in lowercase.
- **Duplicate rel values:** They appear once in canonical order.
- **Empty or missing rel:** The link is formatted as Markdown.
- **HTML entity input:** Supported entities are decoded when an HTML anchor is read.
- **Escaped Markdown label characters:** Supported escapes are removed when a Markdown link is read.
- **Images:** Image links beginning with `!` are not recognized as ordinary Markdown links.
- **Selection outside a link:** The function returns `null`.
- **Selection crossing link boundaries:** The function returns `null` unless the full selection remains inside one link.
- **New-tab rendering with no authored rel:** `renderedLinkRel` returns `noopener noreferrer`.
- **New-tab rendering with authored rel:** The authored tokens precede `noopener noreferrer`.

## Security and Content-Safety Considerations

The module reduces accidental markup changes by escaping link labels and destinations for the output syntax. It also limits authored rel state to the three SEO values explicitly supported by the product.

It should not be considered a complete HTML or URL security policy. In particular:

- URL scheme validation remains the responsibility of the consuming editor or sanitizer.
- HTML sanitization remains the responsibility of the content rendering pipeline.
- The module does not create DOM nodes and does not execute or inspect browser behavior.
- `noopener noreferrer` is a renderer policy for new-tab links, not an authored content value.

## Dependency and Provenance

The Markdown Link implementation runs in the OpenFrame OSS Frontend through the `@flamingo-stack/openframe-frontend-core` dependency. The repository graph records that dependency at preview version `0.0.1124`; the source implementation is maintained in the OpenFrame OSS Library.

The implementation source is available at [markdown-link.ts in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/markdown-link.ts).

## Maintenance Guidance

When changing this module, preserve the separation between authored and renderer-added rel values. Changes to the regular expressions should also preserve the selection-range contract and the distinction between Markdown links and image syntax. Any new escaping rule should be evaluated against both read and write paths so that an edited link remains round-trippable.

When adding a supported authored rel token, update the token list, the `AuthoredLinkRel` type, normalization behavior, and the editor and renderer contracts together. When changing serialization, verify that followed links remain Markdown and attributed links remain HTML anchors.
