# Ui Dropdown Button

The Ui Dropdown Button module provides a reusable multi-action control for OpenFrame interfaces. It combines a labeled `Button` with an `ActionsMenuDropdown`, supporting either a single menu trigger or a split surface where the label performs a primary action and the chevron opens alternative actions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web applications.

## Module Location

- **Source file:** `openframe-frontend-core/src/components/ui/dropdown-button.tsx`
- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source:** [dropdown-button.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/dropdown-button.tsx)

## Purpose And Scope

Ui Dropdown Button standardizes a button that offers a primary label and a set of secondary actions. It centralizes trigger styling, menu integration, disabled and loading behavior, focus handling, chevron state, and responsive width behavior so individual pages do not need to reimplement the same control anatomy.

The module contains two exported TypeScript interfaces:

- `DropdownButtonAction` describes the optional action performed by the label half.
- `DropdownButtonProps` describes the trigger, menu, presentation, accessibility, and focus-management configuration.

It also exports the `DropdownButton` React component, which is the runtime implementation described by those interfaces.

## Architecture Overview

The component is a small orchestration layer around two shared UI primitives:

- `Button` renders the visual trigger or primary action and supplies standard button behavior.
- `ActionsMenuDropdown` owns dropdown presentation and menu interaction.
- `Chevron02DownIcon` communicates the menu state through rotation.
- `cn` conditionally combines CSS class names.

```mermaid
flowchart TD
    Consumer["Page Or Feature"] --> DropdownButton["DropdownButton"]
    DropdownButton --> Button["Button"]
    DropdownButton --> ActionsMenu["ActionsMenuDropdown"]
    DropdownButton --> Chevron["Chevron02DownIcon"]
    DropdownButton --> ClassNames["cn"]
    ActionsMenu --> MenuItems["ActionsMenuItem Or ActionsMenuGroup"]
```

The component does not fetch data or perform business operations itself. Consumers provide menu entries and optional callbacks. Selecting an item delegates the item behavior to the configured `ActionsMenuDropdown` and, by default, closes the menu after selection.

## Component Relationships

`DropdownButton` has two rendering modes.

### Single-Trigger Mode

When `action` is omitted, the complete trigger opens the dropdown. The component chooses between two trigger presentations:

- Without `variant`, it renders an outline `Button` using the button's `splitIcon` slot. This creates the card-colored seam anatomy with a label area, divider, and trailing chevron.
- With `variant`, it renders a standard `Button` using the `rightIcon` slot. This allows the control to match neighboring buttons such as outline or accent buttons.

```mermaid
flowchart LR
    Trigger["Unified Button Trigger"] --> Label["Label And Optional Icon"]
    Trigger --> Chevron["Rotating Chevron"]
    Trigger --> Menu["ActionsMenuDropdown"]
    Menu --> FlatItems["Single Flat Group"]
    Menu --> GroupedItems["Optional Grouped Items"]
```

### Split-Action Mode

When `action` is provided, the control renders two attached buttons within an element with `role="group"`:

1. The label button performs the configured primary action.
2. The chevron button opens the menu of alternatives.

The two buttons share the selected variant and are attached at their respective edges so they appear as one surface while retaining separate click targets.

```mermaid
flowchart LR
    Surface["Attached Button Surface"] --> Primary["Label Button"]
    Surface --> MenuTrigger["Chevron Menu Trigger"]
    Primary --> PrimaryAction["Href Download New Tab Or Click"]
    MenuTrigger --> Alternatives["ActionsMenuDropdown"]
```

## Data Model

### `DropdownButtonAction`

`DropdownButtonAction` configures what happens when a user activates the label in split-action mode.

| Property | Type | Description |
|---|---|---|
| `href` | `string` | Destination for the primary label action. |
| `download` | `boolean \| string` | Requests that the destination be fetched as a file, such as an installer. |
| `openInNewTab` | `boolean` | Requests opening the destination in a new browser tab. |
| `onClick` | `React.MouseEventHandler<HTMLButtonElement \| HTMLAnchorElement>` | Optional click handler for the primary action. |

The interface intentionally supports both navigation-style actions and event-driven actions. The component forwards these values to the shared `Button` rather than interpreting them itself.

### `DropdownButtonProps`

