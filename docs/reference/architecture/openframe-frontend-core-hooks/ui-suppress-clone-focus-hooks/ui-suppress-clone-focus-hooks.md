# Ui Suppress Clone Focus Hooks

The Ui Suppress Clone Focus Hooks module provides the `useSuppressCloneFocus` React hook used for endless-loop and marquee interfaces. It keeps a duplicated visual track outside the accessibility tree and keyboard tab order while preserving native pointer interaction with the duplicate content.

The implementation is supplied by the OpenFrame frontend core library and is consumed at runtime by the web application in this repository. The source is available in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-suppress-clone-focus.ts).

## Purpose and Scope

Endless-loop surfaces commonly render a second copy of their content so that a track can wrap seamlessly. The copy is visually necessary, but exposing it as a second interactive and focusable representation creates several problems:

- Keyboard users can encounter duplicate tab stops.
- Focusable descendants under an `aria-hidden` wrapper can produce an accessibility violation.
- A cloned card can be reached through the keyboard even though it represents the same content as the original card.
- Using `inert` solves the accessibility and focus problems but also suppresses pointer interaction. A visible clone can therefore appear clickable while silently ignoring mouse clicks, middle-clicks, command-clicks, and context-menu actions.

Ui Suppress Clone Focus Hooks addresses this trade-off by combining two responsibilities:

1. The caller keeps the clone wrapper marked with `aria-hidden`.
2. The hook stamps every focusable descendant with `tabindex="-1"`, while leaving pointer behavior intact.

The hook also monitors the clone subtree so dynamically inserted or changed descendants receive the same treatment.

## Module Architecture

The module is intentionally small and has three runtime elements:

- **Caller-owned clone wrapper**: Supplies a `div` ref target and is responsible for the wrapper-level `aria-hidden` contract.
- **`useSuppressCloneFocus`**: Activates suppression, performs the initial scan, and owns the mutation observer.
- **Focusable descendant selector**: Defines which descendant elements must be removed from the keyboard tab order.

```mermaid
flowchart TD
    Caller["Marquee or endless-loop caller"] --> Hook["useSuppressCloneFocus(active)"]
    Hook --> Ref["Returned div ref"]
    Ref --> Wrapper["Clone wrapper with aria-hidden"]
    Hook --> Selector["Focusable descendant selector"]
    Hook --> Observer["MutationObserver"]
    Selector --> Stamp["Set tabindex to -1"]
    Observer --> Stamp
    Wrapper --> Visible["Pointer-clickable clone content"]
```

## Public API

### `useSuppressCloneFocus`

```typescript
useSuppressCloneFocus(active: boolean): React.MutableRefObject<HTMLDivElement | null>
```

| Parameter | Type | Description |
| --- | --- | --- |
| `active` | `boolean` | Enables suppression while true. When false, the effect does not scan or observe the ref target. |

The hook returns a mutable ref object whose current value should point to the clone wrapper. The ref is initialized to `null` and is compatible with a `div` element.

### Return Value

The returned ref is the integration point between the hook and the rendered clone:

```typescript
const cloneRef = useSuppressCloneFocus(isCloneActive);

return (
  <div ref={cloneRef} aria-hidden="true">
    {/* Render the duplicated track here. */}
  </div>
);
```

The caller must retain `aria-hidden="true"` on the clone wrapper. This hook does not add or remove that attribute, and it does not make accessibility decisions for the original track.

## Focusable Element Coverage

The module uses one selector, `CLONE_FOCUSABLE_SELECTOR`, to identify descendants that could create duplicate keyboard stops. It covers:

- Links with an `href` attribute.
- Buttons, inputs, selects, and textareas.
- Iframes.
- `summary` elements inside details disclosures.
- Audio and video elements with controls.
- Any element with a `tabindex` attribute.
- Editable elements whose `contenteditable` value is not explicitly `false`.

The editable-element condition includes empty `contenteditable`, `contenteditable="true"`, and `contenteditable="plaintext-only"`. An explicit `contenteditable="false"` is excluded.

```text
Focusable categories:

links with href       buttons and form controls       iframe
summary               controlled audio or video      explicit tabindex
editable descendants unless contenteditable is false
```

