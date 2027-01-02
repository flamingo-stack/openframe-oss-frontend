# Color Preset Selection

The Color Preset Selection module provides reusable React controls for choosing a named color preset or editing a custom color. It is implemented in the OpenFrame Frontend Core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The module combines two related controls:

- `ColorPresetSelect` presents a menu of named colors and a Custom option.
- `ColorPickerInput` edits a color through a saturation and hue picker or through HEX, RGB, and HSL channel fields.

Both controls expose color values as hexadecimal strings to their callers. The source implementation is [`color-preset-select.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/color-preset-select.tsx) in the OpenFrame OSS Library.

## Purpose and Scope

Color Preset Selection standardizes color selection across the frontend. It keeps the visual trigger, swatch, menu behavior, picker behavior, format conversion, validation, loading state, and accessibility labels consistent while allowing a host screen to own the selected color and persistence policy.

The module does not persist colors, save ticket statuses, or choose a business-domain record. The caller supplies the current value and receives changes through callbacks.

## Module Position

The module is located under the frontend component utilities area, alongside icon registry utilities and other shared user-interface infrastructure. Its runtime implementation is supplied by the OpenFrame OSS Library rather than duplicated in the frontend application.

```mermaid
flowchart TD
    App["Application Screen"] --> Preset["ColorPresetSelect"]
    App --> Picker["ColorPickerInput"]
    Preset --> Menu["ActionsMenuDropdown"]
    Preset --> Trigger["InputTrigger"]
    Picker --> Popover["Popover"]
    Picker --> Canvas["react-colorful HexColorPicker"]
    Picker --> Formats["HEX, RGB, and HSL Inputs"]
    Preset --> Swatch["ColorSwatch"]
    Picker --> Swatch
    Preset --> Core["OpenFrame Frontend Core"]
    Picker --> Core
```

## Architecture Overview

The module follows a controlled-component architecture. The host owns `value` and, for preset selection, optionally owns `presetKey`. The controls derive their display state from those props and report changes without maintaining a persistent copy of the selected color.

```mermaid
flowchart LR
    Host["Host State"] -->|"value and presetKey"| Select["ColorPresetSelect"]
    Host -->|"value"| Input["ColorPickerInput"]
    Select -->|"preset selection"| Change["onChange callback"]
    Input -->|"picker or field edit"| Change
    Change --> Host
    Select --> Menu["Actions Menu"]
    Input --> PickerUI["Picker Popover"]
    Menu --> Swatch["Color Swatches"]
    PickerUI --> Conversion["Color Conversion Helpers"]
    Conversion --> Change
```

### Public Components

#### `ColorPresetSelect`

`ColorPresetSelect` renders a dropdown trigger with the current color swatch and label. It builds one action-menu group from the supplied presets and appends a Custom item.

The default palette is `TICKET_STATUS_COLOR_PRESETS`, which contains these twelve entries:

| Key | Label | Color |
| --- | --- | --- |
| `green` | Green | `#5ea62e` |
| `lime` | Lime | `#8bc34a` |
| `teal` | Teal | `#4db6ac` |
| `sky` | Sky | `#4fc3f7` |
| `periwinkle` | Periwinkle | `#7e9cd8` |
| `lavender` | Lavender | `#b39ddb` |
| `yellow` | Yellow | `#e1b32f` |
| `sand` | Sand | `#f0c674` |
| `peach` | Peach | `#f39c7a` |
| `red` | Red | `#f36666` |
| `pink` | Pink | `#e988a8` |
| `neutral` | Neutral | `#b0b0b0` |

Selecting a named preset calls `onChange` with the preset color and key. Selecting Custom calls `onChange` with the current color and no preset key, allowing the caller to open or render a separate custom-color editor.

#### `ColorPickerInput`

`ColorPickerInput` renders a trigger that opens a popover containing:

1. A `react-colorful` saturation and hue picker.
2. A format menu with HEX, RGB, and HSL choices.
3. Inputs for the selected format.

The public contract is always hexadecimal: `value` is a hex string and `onChange` receives a hex string, regardless of the format displayed to the user.

## Public Contracts

### `ColorPreset`

```typescript
export interface ColorPreset {
  key: string;
  label: string;
  color: string;
}
```

`key` identifies a preset in application state, `label` is the user-facing name, and `color` is the preset's hexadecimal color value.

### `ColorPresetSelectProps`

```typescript
export interface ColorPresetSelectProps {
  value: string;
  presetKey?: string;
  onChange: (next: { color: string; preset?: string }) => void;
  presets?: readonly ColorPreset[];
  disabled?: boolean;
  className?: string;
}
```

Important behavior:

- `value` supplies the color shown for a custom selection and is also used as the fallback swatch.
- `presetKey` selects the matching named preset. An absent or unmatched key is treated as Custom.
- `onChange` receives both the resulting color and an optional preset key.
- `presets` replaces the default ticket-status palette when a different domain palette is required.
- `disabled` prevents interaction through the trigger.
- `className` is merged into the trigger styling.

### `ColorPickerInputProps`

```typescript
export interface ColorPickerInputProps {
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  className?: string;
  loading?: boolean;
}
```

`loading` represents a color that is still being read. The control displays its loading form and cannot open while loading is active. The component also observes the shared loading scope, so either the local prop or the surrounding scope can put it into loading mode.

## Interaction Flows

### Preset Selection Flow

```mermaid
sequenceDiagram
    participant User
    participant Trigger as ColorPresetSelect
    participant Menu as ActionsMenuDropdown
    participant Host as Host State

    User->>Trigger: Open color menu
    Trigger->>Menu: Render preset actions
    User->>Menu: Choose named preset
    Menu->>Host: onChange with color and preset key
    Host->>Trigger: Render updated value and label
    User->>Menu: Choose Custom
    Menu->>Host: onChange with current color and no preset
```

A preset is considered selected only when `presetKey` matches one of the supplied preset keys. If it does not match, the trigger label is Custom and the displayed color is the supplied `value`.

### Custom Color Flow

```mermaid
flowchart TD
    Open["Open ColorPickerInput"] --> Surface["Saturation and Hue Surface"]
    Surface -->|"hex color"| Notify["onChange"]
    Open --> Format["Select Input Format"]
    Format --> Hex["Edit HEX"]
    Format --> Rgb["Edit RGB Channels"]
    Format --> Hsl["Edit HSL Channels"]
    Hex --> Validate["Validate and Normalize"]
    Rgb --> ConvertRgb["RGB to HEX"]
    Hsl --> ConvertHsl["HSL to RGB to HEX"]
    Validate --> Notify
    ConvertRgb --> Notify
    ConvertHsl --> Notify
    Notify --> Host["Host State"]
```

The picker reports changes continuously through `onChange`. Text-based fields commit on blur or Enter. Invalid HEX input is discarded and the field returns to the current controlled value. Numeric channels are restricted to digits, clamped to their supported ranges, and committed only when the resulting number differs from the current channel.

## Color Conversion and Validation

The implementation uses shared OpenFrame color utilities for conversion and validation:

- `HEX_PATTERN` validates a six-digit hexadecimal color.
- `hexToRgb` converts the controlled HEX value to RGB channels.
- `rgbToHex` rebuilds a HEX value from RGB channels.
- `rgbToHsl` derives HSL channels for display.
- `hslToRgb` converts edited HSL channels back to RGB.

The conversion boundary is intentionally centralized at the component callback. RGB and HSL are editing representations only; callers always receive HEX values.

| Format | Channel count | Range | Commit result |
| --- | ---: | --- | --- |
| HEX | 1 text value | `#rrggbb` | Lowercase validated HEX |
| RGB | 3 | Red, green, blue: `0`–`255` | HEX from RGB |
| HSL | 3 | Hue: `0`–`360`; saturation and lightness: `0`–`100` | HEX from HSL, through RGB |

When the supplied HEX value cannot be converted, RGB and HSL editors use black (`0, 0, 0`) as their display fallback. The component does not silently replace the host's value; it only emits values from valid edits or picker interactions.

## State and Rendering Behavior

`ColorPresetSelect` derives its selected preset, label, and swatch directly from props. It has no internal selection state. This makes it suitable for forms where the host needs to store a preset key separately from its color value.

`ColorPickerInput` keeps only presentation state internally:

- `open` controls whether the popover is visible.
- `format` controls whether HEX, RGB, or HSL fields are shown.
- `HexInputs` keeps a draft string until blur or Enter.
- `ChannelInput` keeps a draft numeric string until blur or Enter.

The draft inputs synchronize from controlled props during render. This avoids displaying a stale text value for one frame while the canvas or hue slider is updating the color.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Trigger activated
    Open --> Closed: Popover dismissed
    Open --> Open: Picker changes color
    Open --> Editing: Format field focused
    Editing --> Open: Commit on blur or Enter
    Open --> Loading: Loading scope becomes active
    Loading --> Closed: Loading completes
    Closed --> Disabled: Disabled prop is active
    Disabled --> Closed: Disabled prop is removed
```

## Loading, Disabled, and Accessibility Behavior

- Both controls pass `disabled` to their input trigger.
- `ColorPickerInput` cannot open while `loading` is true or while its loading scope is active.
- The loading form is inert and hidden from assistive technology while it is displayed.
- Preset triggers use an accessible label containing the current color label, such as Color: Green or Color: Custom.
- The custom picker trigger is labeled Pick custom color.
- The format selector announces the active format, such as Color format: RGB.
- Individual channel fields use labels Red, Green, Blue, Hue, Saturation, and Lightness.
- The chevron rotates when a menu or popover is open, providing a visual state cue.

## Dependencies

```mermaid
flowchart TD
    PresetSelect["ColorPresetSelect"] --> Actions["ActionsMenuDropdown"]
    PresetSelect --> InputTrigger["InputTrigger"]
    PresetSelect --> Swatch["ColorSwatch"]
    PresetSelect --> Chevron["Chevron02DownIcon"]
    PickerInput["ColorPickerInput"] --> Popover["Popover"]
    PickerInput --> PickerLib["react-colorful"]
    PickerInput --> Loading["LoadingWhen and useLoadingScope"]
    PickerInput --> ColorUtils["ODS Color Utilities"]
    PickerInput --> Input["Input"]
    PickerInput --> Actions
    PickerInput --> InputTrigger
    PickerInput --> Swatch
    PickerInput --> Chevron
```

The principal dependency layers are:

| Dependency | Responsibility |
| --- | --- |
| OpenFrame Frontend Core UI primitives | Menus, popovers, triggers, inputs, swatches, loading presentation, and icons |
| OpenFrame ODS color utilities | HEX validation and RGB/HSL conversion |
| `react-colorful` | Interactive saturation and hue selection surface |
| Host application | Controlled state, persistence, preset-key semantics, and form submission |

## Integration Guidance

A host should keep the color and preset key together when named presets are meaningful. A typical state model has a `color` string and an optional `preset` string. Pass both into `ColorPresetSelect`, then pass the resulting color into `ColorPickerInput` when Custom is selected.

```typescript
const [color, setColor] = useState('#5ea62e');
const [preset, setPreset] = useState<string | undefined>('green');

const handlePresetChange = (next: { color: string; preset?: string }) => {
  setColor(next.color);
  setPreset(next.preset);
};

const handleCustomChange = (nextColor: string) => {
  setColor(nextColor);
  setPreset(undefined);
};
```

When integrating:

1. Treat `onChange` as the source of truth for updates.
2. Keep values in HEX form at the application boundary.
3. Clear the preset key when a custom color is edited.
4. Supply a stable `presets` array when a domain-specific palette is required.
5. Use `disabled` for unavailable form states and `loading` when the initial color is not ready.
6. Avoid persisting RGB or HSL channel values as separate canonical fields unless the product explicitly requires them.

## Edge Cases and Operational Notes

- An unknown `presetKey` intentionally falls back to Custom rather than selecting an arbitrary preset.
- Choosing Custom does not generate a new color; it returns the current `value` and removes the preset association.
- HEX edits may omit the leading `#`; the component adds it before validation.
- HEX values are normalized to lowercase when committed, while the trigger displays the controlled value in uppercase styling.
- RGB and HSL fields clamp out-of-range numeric input instead of emitting invalid channels.
- A non-numeric channel draft falls back to the current channel value.
- Rounded RGB and HSL conversions can produce a slightly different HEX value because the component commits only the edited channel and rebuilds the complete color.
- The picker popover uses a high stacking order so it remains visible above surrounding application surfaces.
- The component assumes the host provides a color value compatible with the picker and conversion utilities. Hosts should validate persisted data before passing it to the control.

## Testing Considerations

Tests and manual verification should cover:

- Rendering the default palette and a custom palette.
- Selecting every named preset and confirming both the color and preset key.
- Selecting Custom and confirming that the current color is retained while the preset key is removed.
- Opening and dismissing the custom picker.
- Updating a color through the saturation surface and hue slider.
- Committing valid and invalid HEX values with blur and Enter.
- Clamping RGB and HSL values at their lower and upper limits.
- Switching formats while preserving the same color.
- Verifying loading and disabled states cannot open interactive controls.
- Verifying accessible labels for the trigger, format selector, and individual channels.

## Source Ownership

The implementation documented here is owned by the OpenFrame OSS Library and consumed by the OpenFrame OSS Frontend application through the pinned `@flamingo-stack/openframe-frontend-core` package. Changes to component behavior, shared UI primitives, or color conversion helpers should therefore be reviewed as library changes and then validated in the consuming application.
