# Security Story Paragraph

The Security Story Paragraph module provides the shared `StoryParagraph` component used to render prose belonging to a security story. It coordinates story text with the ambient loading state: while content is loading, it delegates placeholder rendering to the shared paragraph primitive; once loading has finished, it omits itself when no text exists.

The implementation is supplied at runtime by the OpenFrame Frontend Core artifact consumed by OpenFrame OSS Frontend. The source of truth is [`security-story-paragraph.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-paragraph.tsx).

## Purpose And Scope

`StoryParagraph` is a small presentation boundary for text that belongs to the story itself, including a title, lead, fix description, or ordinary paragraph. Its responsibilities are deliberately limited:

- Read the current loading state through `useLoadingScope`.
- Render the supplied text through the shared `P` typography component.
- Optionally render a leading `ReactNode` before the story text.
- Apply consistent defaults for typography size and loading-line count.
- Suppress empty story prose after loading completes.
- Forward the remaining paragraph presentation properties to `P`.

It does not fetch story data, interpret security findings, choose story routes, or perform actions such as remediation. Those concerns remain in the surrounding security-story presentation and data layers.

## Architecture Overview

The module sits between a security-story view and two shared UI primitives. The parent supplies content and presentation options, while the loading scope supplies the asynchronous rendering state.

```mermaid
flowchart TD
    StoryView["Security Story View"] --> StoryParagraph["StoryParagraph"]
    LoadingScope["Loading Scope Context"] --> StoryParagraph
    StoryParagraph --> TypographyP["P Typography Primitive"]
    TypographyP --> StoryText["Story Text Output"]
```

The component is part of the security-story component family, alongside cards, detail pages, facts, evidence, fixes, and story metadata. The module tree identifies those neighboring components, but `StoryParagraph` itself only imports the loading-scope hook and the typography primitive shown in its source.

## Component Contract

### `StoryParagraph`

`StoryParagraph` accepts a required `text` value, an optional `before` node, and the presentation properties supported by `ParagraphProps` except for `children` and `loading`.

| Property | Type | Default | Description |
|---|---|---:|---|
| `text` | `string \| null` | — | The story-owned words to display. A falsy empty value is omitted after loading. |
| `before` | `ReactNode` | — | Optional content rendered immediately before `text`, such as a short lead-in. |
| `size` | `ParagraphProps['size']` | `h4` | Typography size passed to `P`. |
| `lines` | `number` | `3` | Loading-line count passed to `P`. |
| Remaining paragraph props | `Omit<ParagraphProps, 'children' \| 'loading'>` | — | Additional supported presentation options forwarded to `P`. |

The component does not expose `children` because the story text is intentionally controlled by the `text` property. It also does not allow callers to override `loading`; that value is derived from `useLoadingScope` so all paragraphs in the loading scope behave consistently.

## Rendering Behavior

Rendering has two distinct paths:

1. The component reads `loading` from `useLoadingScope`.
2. If loading is false and `text` is empty or null, it returns `null`.
3. Otherwise, it renders `P` with the current loading state, selected size, line count, and remaining paragraph properties.
4. `before` and `text` are supplied as the children of `P`, in that order.

```mermaid
flowchart TD
    Start["Receive Story Paragraph Props"] --> ReadLoading["Read Loading Scope"]
    ReadLoading --> HasContent{{"Loading Or Text Exists?"}}
    HasContent -->|"No"| Empty["Render Nothing"]
    HasContent -->|"Yes"| RenderP["Render P With Loading State"]
    RenderP --> Prefix["Render Optional Before Node"]
    Prefix --> Text["Render Story Text"]
```

The empty check is intentionally loading-aware. During loading, the component remains mounted even when `text` is not yet available, allowing `P` to render its loading presentation. After loading, an absent story paragraph contributes no empty wrapper or placeholder to the page.

## Data Flow

`StoryParagraph` does not transform the text. It passes the `before` node and the original `text` value directly to `P`. The only derived value is `loading`, obtained from the ambient loading scope.

```mermaid
sequenceDiagram
    participant Parent as "Security Story Parent"
    participant Paragraph as "StoryParagraph"
    participant Scope as "Loading Scope"
    participant P as "P Typography"
    Parent->>Paragraph: "Provide text and presentation props"
    Paragraph->>Scope: "Read current loading state"
    Scope-->>Paragraph: "Return loading"
    alt "Not loading and text is empty"
        Paragraph-->>Parent: "Render nothing"
    else "Loading or text exists"
        Paragraph->>P: "Pass loading, size, lines, before, text"
        P-->>Parent: "Render paragraph or loading lines"
    end
```

## Propagation And Defaults

The implementation destructures `text`, `before`, `size`, and `lines`, then collects all remaining paragraph properties in `rest`. The final `P` call applies explicit module values and then spreads `rest`:

- `loading` always comes from `useLoadingScope`.
- `size` defaults to `h4` when the caller does not provide it.
- `lines` defaults to `3` when the caller does not provide it.
- Other supported paragraph properties are forwarded unchanged.
- `before` is rendered before `text` and is not included in the `text` string.

Because `children` and `loading` are excluded from the public prop type, callers cannot use this component to replace the content source or bypass the shared loading state through its typed API.

## Loading-State Interaction

The loading scope is the component's integration point with asynchronous story rendering. `StoryParagraph` does not own a loading state, start a request, or decide when loading finishes. It consumes the state established by an ancestor and translates it into the `loading` prop expected by `P`.

```mermaid
flowchart LR
    Ancestor["Story Page Or Container"] --> Scope["Loading Scope"]
    Scope --> Paragraph["StoryParagraph"]
    Paragraph --> Primitive["P"]
    Primitive --> LoadingUI["Loading Lines"]
    Primitive --> ContentUI["Paragraph Content"]
```

This arrangement keeps loading behavior consistent across multiple story-owned text regions and prevents an individual paragraph from displaying a misleading empty state while its data is still being resolved.

## Usage Pattern

The following example illustrates the supported contract without coupling callers to an internal data-fetching implementation:

```tsx
<StoryParagraph
  text={story.lead}
  before="For you:"
  size="h4"
  lines={3}
/>
```

A caller can provide other properties accepted by `ParagraphProps`, such as styling or accessibility-related paragraph options, when those are supported by the shared `P` primitive. The caller should provide `null` or an empty string when no story-owned paragraph exists rather than rendering a separate empty container.

## Integration Boundaries

### Security Story Presentation

The surrounding security-story components decide which story field is appropriate for a title, lead, fix, or paragraph and determine where the prose appears in the page. `StoryParagraph` only renders the value it receives.

### Loading Scope

The loading-scope context determines whether the story region is still loading. This context is consumed through `useLoadingScope`, keeping loading decisions centralized above the paragraph.

### Typography Primitive

The `P` component owns the actual paragraph markup, typography styling, and loading-line presentation. `StoryParagraph` supplies `size`, `lines`, `loading`, and ordered children but does not duplicate those rendering concerns.

## Process Summary

```mermaid
flowchart TD
    Input["Story Text And Optional Prefix"] --> Props["StoryParagraph Props"]
    Props --> Context["Read Loading Context"]
    Context --> Decision{{"Content Ready?"}}
    Decision -->|"No Content And Not Loading"| Skip["Return Null"]
    Decision -->|"Loading Or Content Available"| Configure["Configure P"]
    Configure --> Output["Typography Output"]
```

## Design Characteristics

- **Loading-safe:** Empty text does not remove the loading presentation before content is ready.
- **Content-safe:** Empty paragraphs are omitted after loading, avoiding unnecessary layout elements.
- **Composable:** `before` supports a prefix or other React content without requiring string concatenation.
- **Consistent:** Default size and loading-line count provide a predictable story-reading treatment.
- **Pass-through friendly:** The component adds story-specific behavior while retaining the shared paragraph primitive's presentation options.
- **Focused:** Data retrieval, story interpretation, navigation, and remediation actions remain outside the module.

## Maintenance Notes

When changing this module, preserve the distinction between loading and empty content. Returning `null` while loading would remove the placeholder behavior supplied by `P`; rendering an empty paragraph after loading would create unnecessary story content. Changes to typography or loading-line semantics should be made with awareness of the shared `P` contract and the loading scope used by the surrounding story page.
