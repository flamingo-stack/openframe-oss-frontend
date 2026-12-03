# Chat Attachment Markdown

The Chat Attachment Markdown module converts chat `file` parts into safe Markdown for display in a user message bubble. It is implemented in the OpenFrame OSS Library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package.

The module has two primary responsibilities:

- Escape attachment filenames before interpolating them into Markdown.
- Select an inline image representation or an attached-file link representation based on the media type.

Source: [Chat Attachment Markdown implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chat-attachment-markdown.ts)

## Module Context

Chat Attachment Markdown sits between the chat protocol's attachment model and the Markdown renderer used for message bubbles. The chat protocol supplies the attachment view URL and supported image MIME types; this module supplies the presentation string.

The frontend consumes this functionality from `@flamingo-stack/openframe-frontend-core`, pinned in this repository through the package preview reference recorded by the repository ecosystem metadata. The implementation itself belongs to the OpenFrame OSS Library rather than this application repository.

```mermaid
flowchart LR
    Part["Chat file part"] --> Format["Chat Attachment Markdown"]
    Protocol["Chat protocol attachment helpers"] --> Format
    Format --> Markdown["Markdown message content"]
    Markdown --> Renderer["Chat Markdown renderer"]
    Renderer --> Bubble["User message bubble"]
```

## Responsibilities

### Filename Safety

`escapeMarkdownInline` sanitizes a filename before it is placed inside either a Markdown image or link expression. This prevents a filename from terminating the generated destination early and introducing a different URL.

For example, a filename containing `](https://evil.com)` must remain filename text rather than becoming the beginning of a second Markdown link. The function also protects against CommonMark autolinks and control characters that could alter the rendered result.

The escaped character set includes:

- Square brackets: `[` and `]`.
- Parentheses: `(` and `)`.
- Backslash: `\\`.
- Newline and carriage return characters.
- Angle brackets: `<` and `>`.
- Double quotes: `"`.

Newlines become a space, carriage returns are removed, and the remaining special characters receive a backslash escape.

### Representation Selection

`chatFilePartMarkdown` chooses the Markdown form from `part.mediaType`:

- MIME types in `ANTHROPIC_SUPPORTED_IMAGE_MIME` become an image: `![filename](view-url)`.
- All other MIME types become an attachment link: `[Attached: filename](view-url)`.

The second form is intentional for formats such as HEIC, video, and audio. Rendering those files as images could produce a broken-image icon, whereas the link form gives the chat UI a stable file-pill-like representation.

### View URL Construction

The function does not interpolate `part.url` directly. It passes the URL and the optional `viewUrlPrefix` to `filePartViewUrl`, allowing the chat protocol layer to apply the configured attachment view-proxy behavior.

The module also exports `CHAT_ATTACHMENT_VIEW_URL_PREFIX_REGEX_ESCAPED`. It is the regular-expression-safe form of the protocol's `CHAT_ATTACHMENT_VIEW_URL_PREFIX`, intended for servers or other code that construct patterns over attachment view URLs.

## Public API

### `escapeMarkdownInline`

```typescript
function escapeMarkdownInline(text: string): string
```

Transforms arbitrary filename text into text suitable for interpolation inside inline Markdown.

#### Input and Output Behavior

| Input characteristic | Output behavior |
| --- | --- |
| Ordinary letters, numbers, and spaces | Preserved |
| `[` `]` `(` `)` `\\` `<` `>` `"` | Prefixed with `\\` |
| Line feed (`\\n`) | Replaced with a space |
| Carriage return (`\\r`) | Removed |
| Empty string | Remains empty |

The function only escapes Markdown-inline syntax. It does not validate MIME types, verify URLs, or normalize filenames beyond newline handling.

### `chatFilePartMarkdown`

```typescript
function chatFilePartMarkdown(
  part: {
    mediaType: string;
    filename?: string;
    url: string;
  },
  viewUrlPrefix: string | undefined,
): string
```

Builds the Markdown representation for one chat `file` part.

#### Arguments

| Argument | Description |
| --- | --- |
| `part.mediaType` | MIME type used to decide whether the part is rendered inline as an image. |
| `part.filename` | Optional display name. Missing names use `attachment`. |
| `part.url` | Attachment URL passed to the protocol view-URL helper. |
| `viewUrlPrefix` | Optional prefix used by `filePartViewUrl` when constructing the view URL. |

#### Return Forms

```text
Image attachment:       ![safe filename](view URL)
Non-image attachment:   [Attached: safe filename](view URL)
```

The filename is escaped before either form is built. The URL is produced by the protocol helper and is not derived from the filename.

### `CHAT_ATTACHMENT_VIEW_URL_PREFIX_REGEX_ESCAPED`

```typescript
const CHAT_ATTACHMENT_VIEW_URL_PREFIX_REGEX_ESCAPED: string
```

A regular-expression-safe version of `CHAT_ATTACHMENT_VIEW_URL_PREFIX`. It is generated with the shared `escapeRegExp` utility, which escapes regex metacharacters while preserving literal prefix text.

## Processing Flow

The processing order is important: the filename is sanitized before it is interpolated, while URL construction is delegated to the attachment protocol.

