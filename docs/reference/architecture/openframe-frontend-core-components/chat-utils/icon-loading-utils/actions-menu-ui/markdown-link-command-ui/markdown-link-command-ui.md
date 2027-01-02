# Markdown Link Command Ui

The Markdown Link Command Ui module provides the link-editing experience used by OpenFrame Markdown editors. It replaces the editor vendor's default link toolbar command with a modal workflow that can add, edit, or remove Markdown links while preserving the editor's native selection and undo behavior.

The module is implemented by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core`. The frontend consumes that package at the pinned prerelease version recorded in the repository ecosystem metadata. The source file for this module is [`markdown-link-command.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown-link-command.tsx).

## Purpose and Scope

Markdown Link Command Ui solves four related editor problems:

- It gives users a single dialog for adding and editing links.
- It recognizes links at the caret or across the current selection, including Markdown and HTML link forms through the shared link utility.
- It exposes search-engine relationship choices: Follow, Nofollow, Sponsored, and UGC.
- It writes the resulting link through the editor's own text API as one replacement edit, allowing the editor's normal Undo operation to restore the previous content.

The module does not own the Markdown editor, parse the complete document, or persist content to a server. It supplies toolbar commands and a dialog that the host editor renders beside its own editor instance.

## Module Contents

The module exports four core symbols:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `MarkdownLinkCommand` | Interface | Describes the toolbar command list and dialog element returned by the hook. |
| `MarkdownLinkDialogProps` | Interface | Defines the dialog state, link values, and action callbacks. |
| `MarkdownLinkDialog` | React component | Renders the modal form for link text, URL, relationship, submission, cancellation, and removal. |
| `useMarkdownLinkCommand` | React hook | Loads vendor commands, replaces the vendor link command, tracks pending edits, and renders the dialog element. |

The implementation also contains internal helpers and state structures:

- `LinkRelChoice` models the four user-facing relationship choices.
- `LINK_REL_CHOICES` stores labels and explanatory hints.
- `choiceOf` derives the displayed choice from one or more `rel` values.
- `PendingLink` keeps the editor API, replacement range, initial fields, and edit mode together.
- `initialFieldsFromSelection` determines whether selected text should become link text or an initial URL.
- `write` applies the final replacement through the editor API.

## Architecture Overview

Markdown Link Command Ui sits between the Markdown editor command system and shared link-formatting utilities. The host renders the returned dialog next to the editor while the hook injects the replacement command into the vendor command list.

```mermaid
flowchart LR
    HostEditor["Host Markdown Editor"] --> Hook["useMarkdownLinkCommand"]
    Hook --> Vendor["Vendor Command Registry"]
    Hook --> Command["Replacement Link Command"]
    Command --> Dialog["MarkdownLinkDialog"]
    Dialog --> Formatter["formatMarkdownLink"]
    Command --> Finder["findMarkdownLinkAt"]
    Formatter --> EditorApi["Editor Text API"]
    EditorApi --> HostEditor
```

### Dependency Boundaries

The module's direct boundaries are visible in the implementation:

| Boundary | Imported capability | Role in the module |
| --- | --- | --- |
| Editor integration | `ICommand`, `TextAreaTextApi`, and `TextRange` from `@uiw/react-md-editor` | Types the command list, editor API, and selection ranges. A dynamic import loads the vendor command registry. |
| Link interpretation | `findMarkdownLinkAt` and `MarkdownLinkFields` | Finds an existing link around the caret or selection and supplies the link field shape. |
| Link serialization | `formatMarkdownLink` | Converts submitted fields into replacement Markdown text. |
| Design-system controls | `Button`, `Form`, `Input`, `ModalV2`, and `TabSelector` | Supplies the dialog structure and interaction controls. |
| React runtime | `useEffect`, `useId`, `useMemo`, `useState`, and `ReactNode` | Manages command loading, stable form identity, derived commands, local form state, and the returned dialog element. |

The link utility and design-system components are dependencies of the library artifact, not separate modules implemented by this file. The application receives this behavior through the OpenFrame OSS Library frontend-core package.

