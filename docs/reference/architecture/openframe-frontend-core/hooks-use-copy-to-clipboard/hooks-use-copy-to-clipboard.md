# Hooks Use Copy To Clipboard

The Hooks Use Copy To Clipboard module provides a small client-side React hook for copying text through the browser Clipboard API. It combines the copy operation with user-visible toast feedback and a short-lived `copied` state that can be used to update a copy button or other interface.

The implementation belongs to the OpenFrame Frontend Core library and is consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` package. The source file is [`use-copy-to-clipboard.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-copy-to-clipboard.ts).

## Purpose and Scope

The hook standardizes three concerns that commonly accompany a copy action:

- Writing a supplied string to `navigator.clipboard`.
- Showing a success or failure toast.
- Exposing transient state so the caller can indicate that the copy completed.

It does not render a button, manage button styling, provide a clipboard fallback, or persist copied text. The consuming component remains responsible for invoking `copy`, choosing the text to copy, and presenting the `copied` state.

## Architecture Overview

The module is a client-only adapter around two browser and application services: the Clipboard API and the toast hook.

```mermaid
flowchart LR
    Caller["React component"] --> Hook["useCopyToClipboard"]
    Hook --> Clipboard["navigator.clipboard.writeText"]
    Hook --> Toast["useToast"]
    Hook --> State["copied state"]
    State --> Caller
```

The hook is implemented in the shared OpenFrame Frontend Core artifact rather than in an application-specific page. Applications assemble it with their own copy controls and provide the toast provider required by `useToast`.

## Core Component

### useCopyToClipboard

`useCopyToClipboard` is a React hook with an optional configuration object. Calling the hook returns an asynchronous `copy` function and a boolean `copied` value.

Conceptually, its contract is:

```typescript
interface UseCopyToClipboardOptions {
  successTitle?: string;
  successDescription?: string;
  errorTitle?: string;
  errorDescription?: string;
  resetDelay?: number;
}

type UseCopyToClipboardResult = {
  copy: (text: string) => Promise<void>;
  copied: boolean;
};
```

The options interface is defined inside the source module and is not exported as a separate public component. The result shape above describes the hook's returned value.

## Configuration

All options are optional. The implementation applies these defaults:

| Option | Default | Purpose |
| --- | --- | --- |
| `successTitle` | `Copied` | Title shown after a successful write. |
| `successDescription` | `Copied to clipboard` | Description shown after a successful write. |
| `errorTitle` | `Copy failed` | Title shown when the write fails. |
| `errorDescription` | `Could not copy to clipboard` | Description shown when the write fails. |
| `resetDelay` | `2000` | Delay, in milliseconds, before `copied` returns to `false`. |

A caller can customize copy feedback without duplicating toast calls in every component. The configured values are captured by the `copy` callback and are included in its dependency list, so changing them causes a new callback to be produced.

## Copy Lifecycle

A normal copy action follows this sequence:

```mermaid
sequenceDiagram
    participant Component as React component
    participant Hook as useCopyToClipboard
    participant Browser as Clipboard API
    participant Toast as Toast service
    Component->>Hook: copy(text)
    Hook->>Browser: writeText(text)
    alt write succeeds
        Browser-->>Hook: resolved Promise
        Hook->>Hook: set copied to true
        Hook->>Toast: success toast
        Hook-->>Component: resolved Promise
        Hook->>Hook: reset copied after delay
    else write fails
        Browser-->>Hook: rejected Promise
        Hook->>Toast: destructive error toast
        Hook-->>Component: resolved Promise
    end
```

The hook uses the promise returned by `navigator.clipboard.writeText`. The success state is set only after that promise resolves. A rejected write is handled internally, so the caller's `copy` promise does not reject because of the caught error.

## State and Feedback Behavior

### Success Path

After a successful write, the hook:

1. Sets `copied` to `true`.
2. Displays a toast with the configured success title and description.
3. Uses the `success` toast variant.
4. Schedules `copied` to become `false` after `resetDelay` milliseconds.

The `copied` flag is therefore a transient completion indicator, not a durable record of clipboard contents.

### Failure Path

If the Clipboard API operation throws or rejects, the hook:

1. Does not set `copied` to `true` for that attempt.
2. Displays a toast with the configured error title and description.
3. Uses the `destructive` toast variant.
4. Does not rethrow the caught error.

