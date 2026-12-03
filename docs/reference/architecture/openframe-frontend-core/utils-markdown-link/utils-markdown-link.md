# Utils Markdown Link

The Utils Markdown Link module provides the shared, server-safe link model used by OpenFrame's Markdown editors and renderers. It reads and writes both Markdown links and HTML anchors, preserves the supported authored SEO relationship tokens, and adds safe new-tab relationship tokens at render time.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend consumes it at the pinned package URL recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Purpose and Scope

Utils Markdown Link centralizes link handling so that editing, persistence, and rendering use compatible representations:

- Followed links use standard Markdown syntax: `[text](url)`.
- Links with authored SEO metadata use an HTML anchor so that `rel` attributes survive storage and editing.
- Reading accepts both representations without rewriting content unnecessarily.
- Only the supported authored SEO tokens are retained: `nofollow`, `ugc`, and `sponsored`.
- Render-time security tokens, `noopener noreferrer`, are added only when a link opens in a new tab.
- The implementation has no React or DOM dependency, so it can run in browser and server environments.

The module does not validate whether a URL is reachable, decide whether a URL is safe, or render Markdown. Those responsibilities belong to the surrounding editor, sanitizer, navigation, and Markdown-rendering layers.

## Module Architecture

The module is a focused utility layer with two public concerns: link representation and relationship-token normalization.

```mermaid
flowchart TD
    Editor["Markdown Editor"] --> Finder["findMarkdownLinkAt"]
    Finder --> Fields["MarkdownLinkFields"]
    Fields --> Formatter["formatMarkdownLink"]
    Formatter --> Markdown["Markdown Link Output"]
    Formatter --> Anchor["HTML Anchor Output"]
    Fields --> Authored["authoredRelTokens"]
    Authored --> Nofollow["isNofollowRel"]
    Authored --> Rendered["renderedLinkRel"]
    Rendered --> Renderer["Markdown Renderer"]
```

### Source Ownership

The implementation is in the OpenFrame OSS Library rather than in the application repository. The source file is available at [markdown-link.ts in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/markdown-link.ts).

The current repository consumes the module through the `@flamingo-stack/openframe-frontend-core` package. No application-local child module is listed for Utils Markdown Link, and the provided source has no imports from other modules.

## Public Data Models

### MarkdownLinkFields

`MarkdownLinkFields` is the editable representation of a link:

| Field | Type | Meaning |
| --- | --- | --- |
| `text` | `string` | The visible link label. |
| `url` | `string` | The destination URL or path. |
| `rel` | `AuthoredLinkRel[]` | Supported authored SEO relationship tokens. An empty array means the link is followed. |

The `rel` field is deliberately narrower than arbitrary HTML `rel` data. Unknown values are discarded by the normalization functions.

### MarkdownLinkMatch

`MarkdownLinkMatch` extends `MarkdownLinkFields` with the source range occupied by the link:

| Field | Type | Meaning |
| --- | --- | --- |
| `start` | `number` | Inclusive character offset of the link. |
| `end` | `number` | Exclusive character offset of the link. |

The range lets an editor replace the exact source fragment after a dialog changes the link.

### AuthoredLinkRel

`AuthoredLinkRel` is the union derived from the exported authored-token list. The accepted canonical values are:

- `nofollow`
- `ugc`
- `sponsored`

The formatter emits these values in the canonical order declared by `AUTHORED_LINK_REL_TOKENS`, regardless of their input order.

## Link Representations

### Followed Markdown Links

A link without authored SEO tokens is formatted as Markdown:

```text
[OpenFrame](https://openframe.ai)
```

The formatter escapes backslashes, brackets, and angle brackets in the label. It also percent-encodes whitespace and parentheses in the destination so they do not terminate or invalidate the Markdown destination.

### Links With Authored Relationship Tokens

A link carrying one or more authored SEO tokens is formatted as an HTML anchor:

```html
<a href="https://example.com" rel="sponsored">Example</a>
```

HTML is used because standard Markdown link syntax has no portable attribute syntax. The formatter escapes ampersands, quotes, and angle brackets in the `href`, and ampersands and angle brackets in the visible text.

### Reading Existing Content

