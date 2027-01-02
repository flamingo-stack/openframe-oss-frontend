# Tab Out

The Tab Out module provides focus-order resolution for portaled popup menus and similar layered controls. Its main operation, `tabOutTarget`, identifies the element that keyboard focus should reach when a user presses Tab or Shift+Tab from a popup trigger or from a control inside a popup. The implementation is part of the OpenFrame Frontend Core utility library and is consumed at runtime by applications in this frontend.

The module is intentionally small, but it sits at the boundary between browser focus behavior, popup layering, modal focus traps, and WAI-ARIA interaction guidance. It preserves the expected page order when a popup is rendered outside the trigger's DOM subtree and prevents a menu opened inside a dialog from allowing focus to escape the dialog.

## Source And Runtime Context

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The frontend consumes that package at the pinned prerelease version recorded for this repository. The source implementation is available in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/tab-out.ts).

Tab Out does not own a popup, menu, dialog, or focus trap. Instead, it provides a pure DOM query that those interaction layers can call when they need to override the browser's default next-focus behavior.

## Responsibilities

Tab Out has four responsibilities:

- Define the broad set of elements that can participate in keyboard focus traversal.
- Apply per-element checks for disabled, hidden, inert, inaccessible, non-tabbable, and popup-layer-mismatched elements.
- Resolve the next or previous candidate relative to a trigger within the correct focus scope.
- Wrap focus within a modal scope while allowing focus to leave a normal page scope at the browser boundary.

It deliberately does not:

- Move focus itself.
- Open or close a popup.
- Add or remove ARIA attributes.
- Implement a modal focus trap.
- Decide whether a menu should be rendered in a portal.

## Architecture Overview

The module has two public exports and one private filtering function. `FOCUSABLE_SELECTOR` supplies the shared CSS selector used to collect possible focus targets. `tabOutTarget` determines the focus scope, filters the candidates, and returns the adjacent element. `isTabbable` performs checks that CSS alone cannot express reliably.

```mermaid
flowchart TD
    Consumer["Menu or Focus Management Consumer"] --> Target["tabOutTarget(trigger, backward)"]
    Selector["FOCUSABLE_SELECTOR"] --> Query["Collect Focus Candidates"]
    Target --> Scope["Choose Dialog or Document Scope"]
    Scope --> Query
    Query --> Filter["isTabbable Per Element"]
    Layer["Popup Layer Identity"] --> Filter
    Filter --> Order["Preserve DOM Query Order"]
    Order --> Neighbor["Select Adjacent Candidate"]
    Neighbor --> Result["HTMLElement or null"]
```

## Public API

### FOCUSABLE_SELECTOR

`FOCUSABLE_SELECTOR` is a comma-separated selector string containing the baseline focusable element categories:

- Links with an `href` attribute.
- Enabled buttons.
- Enabled inputs.
- Enabled selects.
- Enabled textareas.
- Elements with a `tabindex` other than `-1`.

The selector is intentionally shared with the focus-trap implementation. It is only the first pass: the result still goes through `isTabbable` so that runtime state and popup ownership are respected.

The selector does not include every possible browser-specific focus behavior. Its purpose is to establish the same candidate universe used by the surrounding focus-management code, after which the per-element checks remove candidates that cannot currently receive focus.

### tabOutTarget

```typescript
function tabOutTarget(trigger: HTMLElement, backward: boolean): HTMLElement | null
```

Parameters:

| Parameter | Type | Description |
| --- | --- | --- |
| `trigger` | `HTMLElement` | The element from which traversal begins. This is normally a menu trigger or a focused control in a popup. |
| `backward` | `boolean` | Use `true` for Shift+Tab and `false` for Tab. |

Return value:

- The adjacent tabbable element in the resolved scope.
- A wrapped candidate when traversal reaches either edge of a modal scope.
- `null` when the trigger is not present in the candidate list or when a non-modal page traversal reaches an edge.

The function does not mutate focus. A caller must explicitly focus the returned element and coordinate any popup closing behavior.

## Focus Scope Resolution

The function first searches upward from the trigger for a modal boundary matching one of these selectors:

- An element with `aria-modal="true"`.
- An element with `role="dialog"`.
- An element with `role="alertdialog"`.

If a matching element exists, it becomes the focus scope. Otherwise, the document containing the trigger is the scope.

This distinction produces two traversal policies:

| Scope | Forward or backward edge behavior |
| --- | --- |
| Modal dialog | Wrap to the opposite edge of the dialog's candidates. Focus remains inside the modal. |
| Normal page | Return `null`. The browser can continue to its own page or browser-chrome behavior. |

The modal check is based on the trigger's nearest ancestor, so nested DOM content is evaluated against the closest applicable trap rather than an unrelated outer container.

## Popup Layer Isolation

Portaled popup content is identified with the Radix popper wrapper selector `[data-radix-popper-content-wrapper]`. The trigger's nearest popup wrapper becomes the trigger's layer identity. Each candidate must have the same nearest popup wrapper as the trigger.