## Component Interaction

The hook and dialog deliberately have separate responsibilities. The hook owns editor state and text replacement. The dialog owns form state and user-facing actions.

```mermaid
sequenceDiagram
    participant User
    participant Editor as Markdown Editor
    participant Hook as useMarkdownLinkCommand
    participant Finder as Link Finder
    participant Dialog as MarkdownLinkDialog
    participant Formatter as Link Formatter

    User->>Editor: Click link button or press Ctrl/Cmd+L
    Editor->>Hook: Execute command with state and editor API
    Hook->>Finder: Inspect text and selection range
    Finder-->>Hook: Existing link or no match
    Hook->>Dialog: Open with initial fields and edit mode
    User->>Dialog: Enter text, URL, and search-engine choice
    Dialog->>Hook: Submit link fields
    Hook->>Formatter: Format fields as Markdown
    Formatter-->>Hook: Replacement text
    Hook->>Editor: Set range and replace selection once
    Editor-->>User: Updated link and native undo history
```

## `useMarkdownLinkCommand`

`useMarkdownLinkCommand` returns a `MarkdownLinkCommand` object with two values:

- `commands`: the vendor command list with the `link` command replaced, or `undefined` while the vendor command module is loading.
- `linkDialog`: a `MarkdownLinkDialog` React element that the host renders beside the editor.

### Command Loading

The hook starts an effect that dynamically imports `@uiw/react-md-editor`. Once loaded, it calls `commands.getCommands()` and stores the result. Dynamic loading keeps the command registry out of the initial synchronous path and allows the editor to retain its own defaults if the chunk fails to load.

The effect uses a cancellation flag. If the component unmounts before the import resolves, the result is ignored. A chunk-load failure is reported with `console.error`, and the hook leaves `commands` undefined rather than preventing the editor from rendering.

### Command Replacement

After vendor commands are available, `useMemo` maps over them:

- Commands whose name is not `link` are returned unchanged.
- The command named `link` is replaced with a command using the same icon.
- The replacement advertises the `ctrlcmd+l` shortcut and an accessible label describing the add-or-edit behavior.
- Its `execute` callback finds a link at the current editor position and opens the dialog with the appropriate range and initial values.

The memoized command list depends on the loaded vendor commands. Pending link state is intentionally managed separately so opening or submitting a dialog does not require rebuilding the command list.

## Link Detection and Initial Values

When the command executes, it calls `findMarkdownLinkAt` with the complete editor text and the current selection start and end. There are two paths.

### Editing an Existing Link

If a link is found, the hook stores:

- The editor API used for the eventual write.
- The exact range occupied by the existing link.
- The existing link text, URL, and relationship values.
- `editing: true`.

The dialog title becomes `Edit link`, and the destructive action is `Remove link`.

### Adding a New Link

If no link is found, the hook uses the current editor selection as the replacement range and derives initial fields from the selected text. The internal URL detector treats text beginning with any of these forms as URL-like:

- `http://` or `https://`
- `www.`
- `mailto:`
- `/`
- `#`

URL-like selected text becomes the initial URL with blank link text. Other selected text becomes the initial link text with a blank URL. The new-link path sets `editing: false`.

```mermaid
flowchart TD
    Start["Link command executes"] --> Inspect["Inspect text at selection"]
    Inspect --> Existing{{"Existing Markdown or HTML link?"}}
    Existing -->|"Yes"| EditState["Use link range and existing fields"]
    Existing -->|"No"| Selection["Inspect selected text"]
    Selection --> UrlLike{{"Looks like URL?"}}
    UrlLike -->|"Yes"| UrlState["Seed URL and leave text blank"]
    UrlLike -->|"No"| TextState["Seed text and leave URL blank"]
    EditState --> Open["Open dialog in edit mode"]
    UrlState --> OpenNew["Open dialog in add mode"]
    TextState --> OpenNew
```

## `MarkdownLinkDialog`

