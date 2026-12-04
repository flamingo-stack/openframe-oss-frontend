# Ui Phone Frame

The Ui Phone Frame module provides a decorative, fixed-size phone lock-screen surface for product demonstrations and responsive interface compositions. It renders device chrome, a status bar, localized date and time, a notification region, lock-screen shortcuts, and a home indicator. The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the frontend application.

## Module Purpose

Ui Phone Frame is a presentation component rather than an interactive phone simulator. Its responsibility is to provide a consistent visual frame around lock-screen content, such as a notification stack supplied through `children`.

The component supports two display modes:

- **Live mode:** date and time are derived from the visitor's browser locale and current clock.
- **Fixed mode:** callers provide `dateLabel` and `timeLabel` when deterministic content is required for demonstrations, screenshots, or tests.

The outer frame is fixed at 299 by 617 pixels by default. It is not scaled internally, which preserves the text sizing selected by the containing page.

## Package And Source Ownership

- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Owning repository:** [OpenFrame Frontend Core source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/phone-frame.tsx)
- **Source module:** `src/components/ui/phone-frame.tsx`
- **Exported definitions:** `PhoneFrame` and `PhoneFrameProps`

The source file is marked as a client component because live clock updates use React's external-store subscription API and browser timing.

## Architecture Overview

Ui Phone Frame is a thin composition layer. It owns the frame layout and clock/date behavior, while shared visual primitives provide the wallpaper styling and lock-screen glyphs.

```mermaid
flowchart TD
    Caller["Calling Page"] --> PhoneFrame["PhoneFrame"]
    PhoneFrame --> Props["PhoneFrameProps"]
    PhoneFrame --> Clock["Browser Clock Subscription"]
    PhoneFrame --> Wallpaper["DEVICE_WALLPAPER_CLASS"]
    PhoneFrame --> Status["StatusBarGlyphs"]
    PhoneFrame --> Flashlight["LockFlashlightGlyph"]
    PhoneFrame --> Camera["LockCameraGlyph"]
    Caller --> Notifications["children Notification Content"]
```

### Component Responsibilities

| Component or value | Responsibility |
| --- | --- |
| `PhoneFrame` | Builds the phone shell and lock-screen layout. |
| `PhoneFrameProps` | Defines optional labels, notification content, and caller-provided styling. |
| `useSyncExternalStore` | Keeps live date and time synchronized without producing server/client hydration mismatches. |
| `subscribeToClock` | Re-reads the clock once per second and cleans up the interval on unsubscribe. |
| `readClock` | Formats the visitor's current hour and minute without an AM/PM suffix. |
| `readDate` | Formats the visitor's current weekday, month, and day. |
| `noTime` | Returns an empty server snapshot because the server cannot know the visitor's local time. |
| `DEVICE_WALLPAPER_CLASS` | Supplies the shared device wallpaper treatment used by drawn device surfaces. |
| `StatusBarGlyphs` | Renders the decorative status indicators at the top-right of the device. |
| `LockFlashlightGlyph` and `LockCameraGlyph` | Render the two decorative circular lock-screen shortcut glyphs. |
| `LockShortcut` | Provides the circular, translucent shortcut surface. The shortcuts do not perform an action. |

## Public API

### `PhoneFrameProps`

```typescript
export interface PhoneFrameProps {
  dateLabel?: string;
  timeLabel?: string;
  children?: ReactNode;
  className?: string;
}
```

| Property | Type | Default behavior | Description |
| --- | --- | --- | --- |
| `dateLabel` | `string` | Uses the visitor's localized current date. | Fixed lock-screen date, such as `Thursday, October 1`. |
| `timeLabel` | `string` | Uses the visitor's localized current time. | Fixed lock-screen clock, such as `5:09`. The same resolved value appears in the status bar and large clock. |
| `children` | `ReactNode` | No notification content. | Content displayed below the large clock. The intended content is a newest-first notification stack. |
| `className` | `string` | No additional caller class. | Additional classes merged onto the outer phone frame. Use this to position or otherwise customize the shell without changing its internal layout. |

### `PhoneFrame`

`PhoneFrame` accepts `PhoneFrameProps` and returns a non-interactive phone lock-screen surface. The component does not expose callbacks for the flashlight or camera shortcuts because those controls are intentionally decorative.

## Rendered Structure

The rendered surface has five main regions:

1. **Outer frame:** a black, bordered shell with rounded corners, fixed dimensions, and padding.
2. **Wallpaper viewport:** a clipped, rounded inner surface using the shared device wallpaper class.
3. **Status row:** a small clock, central island shape, and right-aligned status glyphs.
4. **Lock-screen content:** the date and large clock followed by caller content.
5. **Bottom chrome:** decorative flashlight and camera shortcuts followed by the home indicator.

```mermaid
flowchart TD
    Outer["Outer Phone Frame"] --> Viewport["Rounded Wallpaper Viewport"]
    Viewport --> StatusRow["Status Row"]
    Viewport --> LockContent["Date And Large Clock"]
    LockContent --> NotificationRegion["Clipped Notification Region"]
    NotificationRegion --> BottomShortcuts["Flashlight And Camera Shortcuts"]
    BottomShortcuts --> HomeIndicator["Home Indicator"]
```

The notification region is flexible and clipped. This allows a tall notification stack to grow downward without covering the bottom shortcuts. Overflow is hidden at the foot of the available content area.

## Date And Time Behavior

### Live Values

When `dateLabel` or `timeLabel` is omitted, the component reads values using the browser's default locale:

- `readClock` uses `Intl.DateTimeFormat` with `hour: 'numeric'` and `minute: '2-digit'`.
- `readDate` uses `Intl.DateTimeFormat` with `weekday: 'long'`, `month: 'long'`, and `day: 'numeric'`.
- `subscribeToClock` invokes its listener every 1,000 milliseconds.

