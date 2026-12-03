# Ui Markdown Editor

The Ui Markdown Editor module provides a client-side Markdown authoring field for OpenFrame applications. It wraps `@uiw/react-md-editor` with OpenFrame loading behavior, theme-aware styling, a shared link-editing dialog, file uploads, image paste handling, live preview support, and an accessible loading skeleton.

The implementation is supplied by the OpenFrame Frontend Core library consumed by this application. The source file is [`markdown-editor.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown-editor.tsx).

## Module Role

Ui Markdown Editor is a reusable presentation and input boundary rather than a persistence layer. The host owns the Markdown value and decides how uploaded files are stored. The editor reports text changes through `onChange`, while optional callbacks allow a host to provide upload behavior and observe successful uploads.

The module is published through the `@flamingo-stack/openframe-frontend-core` package, which this repository consumes at the pinned preview version `0.0.977`.

## Architecture Overview

The editor is composed of a dynamically loaded vendor editor, OpenFrame-specific commands, optional upload controls, and an optional preview renderer.

```mermaid
flowchart TD
    Host["Host Form"] -->|"value and callbacks"| Editor["MarkdownEditor"]
    Editor --> Loader["Dynamic Loading Boundary"]
    Loader --> Vendor["@uiw/react-md-editor"]
    Editor --> LinkHook["useMarkdownLinkCommand"]
    LinkHook --> LinkDialog["MarkdownLinkDialog"]
    Editor --> Upload["Upload and Paste Handling"]
    Upload --> HostUpload["Host onUploadFile"]
    Editor --> Preview["Optional renderPreview"]
    Preview --> HostPreview["Host Preview Content"]
    Editor --> Styles["Theme-Aware Editor Styles"]
```

### Component Responsibilities

| Area | Responsibility |
| --- | --- |
| `MarkdownEditor` | Coordinates value changes, commands, preview, upload state, resizing support, and styling. |
| `MarkdownEditorProps` | Defines the controlled-editor contract and optional integrations. |
| `MarkdownEditorFieldSkeleton` | Preserves the configured field height while editor code loads. |
| `MarkdownEditorHeightContext` | Passes the configured height to loading fallbacks that cannot receive normal editor props. |
| `useMarkdownLinkCommand` | Replaces the vendor link command with OpenFrame's link dialog workflow. |
| `MarkdownLinkDialog` | Collects link text, URL, and search-engine relationship settings. |
| `fileMediaType` | Classifies uploaded files so images become image Markdown and other files become ordinary links. |

## Controlled Value Flow

The editor is controlled. The host supplies the current Markdown string and receives every edit through `onChange`. An omitted value from the vendor editor is normalized to an empty string.

```mermaid
sequenceDiagram
    participant Host as Host Form
    participant Editor as MarkdownEditor
    participant Vendor as Markdown Editor
    Host->>Editor: Pass value
    Editor->>Vendor: Render value
    Vendor-->>Editor: User edit
    Editor->>Editor: Normalize undefined to empty string
    Editor-->>Host: onChange(markdown)
    Host->>Editor: Render updated value
```

This design keeps persistence, validation, autosave, and form submission outside the module. The editor only transforms user interaction into Markdown text.

## Public API

The primary public contract is `MarkdownEditorProps`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | Required | Markdown source currently displayed. |
| `onChange` | `(markdown: string) => void` | Required | Receives updated Markdown source. |
| `placeholder` | `string` | `''` | Placeholder shown when the editor is empty. |
| `disabled` | `boolean` | `false` | Disables text editing. |
| `height` | `number` | `600` | Initial editor height in pixels. The user can resize it with the drag handle. |
| `minHeight` | `number` | `100` | Minimum height accepted by the vendor editor. |
| `className` | `string` | None | Additional class applied to the wrapper. |
| `onUploadFile` | `(file: File) => Promise<string>` | None | Uploads a file and returns its public URL. Its presence enables the upload command and image-paste uploads. |
| `onFileUploaded` | `(url: string, filename: string) => void` | None | Runs after a file is uploaded and its Markdown is inserted. |
| `renderPreview` | `(source: string) => React.ReactNode` | None | Replaces the vendor preview with host-rendered content. |

### Upload Contract

`onUploadFile` is intentionally asynchronous and returns only a URL. The editor does not know whether the URL came from an API, object storage, or another service. The host should perform authentication, validation, size checks, naming, and storage policy before resolving the promise.

The accepted file input includes images and common document formats: PDF, Word, spreadsheet, presentation, ZIP, and text extensions. The implementation also recognizes pasted image clipboard items. The upload handler itself remains the source of truth for whether a file is actually accepted.

## Editor Initialization and Loading

The vendor editor is imported with server-side rendering disabled. This is necessary because the interactive editor depends on browser APIs and DOM behavior. Two loading boundaries cover both dynamic-import and lazy-host scenarios:

1. The dynamic import displays `MarkdownEditorPending`.
2. `Suspense` displays `MarkdownEditorFieldSkeleton` if the host reaches a React lazy-loading boundary.
3. The skeleton uses the configured `height`, preventing the surrounding form from shifting when the editor appears.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Ready: Editor module resolves
    Loading --> Loading: Import still pending
    Loading --> ReadyWithoutExtras: Toolbar extras fail
    Ready --> Editing
    ReadyWithoutExtras --> Editing
    Editing --> Uploading: File upload starts
    Uploading --> Editing: Upload succeeds or fails
    Editing --> [*]: Component unmounts
```

A failure to load the vendor's extra toolbar commands is non-fatal. The editor continues with its available default toolbar commands, and the failure is logged for diagnosis.

## Toolbar and Link Editing

The editor combines commands from two sources:

- Vendor commands loaded from `@uiw/react-md-editor`.
- An optional upload command created by `MarkdownEditor` when `onUploadFile` is supplied.

`useMarkdownLinkCommand` replaces the vendor's link command. It inspects the selected text or the link at the cursor, then opens `MarkdownLinkDialog`. The dialog supports:

- Link text.
- URL.
- Follow or nofollow behavior through `rel` values.
- Editing an existing link.
- Removing an existing link.

When submitted, the hook uses the vendor editor's own selection and replacement API. This makes the operation one editor edit, so the editor's undo behavior can restore the previous link as a single action.

```mermaid
flowchart LR
    Click["Click Link Command"] --> Inspect["Inspect Selection or Existing Link"]
    Inspect --> Dialog["Open MarkdownLinkDialog"]
    Dialog -->|"Add or Save"| Format["Format Markdown Link"]
    Dialog -->|"Remove"| Restore["Keep Link Text Only"]
    Format --> Replace["Replace Selection Through Editor API"]
    Restore --> Replace
    Replace --> Change["onChange Receives Markdown"]
```

If the vendor command bundle cannot be loaded, the vendor editor's own defaults remain available. In that case, the OpenFrame link replacement cannot be installed, but the editor remains usable.

## File Upload and Image Paste Flow

File uploads are opt-in. Without `onUploadFile`, the hidden file input, upload toolbar button, and image paste interception are not installed.

When an upload succeeds:

- Image files are inserted as `![filename](url)`.
- Other accepted files are inserted as `[filename](url)`.
- Insertion occurs at the current textarea selection when available.
- If the textarea cannot be found, the Markdown is appended after the current value.
- `onFileUploaded` receives the URL and original filename after insertion.

When an upload fails, the promise rejection is caught, an error is logged, and the user-facing status becomes `Upload failed. Please try again.` The handler does not reject back into the editor event.

```mermaid
flowchart TD
    Start["File Command or Image Paste"] --> Check["Is onUploadFile configured?"]
    Check -->|"No"| Ignore["Use normal editor behavior"]
    Check -->|"Yes"| Uploading["Set uploading state"]
    Uploading --> Handler["Call host upload handler"]
    Handler -->|"Resolved URL"| Classify["Classify file media type"]
    Classify -->|"Image"| ImageLink["Create image Markdown"]
    Classify -->|"Other"| FileLink["Create file Markdown"]
    ImageLink --> Insert["Insert at cursor"]
    FileLink --> Insert
    Insert --> Notify["Call onFileUploaded"]
    Handler -->|"Rejected"| Failure["Show upload failure status"]
```

The file input is reset after each selection, allowing the user to select the same file again. Upload status is cleared three seconds after completion or failure.

## Preview Behavior

The vendor editor is configured with a live preview. If `renderPreview` is absent, the vendor preview is used. If `renderPreview` is provided, the module supplies a wrapper with padding and scrolling and passes the raw Markdown source to the host callback.

The callback is therefore responsible for rendering policy, including any Markdown parsing, sanitization, link handling, media handling, and error states. The editor does not automatically apply the richer Markdown rendering features exposed elsewhere by OpenFrame Frontend Core.

```mermaid
flowchart LR
    Source["Markdown Source"] --> Decision{{"Custom Preview?"}}
    Decision -->|"No"| VendorPreview["Vendor Live Preview"]
    Decision -->|"Yes"| Callback["renderPreview(source)"]
    Callback --> HostRenderer["Host Preview Renderer"]
```

## Styling and Theme Integration

`MarkdownEditorStyles` injects a single style element identified by `ods-markdown-editor-styles`. The effect avoids duplicate style elements while the component is mounted and removes the element during cleanup.

The style layer adapts vendor classes to OpenFrame design tokens. Important behavior includes:

- Uses OpenFrame text, background, border, font, and accent variables.
- Removes the vendor shadow and normalizes the editor frame border and radius.
- Styles the toolbar and active command states.
- Preserves dropdown visibility by avoiding an outer `overflow: hidden` clip.
- Replaces the resize icon with a compact two-line handle.
- Neutralizes the vendor `--color-border-default` collision without hard-coding a theme color.
- Supports the editor's dark color mode while still using OpenFrame theme variables.

The implementation deliberately inherits the border alias where the vendor's Primer variable conflicts with OpenFrame's semantic token. This keeps high-contrast and other theme overrides effective inside the editor.

## Resizing and Scroll Assistance

The vendor editor exposes a vertical drag handle. Ui Markdown Editor adds edge scrolling while that handle is dragged:

1. A `mousedown` on `.w-md-editor-bar` starts drag tracking.
2. The nearest scrollable ancestor is located by checking vertical overflow and scroll height.
3. Pointer movement is tracked on the window.
4. A `requestAnimationFrame` loop scrolls the ancestor when the pointer enters the bottom 60-pixel edge zone.
5. Scrolling accelerates up to 15 pixels per animation frame as the pointer approaches the edge.
6. `mouseup` and unmount cleanup stop tracking and cancel the animation frame.

This allows a user to enlarge an editor inside a long form without losing access to content below it.

## Accessibility and Loading States

The loading skeleton is wrapped in `LoadingRegion` with the label `Loading the editor`. `UnifiedSkeleton` is drawn at the requested editor height so the loading state represents one form field rather than an entire page.

The upload command includes an accessible label and title. The link command supplied by the shared hook exposes an accessible label and keyboard shortcut metadata. Disabled state is forwarded to the underlying textarea.

The module does not define form labels, validation messages, or save announcements. Those concerns belong to the host form that embeds the editor.

## Integration Guidance

A host should:

1. Store Markdown in controlled state.
2. Pass the state value and update it from `onChange`.
3. Provide `onUploadFile` only when a public URL can be returned safely.
4. Render uploaded files according to the URL and media policy of the application.
5. Supply `renderPreview` when the host requires custom sanitization, record links, embeds, or application-specific Markdown behavior.
6. Set `height` and `minHeight` according to the surrounding form layout.
7. Keep persistence and server-side validation outside the editor.

A minimal controlled integration looks like this:

```tsx
import { useState } from 'react';
import { MarkdownEditor } from '@flamingo-stack/openframe-frontend-core';

export function ArticleBodyField() {
  const [markdown, setMarkdown] = useState('');

  return (
    <MarkdownEditor
      value={markdown}
      onChange={setMarkdown}
      placeholder="Write the article body"
      height={480}
    />
  );
}
```

## Failure Modes and Recovery

| Situation | Behavior | Host responsibility |
| --- | --- | --- |
| Editor chunk is still loading | A fixed-height skeleton is shown. | None; wait for the component to load. |
| Extra toolbar commands fail to load | The editor uses its available default commands. | Monitor logged errors if enhanced commands are required. |
| Upload handler rejects | Upload status reports failure and editing remains available. | Provide retry behavior through the host UI if needed. |
| Upload handler is absent | Upload controls and image paste interception are disabled. | Supply the handler to enable uploads. |
| Custom preview throws | The error is owned by the host-rendered preview. | Guard or error-bound custom rendering as appropriate. |
| Component unmounts during loading or dragging | Import cancellation and animation cleanup prevent stale updates. | None. |

## Source And Dependency Reference

- [Ui Markdown Editor source in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown-editor.tsx)
- [Markdown link command source in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown-link-command.tsx)

The consuming application does not publish this UI component independently. It receives the implementation from the pinned `@flamingo-stack/openframe-frontend-core` dependency.
