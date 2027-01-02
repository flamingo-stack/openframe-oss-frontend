# Copy To Clipboard Hooks

The Copy To Clipboard Hooks module provides a React hook for copying text or asynchronously produced clipboard values. It centralizes clipboard writes through the shared `writeClipboard` utility, reports success or failure with toast notifications, and exposes a short-lived `copied` state for button labels, icons, and other transient UI feedback.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed at runtime by this repository's web application. The documented source is [`use-copy-to-clipboard.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-copy-to-clipboard.ts).

## Module Scope

This module contains one public type and one hook implementation:

- **`CopyToClipboardWords`** defines customizable success and error copy for toast messages.
- **`useCopyToClipboard`** coordinates the clipboard write, toast notification, transient copied state, reset timing, and unmount safety.

The module does not implement clipboard permissions, browser-specific clipboard APIs, or toast rendering itself. Those responsibilities remain with the shared `writeClipboard` utility and `useToast` hook.

## Architecture Overview

The hook is an adapter between a component's copy action and two shared services: the clipboard writer and the toast system. Component-local state is limited to the `copied` indicator and its reset timer.

```mermaid
flowchart LR
    Component["React Component"] --> Hook["useCopyToClipboard"]
    Hook --> Writer["writeClipboard"]
    Writer --> Browser["Browser Clipboard"]
    Hook --> ToastHook["useToast"]
    ToastHook --> ToastSystem["Global Toast System"]
    Hook --> LocalState["copied State"]
    LocalState --> Component
```

### Runtime Ownership

The hook belongs to the `@flamingo-stack/openframe-frontend-core` artifact, not to an application-specific feature. The OpenFrame OSS Frontend application imports and runs the artifact's hook through its web application. The upstream source file is the authoritative implementation for the hook and its public words type.

## Public API

### `CopyToClipboardWords`

`CopyToClipboardWords` is an optional message contract. Each property is optional so callers can override only the part of the message that differs from the defaults.

| Property | Meaning | Default used by the hook |
| --- | --- | --- |
| `successTitle` | Title shown after a successful copy | `Copied` |
| `successDescription` | Description shown after a successful copy | `Copied to clipboard` |
| `errorTitle` | Title shown when copying fails | `Copy failed` |
| `errorDescription` | Fallback description shown when the browser refuses the write | `Could not copy to clipboard` |

The same shape can be supplied when the hook is initialized or per call. Per-call words take precedence over hook-level words.

### `useCopyToClipboard(options?)`

The hook accepts an optional configuration object containing the `CopyToClipboardWords` fields plus `resetDelay`.

| Option | Type | Default | Purpose |
| --- | --- | --- | --- |
| `successTitle` | `string` | `Copied` | Default success toast title |
| `successDescription` | `string` | `Copied to clipboard` | Default success toast description |
| `errorTitle` | `string` | `Copy failed` | Default error toast title |
| `errorDescription` | `string` | `Could not copy to clipboard` | Fallback error description |
| `resetDelay` | `number` | `2000` | Duration, in milliseconds, for the `copied` state |

The return value is an object with two members:

| Member | Type | Description |
| --- | --- | --- |
| `copy` | `(value, words?) => Promise<boolean>` | Attempts the clipboard write and reports whether it succeeded |
| `copied` | `boolean` | Indicates that the most recent write succeeded and its reset window has not elapsed |

The `value` argument is a `ClipboardValue` accepted by the shared clipboard writer. The implementation explicitly supports a string or a value that is still being read asynchronously. The exact value contract is owned by the shared `clipboard` utility.

## Copy Lifecycle

A call to `copy` follows the same sequence regardless of whether the value is immediately available or still being read.

```mermaid
flowchart TD
    Start["Component calls copy"] --> Compose["Merge hook words and per-call words"]
    Compose --> Write["Await writeClipboard(value)"]
    Write --> Result{{"Write succeeds?"}}
    Result -->|"No"| ReadState["Check whether an asynchronous value was unreadable"]
    ReadState --> ErrorReason["Select value error or fallback description"]
    ErrorReason --> ErrorToast["Show destructive error toast"]
    ErrorToast --> Failure["Return false"]
    Result -->|"Yes"| SuccessToast["Show success toast"]
    SuccessToast --> Mounted{{"Component still mounted?"}}
    Mounted -->|"No"| SuccessUnmounted["Return true without local state update"]
    Mounted -->|"Yes"| MarkCopied["Set copied to true"]
    MarkCopied --> ReplaceTimer["Clear and replace prior reset timer"]
    ReplaceTimer --> Reset["After resetDelay, set copied to false"]
    Reset --> Success["Return true"]
    SuccessUnmounted --> Success
```

### Success Behavior

When `writeClipboard` resolves:

1. The hook shows a success toast with the merged success words and a `success` variant.
2. If the component is still mounted, it sets `copied` to `true`.
3. Any existing reset timer is cleared so a newer copy owns the reset window.
4. A new timer changes `copied` back to `false` after `resetDelay`.
5. The promise resolves to `true`.

The success toast is global, while `copied` is component-local. This distinction is why a successful write can still return `true` after the component has unmounted without attempting a state update.

### Failure Behavior

When `writeClipboard` rejects:

1. The hook determines whether a non-string asynchronous value itself could not be read.
2. If that value rejected with an `Error` containing a message, that message becomes the toast description.
3. Otherwise, the configured `errorDescription` is used.
4. The hook shows a destructive error toast using the configured `errorTitle`.
5. The promise resolves to `false`.