| Property | Type | Default | Description |
|---|---|---:|---|
| `label` | `React.ReactNode` | Required | Content displayed next to the chevron. |
| `action` | `DropdownButtonAction` | None | Enables split-action mode for the label. |
| `menuAriaLabel` | `string` | `More options` | Accessible name for the chevron trigger when it has no visible text. |
| `icon` | `React.ReactNode` | None | Optional leading icon. |
| `items` | `ActionsMenuItem[]` | None | Flat menu entries. |
| `groups` | `ActionsMenuGroup[]` | None | Grouped menu entries and optional separators. Takes precedence over `items`. |
| `variant` | `ButtonProps['variant']` | None | Selects a standard button variant. Without it, the default seam trigger is used. |
| `size` | `ButtonProps['size']` | `small-legacy` | Size for a variant-based trigger. Ignored by the default seam trigger. |
| `loading` | `boolean` | `false` | Displays the trigger loading state and prevents opening. |
| `disabled` | `boolean` | None | Disables the control and prevents opening. |
| `fullWidth` | `boolean` | None | Makes the control fill its container while preserving the chevron at the trailing edge. |
| `className` | `string` | None | Additional trigger or surface classes. |
| `ariaLabel` | `string` | None | Accessible name for the control. Falls back to a string label when available. |
| `align` | `'start' \| 'center' \| 'end'` | `end` | Horizontal dropdown alignment. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `bottom` | Side on which the dropdown opens. |
| `onCloseAutoFocus` | `(event: Event) => void` | None | Callback forwarded to menu close focus handling. |

The implementation passes `groups ?? [{ items: items ?? [] }]` to `ActionsMenuDropdown`. Therefore, grouped entries are preferred when both `groups` and `items` are supplied, and an omitted menu configuration produces an empty group.

## State And Interaction Flow

The component keeps one local state value, `open`, which represents whether the dropdown is visible. `handleOpenChange` guards transitions that would open the menu while the trigger is disabled or loading, while still permitting dismissal of an already-open menu.

If a trigger becomes disabled or loading while the menu is open, the component closes it during render. This prevents a menu from remaining attached to a control that can no longer be used.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Valid open request
    Open --> Closed: Item selection, Escape, outside click, or close request
    Closed --> Closed: Open request while disabled or loading
    Open --> Closed: Trigger becomes disabled or loading
    Open --> Open: Invalid close-independent update
```

The chevron rotates 180 degrees while `open` is true. The default seam trigger also receives a hover-like background class while open, and the split-action chevron half receives the same visual state.

## Rendering And Data Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Dropdown as DropdownButton
    participant Button as Button
    participant Menu as ActionsMenuDropdown
    Consumer->>Dropdown: Provide label and items or groups
    Dropdown->>Button: Render trigger configuration
    Dropdown->>Menu: Render menu configuration and open state
    Consumer->>Button: Activate trigger
    Button->>Dropdown: Request open state change
    Dropdown->>Menu: Accept valid open transition
    Menu-->>Dropdown: Report close or selection
    Dropdown->>Menu: Render closed state and restore trigger focus
```

In split-action mode, the label button does not open the menu. It forwards `href`, `download`, `openInNewTab`, and `onClick` to `Button`. The separate chevron button is the only menu trigger and is disabled when either `disabled` or `loading` is true.

## Accessibility Behavior

The module provides several accessibility safeguards:

- The split-action surface is exposed as a group with `role="group"`.
- `ariaLabel` names the overall control when supplied.
- If `label` is a string and no explicit `ariaLabel` is provided, the string label becomes the accessible name.
- `menuAriaLabel` names the chevron-only menu trigger and defaults to `More options`.
- The chevron's rotation communicates open state visually while the menu primitive remains responsible for menu semantics and keyboard interaction.
- Disabled and loading states prevent opening and close an already-open menu when the state changes.

Consumers should provide a meaningful `menuAriaLabel` when the available alternatives are not clearly described by `More options`.

## Focus Management

`onCloseAutoFocus` is forwarded to `ActionsMenuDropdown`. This is particularly important when a menu item opens a modal. Consumers can prevent the dropdown from refocusing its trigger after the modal has taken focus:

```tsx
<DropdownButton
  label="Actions"
  items={items}
  onCloseAutoFocus={(event) => event.preventDefault()}
/>
```