`MarkdownLinkDialog` is a controlled-by-props modal with local form state. Its props are:

| Prop | Type | Description |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the modal is visible. |
| `initial` | `MarkdownLinkFields` | Link text, URL, and relationship values used to seed the form. |
| `editing` | `boolean` | Selects edit-mode labels and whether the remove action is available. |
| `onSubmit` | `(link: MarkdownLinkFields) => void` | Receives normalized form values after validation. |
| `onRemove` | `() => void` | Replaces an existing link with its text. |
| `onClose` | `() => void` | Closes the modal without changing editor text. |

### Form State and Reseeding

The dialog initializes local `text`, `url`, and `rel` state from `initial`. Because the modal remains mounted while different links may be opened, it tracks the last `{ isOpen, initial }` pair. During rendering, a changed pair is recorded and, when open, the local fields are reseeded from the new initial values.

This behavior prevents stale values from a previously edited link from appearing when the user opens the dialog for another link. It also supports the host's pattern of rendering the dialog element continuously while controlling visibility through `isOpen`.

### URL Validation and Normalization

The submit handler trims the URL and refuses to submit when the trimmed value is empty. On a valid submission, it trims the link text and passes the trimmed URL together with the selected relationship values to `onSubmit`.

The dialog does not implement URL scheme validation or network validation. It only enforces the presence of a non-whitespace URL. Any additional safety or policy checks belong to the consuming application or the shared link-formatting layer.

### Search-Engine Relationship Selection

The `TabSelector` presents four choices:

| Choice | Stored relationship values | Meaning shown to users |
| --- | --- | --- |
| Follow | `[]` | Search engines follow the link by default. |
| Nofollow | `['nofollow']` | Search engines are asked not to follow the link. |
| Sponsored | `['sponsored']` | The link is associated with an ad, paid placement, or sponsorship. |
| UGC | `['ugc']` | The link appears in user-written content such as comments. |

`choiceOf` chooses the most specific display value from an existing relationship list, using this precedence: Sponsored, UGC, Nofollow, then Follow. When the user changes the selector, the dialog replaces the relationship list with either an empty list or a single selected relationship.

Consequently, an existing link can preserve multiple relationship values while it is merely displayed, but changing the selector intentionally reduces the stored list to the selected value. The default Follow choice serializes without a `rel` attribute.

### Modal Actions

The footer changes according to mode:

- Add mode shows `Cancel` and `Add link`.
- Edit mode shows `Remove link` and `Save`.
- The submit button is associated with the form through its generated form ID, so pressing Enter in either input submits the form.
- The submit button is disabled while the trimmed URL is empty.
- Removing a link invokes the hook's remove callback and preserves the original link text.

## Write and Undo Semantics

The hook's `write` helper is the central mutation boundary. It performs three steps:

1. Clear the pending link state so the dialog closes.
2. Restore the stored range through `setSelectionRange`.
3. Replace that range through `replaceSelection` with the formatted link or plain link text.

The replacement is intentionally performed through the editor's own `TextAreaTextApi`, rather than by changing a separate document state directly. This keeps the operation as one editor edit and allows native Undo to restore the complete prior range.

```mermaid
flowchart TD
    Submit["Dialog submits fields"] --> Format["Format Markdown link"]
    Format --> Close["Clear pending dialog state"]
    Close --> Restore["Restore stored editor range"]
    Restore --> Replace["Replace selection once"]
    Replace --> History["Editor records one undoable edit"]

    Remove["Dialog removes link"] --> CloseRemove["Clear pending dialog state"]
    CloseRemove --> RestoreRemove["Restore stored editor range"]
    RestoreRemove --> Plain["Replace with original link text"]
    Plain --> HistoryRemove["Editor records one undoable edit"]
```

## Output Behavior

The module delegates serialization to `formatMarkdownLink`. Based on the dialog's fields, the resulting content represents:

- Link text and a URL for a normal Markdown link.
- A relationship-bearing link when the selected value is Nofollow, Sponsored, or UGC.
- Plain link text when an existing link is removed.

