# Decide New Tab Utils

## Purpose

The Decide New Tab Utils module centralizes two interaction policies used by the OpenFrame frontend:

1. `decideNewTab`, which determines whether a link should open in a new browser tab.
2. `FocusReturnProvider` and `useFocusReturn`, which preserve keyboard focus when a state-controlled Radix dialog or panel closes.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The consuming application is responsible for deciding when to invoke these utilities, while the module keeps navigation and focus behavior consistent across call sites.

## Location and Dependency

| Concern | Library source | Main responsibility |
|---|---|---|
| New-tab decision | [`decide-new-tab.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/decide-new-tab.ts) | Resolve explicit, platform-based, and origin-based tab behavior |
| Focus restoration | [`focus-return.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/focus-return.tsx) | Capture the opener and restore focus after panel closure |

The new-tab implementation delegates origin comparison to the library's `isCrossOriginUrl` utility. The focus implementation delegates opener normalization to the library's `focusReturnTarget` utility and dialog mechanics to Radix UI Dialog primitives.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Frontend caller"] --> Decision["decideNewTab"]
    Decision --> Explicit["Explicit openIn rule"]
    Decision --> Platform["targetPlatform comparison"]
    Decision --> Origin["isCrossOriginUrl fallback"]
    Caller --> Dialog["DialogRoot or FocusReturnProvider"]
    Dialog --> Capture["Capture active element"]
    Dialog --> Panel["DialogPanel and Radix dialog"]
    Panel --> Close["Close autofocus event"]
    Close --> Restore["useFocusReturn"]
    Restore --> Target["Return focus to opener"]
```

## Runtime Responsibilities

### Navigation Policy

`decideNewTab` provides one ordered rule for links originating on a host page or in chat content. It avoids allowing individual callers to implement subtly different combinations of explicit link intent, platform identity, and URL origin.

The order is significant:

1. An explicit `openIn` value wins.
2. When a platform target is available and `currentSource` is non-empty, a link targeting another platform opens in a new tab.
3. Otherwise, a non-empty URL is checked for cross-origin navigation.
4. Missing or empty URLs remain in the current tab by default.

The utility does not decide embed-mode behavior or whether a page belongs to the host. Those decisions occur before this utility is called, as described by the source module's navigation contract.

### Focus Policy

`FocusReturnProvider` records the element that was active when a controlled panel opens. `useFocusReturn` supplies a close-autofocus handler that restores that element only when focus is still effectively free for the panel to manage.

This prevents two common accessibility failures:

- focus falling to the document body when a state-controlled panel closes without a trigger;
- focus being stolen from a user or application that moved it elsewhere while the panel was open.

## New-Tab Decision API

### `DecideNewTabInput`

`DecideNewTabInput` describes the inputs to `decideNewTab`:

| Field | Type | Meaning |
|---|---|---|
| `href` | `string | null | undefined` | Address used by the origin fallback |
| `targetPlatform` | `string | null | undefined` | Named platform associated with the destination |
| `openIn` | `'new-tab' | 'same-tab' | undefined` | Optional explicit caller preference |
| `currentSource` | `string` | Current chat source or platform identifier |

`currentSource` is required. An empty string intentionally disables the platform-comparison branch and allows the origin fallback to decide.

### `decideNewTab`

Signature:

```typescript
function decideNewTab(input: DecideNewTabInput): boolean
```

The function returns `true` when the destination should open in a new tab and `false` when it should remain in the current tab.

#### Decision Flow

```mermaid
flowchart TD
    Start["Receive DecideNewTabInput"] --> ExplicitNew{{"openIn is new-tab?"}}
    ExplicitNew -->|"yes"| NewTab["Return true"]
    ExplicitNew -->|"no"| ExplicitSame{{"openIn is same-tab?"}}
    ExplicitSame -->|"yes"| SameTab["Return false"]
    ExplicitSame -->|"no"| PlatformAvailable{{"targetPlatform exists and currentSource is non-empty?"}}
    PlatformAvailable -->|"yes"| Compare["Compare targetPlatform with currentSource"]
    Compare --> PlatformResult["Return whether platforms differ"]
    PlatformAvailable -->|"no"| HasHref{{"href exists?"}}
    HasHref -->|"no"| SameTab
    HasHref -->|"yes"| Origin["Evaluate isCrossOriginUrl"]
    Origin --> Result["Return origin comparison"]
```

#### Precedence Rules

| Priority | Condition | Result |
|---:|---|---|
| 1 | `openIn === 'new-tab'` | `true` |
| 2 | `openIn === 'same-tab'` | `false` |
| 3 | `targetPlatform` is present and `currentSource` is truthy | `targetPlatform !== currentSource` |
| 4 | `href` is absent | `false` |
| 5 | `href` is present | Result of `isCrossOriginUrl(href)` |

The first two rules deliberately override platform and origin comparisons. This lets a caller express an explicit user or product decision without relying on URL interpretation.

#### Examples

```typescript
const explicitNewTab = decideNewTab({
  href: '/tickets/123',
  currentSource: 'openframe',
  openIn: 'new-tab',
});

