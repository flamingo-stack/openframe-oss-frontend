# Focus Return Target

The Focus Return Target module provides a small, recursive focus-management utility for dialogs opened from Radix-style menus. It determines the element that should receive focus when a dialog closes: normally the original opener, or the appropriate menu button when the opener was a menu row that disappears as part of closing the menu.

The implementation is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by this repository's web applications.

## Purpose

`focusReturnTarget` resolves a stable focus destination from an optional opener element. It handles the difference between two common cases:

- A dialog was opened directly by a persistent element, so focus returns to that element.
- A dialog was opened by a row inside a menu, and the row will no longer exist after the menu closes, so focus returns to the menu button that labelled the menu.

The function also follows nested menus. A submenu can be labelled by the row that opened it, while that row belongs to another menu. Recursion therefore continues until it reaches the root menu's button.

## Source And Ownership

| Item | Details |
| --- | --- |
| Export | `focusReturnTarget` |
| Source file | `openframe-frontend-core/src/utils/focus-return-target.ts` |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend web applications |
| Source reference | [Focus Return Target source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/focus-return-target.ts) |

## API Overview

### `focusReturnTarget`

```typescript
export const focusReturnTarget = (
  opener: HTMLElement | null,
): HTMLElement | null => HTMLElement | null;
```

The input is either an opener element or `null`. The result is the element that should receive focus after the associated dialog closes, or `null` when no opener was available and no fallback can be resolved.

### Input And Output Behavior

| Input condition | Result |
| --- | --- |
| `opener` is `null` | `null` |
| The opener is not inside a matching menu | The original opener |
| The opener is inside a menu, but the menu has no usable labelled button | The original opener |
| The labelled button is inside the menu | The original opener, avoiding an invalid self-contained target |
| The labelled button is not a menu button | The original opener |
| The labelled button is a valid menu button | The function evaluates that button recursively |
| A nested menu eventually resolves to a root menu button | The root menu button |

## Architecture Overview

The module is a pure DOM-query utility. It does not own dialog state, menu state, focus calls, or event handlers. A dialog lifecycle supplies the opener, and the utility returns a target for the caller to focus.

```mermaid
flowchart LR
    DialogLifecycle["Dialog lifecycle"] -->|"opener element"| FocusResolver["focusReturnTarget"]
    FocusResolver -->|"closest menu query"| MenuElement["Menu element"]
    MenuElement -->|"aria-labelledby"| LabelId["Label identifier"]
    LabelId -->|"document.getElementById"| MenuButton["Menu button"]
    FocusResolver -->|"resolved target"| DialogLifecycle
    DialogLifecycle -->|"focus target after close"| BrowserFocus["Browser focus"]
```

## DOM Contract

The implementation relies on a small set of DOM conventions:

1. A menu is represented by an element with `role="menu"`.
2. The menu has an `aria-labelledby` attribute whose value identifies its labelling element.
3. The labelling element can be found with `document.getElementById`.
4. A menu button has `aria-haspopup="menu"`.
5. A menu row that opens a submenu may itself be the labelling element for that submenu.

The function looks for the nearest matching menu with:

```text
[role="menu"][aria-labelledby]
```

It then reads the referenced element from the document and checks whether that element is an actual menu button. These checks deliberately preserve the original opener when the DOM does not satisfy the expected accessibility structure.

## Resolution Algorithm

The algorithm is ordered to preserve a safe fallback:

1. Start with the supplied `opener`.
2. Find the nearest ancestor matching `[role="menu"][aria-labelledby]`.
3. Read the menu's `aria-labelledby` value.
4. Resolve the referenced element with `document.getElementById`.
5. Return the original opener if any of the following is true:
   - no matching menu exists;
   - no referenced button exists;
   - the referenced button is contained by the menu;
   - the referenced element does not declare `aria-haspopup="menu"`.
6. Otherwise, recursively evaluate the referenced menu button.
7. Return the first valid root menu button reached by recursion.

```mermaid
flowchart TD
    Start["Receive opener"] --> HasOpener{{"Opener exists?"}}
    HasOpener -->|"No"| NullResult["Return null"]
    HasOpener -->|"Yes"| FindMenu["Find nearest labelled menu"]
    FindMenu --> HasMenu{{"Matching menu exists?"}}
    HasMenu -->|"No"| Original["Return original opener"]
    HasMenu -->|"Yes"| ResolveLabel["Resolve aria-labelledby element"]
    ResolveLabel --> ValidButton{{"Valid external menu button?"}}
    ValidButton -->|"No"| Original
    ValidButton -->|"Yes"| Recurse["Evaluate menu button recursively"]
    Recurse --> FindMenu
```

## Nested Menu Handling

Nested menus create a focus problem because the immediate opener may be a transient row. When the submenu closes, that row can disappear with the menu. Returning focus to it would either fail or leave focus in an unexpected location.