Although the subscription ticks every second, the visible labels normally change only when the minute changes. The interval is cleared when the subscription is removed.

### Fixed Values

A supplied label takes precedence over its corresponding live value:

```typescript
const time = timeLabel ?? liveTime;
const date = dateLabel ?? liveDate;
```

This precedence is independent for each label. A caller can fix the date while allowing the time to remain live, or fix the time while allowing the date to remain localized.

### Server Rendering And Hydration

The server snapshot returns an empty string through `noTime`. The status and lock-screen rows still reserve their layout space, but the server and initial hydrating render do not attempt to guess the visitor's time zone. After hydration, the browser snapshot supplies the local date and time.

```mermaid
sequenceDiagram
    participant Server
    participant React
    participant Browser
    participant Clock
    Server->>React: Render with empty server snapshot
    React->>Browser: Hydrate stable date and time boxes
    Browser->>Clock: Subscribe to one-second ticks
    Clock-->>React: Read visitor-local date and time
    React-->>Browser: Update live labels
```

## Content Flow

Caller-provided `children` are inserted into the flexible region immediately below the large lock-screen clock. The component does not transform, sort, or otherwise inspect that content.

```mermaid
flowchart LR
    Content["Caller Notification Content"] --> Region["Flexible Content Region"]
    Region --> Clip["Overflow Hidden At Foot"]
    Clip --> Shortcuts["Bottom Shortcuts Remain Visible"]
```

The source documentation describes the expected ordering as newest first. Ordering is therefore the responsibility of the caller or of the notification component passed as `children`.

## Styling And Sizing

The outer element establishes the default geometry and visual boundary:

- Height: 617 pixels.
- Width: 299 pixels.
- `shrink-0` prevents flex parents from compressing the phone.
- A 48-pixel outer radius and 38-pixel inner radius create the device silhouette.
- A black background, border, and internal padding form the bezel.

The caller's `className` is merged with the default outer classes through `cn`. This makes the prop suitable for placement and additive styling. Internal regions retain their own fixed layout classes, including the large clock's typography, spacing, clipping, and bottom chrome.

The implementation uses tabular numerals for the small and large clock values so changing minute widths do not cause visible horizontal shifts.

## Accessibility And Interaction Model

The phone is primarily decorative:

- The status row, shortcut row, and home indicator are marked `aria-hidden` because they communicate visual chrome rather than actionable controls.
- The flashlight and camera surfaces are rendered as `span` elements and do not respond to input.
- Notification semantics, labels, focus behavior, and interactive actions belong to the `children` content supplied by the caller.

When using Ui Phone Frame in an accessible page, callers should ensure that any meaningful notification content is exposed through the child component rather than relying on the decorative frame.

## Rendering Process

```mermaid
flowchart TD
    Start["Render PhoneFrame"] --> ReadStore["Read Live External Store"]
    ReadStore --> Resolve["Resolve Fixed Or Live Labels"]
    Resolve --> Shell["Render Fixed Phone Shell"]
    Shell --> Header["Render Status Row"]
    Header --> ClockBlock["Render Date And Large Clock"]
    ClockBlock --> Children["Render Caller Content"]
    Children --> Controls["Render Decorative Shortcuts"]
    Controls --> Indicator["Render Home Indicator"]
    Indicator --> Complete["Complete Lock-Screen Surface"]
```

## Usage Guidance

### Use Live Labels For Contextual Demonstrations

Omit both labels when the surrounding experience should reflect the current visitor's locale and time. This is useful for a live product surface where the phone is intended to feel current.

### Use Fixed Labels For Stable Visuals

Provide both labels when a screenshot, visual regression test, or scripted product demonstration needs deterministic output. Fixed labels also avoid a changing clock distracting from the content being presented.

### Keep Notification Content Within the Available Area

The notification region clips overflow rather than scrolling it. A caller should design the child notification stack for the available vertical space and should not assume that every item will be visible.

### Treat the Frame As Presentation Chrome

Do not use the built-in shortcut circles as application controls. If a demonstration needs actionable controls, place those controls in the supplied content or in a separate interactive layer with its own semantics.

## Operational Considerations

- **Locale:** Live labels use the browser's default locale, so their language and formatting vary by visitor.
- **Time zone:** Live values use the browser's local time zone through `Intl.DateTimeFormat`.
- **Hydration:** The empty server snapshot is intentional; do not replace it with server-generated timestamps unless the component's hydration strategy is changed as a whole.
- **Timer lifecycle:** The one-second interval is owned by the external-store subscription and is cleared when no subscription remains.
- **Layout stability:** The status and clock rows retain their allocated height while the server snapshot is empty, preventing the live labels from moving the notification and shortcut regions after hydration.
- **Dependencies:** The component relies on shared wallpaper and glyph modules from the same frontend-core artifact. Changes to those primitives can affect the phone's appearance without changing `PhoneFrame` itself.

## Testing Considerations

Tests or visual checks should cover:

1. Rendering with neither label supplied.
2. Rendering with fixed `dateLabel` and `timeLabel`.
3. Rendering with only one fixed label.
4. Rendering with notification children that fit and exceed the flexible region.
5. Merging a caller `className` onto the outer frame.
6. Stable server rendering with an empty time snapshot.
7. Cleanup of the clock subscription when the component unmounts.
8. Preservation of the decorative, non-interactive behavior of the bottom shortcuts.

## Summary

Ui Phone Frame is a reusable visual shell for lock-screen-oriented content. Its small public API separates deterministic presentation from visitor-local live time, while its fixed geometry and clipped notification region keep product demonstrations visually consistent. The module delegates wallpaper and glyph details to shared frontend-core primitives and leaves notification semantics and ordering to its caller.
