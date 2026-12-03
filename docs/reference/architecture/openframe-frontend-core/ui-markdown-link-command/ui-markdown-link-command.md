# Ui Markdown Link Command

The Ui Markdown Link Command module provides the link-editing experience used by Markdown editors. It replaces the editor vendor's default link toolbar command with a modal workflow that can add, edit, remove, and annotate Markdown links.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the OpenFrame OSS Frontend application. Its source file is [markdown-link-command.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown-link-command.tsx).

## Purpose And Scope

Ui Markdown Link Command coordinates three concerns:

- Detecting the link under the editor caret or using the current selection as the starting point for a new link.
- Collecting link text, URL, and search-engine relationship metadata through a modal dialog.
- Replacing the selected editor range through the editor's own text API as one undoable edit.

The module does not persist links, validate remote destinations, fetch previews, or perform navigation. It produces Markdown text for the host editor to store and render.

## Architecture Overview

```mermaid
flowchart LR
    Editor["Markdown Editor"] --> Hook["useMarkdownLinkCommand"]
    Hook --> Vendor["Vendor Toolbar Commands"]
    Hook --> Detector["findMarkdownLinkAt"]
    Hook --> Dialog["MarkdownLinkDialog"]
    Dialog --> Formatter["formatMarkdownLink"]
    Hook --> TextApi["TextAreaTextApi"]
    TextApi --> Editor
```

The hook is the integration boundary. It loads the vendor command list, replaces only the command named `link`, and returns both the transformed command list and a dialog element that the host renders beside the editor.

## Core Components

### MarkdownLinkDialog

`MarkdownLinkDialog` is a controlled modal form with the following inputs:

- **Text**: The visible link text.
- **URL**: The link destination. Submission is disabled when the trimmed URL is empty.
- **Search engines**: A relationship selector with four choices: `Follow`, `Nofollow`, `Sponsored`, and `UGC`.

The dialog receives `initial` values and resets its fields when it opens for a different link or selection. It reports actions through callbacks rather than editing the document directly.

When editing an existing link, the footer contains `Remove link` and `Save`. When creating a link, it contains `Cancel` and `Add link`.

### MarkdownLinkDialogProps

`MarkdownLinkDialogProps` defines the dialog contract:

| Property | Role |
| --- | --- |
| `isOpen` | Controls modal visibility. |
| `initial` | Supplies the initial text, URL, and relationship values. |
| `editing` | Selects edit mode and enables link removal. |
| `onSubmit` | Receives the normalized `MarkdownLinkFields` value. |
| `onRemove` | Requests replacement of the link with its text. |
| `onClose` | Closes the dialog without changing the document. |

The dialog owns temporary form state, while the host hook owns the pending editor operation.

### useMarkdownLinkCommand

`useMarkdownLinkCommand` returns a `MarkdownLinkCommand` object:

| Property | Description |
| --- | --- |
| `commands` | The vendor command list with the `link` command replaced, or `undefined` while commands are loading. |
| `linkDialog` | The dialog element that should be rendered alongside the editor. |

The replacement command supports the `ctrlcmd+l` shortcut and exposes an accessible label and title for the toolbar button.

### MarkdownLinkCommand

The returned command object allows an editor integration to preserve the vendor toolbar while substituting only link behavior. Other vendor commands are returned unchanged.

## Link Editing Lifecycle

```mermaid
flowchart TD
    Start["User activates link command"] --> Detect["Inspect caret and selection"]
    Detect --> Existing{"Existing link found?"}
    Existing -->|"Yes"| Edit["Open dialog in edit mode"]
    Existing -->|"No"| New["Build fields from selection"]
    New --> Create["Open dialog in add mode"]
    Edit --> Submit{"User action"}
    Create --> Submit
    Submit -->|"Submit"| Format["Format Markdown link"]
    Submit -->|"Remove"| Plain["Use original link text"]
    Submit -->|"Cancel or close"| Cancel["Discard pending edit"]
    Format --> Replace["Replace editor range"]
    Plain --> Replace
    Replace --> Undo["Editor records one undoable edit"]
```

### Existing Link Detection

The command calls `findMarkdownLinkAt` with the editor text and selection bounds. When a link is found, the pending operation stores:

- The editor text API.
- The exact start and end range of the link.
- The detected link text, URL, and relationship values.
- An `editing` flag set to `true`.

This supports links represented in Markdown or HTML, as delegated to the shared link utility.

### New Link Initialization

When no existing link is found, the selected text is classified with `LOOKS_LIKE_URL`:

- Text beginning with `http://`, `https://`, `www.`, `mailto:`, `/`, or `#` becomes the initial URL.
- Other selected text becomes the initial link text.
- Relationship values start as an empty list.

This allows a user to select either link text or a URL before opening the dialog.

## Search-Engine Relationship Handling

The dialog presents a simplified relationship choice while preserving the semantics of authored link metadata.

| Choice | Stored relationship | Meaning |
| --- | --- | --- |
| `Follow` | `[]` | Uses the default behavior. |
| `Nofollow` | `['nofollow']` | Asks search engines not to follow the link. |
| `Sponsored` | `['sponsored']` | Identifies paid placements, advertising, or sponsorships. |
| `UGC` | `['ugc']` | Identifies links in user-generated content. |

For an existing link, `choiceOf` displays the most specific recognized relationship in this order: `sponsored`, `ugc`, then `nofollow`. If an existing link contains multiple values, the current displayed choice is derived from that priority. Selecting a new value replaces the relationship list with either one value or an empty list for `Follow`.

## Data Flow And State Ownership