This gives popup content a local tab order:

- A trigger on the page does not treat controls in a separate portaled popup as ordinary page siblings.
- A control inside a popup sees controls in that same popup layer.
- A popup rendered inside a modal remains constrained by the modal's scope.
- Controls in another popup layer are excluded even if they are present in the same document or dialog subtree.

The trigger itself is admitted explicitly during filtering. This is important when the trigger is outside the popup layer or when its current state would otherwise be excluded by a per-element check. The trigger must be present in the candidate list for the function to calculate an adjacent position.

## Tabbability Checks

After the baseline selector collects candidates, `isTabbable` applies the following checks:

1. Reject elements with a negative `tabIndex`.
2. Reject disabled elements.
3. Reject elements inside an inert ancestor.
4. Reject elements inside an ancestor marked `aria-hidden="true"`.
5. Reject elements inside a disabled fieldset.
6. Reject elements inside a hidden ancestor.
7. Reject elements whose nearest popup wrapper differs from the active layer.
8. When supported, reject elements for which `checkVisibility` reports that visibility is not available.

The visibility check is feature-detected. Environments such as jsdom may not implement `checkVisibility`, so the structural and state-based checks remain the fallback there.

```mermaid
flowchart TD
    Start["Candidate Element"] --> TabIndex{{"Negative tabIndex?"}}
    TabIndex -->|"Yes"| Reject["Reject Candidate"]
    TabIndex -->|"No"| Disabled{{"Disabled?"}}
    Disabled -->|"Yes"| Reject
    Disabled -->|"No"| AncestorState{{"Inert, hidden, or disabled ancestor?"}}
    AncestorState -->|"Yes"| Reject
    AncestorState -->|"No"| LayerMatch{{"Same popup layer?"}}
    LayerMatch -->|"No"| Reject
    LayerMatch -->|"Yes"| Visible{{"Visibility check passes?"}}
    Visible -->|"No"| Reject
    Visible -->|"Yes"| Accept["Accept Candidate"]
```

## Traversal Algorithm

The algorithm is deterministic and preserves the order returned by `querySelectorAll`:

1. Find the nearest modal boundary from the trigger.
2. Select the modal as the scope, or the trigger's owner document when there is no modal.
3. Find the trigger's nearest popup layer.
4. Query the scope with `FOCUSABLE_SELECTOR`.
5. Keep the trigger and any other element that passes `isTabbable` for the active layer.
6. Locate the trigger's index in the filtered list.
7. Use a step of `1` for Tab or `-1` for Shift+Tab.
8. Return the adjacent candidate when the new index is within bounds.
9. At an edge, wrap modulo the candidate count only when a modal scope exists.
10. Return `null` if the trigger is not found or a non-modal traversal reaches an edge.

```mermaid
sequenceDiagram
    participant Caller as "Interaction Consumer"
    participant Utility as "Tab Out"
    participant Scope as "DOM Scope"
    participant Browser as "Browser DOM"
    Caller->>Utility: "tabOutTarget(trigger, backward)"
    Utility->>Scope: "Find nearest modal boundary"
    Scope-->>Utility: "Dialog or owner document"
    Utility->>Browser: "Query focusable candidates"
    Browser-->>Utility: "Ordered candidate elements"
    Utility->>Utility: "Filter state and popup layer"
    Utility->>Utility: "Find trigger and calculate step"
    Utility-->>Caller: "Adjacent element or null"
```

## Interaction Scenarios

### Menu On A Normal Page

A menu trigger is focused on the page and the menu is rendered in a portal. The caller asks for the forward target. Tab Out evaluates page candidates in document order while excluding controls from unrelated popup layers. If the trigger is at the last candidate, the function returns `null` rather than wrapping to the first page control.

This matches the documented behavior that Tab closes a menu and continues through the page's tab order as though the popup had not interrupted it.

### Shift+Tab From A Menu Trigger

When `backward` is `true`, the step is `-1`. The preceding candidate is returned. At the beginning of a normal page scope, the result is `null`, allowing the browser's normal focus boundary behavior to take over.

### Menu Opened Inside A Dialog

When the trigger is inside a dialog or alert dialog, the dialog becomes the scope. If traversal reaches the first or last candidate in that dialog, the function wraps to the opposite candidate. The menu therefore cannot move focus outside the modal, even though its content may be portaled.

### Control Inside A Popup

When the trigger is itself inside a Radix popup layer, candidates are limited to that same layer. This supports popup-local traversal, such as a format menu or another nested menu whose controls form the relevant tab sequence.

### Inactive Or Hidden Controls

An element may match the broad selector and still be rejected because it is disabled, hidden, inert, inside an inaccessible subtree, or no longer visible. This prevents stale DOM elements from becoming keyboard destinations during transitions or responsive layout changes.

## Relationship To Surrounding Focus Management

Tab Out complements, rather than replaces, the focus-management utilities around it:

- A focus trap can use the same `FOCUSABLE_SELECTOR` universe for consistency.
- A menu controller decides when to close the menu and when to invoke `tabOutTarget`.
- A dialog controller owns the modal lifecycle and normally owns the broader focus trap.
- Popup primitives own portal placement and expose the wrapper marker used for layer isolation.
- The caller owns the actual `focus()` operation and any focus restoration after closing.

The module's key integration contract is therefore behavioral: callers supply a real trigger element and a direction, then handle the returned element according to their interaction lifecycle.

## Data And Control Flow

```mermaid
flowchart LR
    Key["Tab or Shift+Tab"] --> Consumer["Menu Interaction Logic"]
    Consumer --> Input["Trigger and Direction"]
    Input --> Resolve["Resolve Scope and Popup Layer"]
    Resolve --> Candidates["Query Candidate Elements"]
    Candidates --> Checks["Apply Tabbability Checks"]
    Checks --> Neighbor["Find Previous or Next Element"]
    Neighbor --> ModalEdge{{"Modal edge?"}}
    ModalEdge -->|"Yes"| Wrap["Wrap Within Modal"]
    ModalEdge -->|"No"| Continue["Return Neighbor or null"]
    Wrap --> Focus["Caller Moves Focus"]
    Continue --> Focus
```

## Accessibility Considerations

Tab Out supports the expected keyboard interaction model for menu buttons and modal dialogs:

- It treats Tab traversal as a focus-order concern rather than as popup content discovery.
- It keeps modal focus within a dialog when the trigger is at a scope boundary.
- It excludes content that is not interactively available to the user.
- It respects popup-layer boundaries created by portaling.
- It does not assume that DOM containment alone represents the user's tab order.

Consumers should still provide accessible names, correct menu and dialog roles, keyboard event handling, focus restoration, and appropriate close behavior. Returning a target does not by itself close a popup or make the interaction accessible.

## Edge Cases And Failure Behavior

### Trigger Not In The Candidate List

If the trigger cannot be found after candidate collection and filtering, `tabOutTarget` returns `null`. This can occur when the trigger is detached, outside the selected scope, or does not match the baseline selector. Consumers should treat `null` as a signal to avoid forcing focus to an unrelated element.

### Empty Candidate Scope

An empty scope produces no valid adjacent element. Because the trigger is explicitly retained only if it was part of the query result, the function safely returns `null` instead of indexing into an empty list.

### Trigger At A Modal Boundary

A modal scope wraps only when there are candidates in the scope. The modulo calculation is applied to the filtered candidate list, so disabled and hidden elements are never selected as wrap targets.

### Missing Visibility API

The implementation does not require `checkVisibility`. When the method is unavailable, the function relies on the remaining checks. This makes the utility usable in test environments while retaining stronger visibility filtering in browsers that support the API.

### Nested Or Multiple Popup Layers

Layer membership is determined by the nearest popup wrapper. A candidate in a different nearest wrapper is excluded, even when wrappers are nested or coexist in the same scope. This keeps traversal tied to the active layer rather than to the entire popup DOM tree.

## Testing Guidance

Tests for consumers of Tab Out should cover both direction and scope:

- Forward traversal from a trigger on a normal page.
- Backward traversal from the same trigger.
- No wrap at either page edge.
- Wrap at both edges inside a dialog.
- Exclusion of disabled, hidden, inert, and `aria-hidden` content.
- Exclusion of controls in another popup layer.
- Traversal among controls inside the active popup layer.
- A missing or detached trigger returning `null`.
- Environments without `checkVisibility`.
- Responsive controls that become hidden between candidate collection and focus movement.

Assertions should verify the returned element, not merely that the function completes. The utility returns an element and leaves focus movement to its caller, so tests should keep those responsibilities separate.

## Performance Characteristics

For each call, Tab Out performs a scoped DOM query and a linear filter, followed by a linear index lookup. For `n` elements matched by the selector, the expected work is O(n) and the additional storage is O(n) for the candidate array. The scope restriction is important: a dialog query avoids scanning unrelated document content, and popup-layer filtering avoids treating every portaled control as part of the active sequence.

The function is intended for discrete keyboard interactions rather than continuous rendering. Callers should invoke it on the relevant Tab or Shift+Tab event instead of recalculating targets on every render.

## Maintenance Notes

When changing this module, preserve these contracts:

- Keep the selector aligned with the surrounding focus-trap implementation.
- Keep modal wrapping distinct from normal page traversal.
- Treat popup-layer identity as part of the tab-order model.
- Retain the feature detection around `checkVisibility` for non-browser test environments.
- Do not move focus inside `tabOutTarget`; the caller controls focus timing and popup lifecycle.
- Update consumer tests when changing candidate eligibility or scope rules.

## Summary

Tab Out is a focused DOM utility for resolving keyboard destinations across portaled menus and modal boundaries. `FOCUSABLE_SELECTOR` defines the shared candidate universe, while `tabOutTarget` selects the adjacent valid element in a dialog or document scope. The result is either a concrete `HTMLElement` for the caller to focus or `null` when traversal should stop at the normal page boundary or cannot be resolved safely.