The module itself should be treated as an editor integration layer. Consumers should rely on the shared formatter for the exact Markdown syntax and escaping rules instead of reproducing serialization logic in application code.

## Lifecycle and State Model

```mermaid
stateDiagram-v2
    [*] --> LoadingCommands
    LoadingCommands --> CommandsReady: "Vendor commands loaded"
    LoadingCommands --> DefaultsRemain: "Chunk load fails"
    CommandsReady --> Idle: "Replacement command created"
    Idle --> Inspecting: "Link command executes"
    Inspecting --> AddDialog: "No existing link"
    Inspecting --> EditDialog: "Existing link found"
    AddDialog --> Idle: "Cancel or close"
    EditDialog --> Idle: "Close without changes"
    AddDialog --> Writing: "Submit valid URL"
    EditDialog --> Writing: "Save valid URL"
    EditDialog --> Writing: "Remove link"
    Writing --> Idle: "Editor replacement completes"
    DefaultsRemain --> [*]
```

## Accessibility and Interaction Details

The implementation provides several interaction safeguards:

- The toolbar command has an `aria-label` and title that include the keyboard shortcut.
- The URL input receives autofocus when the dialog opens.
- Form submission is available through the keyboard because the submit button is associated with the form ID.
- The URL field uses `inputMode="url"` to request a URL-oriented virtual keyboard on supported devices.
- The modal is responsible for close behavior through `ModalV2`, while the hook clears pending state through `onClose`.
- Relationship choices include explanatory hint text so users can understand the search-engine effect of each selection.

## Integration Guidance

A host Markdown editor should:

1. Call `useMarkdownLinkCommand` from a client-side React component.
2. Pass the returned `commands` to the editor's command configuration when it is defined.
3. Render the returned `linkDialog` beside the editor instance.
4. Continue to use the editor's normal value and change handling for document persistence.
5. Avoid duplicating link detection, relationship precedence, or replacement logic in the host.

The hook can temporarily return `undefined` for `commands` while the vendor command registry loads. Hosts should tolerate that state and allow the editor's default behavior during the loading window, as documented by the `MarkdownLinkCommand` interface.

## Failure and Edge Cases

| Situation | Behavior |
| --- | --- |
| Vendor command chunk fails to load | Logs an error and leaves the editor's default toolbar commands available. |
| Component unmounts during command loading | Ignores the late import result through the cancellation flag. |
| URL contains only whitespace | Submit is blocked and the submit button remains disabled. |
| Selected text resembles a URL | Seeds the URL field instead of the link-text field. |
| No text is selected | Opens an add dialog with empty text and URL fields. |
| Existing link is found | Opens edit mode using the exact existing range. |
| User closes the dialog | Clears pending state without modifying editor text. |
| User removes an existing link | Replaces the full link syntax with its original text. |
| Existing link contains multiple relationship values | Displays the highest-precedence choice; values remain until the user changes the choice. |

## Maintenance Notes

When modifying this module, preserve these invariants:

- Keep the editor range and `TextAreaTextApi` together in pending state so a delayed dialog submission writes to the intended editor location.
- Continue to perform replacement through the editor API to preserve undo behavior.
- Keep command loading cancellable so unmounted editors do not receive asynchronous state updates.
- Keep the form's generated ID connected to the submit button so keyboard submission works from both inputs.
- Treat `formatMarkdownLink` and `findMarkdownLinkAt` as the shared sources of truth for link serialization and detection.
- Update relationship labels and hints together when changing the supported relationship choices.

## Summary

Markdown Link Command Ui is a focused adapter between `@uiw/react-md-editor`, OpenFrame's shared Markdown link utilities, and the frontend design system. `useMarkdownLinkCommand` replaces the editor's link command and manages pending editor ranges, while `MarkdownLinkDialog` provides a controlled add, edit, and remove workflow. The resulting edit is applied once through the editor API, giving users consistent link behavior and native undo support without requiring the host application to duplicate link parsing or formatting logic.