The selector finds descendants of the root through `querySelectorAll`. It does not include the root element itself, so the clone wrapper is expected to be a non-focusable container such as a `div`.

## Suppression Lifecycle

The effect is keyed by `active`. When active suppression begins, it resolves the current root, scans the existing subtree, and then observes future changes. When the effect is inactive or the component unmounts, no observer remains connected.

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> ActiveWithoutRoot: active becomes true and root is absent
    Inactive --> InitialScan: active becomes true and root exists
    InitialScan --> Observing: focusable descendants receive tabindex -1
    Observing --> Observing: matching mutation triggers another scan
    Observing --> Disconnected: active becomes false or effect cleans up
    Disconnected --> Inactive
    ActiveWithoutRoot --> Inactive: effect completes without setup
```

### Activation

The effect first reads `ref.current` and exits if either condition is true:

- No root has been attached yet.
- `active` is false.

If both prerequisites are satisfied, it creates a local `suppress` function, runs it immediately, and creates a `MutationObserver` for the root.

### Initial Scan

The first scan handles descendants already rendered when the hook becomes active. For every matching element, the hook checks its existing `tabindex` value. If that value is not `-1`, it sets the attribute to `-1`.

This makes the operation idempotent and avoids rewriting elements that have already been processed.

### Mutation Handling

The observer watches both structural and attribute changes:

- `childList: true` detects inserted or removed descendants.
- `subtree: true` extends observation below the wrapper.
- `attributes: true` detects relevant attribute changes.
- `attributeFilter` limits attribute notifications to `href`, `tabindex`, `contenteditable`, and `controls`.

This catches changes such as an anchor receiving an `href`, React restoring a positive or zero `tabindex`, an element becoming editable, or media controls being enabled.

```mermaid
sequenceDiagram
    participant Render as "React render"
    participant Hook as "useSuppressCloneFocus"
    participant Root as "Clone wrapper"
    participant Scan as "Suppress scan"
    participant Observer as "MutationObserver"

    Render->>Hook: active is true and ref is attached
    Hook->>Root: querySelectorAll(focusable selector)
    Root-->>Scan: matching descendants
    Scan->>Scan: set tabindex to -1 when needed
    Hook->>Observer: observe child list, subtree, and filtered attributes
    Render->>Root: insert or update descendant
    Root-->>Observer: mutation notification
    Observer->>Scan: invoke suppress
    Scan->>Scan: stamp newly tabbable descendants
```

### Cleanup

The effect cleanup calls `disconnect()` on the observer. This prevents the observer from retaining the clone subtree or responding after the hook is no longer active. If `active` changes, React first cleans up the previous effect and then evaluates the new state.

## Accessibility and Interaction Contract

The module separates three behaviors that are often coupled by `inert`:

| Behavior | Clone treatment |
| --- | --- |
| Accessibility tree visibility | Controlled by the caller's `aria-hidden` wrapper. |
| Keyboard tab order | Controlled by `tabindex="-1"` on matching descendants. |
| Pointer interaction | Preserved because the hook does not apply `inert`, `pointer-events: none`, or event cancellation. |

This arrangement is appropriate when the clone is visible and may be manually reached near the seam of a two-copy loop. A user can activate a visible cloned card through its own native anchor behavior, while keyboard navigation does not stop on the duplicate.

The hook does not itself provide an accessible name, announce changes, manage focus restoration, or determine whether a clone should be hidden. Those concerns remain with the calling component and the surrounding accessibility design.

## Component Interaction Flow

```mermaid
flowchart LR
    Original["Original track"] --> Layout["Endless-loop layout"]
    Layout --> Clone["Visual clone track"]
    Clone --> Wrapper["aria-hidden clone wrapper"]
    Wrapper --> Hook["Ui Suppress Clone Focus Hooks"]
    Hook --> TabOrder["Descendants removed from tab order"]
    Wrapper --> Pointer["Native pointer interaction remains enabled"]
    Original --> Keyboard["Primary keyboard-accessible content"]
