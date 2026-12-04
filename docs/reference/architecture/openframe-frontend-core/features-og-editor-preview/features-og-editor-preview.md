# Features Og Editor Preview

The Features Og Editor Preview module provides a reusable, controlled editor for SEO metadata and Open Graph presentation. It groups SEO title, keyword, and description fields with a parent-supplied Open Graph image uploader and preview. The component is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is intended to give blog posts, case studies, and product releases a consistent editing surface.

The module contains one public component and its props contract:

- `OGEditorPreview` renders the editor panel.
- `OGEditorPreviewProps` defines metadata values, change callbacks, injected UI, and presentation options.

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/og-editor-preview.tsx)

## Purpose And Scope

Features Og Editor Preview standardizes the authoring experience for metadata that influences search results and social link previews. It owns the layout and field wiring, but it does not own persistence, image uploading, preview generation, validation, or API communication.

The consuming application supplies current values and receives edits through callbacks. It also supplies the concrete image upload and preview experiences as React nodes. This keeps the shared component independent of storage providers, media services, and the visual rules of any particular content type.

## Architecture Overview

The component is a presentational boundary between a content editor and the shared design-system controls. The parent remains the state owner, while Features Og Editor Preview coordinates the arrangement of controlled inputs and injected Open Graph surfaces.

```mermaid
flowchart LR
    Parent["Content Editor Parent"] -->|"Metadata values"| Editor["OGEditorPreview"]
    Editor -->|"Controlled field values"| Controls["Input and Textarea Controls"]
    Controls -->|"Change callbacks"| Parent
    Parent -->|"React node"| Upload["OG Image Upload"]
    Parent -->|"React node"| Preview["OG Preview"]
    Editor --> Upload
    Editor --> Preview
    Editor -->|"Layout classes"| Surface["Card Surface"]
```

At runtime, the component is a client-side React module. Its direct UI dependencies are `Input`, `Textarea`, and `Label` from the shared library's UI exports. The upload and preview dependencies are deliberately indirect: the parent decides which implementations to render.

## Component Structure

The rendered panel has four main regions:

1. **Panel shell** — A rounded, bordered card with the shared OpenFrame design tokens and six-unit vertical spacing. The optional `className` is appended to the shell for consumer-specific styling.
2. **Section heading** — The fixed `SEO & Open Graph` heading identifies the purpose of the panel.
3. **Metadata and image row** — SEO title and SEO keywords share a responsive two-column row. SEO description and the injected OG image uploader share a second responsive two-column row.
4. **Preview region** — A top border and padding visually separate the injected Open Graph preview from the editing controls.

On narrow layouts, both grids collapse to one column. At the large breakpoint, each grid uses two columns. The description uses six rows and expands within its flex column; the upload slot receives the matching flexible height.

## Public API

### OGEditorPreviewProps

| Property | Type | Role |
| --- | --- | --- |
| `seoTitle` | `string` | Current SEO title shown in the controlled title input. |
| `seoDescription` | `string` | Current SEO description shown in the controlled textarea. |
| `seoKeywords` | `string` | Current SEO keyword value shown in the controlled keyword input. |
| `ogImageUrl` | `string` | Declared Open Graph image URL in the props contract. |
| `title` | `string` | Content title available for auto-population by the contract. |
| `summary` | `string` | Content summary available for auto-population by the contract. |
| `featuredImage` | `string` | Featured image available for auto-population by the contract. |
| `categories` | `Array<{ name: string; slug: string }>` | Optional content categories available for auto-population. |
| `onSeoTitleChange` | `(value: string) => void` | Receives the next SEO title. |
| `onSeoDescriptionChange` | `(value: string) => void` | Receives the next SEO description. |
| `onSeoKeywordsChange` | `(value: string) => void` | Receives the next SEO keywords value. |
| `onOgImageUrlChange` | `(value: string) => void` | Declared callback for OG image URL changes. |
| `OGImageUploadComponent` | `ReactNode` | Parent-rendered image upload control. |
| `OGPreviewComponent` | `ReactNode` | Parent-rendered Open Graph preview. |
| `disabled` | `boolean` | Disables the three metadata controls when true. Defaults to `false`. |
| `className` | `string` | Additional classes appended to the panel shell. Defaults to an empty string. |

### Controlled Editing Contract

The title, description, and keyword controls are fully controlled. Their displayed values always come from the corresponding props, and each browser input event is reduced to a string before the matching callback is invoked. A parent should update its state in response to those callbacks so the next render reflects the edit.

