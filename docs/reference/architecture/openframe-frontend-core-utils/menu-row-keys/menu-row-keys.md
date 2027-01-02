# Menu Row Keys

The Menu Row Keys module provides the keyboard-navigation primitives used by OpenFrame frontend menus. It centralizes the WAI-ARIA menu-button movement rules for moving focus between menu rows and provides a selector-based helper for discovering those rows in document order.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by applications in this repository. Its implementation is intentionally small: menu-specific code supplies the container and row selector, while the module supplies the shared key-to-index behavior and row discovery.

## Purpose and Scope

Menu Row Keys addresses two related concerns:

- **Keyboard movement:** `MENU_ROW_KEYS` maps supported navigation keys to functions that calculate the next focused row index.
- **Row discovery:** `menuRows` converts a menu container and CSS selector into an ordered array of `HTMLElement` rows.

The implementation is shared by menus drawn by the library, including `ActionsMenu` and the chat composer `+` menu. A menu can define its own row selector so that special elements, such as a Back row, search field, or listbox option, participate only where that menu considers them navigable rows.

## Architecture Overview

Menu Row Keys sits between menu interaction handlers and the rendered DOM. It does not own focus, render menu items, or interpret application actions. Instead, a menu controller obtains its rows with `menuRows`, applies a key function from `MENU_ROW_KEYS`, and focuses or otherwise activates the resulting row.

```mermaid
flowchart LR
    MenuController["Menu Interaction Controller"] -->|"container and selector"| RowDiscovery["menuRows"]
    RowDiscovery -->|"ordered HTMLElement array"| MenuController
    KeyEvent["Keyboard Event"] -->|"key lookup"| KeyMap["MENU_ROW_KEYS"]
    KeyMap -->|"next row index"| MenuController
    MenuController -->|"focus selected row"| MenuDom["Rendered Menu DOM"]
```

## Components

### `MENU_ROW_KEYS`

`MENU_ROW_KEYS` is a `Record<string, (index: number, count: number) => number>`. Each supported key maps to a function that receives:

- `index`: the index of the currently focused row.
- `count`: the total number of navigable rows.

The returned number is the target row index.

| Key | Behavior | Result |
| --- | --- | --- |
| `ArrowDown` | Move forward and wrap at the end | `(index + 1) % count` |
| `ArrowUp` | Move backward and wrap at the beginning | `(index - 1 + count) % count` |
| `Home` | Jump to the first row | `0` |
| `End` | Jump to the last row | `count - 1` |

The arrow-key operations are cyclic. For example, pressing `ArrowDown` on the last row returns the first row, while pressing `ArrowUp` on the first row returns the last row. `Home` and `End` provide direct movement to the two boundaries without depending on the current index.

The key map calculates indices only. It does not validate the row count, inspect the DOM, call `focus`, prevent browser defaults, or dispatch menu actions. The calling menu controller remains responsible for those operations.

### `menuRows`

`menuRows(container, selector)` returns every matching row beneath `container` in document order:

```typescript
function menuRows(
  container: HTMLElement | null,
  selector: string,
): HTMLElement[]
```

Behavior:

1. If `container` is `null`, return an empty array.
2. Otherwise, call `container.querySelectorAll<HTMLElement>(selector)`.
3. Convert the resulting `NodeList` into a standard `HTMLElement[]` with document order preserved.

The helper does not add, filter, sort, or deduplicate elements. The selector defines the menu's row contract, and the DOM determines the returned order.

## Keyboard Navigation Flow

The typical interaction path is:

```mermaid
flowchart TD
    Start["User presses a navigation key"] --> Resolve["Resolve the key in MENU_ROW_KEYS"]
    Resolve -->|"Unsupported key"| Ignore["Leave navigation to the menu controller"]
    Resolve -->|"Supported key"| Collect["Collect rows with menuRows"]
    Collect --> Count["Read the row count"]
    Count --> Calculate["Calculate the target index"]
    Calculate --> Select["Select the target HTMLElement"]
    Select --> Focus["Menu controller focuses the row"]
```

The module supplies the `Collect` and `Calculate` steps. Focus management and unsupported-key behavior belong to the caller, which allows different menus to layer in their own event handling, disabled-state rules, or action semantics.

## Component Interaction

A menu integration generally combines the two exports as follows:

```mermaid
sequenceDiagram
    participant User
    participant Controller as Menu Controller
    participant Rows as menuRows
    participant Keys as MENU_ROW_KEYS
    participant Dom as Menu DOM
    User->>Controller: Press ArrowDown, ArrowUp, Home, or End
    Controller->>Rows: Discover rows using the menu selector
    Rows-->>Controller: Ordered HTMLElement array
    Controller->>Keys: Calculate target index
    Keys-->>Controller: Target row index
    Controller->>Dom: Focus the selected row
```