```

The original track remains the canonical keyboard-accessible representation. The clone provides visual continuity and pointer access when it is visible, but it does not add an additional keyboard navigation path.

## Implementation Details

### Client-Side Requirement

The source begins with `'use client'` because the hook depends on React effects, refs, and the browser `MutationObserver` API. It must run in a client-rendered environment. The browser APIs are accessed inside `useEffect`, after the component has mounted.

### Ref Resolution

The hook creates the ref with `useRef<HTMLDivElement | null>(null)`. The effect captures the current root once per effect run:

```typescript
const root = ref.current;
if (!root || !active) return undefined;
```

As a result, the caller should attach the returned ref to the intended clone wrapper before activation. Changing the DOM node without changing `active` does not cause this effect to reinitialize solely because `ref.current` changed.

### Idempotent Attribute Writes

Before stamping an element, the hook checks whether `tabindex` is already `-1`. This avoids unnecessary DOM writes and prevents the observer from repeatedly responding to the hook's own updates. The observer is still configured to watch `tabindex`, but its callback becomes a no-op for already-suppressed elements.

### Intentional Tabindex Override

Any matching descendant whose `tabindex` is not `-1` is overwritten. This is deliberate: the clone must not regain a keyboard stop because a renderer restores `tabindex="0"` or because a cloned element arrives with another tab index. The original track should be used when an interactive element must remain in the keyboard order.

## Process Summary

```mermaid
flowchart TD
    Start["Effect runs"] --> Check["Is active and is a root attached?"]
    Check -->|"No"| Stop["Return without setup"]
    Check -->|"Yes"| ScanNow["Scan matching descendants"]
    ScanNow --> StampNow["Set non-negative or missing suppression values to -1"]
    StampNow --> Watch["Observe clone subtree"]
    Watch --> Change["Relevant child or attribute mutation"]
    Change --> ScanAgain["Run the same idempotent scan"]
    ScanAgain --> Watch
    Watch --> Cleanup["Effect cleanup"]
    Cleanup --> Disconnect["Disconnect observer"]
```

## Usage Guidance

Use the hook when all of the following are true:

- A component renders a duplicate visual track or clone.
- The clone is wrapped in an accessibility-hidden container managed by the caller.
- The clone can appear inside the viewport and should remain pointer-clickable.
- Descendants can be inserted or become focusable after the initial render.

Avoid using the hook as a substitute for a complete accessibility strategy. In particular:

- Do not omit the caller-owned `aria-hidden` wrapper when the clone is intended to be excluded from the accessibility tree.
- Do not use the clone as the only accessible representation of content.
- Do not attach the ref to a root whose own focusability must be managed, because the selector scans descendants rather than the root itself.
- Do not expect the hook to stop programmatic focus. `tabindex="-1"` removes normal tab navigation but still permits script-driven focus in browser behavior.

## Performance Characteristics

The initial setup and each relevant mutation perform a full `querySelectorAll` scan of the clone subtree. The implementation favors predictable correctness over incremental bookkeeping because clone contents and focusability attributes can change independently.

The observer is scoped to the clone root, uses an attribute allowlist, and performs no work for elements already stamped with `tabindex="-1"`. Cleanup disconnects it promptly when suppression is inactive or the component unmounts.

## Verification Checklist

When integrating or changing the module, verify the following behavior:

1. The returned ref is attached to the duplicate-track wrapper.
2. The wrapper remains `aria-hidden="true"` when the clone is not meant to be announced.
3. Existing links, controls, editable descendants, media controls, and explicit tabindex elements receive `tabindex="-1"` while active.
4. A newly inserted focusable descendant is suppressed after insertion.
5. A descendant that gains `href`, `controls`, `contenteditable`, or a non-`-1` `tabindex` is suppressed after the attribute mutation.
6. Clicking, middle-clicking, command-clicking, and opening the context menu on a visible clone anchor still use native link behavior.
7. Deactivation or unmounting disconnects the observer.
8. The original track retains the intended keyboard-accessible controls and links.

## Source and Ownership

The implementation documented here comes from the `@flamingo-stack/openframe-frontend-core` artifact in the OpenFrame OSS Library. This repository's web application consumes that library hook; the implementation source, selector, lifecycle, and comments are maintained in the linked library file.
