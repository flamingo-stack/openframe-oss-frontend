# Branding Icons Hooks Types

## Overview

The Branding Icons Hooks Types module defines the client-side state model and workflow for editing the three configurable product icons in the branding settings experience. Its central hook, `useBrandIcons`, separates local file validation and preview state from persistence, so selecting a file does not upload it until the user explicitly saves.

The module manages:

- The application icon, Windows tray icon, and macOS menu bar icon.
- Asynchronous file checks and stale-result protection when users select files repeatedly.
- Object URLs used for local previews and their lifecycle cleanup.
- Refused-file feedback, including an optional preview for a drawable but invalid macOS menu bar icon.
- Upload and clear operations through authenticated endpoints.
- Reconciliation between a locally saved result and the branding record returned by the server.

The implementation lives in [`use-brand-icons.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/branding/hooks/use-brand-icons.ts).

## Module Position

Branding Icons Hooks Types is part of the settings branding area and sits between the branding form and the authenticated media API. It consumes the branding model and icon specifications from the branding types module, delegates validation to the brand-icon checking utility, and exposes view-ready state plus save operations to its caller.

```mermaid
flowchart LR
    BrandingForm["Branding Settings Form"] -->|"pick, clear, discard"| BrandHook["useBrandIcons"]
    BrandHook -->|"check selected file"| IconCheck["Brand Icon Validator"]
    BrandHook -->|"read current icons and endpoints"| BrandingTypes["Branding Types"]
    BrandHook -->|"authenticated upload or delete"| ImageApi["Image API"]
    ImageApi -->|"updated branding record"| BrandingForm
```

## Responsibilities And Boundaries

### Responsibilities

The hook owns transient editing concerns that belong to the browser:

- Staging an accepted `File` without sending it immediately.
- Representing a clear operation separately from an upload.
- Reporting validation warnings independently from hard refusal reasons.
- Exposing a stable field shape for each icon.
- Cancelling the effect of older asynchronous checks.
- Revoking browser-created object URLs when the hook unmounts.
- Producing per-icon `IconChange` objects that the surrounding save coordinator can execute.

### Boundaries

The hook does not define the image validation rules, render UI, or directly update the complete branding record. The validator decides whether a file is acceptable. The authenticated upload helpers perform network operations. The caller decides when to invoke each returned change's `save` function and when to refetch or reconcile branding data.

## Core Data Model

The module uses four public contracts and two internal state contracts.

### Brand Icon Field

`BrandIconField` is the view-facing state for one icon:

| Property | Meaning |
| --- | --- |
| `url` | Preview URL for the staged file, a recently saved file, or the server icon. `undefined` means the default OpenFrame icon is being used. |
| `warnings` | Non-fatal validation warnings for an accepted staged upload. |
| `refused` | A refusal object containing the reason and, when safe, a drawable preview URL. |
| `checking` | Indicates that the selected file is still being validated. |

### Icon Change

`IconChange` is the persistence contract returned by `changes()`:

- `key` identifies the icon.
- `save()` performs the authenticated upload or delete.
- `isIn(branding)` determines whether a later branding response already reflects the requested change.

This lets a parent save flow handle several independent icon changes without requiring the hook to own the complete form submission lifecycle.

### Refused Icon

`RefusedIcon` contains a required human-readable `reason` and an optional `url`. The optional URL is only supplied for a refused macOS menu bar icon when the browser can draw the file and the file is not classified as unreadable. This allows the menu bar preview to explain why an otherwise drawable image was rejected without attempting to display damaged content.

### Saved Icon

The internal `SavedIcon` record contains:

- `url`, which preserves the local object URL for a just-saved upload, or `undefined` after a clear.
- `replaced`, the server hash that existed when the save began.

The hash is used to keep a local preview visible until the next branding response stops returning the replaced hash.

### Branding Input

The hook accepts `Branding | null`. The branding record supplies the current icon image and hash for each `BrandIconKey`. A null value is supported during loading or when no branding record has been received yet.

## Icon Inventory And Configuration

The hook obtains the icon inventory from `BRAND_ICON_KEYS` and endpoint metadata from `BRAND_ICONS`. The inventory is intentionally centralized: the same three keys drive field projection, change generation, edit detection, cancellation, and save reconciliation.

```text
appIcon
trayIconWindows
menuBarIconMacos
```

Each icon specification describes the server endpoint and presentation rules through the branding types module. The hook does not duplicate minimum dimensions or validation text; it passes the selected key and file to `checkBrandIcon`.

## State Architecture

The hook maintains four per-icon maps:

| State | Purpose |
| --- | --- |
| `edits` | Accepted staged uploads or clear operations that have not yet been saved. |
| `refused` | The latest rejected selection and its optional preview. |
| `saved` | A just-saved local preview and the server hash it replaced. |
| `checking` | Validation status for each icon. |

Two refs support correctness without causing extra renders:

- `picks` stores a monotonically increasing selection identifier per icon.
- `objectUrls` tracks every object URL created by the hook so it can be revoked during cleanup.

```mermaid
flowchart TD
    HookState["useBrandIcons State"] --> Edits["Staged Edits"]
    HookState --> Refused["Refused Files"]
    HookState --> Saved["Recently Saved Previews"]
    HookState --> Checking["Validation Status"]
    HookRefs["useRef Support"] --> PickIds["Latest Pick Identifiers"]
    HookRefs --> ObjectUrls["Tracked Object URLs"]
    PickIds --> AsyncGuard["Drop Stale Check Results"]
    ObjectUrls --> Cleanup["Revoke On Unmount"]
```

## Selection And Validation Flow

The `pick` operation is asynchronous and deliberately stages only accepted files.

1. Increment the icon's selection identifier.
2. Mark that icon as checking.
3. Run `checkBrandIcon(key, file)`.
4. For a refused macOS menu bar icon, test whether `createImageBitmap` can draw it, unless the reason is `UNREADABLE`.
5. Ignore the result if a newer selection or cancellation has changed the identifier.
6. For an accepted file, clear the refusal, create an object URL, and store an upload edit with validation warnings.
7. For a refused file, preserve the previous edit and store the refusal details.

The stale-result guard matters because validation can complete out of order. A slow check for an older file must not replace the result of a newer selection.

```mermaid
sequenceDiagram
    participant User as User
    participant Hook as useBrandIcons
    participant Validator as Brand Icon Validator
    participant Browser as Browser Image Decoder
    participant Form as Branding Form
    User->>Form: Select a file
    Form->>Hook: pick(icon key, file)
    Hook->>Hook: Increment latest pick identifier
    Hook->>Validator: Check key and file
    alt Refused macOS menu bar icon
        Hook->>Browser: Test whether file is drawable
        Browser-->>Hook: Drawable or not drawable
    else Accepted or other refusal
        Hook->>Hook: Skip drawable preview test
    end
    Hook->>Hook: Compare result with latest pick identifier
    alt Result is current and accepted
        Hook-->>Form: Staged preview, warnings, checking false
    else Result is current and refused
        Hook-->>Form: Refusal and optional preview
    else Result is stale
        Hook-->>Form: Ignore result
    end
```

## Edit Operations

### Pick

`pick(key, file)` validates before staging. An accepted file becomes an upload edit with a browser object URL. A refused file does not replace an existing staged or saved value. This preserves a usable preview while the user corrects the selection.

### Clear

`clear(key)` invalidates any in-flight check for that icon, resets checking and refusal state, and creates a clear edit only when an icon currently exists. If there is no saved icon, clearing simply removes the staged edit because there is nothing for the server to delete.

### Discard

`discard()` invalidates all outstanding checks, clears refusal and checking state, and removes all unsaved edits. It does not call the network and does not alter the recently saved preview map.

### Change Detection

`hasEdits` is true when any icon has an upload or clear edit. `isChecking` is true while any icon validation is pending. The `fields` and `savedUrls` projections always return all three icon keys, which keeps consumers from having to handle missing keys.

## Save And Reconciliation Flow

`changes()` converts staged edits into an array of `IconChange` records. It does not perform network operations itself.

For an upload edit:

1. `save()` calls `uploadWithAuth` with the configured endpoint and selected `File`.
2. The local preview URL is recorded in `saved` together with the hash that was present before the save.
3. The edit is removed.

For a clear edit:

1. `save()` calls `deleteWithAuth` with the configured endpoint.
2. The saved local URL becomes `undefined`.
3. The edit is removed.

`isIn(next)` then checks the next branding record. An upload is considered present when the icon exists and its hash differs from the replaced hash. A clear is considered present when the icon is null.

```mermaid
flowchart TD
    Start["Unsaved Icon Edit"] --> Build["Build IconChange"]
    Build --> Decision{{"Upload or clear?"}}
    Decision -->|"Upload"| Upload["uploadWithAuth endpoint and file"]
    Decision -->|"Clear"| Delete["deleteWithAuth endpoint"]
    Upload --> LocalSaved["Record local preview and replaced hash"]
    Delete --> LocalCleared["Record cleared local state"]
    LocalSaved --> RemoveEdit["Remove edit"]
    LocalCleared --> RemoveEdit
    RemoveEdit --> Refetch["Receive later Branding record"]
    Refetch --> Reconcile["isIn compares server icon state"]
```

## Preview Resolution

The `savedUrl` helper resolves the URL shown when there is no active edit:

1. If a recently saved record exists and the server still returns the hash it replaced, return the local saved URL. This avoids a preview gap while the uploaded asset propagates.
2. Otherwise, call `getFullImageUrl` with the server image URL and hash.
3. If there is no server icon, return `undefined`, representing the OpenFrame default.

An active upload edit takes precedence over both sources. A clear edit intentionally returns `undefined`, so the form immediately reflects the pending removal.

## Object URL Lifecycle

Accepted files and eligible refused files are previewed with `URL.createObjectURL`. Every generated URL is added to `objectUrls.current`. On unmount, the hook revokes each URL and clears the set.

This ownership model prevents browser memory leaks during repeated selections. The implementation does not revoke URLs immediately when an edit is replaced; instead, it retains them until the hook is unmounted so a recently saved preview remains usable during reconciliation.

## Error And Concurrency Behavior

The hook has several deliberate safety behaviors:

- A validation result that no longer corresponds to the latest pick is discarded.
- `clear` and `discard` invalidate pending validation through the same pick identifier mechanism.
- A refusal never overwrites the existing accepted edit.
- Damaged or unreadable files are not rendered in the macOS menu bar refusal preview.
- Network failures from `save()` are not swallowed by the hook; the caller receives the rejected promise and can present the appropriate save error.
- The hook does not optimistically claim that the server has accepted an edit. `isIn` provides an explicit reconciliation check against a later `Branding` response.

## Integration Contract

A branding settings consumer typically uses the hook in this order:

1. Pass the current `Branding | null` record to `useBrandIcons`.
2. Render `fields.appIcon`, `fields.trayIconWindows`, and `fields.menuBarIconMacos`.
3. Disable or indicate a loading state while `isChecking` is true.
4. Call `pick`, `clear`, or `discard` in response to user actions.
5. When saving, iterate over `changes()` and await each `save()` operation according to the form's save policy.
6. Refetch or receive updated branding data and use `isIn` to determine whether each operation is reflected by the server.

The surrounding form remains responsible for submit buttons, error presentation, permissions, and coordinating branding fields unrelated to icons.

## Related Module Responsibilities

The module tree places adjacent concerns in separate modules:

- The branding types module defines the `Branding` record, icon keys, icon metadata, and image representation.
- The brand-icon checking utility validates image files and exposes the unreadable-file classification used by the macOS preview rule.
- The branding hook manages broader branding data and is the likely source of refreshed `Branding` records.
- The branding draft hook manages other staged brand parts; it is separate from per-icon file edits.
- Branding utility code provides image URL and upload infrastructure used by this hook.

These boundaries keep file validation, branding data modeling, and persistence helpers reusable without duplicating them in the hook.

## Maintenance Guidance

When adding or changing an icon:

1. Add the key and its metadata to the branding types module.
2. Ensure the validator understands the new key's constraints.
3. Confirm the key is included in the centralized icon key list consumed by `perIcon`, `clear`, `discard`, edit detection, and `changes`.
4. Verify that the API endpoint supports the upload and delete operations expected by `IconChange.save`.
5. Test rapid replacement, cancellation during validation, refusal after an existing selection, successful upload, clear, and delayed branding reconciliation.

The hook assumes the icon key list remains the single source of truth. Updating only one consumer can produce incomplete fields or changes that are never persisted.

## Testing Scenarios

Tests for this module should cover the following observable behavior:

| Scenario | Expected result |
| --- | --- |
| Accepted file selected | Field exposes an object URL and any non-fatal warnings. |
| Refused file selected | Refusal is exposed and the prior accepted state remains intact. |
| Drawable but invalid macOS menu bar icon | Refusal includes a preview URL unless the file is unreadable. |
| Unreadable file | No refusal preview URL is exposed. |
| Older validation completes after a newer selection | Older result has no effect. |
| Clear with a saved icon | A clear edit is generated and the field preview becomes empty. |
| Clear with no saved icon | The staged edit is removed without generating a delete operation. |
| Discard | All pending edits, refusals, and checking indicators are cleared. |
| Upload save | Authenticated upload runs, the edit is removed, and the local saved preview is retained. |
| Delete save | Authenticated delete runs and the local saved URL becomes undefined. |
| Branding hash changes after save | The server URL replaces the temporary saved preview. |
| Component unmount | All tracked object URLs are revoked. |

## Summary

Branding Icons Hooks Types is a transaction-oriented client hook for safe, staged icon editing. It provides deterministic per-icon state, protects against asynchronous selection races, keeps invalid files from replacing valid previews, and exposes persistence as explicit save commands. Its hash-aware reconciliation and object URL cleanup allow the branding interface to remain responsive without confusing local previews with confirmed server state.
