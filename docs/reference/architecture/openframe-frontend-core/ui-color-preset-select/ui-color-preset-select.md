# Ui Color Preset Select

The Ui Color Preset Select module provides reusable React controls for selecting a named color preset or editing a custom color. It is implemented by the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The module combines preset selection, a custom color picker, alternate color representations, validation, loading-state behavior, and accessible trigger labels. Its implementation is in [`color-preset-select.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/color-preset-select.tsx).

## Module Role

Ui Color Preset Select separates two related workflows:

- **Preset selection:** choose a labeled color from a supplied list, with a ticket-status palette used by default.
- **Custom color editing:** open a popover, use the visual picker, or edit the color as HEX, RGB, or HSL.

Both workflows expose colors as hexadecimal strings to the host application. Preset selection additionally reports the selected preset key; custom selection clears that key.

## Architecture Overview

The module is a client-side React component group. `ColorPresetSelect` owns preset-menu construction and display state, while `ColorPickerInput` owns the custom picker popover and color-format editing. Small internal inputs manage draft text and commit values only after blur or Enter.

```mermaid
flowchart TD
    Host["Host form or settings screen"] --> Preset["ColorPresetSelect"]
    Host --> Custom["ColorPickerInput"]
    Preset --> Menu["ActionsMenuDropdown"]
    Preset --> Trigger["InputTrigger"]
    Custom --> Popover["Popover"]
    Custom --> Picker["HexColorPicker"]
    Custom --> Format["HEX, RGB, or HSL inputs"]
    Preset --> Swatch["ColorSwatch"]
    Custom --> Swatch
    Format --> Convert["ODS color conversion helpers"]
    Picker --> Change["Hex color change callback"]
    Convert --> Change
    Change --> Host
```

## Core Components

### ColorPreset

`ColorPreset` is the data contract for a selectable named color:

| Property | Type | Purpose |
| --- | --- | --- |
| `key` | `string` | Stable identifier reported as the selected preset. |
| `label` | `string` | Human-readable name shown in the trigger and menu. |
| `color` | `string` | Color value displayed by the swatch and returned on selection. |

The component does not restrict custom preset collections to the built-in palette. Consumers can pass any readonly list of `ColorPreset` objects through the `presets` property.

### ColorPresetSelect

`ColorPresetSelect` renders a menu-backed selector. It derives the displayed preset from `presetKey`:

- When `presetKey` matches an item in `presets`, the trigger displays that item's label and color.
- When there is no matching preset, the selection is treated as **Custom** and `value` supplies the displayed color.
- Selecting a named preset calls `onChange` with `{ color, preset: key }`.
- Selecting **Custom** calls `onChange` with `{ color: value, preset: undefined }`.

The trigger includes a color swatch, an accessible `Color: ...` label, and a chevron that rotates while the menu is open. The optional `disabled` and `className` properties are passed into the trigger behavior and styling.

### ColorPickerInput

`ColorPickerInput` is the custom-color editor. Its public contract is deliberately normalized:

- `value` is the current hexadecimal color.
- `onChange` always receives a hexadecimal color string.
- The visual picker and all text formats update the same value.
- `loading` or an active loading scope makes the field inert and prevents the popover from opening.

The picker uses a 320-pixel popover containing a saturation/value area, a hue control, a format selector, and the inputs for the selected format. The component maintains the open state and selected format locally; the color itself remains controlled by the parent.

### ColorPickerInputProps

| Property | Type | Purpose |
| --- | --- | --- |
| `value` | `string` | Current hexadecimal color value. |
| `onChange` | `(color: string) => void` | Receives normalized hexadecimal changes. |
| `disabled` | `boolean \| undefined` | Disables the trigger. |
| `className` | `string \| undefined` | Adds classes to the trigger. |
| `loading` | `boolean \| undefined` | Displays the loading form and blocks interaction. |

## Built-In Presets and Constants

The default `TICKET_STATUS_COLOR_PRESETS` palette contains twelve named choices: Green, Lime, Teal, Sky, Periwinkle, Lavender, Yellow, Sand, Peach, Red, Pink, and Neutral. Each entry has a stable key and a hexadecimal color.

The module also defines:

- `CUSTOM_PRESET_KEY`, whose value is `custom`, for the synthetic custom-menu item.
- `DEFAULT_CUSTOM_STATUS_COLOR`, whose value is `#888888`, used for the custom swatch when the current selection is a named preset.

The custom menu item uses the current `value` swatch when the selector is already custom. Otherwise, it uses the default custom gray as a visual placeholder while preserving the current controlled value when the item is selected.

## Selection and Data Flow

`ColorPresetSelect` is controlled. It does not store the selected color or preset internally. The parent owns both values and must update them in response to `onChange`.

```mermaid
sequenceDiagram
    participant User
    participant Selector as ColorPresetSelect
    participant Menu as ActionsMenuDropdown
    participant Host as Host state
    User->>Selector: Open the color trigger
    Selector->>Menu: Render preset and Custom items
    User->>Menu: Choose a named preset
    Menu->>Selector: Invoke item callback
    Selector->>Host: onChange with color and preset key
    Host-->>Selector: Re-render with updated value and presetKey
```

For custom editing, the parent supplies the current HEX value to `ColorPickerInput`. The picker or an input conversion produces a new HEX string, and the parent re-renders the component with that value.

```mermaid
flowchart LR
    Value["Controlled HEX value"] --> Visual["Saturation/value or hue picker"]
    Value --> Representation["HEX, RGB, or HSL representation"]
    Visual --> Hex["HEX output"]
    Representation --> Hex
    Hex --> Callback["onChange"]
    Callback --> Parent["Parent state"]
    Parent --> Value
```

## Color Format Handling

### HEX

`HexInputs` maintains a draft string so users can edit freely without forcing every keystroke through the color model. On blur or Enter, it:

1. Adds a leading `#` when absent.
2. Normalizes the candidate to lowercase.
3. Accepts it only when it matches `HEX_PATTERN`.
4. Calls `onChange` for valid input.
5. Restores the last controlled value for invalid input.

The input is displayed in uppercase through styling, but the committed value is normalized to lowercase.

### RGB

`RgbInputs` converts the controlled HEX value to RGB using `hexToRgb`. It renders red, green, and blue channel inputs with a range of `0` through `255`. Each committed channel is clamped to that range, combined with the other channels, and converted back with `rgbToHex`.

If the incoming HEX value cannot be parsed, the component uses black (`0, 0, 0`) as the editing fallback.

### HSL

`HslInputs` converts HEX to RGB and then RGB to HSL with `rgbToHsl`. It renders:

- Hue from `0` through `360`.
- Saturation from `0` through `100`.
- Lightness from `0` through `100`.

Committed values are clamped, converted to RGB with `hslToRgb`, and normalized back to HEX with `rgbToHex`.

```mermaid
flowchart TD
    HexValue["Controlled HEX value"] --> Rgb["hexToRgb"]
    Rgb --> RgbFields["RGB channel fields"]
    Rgb --> Hsl["rgbToHsl"]
    Hsl --> HslFields["HSL channel fields"]
    RgbFields --> RgbHex["rgbToHex"]
    HslFields --> HslRgb["hslToRgb"]
    HslRgb --> HslHex["rgbToHex"]
    RgbHex --> Output["HEX onChange"]
    HslHex --> Output
```

## Draft State and Prop Synchronization

The HEX and numeric channel inputs use a controlled-value synchronization pattern with local draft state:

- Local draft state allows incomplete or temporarily invalid text while editing.
- A separate synchronized-value marker detects an externally changed color.
- When the controlled value changes, the draft is updated during rendering rather than in an effect.
- This avoids showing one frame of stale input while the canvas or hue control is being dragged.

Numeric input accepts digits only while typing. Empty or non-numeric committed values revert to the current controlled channel. Valid numeric values are clamped before conversion.

## Loading and Interaction States

`ColorPickerInput` combines two loading sources into one decision:

- The explicit `loading` property supplied by the host.
- The result of `useLoadingScope()` from the surrounding loading context.

When either source is active, the component renders its trigger through `LoadingWhen`, marks the field inert, hides it from assistive technology, and does not render the interactive popover. This prevents users from editing a color while the host is still resolving it.

```mermaid
flowchart TD
    Start["ColorPickerInput render"] --> Scope["Read loading scope"]
    Scope --> Decision{"Loading property or scope active?"}
    Decision -->|"Yes"| Loading["Inert loading trigger"]
    Decision -->|"No"| Interactive["Interactive popover trigger"]
    Interactive --> Picker["Picker and format inputs"]
    Loading --> Closed["Popover cannot open"]
```

The `disabled` property remains independent of loading. It disables the trigger in both the preset selector and custom picker, while loading additionally changes the visual form and removes interaction from the custom picker.

## Accessibility and Interaction Details

The module provides several accessibility-oriented behaviors:

- Preset and custom triggers have explicit `aria-label` values that describe the current color or format.
- HEX input has the label `Hex color value`.
- RGB channels are labeled `Red`, `Green`, and `Blue`.
- HSL channels are labeled `Hue`, `Saturation`, and `Lightness`.
- Numeric fields use numeric input hints and reject non-digit characters.
- Enter commits an input without submitting an enclosing form.
- Disabled controls are delegated to the shared trigger component.
- Loading custom-color controls are inert and hidden from assistive technology.

The shared chevron component rotates through a data-state class when its enclosing menu or popover is open, providing a consistent visual open-state cue.

## Integration Contract

A host using the preset selector should keep the color and preset key synchronized. A typical state transition is:

| User action | Callback payload | Host update |
| --- | --- | --- |
| Choose a named preset | `{ color: presetColor, preset: presetKey }` | Store both the color and key. |
| Choose Custom | `{ color: currentValue, preset: undefined }` | Clear the preset key and retain the color. |
| Edit a custom color | Hex string through `ColorPickerInput.onChange` | Store the new HEX value. |

The module does not persist values, call an API, or apply a theme by itself. Persistence and domain-specific validation belong to the consuming form or settings workflow.

## Dependencies and Ownership

The implementation is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The repository ecosystem records this dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

Within the library, the module composes shared UI primitives and color utilities:

- Menu and popover primitives provide open-state behavior and positioning.
- Input and input-trigger primitives provide the control surface.
- Color swatches provide visual color feedback.
- Loading-scope primitives provide the inert loading form.
- ODS color utilities provide HEX, RGB, and HSL conversion and HEX validation.
- `react-colorful` supplies the visual color-picker control.

The authoritative implementation and its exact dependency imports are available in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/color-preset-select.tsx).

## Maintenance Notes

When changing this module:

1. Preserve the controlled HEX contract of `ColorPickerInput`.
2. Keep preset callbacks explicit about whether `preset` is selected or cleared.
3. Update channel ranges together with conversion logic if a new color representation is introduced.
4. Preserve draft-state behavior so picker dragging does not leave text inputs visually stale.
5. Retain accessible labels when changing trigger or input composition.
6. Keep loading behavior inert until the host has a usable color value.
7. Add or update tests in the consuming application or library when changing conversion, clamping, or callback semantics.