`findMarkdownLinkAt` reads both forms. This allows existing content to remain stable while still permitting an editor to switch a link between followed and authored-relationship forms.

```mermaid
flowchart LR
    Source["Editor Source"] --> HtmlCheck["Check HTML Anchor"]
    HtmlCheck -->|"Match"| HtmlFields["Decode Attributes and Text"]
    HtmlCheck -->|"No Match"| MarkdownCheck["Check Markdown Link"]
    MarkdownCheck -->|"Match"| MarkdownFields["Unescape Label"]
    MarkdownCheck -->|"No Match"| Empty["Return null"]
    HtmlFields --> Result["MarkdownLinkMatch"]
    MarkdownFields --> Result
```

## API Reference

### `authoredRelTokens`

```typescript
function authoredRelTokens(
  rel: string | readonly string[] | null | undefined,
): AuthoredLinkRel[]
```

Normalizes an input `rel` value by splitting strings on whitespace, trimming tokens, comparing case-insensitively, removing duplicates, and returning only supported tokens in canonical order.

Examples of the behavior:

- `"UGC sponsored"` becomes `['ugc', 'sponsored']`.
- `['sponsored', 'custom', 'nofollow']` becomes `['nofollow', 'sponsored']`.
- `null`, `undefined`, or an empty value becomes `[]`.

### `isNofollowRel`

```typescript
function isNofollowRel(
  rel: string | readonly string[] | null | undefined,
): boolean
```

Returns `true` when normalized authored tokens include `nofollow`. It is a convenience predicate for code that needs the search-engine follow behavior without inspecting the complete token list.

### `renderedLinkRel`

```typescript
function renderedLinkRel(
  authoredRel: string | readonly string[] | null | undefined,
  opensInNewTab: boolean,
): string | undefined
```

Builds the `rel` value used by a renderer:

1. Normalize authored SEO tokens.
2. Append `noopener noreferrer` when `opensInNewTab` is `true`.
3. Return the tokens separated by spaces.
4. Return `undefined` when there are no tokens to write.

For example, authored `sponsored` plus a new-tab target produces `sponsored noopener noreferrer`. The function does not add new-tab tokens to editor-authored source; it adds them only to rendered output.

### `findMarkdownLinkAt`

```typescript
function findMarkdownLinkAt(
  text: string,
  selectionStart: number,
  selectionEnd?: number,
): MarkdownLinkMatch | null
```

Finds the Markdown link or HTML anchor containing the complete selection. The selection endpoints are normalized so reversed selections are supported. A caret counts as touching a link because containment uses inclusive boundary checks.

Detection behavior:

- HTML anchors are checked first.
- Markdown links are checked second.
- Images are excluded from Markdown matching by rejecting a preceding `!`.
- Markdown labels may contain escaped brackets.
- Markdown destinations may be wrapped in angle brackets and may include an optional quoted title.
- HTML `href` and `rel` values support quoted or unquoted attribute values.
- HTML entities supported by the decoder include `&quot;`, `&#39;`, `&lt;`, `&gt;`, and `&amp;`.
- A selection that is outside a complete link returns `null`.

The parser is intentionally lightweight. It is not a complete HTML or CommonMark parser, and it assumes valid enough source for editor link operations.

### `formatMarkdownLink`

```typescript
function formatMarkdownLink(fields: MarkdownLinkFields): string
```

Formats an editable link according to its normalized authored relationship tokens.

Processing order:

1. Use `text` as the label when it is non-empty; otherwise use `url`.
2. Normalize `rel` with `authoredRelTokens`.
3. Emit an escaped HTML anchor when authored tokens remain.
4. Otherwise emit an escaped Markdown link.

The function does not add `noopener noreferrer`, because that is a renderer concern handled by `renderedLinkRel`.

## Link Editing Flow

The typical editor interaction is to locate a link, edit its fields, and replace its source range with the formatted result.

```mermaid
sequenceDiagram
    participant User as User
    participant Editor as Markdown Editor
    participant Utility as Utils Markdown Link
    participant Storage as Stored Content
    User->>Editor: Place caret or select link
    Editor->>Utility: findMarkdownLinkAt(source, start, end)
    Utility-->>Editor: MarkdownLinkMatch or null
    Editor->>User: Show editable text, URL, and rel tokens
    User->>Editor: Save link changes
    Editor->>Utility: formatMarkdownLink(fields)
    Utility-->>Editor: Markdown or HTML anchor
    Editor->>Storage: Replace match range
```