The recursive step addresses this hierarchy:

```mermaid
flowchart TD
    SubmenuRow["Submenu row"] --> Submenu["Submenu labelled by row"]
    Submenu --> RootRow["Root menu row"]
    RootRow --> RootMenu["Root menu"]
    RootMenu --> RootButton["Root menu button"]
    RootButton --> FocusDestination["Final focus destination"]
```

The recursion stops when the referenced element is not a valid menu button, is missing, or is contained by the current menu. In each of those cases, returning the current opener is safer than manufacturing a target that may not be focusable or may belong to the wrong menu.

## Component Interaction

`focusReturnTarget` participates in focus restoration but does not perform the restoration itself. The surrounding dialog or menu integration is responsible for calling the returned element's focus behavior at the appropriate point in the close lifecycle.

```mermaid
sequenceDiagram
    participant User
    participant Menu as Menu
    participant Dialog as Dialog
    participant Resolver as focusReturnTarget
    participant Browser
    User->>Menu: Activate menu row
    Menu->>Dialog: Open dialog and retain opener
    User->>Dialog: Close dialog
    Dialog->>Resolver: Resolve retained opener
    Resolver-->>Dialog: Return opener or root menu button
    Dialog->>Browser: Focus returned element
```

## Safety And Accessibility Properties

### Stable Focus Restoration

The utility prefers an existing, known opener instead of creating a synthetic element. This keeps focus restoration tied to the user's interaction path.

### Graceful Degradation

Malformed or incomplete menu markup does not cause an exception in the normal resolution path. Missing menus, missing IDs, non-menu labelling elements, and invalid containment relationships all fall back to the original opener.

### ARIA-Aware Resolution

The function uses the menu's `aria-labelledby` relationship and verifies `aria-haspopup="menu"` before treating an element as a parent menu button. This aligns the traversal with the accessibility relationships already expressed in the DOM.

### Avoiding Stale Menu Rows

When a menu row is likely to disappear during dialog closure, the function walks upward toward the button that owns the menu. This avoids returning focus to a transient row.

## Complexity And Runtime Assumptions

For a single-level menu, the operation performs a bounded set of DOM queries and containment checks. For nested menus, the work is proportional to the number of menu levels traversed.

The implementation assumes browser DOM APIs are available:

- `HTMLElement.closest`
- `document.getElementById`
- `Element.contains`
- `Element.getAttribute`

It does not mutate the DOM, store state, or retain references beyond the current call.

## Example Scenarios

### Direct Dialog Opener

A button outside a menu opens a dialog. No matching menu is found from the button, so the button itself is returned.

### Menu Row Opener

A menu row opens a dialog. The row belongs to a menu whose `aria-labelledby` points to a menu button. The menu button is returned instead of the row.

### Submenu Opener

A submenu row opens a dialog. Its menu is labelled by that row, so the resolver evaluates the row's containing menu and continues until it reaches the root menu button.

### Incomplete Markup

If `aria-labelledby` points to an element that does not exist or is not marked with `aria-haspopup="menu"`, the original opener is returned. This preserves the best available focus target without guessing.

## Testing Considerations

Tests for integrations using this utility should cover:

- a `null` opener;
- an opener outside any menu;
- a menu with no `aria-labelledby` relationship;
- an unresolved `aria-labelledby` ID;
- a referenced element without `aria-haspopup="menu"`;
- a referenced element contained within the current menu;
- one menu level resolving to its button;
- multiple nested menus resolving to the root button;
- fallback to the original opener when any nested relationship is invalid.

Tests should assert identity of the returned element rather than only checking its attributes. The key contract is whether focus returns to the intended DOM node.

## Boundaries And Dependencies

The Focus Return Target module is intentionally narrow:

- It does not open or close dialogs.
- It does not call `focus()`.
- It does not manage focus traps.
- It does not construct menu markup.
- It does not validate all ARIA attributes.
- It depends on menu and button semantics established by the consuming UI components.

The implementation is supplied by the OpenFrame OSS Library dependency consumed by OpenFrame OSS Frontend. The dependency is pinned in this repository through the `@flamingo-stack/openframe-frontend-core` artifact version recorded by the repository ecosystem metadata.

## Maintenance Guidance

When changing this utility, preserve these invariants:

1. Keep the original opener as the fallback for uncertain DOM relationships.
2. Retain recursion for nested menu traversal.
3. Do not treat arbitrary labelled elements as menu buttons.
4. Avoid returning a button contained by the menu being traversed.
5. Keep the utility side-effect free so callers control when focus is restored.
6. Update integration tests whenever menu accessibility markup changes.

The source implementation is maintained in the OpenFrame OSS Library rather than this frontend repository. Changes should therefore be reviewed against the library source and the consuming dialog or menu integration together.