```mermaid
sequenceDiagram
    participant Author as "Author"
    participant Editor as "OGEditorPreview"
    participant Parent as "Content Editor Parent"
    Author->>Editor: "Types in SEO title"
    Editor->>Parent: "onSeoTitleChange(nextValue)"
    Parent->>Parent: "Updates editor state"
    Parent-->>Editor: "Renders new seoTitle"
    Editor-->>Author: "Displays updated value"
```

The `disabled` flag is passed to the three shared metadata controls. It does not alter the injected `OGImageUploadComponent` or `OGPreviewComponent`; those nodes must implement their own disabled or read-only behavior if required.

## Data Flow And Composition

The component does not infer values or perform side effects. The intended flow is:

1. A content-specific parent obtains SEO and content data.
2. The parent passes the current SEO values and callback functions.
3. The parent constructs the image uploader and preview with whatever content, upload state, URLs, and validation they require.
4. Features Og Editor Preview places those nodes in the appropriate slots.
5. User edits travel back through callbacks, allowing the parent to persist or validate them.

```mermaid
flowchart TD
    Source["Content Record"] --> Parent["Parent Editor State"]
    Parent --> Fields["SEO Field Props"]
    Parent --> Upload["OG Image Upload Node"]
    Parent --> Preview["OG Preview Node"]
    Fields --> Editor["OGEditorPreview"]
    Upload --> Editor
    Preview --> Editor
    Editor -->|"Field edits"| Parent
    Parent -->|"Optional persistence"| Store["Content Persistence Layer"]
```

The props contract includes `ogImageUrl`, `onOgImageUrlChange`, and auto-population sources such as `title`, `summary`, `featuredImage`, and `categories`. In the current implementation, these values are not destructured or rendered by `OGEditorPreview`; they remain compatibility and composition inputs for the broader feature contract. Image URL behavior therefore belongs to the injected uploader and its parent until the component explicitly consumes those props.

## Integration Guidance

Use Features Og Editor Preview when multiple content editors need the same SEO and Open Graph layout. A typical integration should:

- Keep SEO values in the parent form state.
- Pass stable callbacks that update that state and, where appropriate, mark the form dirty.
- Build `OGImageUploadComponent` with the parent’s upload and validation workflow.
- Build `OGPreviewComponent` from the effective title, description, and image values so it reflects unsaved edits.
- Decide whether the preview should show draft values or only persisted values.
- Apply `disabled` while a parent save, publish, or permission workflow prevents metadata edits.
- Use `className` only for layout adjustments that are compatible with the component's card shell.

Because the upload and preview are React nodes rather than callbacks or fixed component types, they can be implemented with different media providers without changing this shared module.

## Validation And Accessibility Considerations

The component delegates semantic control behavior to the shared `Label`, `Input`, and `Textarea` primitives. It supplies visible labels and placeholders, but it does not define field names, validation messages, character limits, or required states. Those concerns should be implemented by the parent or by enhanced injected controls.

The parent should also verify that its uploader and preview provide appropriate alternative text, keyboard interaction, upload status, and error announcements. The current panel layout gives the description and uploader equal-height flex containers, but accessibility behavior for those injected nodes remains the responsibility of their implementations.

## Testing Considerations

Tests for an integration using this module should verify:

- The initial SEO title, description, and keyword values are displayed.
- Each metadata edit invokes only its corresponding callback with the new string.
- The `disabled` flag reaches all three editable controls.
- The supplied image uploader and preview nodes are rendered in their respective regions.
- The optional `className` is present on the outer panel.
- The layout remains usable when the responsive grids collapse to one column.
- Parent state changes update the controlled fields and the preview node as expected.

No network, upload, persistence, or auto-population behavior should be attributed to this component without examining the parent-provided nodes or the consuming content editor.

## Dependency And Ownership Boundary

Features Og Editor Preview is published by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source implementation is owned by the OpenFrame OSS Library repository, while application-specific state and injected behavior are owned by the consuming app.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend App"] -->|"Consumes"| Library["OpenFrame Frontend Core Library"]
    Library --> Component["Features Og Editor Preview"]
    App -->|"Owns state and callbacks"| Component
    App -->|"Owns upload and preview nodes"| Component
```

This boundary keeps the module reusable: changes to metadata persistence or media infrastructure should generally occur in the consuming editor, while changes to shared layout or field composition belong in the library component.

## Source Reference

The authoritative implementation, including the current props contract and rendered structure, is [the `og-editor-preview.tsx` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/og-editor-preview.tsx).