Failure does not set `copied` to `true`, and the failure path does not schedule a reset timer.

## Message Resolution

Message configuration is resolved per copy. The hook-level defaults are copied into a temporary message object, then the optional words passed to `copy` overwrite matching fields.

```mermaid
flowchart LR
    HookWords["Hook-level words"] --> Merge["Per-copy merge"]
    CopyWords["Words supplied to copy"] --> Merge
    Merge --> SuccessPath["Success toast"]
    Merge --> ErrorPath["Error toast"]
```

This allows one component to reuse the hook for multiple values while giving each action distinct copy. For example, a component can use one instance for copying a username and a password, with separate titles or descriptions for each action.

## State And Timer Management

The hook maintains two mutable lifecycle references and one rendered state value:

- **`copied`** is React state exposed to the caller.
- **`resetTimer`** stores the currently active timeout so it can be replaced by a later copy or cleared during cleanup.
- **`unmounted`** records whether the owning component has been removed from the tree.

The effect that initializes lifecycle handling resets `unmounted` to `false`. Its cleanup function sets it to `true`, clears an active timeout, and removes the timer reference. The timeout callback also checks `unmounted` before changing state.

This protects the hook from two common races:

- A component unmounts while an asynchronous clipboard value is still being read.
- A component unmounts while the copied-state reset timeout is pending.

```mermaid
sequenceDiagram
    participant Component as React Component
    participant Hook as Copy Hook
    participant Writer as Clipboard Writer
    participant Timer as Reset Timer

    Component->>Hook: copy(value)
    Hook->>Writer: writeClipboard(value)
    Writer-->>Hook: successful write
    Hook-->>Component: success toast
    Hook->>Timer: schedule copied reset
    Component->>Hook: unmount
    Hook->>Timer: clear pending reset
    Writer-->>Hook: late completion, if asynchronous
    Hook-->>Component: no local state update
```

## Integration Pattern

A component typically consumes the hook by reading `copy` for an event handler and `copied` for transient presentation. The hook owns notification and timing behavior, so the component should not duplicate those concerns.

```typescript
const { copy, copied } = useCopyToClipboard({
  successDescription: 'User identifier copied',
});

const handleCopy = () => copy(userIdentifier);
```

The example shows the hook's intended shape: pass the value to `copy`, await the returned promise when the caller needs the result, and use `copied` only for temporary UI feedback. The exact control, styling, and accessibility treatment remain the responsibility of the consuming component.

### Per-Action Messaging

Use the second `copy` argument when the same hook instance serves multiple copy actions.

```typescript
await copy(username, {
  successTitle: 'Username copied',
  successDescription: 'The username is ready to paste',
});

await copy(password, {
  successTitle: 'Password copied',
  successDescription: 'The password is ready to paste',
});
```

Per-action words are merged only for that invocation; they do not mutate the hook's defaults or affect later calls.

## Dependency Boundaries

The module has a deliberately small dependency surface:

| Dependency | Responsibility | Boundary |
| --- | --- | --- |
| React `useCallback` | Keeps the returned `copy` function stable until its inputs change | Hook implementation |
| React `useEffect` | Registers lifecycle cleanup | Hook implementation |
| React `useRef` | Stores timer and mounted-state references without rerendering | Hook implementation |
| React `useState` | Exposes transient copied status | Hook implementation |
| `writeClipboard` | Performs the actual clipboard write | Shared clipboard utility in OpenFrame Frontend Core |
| `useToast` | Publishes success and failure notifications | Shared toast hook in OpenFrame Frontend Core |

The hook does not call a backend, persist clipboard contents, or communicate through NATS. Its only external side effects are the shared clipboard write and toast publication.

## Operational Considerations

### Browser And Permission Failures

Clipboard access is environment-dependent. A browser may reject a write because of permissions, security policy, user activation requirements, or an unavailable clipboard API. Such failures are represented by `copy` returning `false` and a destructive toast using the configured fallback error text.

### Asynchronous Values

When the supplied value is not a string, the hook waits for the shared writer and, on failure, separately checks whether the value itself was unreadable. If the value's rejection is an `Error` with a message, that message is preferred because it can preserve a server or producer-specific reason.

### Repeated Copies

Every successful copy replaces the previous reset timer. Consequently, repeated successful copies keep `copied` active for one full `resetDelay` interval after the latest successful copy rather than allowing an older timer to clear the state early.

### Unmounting

A successful clipboard write still returns `true` if the component unmounts before the write completes. The hook has already established the global outcome through the toast path, but it intentionally skips local state updates because the component no longer exists.

## Testing Guidance

Tests for consumers or the hook should cover the observable contract rather than browser implementation details:

- A successful string copy returns `true`, shows a success toast, and sets `copied` temporarily.
- A rejected clipboard write returns `false` and shows a destructive toast.
- A per-call message overrides the corresponding hook-level message.
- A rejected asynchronous value's error message is preferred when available.
- A later successful copy clears and replaces the previous reset timer.
- Cleanup clears a pending timer.
- A late asynchronous result after unmount does not update local state.
- The default reset interval is two seconds, while a configured `resetDelay` is honored.

Tests should mock the shared clipboard writer and toast hook at their boundaries. They should not depend on a real browser clipboard or on a particular toast renderer.

## Source Reference

The complete implementation, including the `CopyToClipboardWords` contract and `useCopyToClipboard` lifecycle behavior, is maintained in the OpenFrame OSS Library source file [`use-copy-to-clipboard.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-copy-to-clipboard.ts).
