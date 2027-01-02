# Body Markdown

Body Markdown is a small presentation component from the OpenFrame frontend core library. It renders short, editor-authored Markdown at interface body or secondary-note typography while delegating parsing and sanitization to the shared `SimpleMarkdownRenderer` engine.

The module is used for compact interface content such as comments and FAQ answers. Its purpose is to keep content rendering consistent across display and editor-preview surfaces without allowing each caller to define its own Markdown sizing rules.

## Module Location and Ownership

- **Component:** `BodyMarkdown`
- **Props type:** `BodyMarkdownProps`
- **Source library:** OpenFrame OSS Library, `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`body-markdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/body-markdown.tsx)
- **Consumed by:** OpenFrame OSS Frontend applications through the frontend core artifact

The frontend application consumes the frontend core package through the repository's pinned package dependency. The component itself is implemented in the library rather than in the application repository.

## Responsibilities

Body Markdown has four responsibilities:

1. Accept Markdown content as a string.
2. Select a typography profile based on the `size` prop.
3. Merge the profile's classes with an optional caller class name.
4. Pass the content and typography configuration to `SimpleMarkdownRenderer`.

It does not parse Markdown directly, manage content state, or expose a separate rendering implementation for each content type.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Interface Caller"] --> Props["BodyMarkdownProps"]
    Props --> Body["BodyMarkdown"]
    Body --> Profile{{"Select body or note"}}
    Profile --> BodyProfile["Body Typography Profile"]
    Profile --> NoteProfile["Note Typography Profile"]
    BodyProfile --> Renderer["SimpleMarkdownRenderer"]
    NoteProfile --> Renderer
    Renderer --> Sanitizer["Shared Markdown Engine and Sanitizer"]
    Sanitizer --> Output["Rendered Interface Content"]
```

The component is an adapter around the shared Markdown renderer. The adapter supplies a constrained, purpose-specific type scale; the renderer remains responsible for turning Markdown into rendered content and applying its sanitization behavior.

## Core API

### BodyMarkdownProps

`BodyMarkdownProps` defines the public contract:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `content` | `string` | Required | Markdown as entered in the editor. |
| `size` | `'body' \| 'note'` | `'body'` | Selects the interface body profile or the smaller secondary-note profile. |
| `className` | `string` | Not set | Additional classes merged with the selected profile classes. |

The `size` type is derived from the keys of the internal profile map. This keeps the accepted values synchronized with the profiles that the component actually implements.

### BodyMarkdown

`BodyMarkdown` is a client component with the following behavior:

1. Destructure `content`, `size`, and `className`.
2. Default `size` to `body` when no size is provided.
3. Read the selected `textSize` configuration and root class name from `BODY_MARKDOWN_SIZE`.
4. Render `SimpleMarkdownRenderer` with:
   - the original `content`;
   - the selected `textSize` configuration;
   - the selected root classes merged with `className`.

```typescript
<SimpleMarkdownRenderer
  content={content}
  textSize={textSize}
  className={cn(sizeClass, className)}
/>
```

The component does not transform or normalize the content before passing it to the renderer. As a result, the Markdown supplied by the caller remains the source of truth for the displayed text.

## Typography Profiles

The module defines two immutable profiles in `BODY_MARKDOWN_SIZE`.

### Body Profile

The default `body` profile is intended for normal interface copy, including comments and other short content read at regular body scale.

- Root color: `text-ods-text-primary`
- Root size: `text-h4`
- Paragraphs: `text-h4`, bottom margin `mb-2`, and the H4 body line-height token
- List items: H4 text and the H4 body line-height token
- Block quotes: H4 text
- Headings: constrained to body scale rather than article scale

The heading overrides are deliberately smaller than typical document-heading defaults. This prevents a short interface comment or answer from expanding into an article-like composition.

### Note Profile

The `note` profile is intended for secondary copy, such as an FAQ answer displayed below its own title.

- Root color: `text-ods-text-secondary`
- Root size: `text-h6`
- Paragraphs: H6 text, bottom margin `mb-2`, and the H6 caption line-height token
- List items: H6 text and the H6 caption line-height token
- Block quotes: H6 text
- Headings: reduced one step relative to the body profile

The note profile uses the secondary text color so it reads as supporting information rather than primary interface content.

### Typography Mapping

```mermaid
flowchart LR
    Input["size prop"] --> BodyChoice{{"body?"}}
    BodyChoice -->|"yes"| BodyMap["BODY_TEXT_SIZE"]
    BodyChoice -->|"no"| NoteMap["NOTE_TEXT_SIZE"]
    BodyMap --> BodyClasses["Primary color and H4 body rhythm"]
    NoteMap --> NoteClasses["Secondary color and H6 caption rhythm"]
    BodyClasses --> Shared["SimpleMarkdownRenderer"]
    NoteClasses --> Shared
```

The profile-specific `TextSizeConfig` values are passed to the same renderer. There is no separate Markdown engine for notes.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Caller as Interface Caller
    participant Body as BodyMarkdown
    participant Profile as Profile Map
    participant Renderer as SimpleMarkdownRenderer
    participant Output as Rendered Content

    Caller->>Body: Provide content, optional size, and className
    Body->>Profile: Resolve selected typography profile
    Profile-->>Body: Return textSize and root className
    Body->>Renderer: Pass content, textSize, and merged classes
    Renderer->>Renderer: Parse Markdown and apply sanitizer
    Renderer-->>Output: Render body or note content
```