### Selection Semantics

`findMarkdownLinkAt` treats a link as a match only when the entire normalized selection is inside that link. This prevents an editor from accidentally editing a link when a selection spans surrounding text or multiple links. For a collapsed selection, touching either boundary is sufficient.

## Relationship-Token Flow

Authored and renderer-generated relationship tokens have separate lifecycles.

```mermaid
flowchart TD
    Input["Authored rel Input"] --> Normalize["authoredRelTokens"]
    Normalize --> SEO["nofollow, ugc, sponsored"]
    SEO --> FollowCheck["isNofollowRel"]
    SEO --> Target["New-Tab Decision"]
    Target -->|"New Tab"| AddSafety["Append noopener noreferrer"]
    Target -->|"Same Tab"| KeepSEO["Keep Authored Tokens"]
    AddSafety --> RenderRel["renderedLinkRel Output"]
    KeepSEO --> RenderRel
```

This separation preserves author intent while ensuring that links opened in a new tab receive the standard opener-protection tokens. Unknown relationship tokens never pass through either path.

## Encoding and Escaping Rules

The module applies context-specific escaping rather than one generic escaping pass:

| Context | Transformation |
| --- | --- |
| Markdown label | Escape `\\`, `[`, `]`, and `<`. |
| Markdown destination | Percent-encode whitespace and parentheses. |
| HTML attribute | Escape `&`, `"`, `<`, and `>`. |
| HTML text | Escape `&`, `<`, and `>`. |
| HTML entity input | Decode the supported named and numeric apostrophe entities before returning editor fields. |

These rules protect the syntax boundaries of the output formats. They are not a substitute for the application's URL-safety policy or Markdown sanitizer.

## Integration Guidance

### For Editors

- Use `findMarkdownLinkAt` for both Markdown and HTML-anchor source.
- Preserve the returned `start` and `end` offsets until replacement is complete.
- Pass the dialog's `text`, `url`, and authored `rel` values to `formatMarkdownLink`.
- Treat `rel: []` as the followed-link state.
- Do not manually concatenate link syntax; doing so can bypass the module's escaping rules.

### For Renderers

- Use `authoredRelTokens` when interpreting persisted authored metadata.
- Use `renderedLinkRel` when constructing rendered anchor attributes.
- Pass the actual new-tab decision to `renderedLinkRel` so `noopener noreferrer` is applied consistently.
- Keep URL safety, external-media policy, and HTML sanitization in their dedicated layers.

### For Server-Side Code

The implementation uses regular expressions and string operations only. It does not access `window`, `document`, React, or browser-only APIs, making it suitable for server-side parsing and formatting as well as client-side editors.

## Edge Cases and Limitations

- An empty label falls back to the URL, ensuring the generated link remains usable.
- Duplicate authored tokens are removed.
- Token matching is case-insensitive, but output is lowercase and canonical.
- Unsupported `rel` values are ignored rather than preserved.
- An HTML anchor without an `href` is still structurally detected; its returned URL is an empty string.
- The HTML matcher stops at the first closing anchor, consistent with the assumption that nested anchors are invalid.
- Markdown link matching intentionally excludes image syntax.
- The Markdown matcher handles escaped label characters but is not intended to parse every possible CommonMark construct.
- The module does not normalize URLs, resolve relative URLs, or verify destinations.

## Maintenance Considerations

Changes to this module can affect persisted content and editor round-tripping. When modifying it, verify at least these invariants:

1. Followed links remain Markdown links.
2. Authored SEO tokens remain limited to `nofollow`, `ugc`, and `sponsored`.
3. A link formatted by `formatMarkdownLink` can be found again by `findMarkdownLinkAt`.
4. Escaped labels and encoded destinations do not expand the replacement range unexpectedly.
5. New-tab safety tokens are emitted only by `renderedLinkRel`.
6. Server-side execution remains free of DOM and React dependencies.

The authoritative implementation and its surrounding tests, when present in the library repository, should be consulted before changing parsing expressions or serialization rules.