Use this callback only when the post-close focus behavior needs to be coordinated with another overlay or focus destination. In ordinary menus, the default close-and-refocus behavior should be retained.

## Layout And Styling

The module uses shared button styling rather than defining a bespoke button surface.

- The default trigger uses `variant="outline"` and the `splitIcon` slot.
- A variant-based trigger uses `rightIcon` for the chevron and honors `size`.
- Split-action mode uses `attach="start"` on the label button and `attach="end"` on the icon-only menu trigger.
- `fullWidth` is passed to the underlying `Button` in single-trigger mode.
- In split-action mode, the label half receives `flex-1` so only the main half absorbs extra width and the chevron remains flush with the trailing edge.
- `className` is applied to the rendered trigger in single-trigger mode and to the outer grouped surface in split-action mode.

The component uses `transition-transform` and `rotate-180` for chevron motion. It does not define independent menu positioning; alignment and side are delegated to `ActionsMenuDropdown`.

## Usage Patterns

### Menu-Only Trigger

Use this form when the label itself has no primary operation and the entire surface should open the menu.

```tsx
<DropdownButton
  label="More actions"
  items={items}
  ariaLabel="More actions"
/>
```

### Split Primary Action And Alternatives

Use `action` when the label should navigate, download, or run a primary callback independently from the alternatives menu.

```tsx
<DropdownButton
  label="Install"
  icon={<InstallerIcon />}
  action={{
    href: installerUrl,
    download: true,
  }}
  groups={installerAlternatives}
/>
```

### Standard Button Variant

Use `variant` when the dropdown must visually match ordinary buttons in the same action row.

```tsx
<DropdownButton
  label="Create"
  variant="accent"
  size="small"
  items={createActions}
/>
```

### Full-Width Split Action

Use `fullWidth` instead of relying on a width utility class. The component can then allocate the extra width to the primary half while keeping the menu trigger at the edge.

```tsx
<DropdownButton
  label="Open workspace"
  fullWidth
  action={{ href: workspaceUrl }}
  items={workspaceActions}
/>
```

The names `InstallerIcon`, `installerUrl`, `installerAlternatives`, `createActions`, `workspaceUrl`, and `workspaceActions` in these examples are placeholders for consumer-provided values; they are not exports of this module.

## Integration With The Frontend

The application consumes Ui Dropdown Button indirectly through the published frontend-core package. The source module belongs to the library repository rather than this application repository, so changes to the component implementation should be coordinated with the library artifact version consumed by the application.

At the application boundary, consumers are responsible for:

1. Supplying menu items or groups with valid `ActionsMenu` data.
2. Providing primary action destinations or callbacks when split-action mode is needed.
3. Choosing a variant and size that fit the surrounding action row.
4. Supplying accessible labels for icon-only or ambiguous controls.
5. Coordinating focus when menu items open another overlay.

The module itself has no network, persistence, routing, or domain-specific dependencies beyond the behavior forwarded to the shared `Button` and `ActionsMenuDropdown` primitives.

## Behavioral Considerations

- `groups` takes precedence over `items` when both are passed.
- `closeOnSelect: false` can be configured on an individual menu item through the `ActionsMenuItem` definition when the menu must remain open after selection.
- `loading` prevents opening in addition to displaying the button loading state.
- A transition from enabled to disabled or loading closes the menu immediately during the disabling render.
- Re-enabling the trigger does not reopen the menu because the open state was explicitly cleared.
- The default seam trigger and variant-based trigger are both rendered through the shared `Button`, preventing visual drift between surfaces.

## Testing Guidance

Tests for consumers or the shared component should cover the following observable behavior:

- The label renders in both trigger modes.
- A flat `items` array creates a menu when `groups` is absent.
- `groups` is used instead of `items` when both are supplied.
- The label action receives navigation and click properties in split-action mode.
- The chevron alone opens the menu in split-action mode.
- The whole trigger opens the menu in menu-only mode.
- Disabled and loading controls reject open transitions.
- Disabling or loading an already-open control closes the menu.
- The chevron rotates while open.
- `fullWidth` keeps the chevron at the trailing edge.
- `menuAriaLabel` is applied to the chevron-only trigger.
- `onCloseAutoFocus` is forwarded for modal-opening menu items.

## Source References

- [Ui Dropdown Button source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/dropdown-button.tsx)
- [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
