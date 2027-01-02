# Snapshot Delivery

## Purpose

The Snapshot Delivery sub-module replaces direct `yalc push` behavior for local development. It publishes a package snapshot, updates only applications developed against the same library checkout, and replaces files atomically so a running development server does not observe a half-copied package.

Source: [push-snapshot.mjs](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/scripts/push-snapshot.mjs)

## Delivery Flow

```mermaid
flowchart TD
    Checkout["Library checkout"] --> Context["Resolve change-set context"]
    Context --> Store["Select matching Yalc store"]
    Checkout --> Publish["Yalc publish without scripts"]
    Store --> Snapshot["Package snapshot"]
    Publish --> Snapshot
    Snapshot --> Apps["Find linked applications"]
    Apps --> Filter["Keep applications belonging to checkout"]
    Filter --> Sync["Atomic in-place synchronization"]
    Sync --> AppCopy[".yalc package and node_modules"]
```

## Checkout and Ownership

### `thisLibrary`

Resolves the package root, detects whether the checkout is the main clone or belongs to an active change set, and selects the store associated with that checkout. An isolated checkout that is not part of a recognized change set fails rather than publishing into an unrelated store.

### `libraryOf`

Reads the change-set environment of an application and returns the real path of the library worktree it uses. Applications without an explicit library worktree are associated with the main clone.

### `belongsTo`

Determines whether an application is allowed to receive a snapshot. A change-set application must point to the same library root; applications using another checkout are skipped. Main-clone behavior is handled through the main-library flag.

## Synchronization

### `syncInPlace`

Compares the source snapshot and destination recursively, excluding `node_modules`. It identifies added, changed, and removed files, then stages copies beside the destination package. Each staged file is copied, given the source mode, and renamed into place.

The synchronization order is deliberate:

1. Add new files.
2. Replace changed files, with `package.json` last among changed files.
3. Remove files no longer present.
4. Remove empty directories left by deleted files.

This ensures a watcher sees a complete file at a path rather than a delete-and-copy gap. Up to 32 file operations run concurrently.

### `updateApp`

Synchronizes the snapshot into the application’s `.yalc` package. If `node_modules` already points to that copy, no second installation is needed. For a real Yalc installation, the installed folder is synchronized directly. Otherwise, a temporary symlink is renamed into place so the application switches package references atomically.

## Publishing

### `pushSnapshot`

Coordinates publishing and updating:

- Resolves the library checkout and package metadata.
- Runs `yalc publish --changed --no-scripts` unless the caller requested an existing snapshot only.
- Removes Yalc’s per-publish signature from the stored `package.json`, avoiding needless package-manifest churn.
- Finds linked applications in both the checkout store and the global store.
- Filters them through `belongsTo`.
- Updates eligible applications and reports skipped applications.

The `--to` command-line option restricts the update to one application. `NOT_LINKED` is exit code `3` when that application is not registered with Yalc.

## Safety Properties

- A library checkout cannot accidentally replace an application developed against another checkout.
- A changed file is never intentionally absent during replacement.
- Deleted files are removed only after all wanted files are present.
- Package metadata changes happen after other changed files.
- The store used by a change set is selected from that change set rather than inherited blindly from the shell.

## Application Impact

This workflow lets OpenFrame OSS Frontend consume rapid local changes from the OpenFrame OSS Library without rebuilding unrelated applications or leaving the development server with an incomplete package. It is a development-delivery mechanism, not a production deployment path.