This separation is useful when menus have different row shapes. For example, one menu can include a search field in its selector while another can exclude it, without changing the shared keyboard formulas.

## Data and Invariants

### Row Ordering

`menuRows` preserves the order returned by `querySelectorAll`. Consequently, the meaning of an index is positional:

- Index `0` is the first matching row in the container.
- Index `count - 1` is the final matching row.
- The key functions do not know anything about row labels, actions, or nesting.

### Non-Null Container

A missing container is a supported state. Calling `menuRows(null, selector)` returns `[]`, allowing a menu controller to handle an unmounted or not-yet-mounted menu without a separate null check around the query.

### Positive Row Count for Movement

The arrow-key formulas use modulo arithmetic and are intended to run when at least one row exists. `End` returns `count - 1`, so an empty collection would produce `-1`. Callers should establish that a row is available before applying movement and attempting to focus a result.

### Selector Responsibility

The selector is part of the menu's integration contract. It should match only elements that the menu treats as navigable rows. `menuRows` does not apply accessibility filtering, disabled-item filtering, visibility checks, or role checks on its own.

## Example Integration Pattern

The following example shows the responsibilities of a menu controller without prescribing a specific focus-management implementation:

```typescript
const rows = menuRows(menuContainer, '[data-menu-row]');
const move = MENU_ROW_KEYS[event.key];

if (move && rows.length > 0) {
  const currentIndex = rows.indexOf(document.activeElement as HTMLElement);
  const safeIndex = currentIndex >= 0 ? currentIndex : 0;
  const nextIndex = move(safeIndex, rows.length);

  event.preventDefault();
  rows[nextIndex]?.focus();
}
```

The example demonstrates an important boundary: the module provides row discovery and index calculation, while the integration chooses the selector, handles the event, prevents default browser behavior, and performs focus.

## Accessibility Considerations

The key names and wrapping behavior follow the menu-button keyboard interaction model described by the WAI-ARIA Authoring Practices Guide. The module alone does not make a menu accessible. A complete integration must still provide appropriate roles and states, a logical tab/focus model, visible focus indication, and correct handling for disabled or unavailable rows.

When adapting the module for a new menu:

1. Define a selector that matches only navigable rows.
2. Recompute rows against the current menu container so dynamic content is represented.
3. Do not calculate an index when the row list is empty.
4. Ensure focus is moved to the selected element after calculating the index.
5. Keep activation behavior separate from navigation behavior.

## Dependencies and Runtime Context

Menu Row Keys has no local application dependencies in the provided implementation. It relies on standard TypeScript and browser DOM APIs:

- `Record` and function types describe the key map.
- `HTMLElement` describes the container and row elements.
- `querySelectorAll` performs selector-based discovery.
- Array spread converts the returned `NodeList` to an array.

At runtime, the implementation comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, pinned by this repository to version `0.0.1124` through the package preview URL recorded in the repository ecosystem metadata.

```mermaid
flowchart TD
    FrontendApp["OpenFrame Frontend Application"] --> CorePackage["openframe-frontend-core package"]
    CorePackage --> MenuModule["Menu Row Keys module"]
    MenuModule --> BrowserDom["Browser DOM APIs"]
    MenuModule --> MenuConsumers["Actions Menu and Chat Composer Menu"]
```

## Failure Modes and Defensive Use

| Situation | Module behavior | Caller responsibility |
| --- | --- | --- |
| Container is `null` | Returns an empty array | Wait for mounting or skip navigation |
| Selector matches no rows | Returns an empty array | Avoid applying movement or focus |
| `ArrowDown` on the last row | Wraps to index `0` | Focus the returned row |
| `ArrowUp` on the first row | Wraps to index `count - 1` | Focus the returned row |
| `Home` with a non-empty list | Returns `0` | Focus the first row |
| `End` with a non-empty list | Returns `count - 1` | Focus the last row |
| Unsupported key | No entry is provided by the map | Ignore it or handle it elsewhere |
| Empty count passed to movement | Arrow formulas are not meaningful and `End` returns `-1` | Guard with `rows.length > 0` |

## Testing Guidance

Tests for a menu integration should verify both the pure index behavior and the DOM-row contract:

- `ArrowDown` advances and wraps.
- `ArrowUp` retreats and wraps.
- `Home` returns the first index.
- `End` returns the last index.
- `menuRows(null, selector)` returns an empty array.
- Matching elements are returned in document order.
- A selector that matches no elements returns an empty array.
- The integration does not attempt to focus a row when no rows are available.

Because the key map functions are pure, their boundary behavior can be tested without a DOM. `menuRows` can be tested with a small container fixture and a narrowly scoped selector.

## Source Reference

The implementation is defined in the OpenFrame OSS Library:

- [Menu Row Keys source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/menu-row-keys.ts)