```mermaid
sequenceDiagram
    participant User
    participant Command as Link Command
    participant Dialog as Link Dialog
    participant API as Editor Text API

    User->>Command: Activate toolbar button or Ctrl/Cmd+L
    Command->>Command: Detect link or classify selection
    Command->>Dialog: Set pending operation and open modal
    User->>Dialog: Edit text, URL, or relationship
    Dialog-->>Command: Submit normalized fields
    Command->>Command: Format Markdown output
    Command->>API: Set original range
    Command->>API: Replace selection once
    API-->>User: Updated document with undo support
```

State is intentionally split by responsibility:

- The hook stores asynchronous vendor commands and the pending editor operation.
- The dialog stores the temporary values currently being edited.
- The editor remains the source of truth for document text, selection, and undo history.

When the dialog submits or removes a link, the hook clears `pending`, restores the saved range with `setSelectionRange`, and calls `replaceSelection` exactly once. This preserves the editor's native undo behavior.

## Formatting And Removal Behavior

On submit, the dialog trims the URL and trims the link text before invoking `onSubmit`. An empty trimmed URL is ignored, and the submit button is disabled for that state.

The hook passes submitted fields to `formatMarkdownLink`, which is responsible for producing the final Markdown representation. The module therefore does not duplicate escaping or Markdown serialization rules.

Removing an existing link writes `pending.initial.text` into the original link range. The link destination and relationship metadata are discarded, leaving the visible link text in place.

## Command Loading And Failure Behavior

Vendor commands are loaded dynamically from `@uiw/react-md-editor` inside an effect. The hook guards the asynchronous result with a cancellation flag so an unmounted editor does not receive a late update.

While the vendor commands are unavailable, `commands` is `undefined`. The host editor can continue displaying its own default toolbar during this period. If the dynamic import fails, the hook logs the failure and leaves the vendor toolbar behavior available rather than opening the custom dialog.

Only a command whose name is exactly `link` is replaced. If the vendor command list changes, the hook rebuilds the transformed list from the latest list.

## Integration Contract

A Markdown editor integration should:

1. Call `useMarkdownLinkCommand` from the editor component.
2. Pass the returned `commands` value to the editor when it is available.
3. Render `linkDialog` beside the editor so the modal remains part of the editor's React tree.
4. Preserve the editor's text API and selection API because the command depends on `setSelectionRange` and `replaceSelection`.

The hook is designed for a client-rendered React environment. The module begins with the client directive because it uses React state and effects, browser-facing modal behavior, and the editor's interactive text API.

## Accessibility And Interaction Details

The command exposes the following interaction affordances:

- A toolbar button label describing add or edit behavior and the keyboard shortcut.
- `Ctrl/Cmd+L` support through the vendor command shortcut field.
- A labeled text field and URL field in the dialog.
- URL input mode and autofocus on the URL field.
- Form submission from either field through the form identifier on the submit button.
- A disabled submit button when no usable URL is present.
- Explicit cancel, save, add, and remove actions depending on mode.

The modal, buttons, inputs, and tab selector are shared UI primitives, so their focus management and presentation behavior remain centralized outside this module.

## Dependency Relationships

The module depends directly on:

- `@uiw/react-md-editor` for `ICommand`, `TextAreaTextApi`, `TextRange`, and vendor command loading.
- The shared Markdown link utility for `MarkdownLinkFields`, `AuthoredLinkRel`, `findMarkdownLinkAt`, and `formatMarkdownLink`.
- Shared UI primitives for buttons, inputs, modal layout, and relationship selection.
- React client hooks for asynchronous loading, memoization, generated form IDs, and local state.

The module is part of the broader Markdown UI family. Markdown rendering, sanitization, rich embeds, and Markdown editor behavior are separate concerns and are not performed by this command. This separation keeps link authoring focused on document-range editing while shared Markdown utilities own parsing and formatting.

## Maintenance Guidance

When changing this module:

- Keep the saved editor range and text API together in `PendingLink`; both are required to apply the edit after the modal interaction.
- Preserve the single `replaceSelection` call so the operation remains one undo step.
- Update `LOOKS_LIKE_URL` only when the accepted initial-selection conventions change; it is not a complete URL validator.
- Keep relationship display precedence synchronized with the supported `AuthoredLinkRel` values.
- Preserve the vendor command fallback behavior when command loading fails.
- Use `formatMarkdownLink` rather than assembling Markdown syntax locally.
- Retain the form identifier wiring so pressing Enter submits the link from either input.

## Testing Considerations

Tests for this module should cover observable behavior rather than implementation details:

- Opening on an existing Markdown link populates text, URL, and relationship fields.
- Opening on an HTML link delegates detection correctly through the shared utility.
- Selected URL-like text initializes the URL field, while ordinary selected text initializes the text field.
- Empty or whitespace-only URLs cannot be submitted.
- Each relationship choice produces the expected relationship metadata.
- Existing links with multiple relationship values display the documented precedence.
- Submit replaces the saved range once and supports undo through the editor API.
- Remove preserves only the original visible text.
- Cancel and close leave the editor text unchanged.
- A failed vendor command import does not prevent the editor's default toolbar from remaining available.
- Unmounting during command loading does not update state after cancellation.

## Summary

Ui Markdown Link Command is a focused adapter between the Markdown editor toolbar and the shared link-formatting utilities. `useMarkdownLinkCommand` owns command replacement and editor-range coordination, while `MarkdownLinkDialog` owns accessible link editing controls. Together they provide consistent add, edit, remove, relationship annotation, keyboard shortcut, and undo behavior without coupling the editor to persistence or rendering concerns.
