# Features Github Releases Manager

The Features Github Releases Manager module is a small controlled React feature for editing a collection of GitHub release links. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The module delegates the repeated-array editing behavior to the shared `ArrayEntryManager` component while supplying GitHub-specific labels, placeholder text, and iconography.

## Purpose And Scope

The module provides a consistent editor for release URLs associated with a product or content record. It supports:

- Displaying the current release-link collection.
- Adding an empty release entry.
- Editing a release URL.
- Removing an entry.
- Pasting multiple newline-separated URLs into an entry field.
- Reporting the updated collection to the parent through a controlled `onChange` callback.

The module does not fetch releases, validate GitHub URLs, publish releases, or call the GitHub API. A parent feature owns persistence, validation, authorization, and error presentation.

## Package And Source Location

The implementation comes from the shared OpenFrame frontend library:

- Source file: [github-releases-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/github-releases-manager.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The module's shared-array dependency is implemented by [`ArrayEntryManager`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/array-entry-manager.tsx).

## Architecture Overview

`GitHubReleasesManager` is an adapter around `ArrayEntryManager`. It defines the domain item shape and configures the generic editor for GitHub release URLs.

```mermaid
flowchart LR
    Parent["Parent Feature"] -->|"releases and onChange"| Manager["GitHubReleasesManager"]
    Manager -->|"GitHub-specific configuration"| ArrayManager["ArrayEntryManager"]
    ArrayManager -->|"controlled updates"| Parent
    ArrayManager -->|"shared UI primitives"| SharedUi["OpenFrame Frontend Core UI"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `GitHubReleaseLink` | Describes one release-link record with a required URL and optional display order. |
| `GitHubReleasesManager` | Supplies GitHub-specific configuration and forwards the controlled collection to the generic editor. |
| `ArrayEntryManager` | Implements list editing, add/remove actions, text input, multi-line paste handling, and optional save behavior. |
| Parent feature | Owns the source of truth and decides how changed links are validated and persisted. |

## Data Model

The exported `GitHubReleaseLink` interface contains two fields:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `github_release_url` | `string` | Yes | The full URL of a GitHub release. The manager treats it as editable text and does not validate its format. |
| `display_order` | `number` | No | Optional ordering metadata retained in the item object. The manager does not calculate or normalize it. |

The manager accepts an array of these records and emits a replacement array through `onChange`.

```typescript
interface GitHubReleaseLink {
  github_release_url: string;
  display_order?: number;
}
```

The generic editor creates new entries with an empty `github_release_url`. Existing object properties, including `display_order`, are preserved when the URL is edited or an unrelated item is removed.

## Public Component Contract

`GitHubReleasesManager` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `releases` | `GitHubReleaseLink[]` | None | Current controlled list of release links. |
| `onChange` | `(releases: GitHubReleaseLink[]) => void` | None | Callback invoked with the next list after an edit. |
| `className` | `string` | `''` | Optional class names applied to the outer manager container. |

The props interface is internal to the source file, but the function is exported and is intended to be used as a controlled component.

## Rendering Behavior

The component configures `ArrayEntryManager` with the following presentation values:

- Section title: `GitHub Releases`.
- URL placeholder: `https://github.com/org/repo/releases/tag/v2.0.0`.
- Empty state: `No GitHub releases linked. Click "Add Release" to link releases.`
- Add action: `Add Release`.
- Leading icon: the Lucide `ExternalLink` icon with the shared secondary text color.
- Field key: `github_release_url`.

Each item is rendered as a bordered row containing the external-link icon, a text input, and a remove button. The shared manager renders the add action beside the section label and shows the empty state when the collection has no entries.

## Interaction Flow

The manager is intentionally thin. User interactions are handled by `ArrayEntryManager`, which produces a new array and sends it to the parent.

```mermaid
sequenceDiagram
    participant User
    participant Manager as GitHubReleasesManager
    participant ArrayManager as ArrayEntryManager
    participant Parent as Parent Feature
    User->>ArrayManager: Add, edit, paste, or remove a release
    ArrayManager->>ArrayManager: Build the next release-link array
    ArrayManager->>Parent: Call onChange(nextReleases)
    Parent-->>Manager: Render updated releases
    Manager-->>User: Show the updated list
```

### Add A Release

1. The user selects `Add Release`.
2. `ArrayEntryManager` creates `{ github_release_url: '' }`.
3. The new entry is inserted at the beginning of the list by default.
4. The generic manager calls `onChange` with the new array.
5. The parent re-renders the manager with its updated source of truth.

### Edit A Release

1. The user changes the URL input.
2. The generic manager shallow-copies the array and the edited item.
3. Only `github_release_url` is replaced with the input value.
4. The updated array is passed to `onChange`.

### Remove A Release

1. The user selects the row's remove button.
2. The generic manager filters out the selected index.
3. The resulting array is passed to `onChange`.

### Paste Multiple Releases

When the clipboard contains more than one non-empty line, the shared manager treats each line as a release URL:

1. It trims lines and discards blank lines.
2. It prevents the browser's default multi-line paste behavior.
3. If the active field is empty, the first line fills that field.
4. Remaining lines are inserted after the active row.
5. If the active field already has content, all pasted lines are inserted after it.

A single-line paste uses normal browser input behavior.

## State And Persistence Model

The manager itself does not maintain the canonical release list. In the default configuration used here, `ArrayEntryManager` operates in immediate-update mode:

```mermaid
stateDiagram-v2
    [*] --> Displaying
    Displaying --> Editing: User changes an entry
    Editing --> ParentUpdate: onChange receives next list
    ParentUpdate --> Displaying: Parent supplies updated releases
    Displaying --> Empty: List has no entries
    Empty --> Editing: User adds a release
```

Because updates are optimistic, the parent should treat `onChange` as the boundary for persistence and failure handling. The shared manager catches rejected asynchronous `onChange` promises and logs an error, but it does not roll back the displayed list or provide domain-specific error UI. Applications that require draft editing and an explicit save step must configure `ArrayEntryManager` directly with its save-oriented options rather than through this wrapper.

## Dependency Boundaries

The module has two implementation dependencies:

1. `lucide-react` supplies the `ExternalLink` icon.
2. The local shared feature module `array-entry-manager` supplies all list-editing behavior and UI.

It has no direct network, storage, routing, authentication, or GitHub SDK dependency. The runtime behavior therefore depends on the parent component's integration with its own data source.

```mermaid
flowchart TD
    GitHubManager["GitHubReleasesManager"] --> LinkModel["GitHubReleaseLink"]
    GitHubManager --> ArrayManager["ArrayEntryManager"]
    GitHubManager --> ExternalIcon["ExternalLink icon"]
    ArrayManager --> Input["URL input"]
    ArrayManager --> Actions["Add and remove actions"]
    ArrayManager --> Paste["Multi-line paste handling"]
```

## Integration Guidance

A parent integrating this component should:

- Pass a stable array representing the current persisted or draft release links.
- Implement `onChange` to validate and persist the next array as appropriate.
- Preserve `display_order` when updating records if ordering is meaningful to the surrounding feature.
- Decide whether empty URLs are allowed; this component permits them while a new entry is being edited.
- Validate that URLs point to the intended GitHub release location before persistence if the product requires that constraint.
- Surface persistence failures at the parent level, since the manager has no domain-specific error state.

The component can be styled by passing `className`; the wrapper forwards that value to the outer container while the row and control styles remain owned by the shared manager.

## Operational Considerations

### Ordering

New entries are inserted at the top because the wrapper does not opt into the shared manager's end-insertion mode. The optional `display_order` field is data carried through the editor, not a value derived by the editor.

### URL Validation

The placeholder demonstrates the expected full-release URL format, but it is only guidance. The component accepts arbitrary strings, including empty strings, and does not normalize, canonicalize, or verify URLs.

### Error Handling

`onChange` may be synchronous or asynchronous. The shared manager invokes ordinary changes optimistically and catches rejected promises by logging an error. Persistence retries, notifications, rollback, and telemetry must be implemented by the parent integration.

### Accessibility And Interaction Details

The shared manager uses labeled controls and button actions supplied by the shared OpenFrame UI layer. Enter is prevented in the URL input so that editing a link does not accidentally submit an enclosing form. The external-link icon is decorative context for the release-link rows; the URL input remains the editable control.

## Testing Focus

Tests for an integration using this module should cover:

- Rendering an empty state when `releases` is empty.
- Adding a release and confirming the emitted item has an empty `github_release_url`.
- Editing a URL without losing `display_order`.
- Removing the correct item from a multi-item list.
- Pasting multiple newline-separated URLs into an empty field.
- Pasting multiple URLs after a field that already contains a value.
- Handling a rejected asynchronous `onChange` without an unhandled promise rejection.
- Parent-side validation and persistence of malformed or empty URLs, since those concerns are outside this module.

## Limitations

- The module manages links, not GitHub release metadata.
- It does not query GitHub or verify that a release exists.
- It does not expose a custom validation or error callback.
- It does not expose `ArrayEntryManager` options such as maximum item count, explicit save mode, custom labels, or custom row rendering.
- It does not itself assign or reorder `display_order` values.

## Summary

Features Github Releases Manager is a domain-specific configuration wrapper around the shared `ArrayEntryManager`. Its value is consistency: it gives release-link editing a recognizable title, URL hint, empty state, add action, and external-link icon while leaving state ownership and persistence with the parent feature. Changes to editing semantics should generally be made in the shared `ArrayEntryManager`; changes to GitHub-specific presentation belong in this wrapper.