The hook does not distinguish among permission denial, an unavailable Clipboard API, browser policy restrictions, or other write failures. All such failures use the same configured error feedback.

## Component Interaction

The hook has one direct application dependency: `useToast`, imported from the neighboring `use-toast` module in the library. It also depends on React's `useCallback` and `useState` primitives.

```mermaid
flowchart TD
    Options["Hook options"] --> Callback["Memoized copy callback"]
    Text["Text argument"] --> Callback
    Callback --> Clipboard["Browser Clipboard API"]
    ToastHook["useToast"] --> Callback
    Callback --> Success["Success toast"]
    Callback --> Failure["Destructive error toast"]
    Callback --> CopiedState["copied boolean"]
```

The toast hook is used for feedback only. It does not participate in the clipboard write itself. Conversely, the Clipboard API does not update React state; the hook performs that state transition after the write succeeds.

## Usage Pattern

A component can use the hook to connect a copy control to a value and reflect completion in its label or icon.

```tsx
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core';

export function CopyValueButton({ value }: { value: string }) {
  const { copy, copied } = useCopyToClipboard();

  return (
    <button type="button" onClick={() => void copy(value)}>
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}
```

The example uses `void` to make it explicit that the event handler intentionally starts an asynchronous operation without awaiting it. The hook itself handles success and failure feedback.

Custom feedback can be supplied when a screen needs context-specific copy messaging:

```tsx
const { copy, copied } = useCopyToClipboard({
  successTitle: 'Link copied',
  successDescription: 'The share link is ready to paste',
  errorTitle: 'Unable to copy link',
  errorDescription: 'Copy the link manually and try again later',
  resetDelay: 3000,
});
```

## Integration Requirements

### Client-Side Execution

The source file begins with the `use client` directive because the hook uses React state and accesses the browser-only `navigator.clipboard` object. It must run in a client-side React environment.

### Clipboard Permissions and Browser Policy

Clipboard writes are subject to browser security rules. A caller should normally invoke `copy` from a user-initiated interaction, such as a button click. The browser may reject the operation when permissions, context, or platform support do not allow writing to the clipboard. Those rejections are surfaced through the hook's error toast.

### Toast Provider Context

Because the hook calls `useToast`, the consuming component must be rendered within the toast infrastructure expected by the application. The hook does not create or mount a toast provider itself.

## Timing and Repeated Actions

`resetDelay` controls each successful invocation independently. Every successful call schedules a reset with `setTimeout`.

Consumers should account for the following implementation characteristics:

- The timeout is not exposed to the caller.
- The hook does not cancel an earlier timeout when another copy succeeds.
- Repeated clicks can therefore schedule multiple resets.
- The returned `copied` value should be treated as a visual signal rather than an operation counter.

With the default delay, the normal UI indication lasts approximately two seconds unless another scheduled reset changes it sooner.

## Error Handling and Limitations

The module intentionally has a narrow responsibility. It does not:

- Validate that the input string is non-empty.
- Normalize or transform the text before writing it.
- Provide a legacy `document.execCommand` fallback.
- Return a success or failure result to the caller.
- Expose the underlying browser error.
- Cancel an in-flight clipboard request.
- Clear the clipboard when the component unmounts.

If an application needs any of these behaviors, it should add that policy at the calling component or introduce a separately designed abstraction rather than assuming the hook provides it.

## Maintenance Notes

When modifying this module, preserve the distinction between operation state and notification state:

- Set `copied` only after the Clipboard API confirms success.
- Keep failure feedback visible through the destructive toast variant.
- Keep user-facing strings configurable so shared consumers can provide appropriate context.
- Update the callback dependencies when adding configuration or external values used by `copy`.
- Consider timeout ownership and repeated invocations before changing the reset behavior.

The implementation is maintained in the OpenFrame Frontend Core repository. This application consumes that library artifact at the pinned package version recorded for the frontend, so changes to the hook should be coordinated with the library version used by the application.

## Summary

Hooks Use Copy To Clipboard is a focused client-side utility for copy interactions. It wraps `navigator.clipboard.writeText`, reports the result through the shared toast system, and exposes a temporary `copied` flag for presentation. Its small API keeps clipboard behavior consistent across application surfaces while leaving rendering, input selection, and fallback policy to consumers.