const samePlatform = decideNewTab({
  href: '/chat/abc',
  targetPlatform: 'openframe',
  currentSource: 'openframe',
});

const otherPlatform = decideNewTab({
  href: '/device/abc',
  targetPlatform: 'meshcentral',
  currentSource: 'openframe',
});
```

The first result is always `true`. The second is `false` because the platform matches. The third is `true` because the named destination platform differs from the current source, regardless of whether the address itself is same-origin.

## Focus Restoration API

### `FocusReturnProvider`

`FocusReturnProvider` accepts:

| Prop | Type | Default | Meaning |
|---|---|---:|---|
| `open` | `boolean` | `false` | Indicates that the associated panel is open |
| `children` | `ReactNode` | Required | Panel subtree that needs focus restoration |

When `open` becomes true, the provider uses `useInsertionEffect` to capture the active element before React autofocus behavior moves focus into the panel. The captured reference is stored in an internal context and made available to descendants.

`useInsertionEffect` is important here because it runs early enough to observe the opener before an autofocus field or later Radix focus management changes the active element.

### `useFocusReturn`

Signature:

```typescript
function useFocusReturn(
  onCloseAutoFocus?: (event: Event) => void,
): (event: Event) => void
```

The returned handler is intended for a dialog content component's close-autofocus event. Its behavior is:

1. Run the caller's optional handler first.
2. Stop if that handler called `preventDefault()`.
3. Inspect the current active element and the closing panel.
4. Restore focus only if focus is missing, on the document body, or still inside the closing panel.
5. Do not focus an opener that has been removed from the document.

This ordering preserves host-specific behavior and avoids overriding a focus decision made while the panel was open.

### `DialogRoot` and `DialogPanel`

The source file also exports Radix-compatible wrappers:

- `DialogRoot` wraps the Radix dialog root with `FocusReturnProvider` and derives the provider's open state from `open` or `defaultOpen`.
- `DialogPanel` wraps Radix dialog content and installs the `useFocusReturn` handler while preserving the caller's `onCloseAutoFocus` callback.

These wrappers provide the intended integration path for dialogs that need focus restoration. A bare Radix root has no opener context and therefore retains Radix's standard close behavior.

## Interaction Sequence

```mermaid
sequenceDiagram
    participant User as "User"
    participant Trigger as "Menu or page trigger"
    participant Root as "DialogRoot"
    participant Panel as "DialogPanel"
    participant Radix as "Radix Dialog"

    User->>Trigger: Activate panel opener
    Trigger->>Root: Set open to true
    Root->>Root: Capture active element
    Root->>Panel: Render panel
    Radix->>Panel: Move focus into panel
    User->>Panel: Complete interaction
    Panel->>Radix: Request close
    Radix->>Panel: Emit close autofocus event
    Panel->>Panel: Run host callback first
    Panel->>Panel: Check current focus and opener
    Panel->>Trigger: Restore focus when safe
```

## Design Invariants

### Explicit Navigation Intent Wins

Callers can force either tab behavior with `openIn`. The utility must not reinterpret that choice using platform or origin data.

### Empty Source Is Not a Platform Identity

An empty `currentSource` is treated as missing context. When it is empty, a present `targetPlatform` does not cause a platform mismatch; the function falls through to the URL-origin check.

### Missing Addresses Default to Same Tab

A null, undefined, or empty `href` cannot establish a cross-origin destination. The safe default is `false`.

### Focus Is Restored Only When the Panel Owns Focus

The close handler restores the opener only when focus is on the body, absent, or still inside the closing panel. If focus has moved elsewhere, the handler leaves it alone.

### Removed Openers Are Ignored

The focus-return contract allows an opener to disappear while the panel is open. In that case, no focus is forced onto a stale element and focus remains on the body if no other focus target exists.

## Integration Guidance

Use `decideNewTab` at the shared navigation boundary rather than duplicating its conditional logic in individual cards, links, or message renderers. Pass the caller's explicit `openIn` preference when one exists, thread the current platform identity consistently, and provide the destination platform when it is known.

Use `DialogRoot` and `DialogPanel` for state-controlled dialogs that do not necessarily have a Radix trigger. For custom dialog content, compose `FocusReturnProvider` around the root and apply the handler returned by `useFocusReturn` to the close-autofocus lifecycle.

When supplying a custom close-autofocus callback, call `preventDefault()` only when the host intentionally owns the final focus destination. Otherwise, allow the utility to perform its guarded restoration.

## Testing Considerations

Navigation tests should cover:

- explicit `new-tab` and `same-tab` values;
- matching and differing platform identifiers;
- an empty `currentSource` with a platform target;
- same-origin, cross-origin, and missing addresses;
- precedence when explicit and inferred rules disagree.

Focus tests should cover:

- capturing the active opener before panel autofocus;
- returning focus to a still-mounted opener;
- preserving focus when a host callback prevents default;
- preserving focus moved outside the panel while it is open;
- avoiding focus restoration when the opener was removed;
- behavior when no provider context is present.

## Source Components

The module's documented implementation is maintained in the OpenFrame OSS Library:

- [`decide-new-tab.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/decide-new-tab.ts)
- [`focus-return.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/focus-return.tsx)