The profile selection occurs synchronously during render. The Markdown content is not stored in local state, and the component has no event handlers or side effects.

## Dependency Relationships

```mermaid
classDiagram
    class BodyMarkdownProps {
        +string content
        +size body_or_note
        +string className
    }
    class BodyMarkdown {
        +render(BodyMarkdownProps)
    }
    class TextSizeConfig {
        +preset compact
        +overrides element_classes
    }
    class SimpleMarkdownRenderer {
        +render(content, textSize, className)
        +sanitize_markdown()
    }
    BodyMarkdown --> BodyMarkdownProps : accepts
    BodyMarkdown --> TextSizeConfig : selects
    BodyMarkdown --> SimpleMarkdownRenderer : delegates to
```

The direct code dependencies are:

- `cn` from the shared utilities package, used to combine profile and caller classes.
- `SimpleMarkdownRenderer` from the shared Markdown UI components, used for Markdown rendering and sanitization.
- `TextSizeConfig` from the shared Markdown typography definitions, used to describe element-level size overrides.

The body-markdown file does not import application-specific state, network clients, routing, or content APIs.

## Markdown Rendering and Sanitization Boundary

The component documentation explicitly describes the content as editor-authored Markdown and the implementation delegates to a renderer whose documented role includes the sanitizer. This creates a clear boundary:

- Body Markdown chooses presentation semantics.
- `SimpleMarkdownRenderer` handles Markdown rendering and sanitization.
- Callers provide content and optional layout classes.

Callers should therefore treat `content` as Markdown input, not as pre-rendered markup. They should also avoid embedding presentation classes into content; typography belongs in the `size` profile or the caller's `className`.

## Usage Patterns

### Default Body Content

Use the default size for regular short interface content.

```tsx
<BodyMarkdown content={commentMarkdown} />
```

Because `size` defaults to `body`, omitting it selects primary text color and body-scale typography.

### Secondary Note Content

Use `note` when the content is supporting copy beneath a title or another primary element.

```tsx
<BodyMarkdown content={faqAnswerMarkdown} size="note" />
```

The note profile changes both color and text rhythm; it is not merely a smaller root font size.

### Caller Class Extension

Use `className` for local layout concerns while preserving the selected typography profile.

```tsx
<BodyMarkdown
  content={content}
  size="body"
  className="max-w-prose"
/>
```

The component combines the profile classes and the caller class through the shared `cn` utility.

## Layout and Clamping Considerations

The body line-height constant uses the H4 body token rather than the Markdown engine's more generous paragraph rhythm. The source comment identifies the reason: a comment that is clamped to a three-line tile should not become taller than its intended box merely because paragraph line-height is relaxed.

This means the typography configuration is part of the component's layout contract:

- Paragraphs retain a small bottom margin through `mb-2`.
- Body paragraphs and list items use the H4 body line-height token.
- Note paragraphs and list items use the H6 caption line-height token.
- Headings remain within the selected compact scale.

When changing these values, verify both fully expanded content and constrained comment or answer tiles.

## State and Lifecycle

Body Markdown is intentionally stateless.

- It has no React state.
- It has no effects.
- It does not fetch data.
- It does not subscribe to events.
- It does not mutate the supplied Markdown.
- Re-rendering is driven by changed props from the parent.

This makes it suitable for use inside lists, message bodies, comments, FAQ answers, and editor previews where the parent owns content and lifecycle decisions.

## Extension Guidance

When extending the module:

1. Add a new named profile to the profile map before expanding the public `size` type.
2. Define root color, root size, element overrides, and line-height deliberately.
3. Reuse `SimpleMarkdownRenderer` rather than introducing another Markdown parser.
4. Keep heading sizes bounded for short interface content.
5. Preserve the sanitizer boundary in the shared renderer.
6. Test both the rendered output and the profile's effect on clamped layouts.

A new profile should represent a meaningful content role. Avoid adding one-off typography props that allow every caller to bypass the component's consistent scale.

## Testing Focus

Tests or visual checks for Body Markdown should cover:

- required `content` rendering;
- the implicit `body` default;
- explicit `body` selection;
- explicit `note` selection;
- paragraphs, lists, block quotes, and headings;
- merging of `className` with the selected profile;
- long content in a three-line or otherwise constrained container;
- editor-authored Markdown that exercises the shared sanitizer;
- consistent rendering when the same content is shown in a preview and in the final interface.

The most important regression risks are accidental article-scale headings, incorrect line-height tokens, loss of secondary coloring in note mode, and bypassing the shared sanitized renderer.

## Summary

Body Markdown provides a narrow, reusable Markdown presentation boundary for OpenFrame interfaces. `BodyMarkdownProps` keeps the API small, while `BodyMarkdown` selects one of two compact typography profiles and delegates all content rendering to `SimpleMarkdownRenderer`. The result is consistent body and note text, predictable clamped layouts, and a single Markdown and sanitization path shared by callers.