```mermaid
flowchart TD
    Start["Receive file part"] --> Name["Read filename"]
    Name --> Default["Use attachment when filename is missing"]
    Default --> Escape["Escape inline Markdown characters"]
    Escape --> View["Build attachment view URL"]
    View --> Mime{"Supported image MIME type?"}
    Mime -->|"Yes"| Image["Return image Markdown"]
    Mime -->|"No"| Link["Return Attached link Markdown"]
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Bubble as User message bubble
    participant Format as Chat Attachment Markdown
    participant Escape as escapeMarkdownInline
    participant Protocol as filePartViewUrl
    participant Renderer as Markdown renderer
    Bubble->>Format: Provide file part and optional view prefix
    Format->>Escape: Sanitize filename
    Escape-->>Format: Safe inline filename
    Format->>Protocol: Resolve attachment URL
    Protocol-->>Format: View URL
    Format-->>Bubble: Image or Attached link Markdown
    Bubble->>Renderer: Render generated Markdown
```

## Security Model

### Markdown Injection Boundary

The main security boundary is the filename interpolation point. A filename is user- or server-controlled text, but the generated Markdown also contains structural delimiters. Escaping the filename prevents it from changing those delimiters.

Without escaping, a filename such as the following could close the intended image label and URL syntax:

```text
screenshot](https://evil.com).png
```

With escaping, the brackets and parentheses remain visible filename characters in the generated Markdown rather than becoming new Markdown structure.

### URL Responsibility

This module protects the filename portion of the generated Markdown. It does not independently validate the attachment URL. URL construction and attachment-view semantics remain the responsibility of `filePartViewUrl` and the chat protocol attachment module.

Consequently, callers should provide the URL and view prefix supplied by the trusted attachment flow rather than constructing arbitrary destinations from display names.

### Renderer Responsibility

The output is Markdown, not rendered HTML. The downstream chat Markdown renderer remains responsible for its normal sanitization and link or image policy. Escaping here prevents filename-driven Markdown structure changes before that renderer receives the content.

## Dependency Relationships

```mermaid
flowchart TD
    ChatPart["File part: mediaType, filename, url"] --> Formatter["chatFilePartMarkdown"]
    Formatter --> Escaper["escapeMarkdownInline"]
    Formatter --> ViewHelper["filePartViewUrl"]
    ViewHelper --> Prefix["Attachment view URL prefix"]
    Formatter --> MimeList["Supported image MIME list"]
    RegexExport["Escaped view prefix constant"] --> RegexHelper["escapeRegExp"]
```

The dependency directions are deliberately narrow:

- The formatter depends on protocol attachment constants and the protocol URL helper.
- Filename escaping depends only on string replacement.
- The exported regex-safe prefix depends on the shared regular-expression escaping utility.
- No network request, storage operation, or UI state mutation occurs in this module.

## Behavior Matrix

| Media type or input | Filename | Resulting representation |
| --- | --- | --- |
| Supported image MIME | Present | Inline image Markdown with escaped filename |
| Supported image MIME | Missing | Inline image Markdown labeled `attachment` |
| Unsupported MIME, including HEIC, video, or audio | Present | `Attached:` link with escaped filename |
| Unsupported MIME | Missing | `Attached: attachment` link |
| Any MIME with newline in filename | Present | Newline converted to a space before rendering |
| Any MIME with Markdown delimiters in filename | Present | Delimiters escaped before rendering |

## Example Transformations

```typescript
const image = chatFilePartMarkdown(
  {
    mediaType: 'image/png',
    filename: 'screen[1].png',
    url: 'attachment-token',
  },
  '/attachment/view',
);

const document = chatFilePartMarkdown(
  {
    mediaType: 'application/pdf',
    filename: 'runbook (final).pdf',
    url: 'attachment-token',
  },
  '/attachment/view',
);
```

The first call produces an image-form Markdown string, while the second produces an `Attached:` link. Exact view URL formatting is determined by `filePartViewUrl`.

## Operational Characteristics

- **Execution model:** Pure synchronous string transformation.
- **Side effects:** None.
- **I/O:** None.
- **State:** None.
- **Error handling:** The function assumes a file part with a string `mediaType` and `url`; it does not perform runtime schema validation.
- **Performance:** Filename escaping and MIME membership checking are linear in filename length and supported MIME-list size, respectively.
- **Reuse:** The same escaping behavior can be applied by any server or client that writes a filename into inline Markdown.

## Maintenance Guidance

When changing this module:

1. Preserve escaping for every character that can alter inline Markdown structure.
2. Keep filename escaping separate from URL construction; display text and destinations have different trust boundaries.
3. Add or update image MIME types through the chat protocol's supported MIME list rather than duplicating the list locally.
4. Keep non-image attachments in link form unless the renderer has an explicit, tested representation for that media type.
5. Verify both image and non-image output with filenames containing brackets, parentheses, quotes, angle brackets, backslashes, and line breaks.
6. Treat changes to `CHAT_ATTACHMENT_VIEW_URL_PREFIX_REGEX_ESCAPED` as compatibility-sensitive because server-side URL pattern matching may depend on its literal escaping.

## Summary

Chat Attachment Markdown is a small boundary module with a security-critical role. It turns protocol-level file parts into renderer-ready Markdown, escapes untrusted filenames, delegates view URL construction to the attachment protocol, and selects an inline image or an `Attached:` link according to the media type. Its pure design makes the behavior easy to test while keeping attachment security and URL semantics close to their respective owning modules.
