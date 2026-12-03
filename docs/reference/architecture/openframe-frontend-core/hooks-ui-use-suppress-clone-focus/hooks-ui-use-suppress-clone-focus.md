# Hooks Ui Use Suppress Clone Focus

The Hooks Ui Use Suppress Clone Focus module provides the focus-management hook used by endless-loop and marquee surfaces that render a second copy of visible content. It removes cloned descendants from the keyboard tab order while preserving normal pointer activation, so a visually visible clone remains clickable without creating duplicate accessibility stops.

The module is published by the OpenFrame Frontend Core library and consumed by this application through the `@flamingo-stack/openframe-frontend-core` package. Its implementation is in [`use-suppress-clone-focus.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-suppress-clone-focus.ts).

## Purpose And Scope

Endless-loop interfaces commonly render the same cards or content twice. The second track, or clone, may overlap the viewport near the seam between copies. The clone must satisfy two competing requirements:

- It must not appear in the accessibility tree or introduce duplicate keyboard tab stops.
- It must remain pointer-clickable when a user can see it, including normal clicks, modified clicks, middle-clicks, and context-menu interactions.

`useSuppressCloneFocus` addresses the keyboard-focus portion of that contract. The caller is responsible for marking the clone wrapper with `aria-hidden`. The hook then finds focusable descendants and assigns `tabindex="-1"` to remove them from sequential keyboard navigation.

## Architecture Overview

The module contains one React client hook and no separate state store, provider, network client, or child module. It coordinates a DOM ref with a mutation observer.

```mermaid
flowchart TD
    Caller["Marquee Or Endless Loop Caller"] --> Hook["useSuppressCloneFocus(active)"]
    Hook --> Ref["Clone Wrapper Ref"]
    Hook --> Initial["Initial Focus Suppression"]
    Hook --> Observer["MutationObserver"]
    Observer --> Descendants["Focusable Clone Descendants"]
    Initial --> Descendants
    Caller --> A11y["aria-hidden Clone Wrapper"]
    Descendants --> Keyboard["Removed From Sequential Tab Order"]
    Descendants --> Pointer["Pointer Activation Preserved"]
```

The hook is shared by loop surfaces such as card strips and marquee walls. Those consumers are part of the library's broader UI component set; this module does not render either surface and does not control their scrolling or layout behavior.

## Core Component

### `useSuppressCloneFocus`

`useSuppressCloneFocus` accepts one boolean argument:

```typescript
const cloneRef = useSuppressCloneFocus(active)
```

It returns a mutable React ref whose current value is the clone wrapper element:

```tsx
<div ref={cloneRef} aria-hidden="true">
  {/* Repeated cards or other cloned content */}
</div>
```

When `active` is `false`, the effect performs no DOM work and returns the ref unchanged. When `active` is `true`, the effect observes the assigned wrapper and suppresses focus on matching descendants.

## Focusable Element Coverage

The hook uses one selector to cover the focusable forms a clone can contain:

```typescript
const CLONE_FOCUSABLE_SELECTOR =
  'a[href],button,input,select,textarea,iframe,summary,audio[controls],video[controls],[tabindex],[contenteditable]:not([contenteditable="false"])'
```

The selector includes:

- Links that currently have an `href`.
- Buttons, inputs, selects, and textareas.
- Iframes.
- `summary`, which is focusable within a `details` element.
- Audio and video elements when controls are present.
- Any element with a `tabindex` attribute.
- Editable elements, except those explicitly set to `contenteditable="false"`.

The editable selector intentionally catches empty, `true`, and `plaintext-only` content-editable values while excluding an explicit false value.

## Processing Flow

The hook follows the same sequence whenever it becomes active:

```mermaid
flowchart TD
    Start["Effect Runs"] --> Read["Read Clone Wrapper Ref"]
    Read --> Valid{{"Wrapper Exists And Is Active?"}}
    Valid -->|"No"| Idle["Return Without Observer"]
    Valid -->|"Yes"| Suppress["Find Matching Descendants"]
    Suppress --> Stamp["Set tabindex=-1 When Needed"]
    Stamp --> Observe["Observe Child And Attribute Mutations"]
    Observe --> Change{{"Relevant Mutation Occurs?"}}
    Change -->|"Yes"| Suppress
    Change -->|"No"| Observe
    Observe --> Cleanup["Disconnect On Effect Cleanup"]
```

### Initial Suppression

After reading the ref, the effect immediately scans the wrapper. Every matching descendant whose current `tabindex` is not `-1` receives `tabindex="-1"`. This handles content already present when the clone mounts.

### Mutation Handling

A `MutationObserver` re-runs the scan when the clone changes. It observes:

- Added or removed descendants through `childList` and `subtree`.
- Attribute changes through `attributes`.
- The attributes that can change whether a descendant is focusable: `href`, `tabindex`, `contenteditable`, and `controls`.

This covers dynamic rendering cases such as an anchor gaining an `href`, React restoring `tabindex="0"`, an element becoming editable, or media controls being added.

### Cleanup

When `active` changes or the component unmounts, the effect cleanup disconnects the observer. This prevents observation of a stale wrapper and avoids retaining DOM-related work after the clone is no longer managed.

## Accessibility And Interaction Contract

The hook deliberately does not use `inert`. `inert` would remove the clone from the accessibility tree, keyboard navigation, and pointer interaction at the same time. That would make a visible clone silently swallow clicks near the seam of a two-copy loop.

Instead, the contract is split between the caller and the hook:

```mermaid
flowchart LR
    Wrapper["Clone Wrapper"] --> Hidden["Caller Adds aria-hidden"]
    Wrapper --> HookFocus["Hook Adds tabindex=-1 Descendant By Descendant"]
    Hidden --> Tree["Excluded From Accessibility Tree"]
    HookFocus --> Tab["Excluded From Sequential Keyboard Navigation"]
    Wrapper --> Click["Native Pointer Behavior Remains Available"]
```

This design preserves native anchor behavior. A visible clone can still open its destination through ordinary activation, modified activation, middle-click, or a context menu, while keyboard users do not encounter duplicate stops for the same content.

## State And Lifecycle Model

The hook does not maintain React state. Its lifecycle is represented by the ref, the `active` dependency, and the observer:

| Element | Responsibility |
| --- | --- |
| `active` | Enables or disables clone-focus suppression. |
| Returned ref | Identifies the clone wrapper to manage. |
| Initial scan | Suppresses focusable descendants already in the DOM. |
| `MutationObserver` | Re-applies suppression after relevant structural or attribute changes. |
| Effect cleanup | Disconnects the observer when the effect is invalidated. |
| Caller-owned `aria-hidden` | Removes the wrapper from the accessibility tree. |

The `tabindex` guard is important. The scanner only writes when the value is not already `-1`, so its own writes do not continually produce meaningful changes for the observer to process. This makes observer re-entry harmless and avoids unnecessary DOM writes.

## Integration Guidance

Use the hook on the wrapper for the duplicate track, not on the original content. The wrapper should also carry `aria-hidden="true"` so the accessibility-tree responsibility remains explicit at the rendering site.

```tsx
function CloneTrack({ active, children }: { active: boolean; children: React.ReactNode }) {
  const cloneRef = useSuppressCloneFocus(active)

  return (
    <div ref={cloneRef} aria-hidden="true">
      {children}
    </div>
  )
}
```

Recommended integration sequence:

1. Render the repeated track inside a stable wrapper.
2. Set `aria-hidden="true"` on that wrapper.
3. Pass the wrapper ref returned by `useSuppressCloneFocus`.
4. Enable the hook only while the wrapper is acting as a clone.
5. Keep the original track available to keyboard users.
6. Avoid manually restoring descendant tab indices while the hook is active; dynamic restoration is intentionally corrected by the observer.

## Behavioral Invariants

Maintainers should preserve these invariants when changing the hook:

- A clone descendant that matches the selector is never left at a sequentially tabbable index while suppression is active.
- A clone remains pointer-clickable; do not replace the current behavior with `inert`.
- Newly inserted descendants are handled without requiring a React render from the caller.
- Changes to `href`, `tabindex`, `contenteditable`, and `controls` trigger a fresh scan.
- Existing `tabindex="-1"` values are not rewritten.
- The observer is disconnected during cleanup.
- The caller remains responsible for `aria-hidden` on the clone wrapper.

## Performance Considerations

Each scan queries the wrapper subtree and checks every matching element. The implementation avoids writes for elements already stamped with `tabindex="-1"`, which reduces layout-related DOM churn and prevents the observer from repeatedly reacting to its own work.

Because the observer watches the entire clone subtree and relevant attributes, callers should keep the observed wrapper scoped to the duplicate track rather than placing an unrelated page region under the same ref. The hook is intended for bounded marquee and loop clones, not as a general document-wide focus manager.

## Failure Modes And Diagnostics

### Clone Is Not Keyboard-Excluded

Check that the returned ref is attached to the clone wrapper, `active` is true, and the descendant matches the supported selector. Also confirm that the caller has not placed the focusable element outside the observed subtree.

### Clone Is Missing From Pointer Interaction

Check for an unrelated `inert` attribute, an overlay intercepting pointer events, or a caller-side `pointer-events` style. This hook only changes descendant `tabindex`; it does not disable pointer interaction.

### Duplicate Accessibility Announcements Remain

Confirm that the clone wrapper has `aria-hidden="true"`. The hook changes keyboard focusability but does not itself set `aria-hidden`.

### Dynamic Content Reappears In The Tab Order

Confirm that the relevant mutation occurs inside the observed wrapper and uses one of the watched attributes. The observer watches `href`, `tabindex`, `contenteditable`, and `controls`, in addition to child-list changes.

## Testing Focus

Tests for this module should verify behavior rather than implementation details:

- Initial focusable descendants receive `tabindex="-1"` when active.
- Existing `tabindex="-1"` values remain unchanged.
- Newly added focusable descendants are suppressed.
- Relevant attribute changes cause a descendant to be suppressed.
- Deactivating the hook disconnects observation.
- The hook does not add `inert` or otherwise disable pointer interaction.
- The caller's `aria-hidden` contract remains independent of the hook.

## Dependency And Ownership Notes

The module is a small UI primitive in the `@flamingo-stack/openframe-frontend-core` artifact. Its direct runtime dependencies are React's `useEffect` and `useRef`, plus the browser-provided `MutationObserver`. It does not call an API, use NATS, access storage, or depend on application routing.

The source implementation is owned by the OpenFrame OSS Library repository rather than this frontend repository. Changes to the library implementation should therefore be reviewed for compatibility with every endless-loop surface that consumes the hook, including card-strip and marquee-style surfaces.
