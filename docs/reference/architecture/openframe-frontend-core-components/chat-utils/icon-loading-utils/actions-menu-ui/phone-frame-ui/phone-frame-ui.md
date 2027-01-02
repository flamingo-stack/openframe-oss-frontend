# Phone Frame Ui

The Phone Frame Ui module provides a reusable React lock-screen frame for presenting phone-oriented content in OpenFrame interfaces. It renders the device shell, wallpaper surface, status bar, date and clock, notification region, shortcut controls, and home indicator. The component is decorative: it does not perform navigation, device actions, notification delivery, or network requests.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [phone-frame.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/phone-frame.tsx).

## Purpose And Scope

Phone Frame Ui is intended for static or interactive product surfaces that need to show content inside a phone lock screen. Typical content is passed as `children`, which the component positions as a notification stack below the clock.

The module is responsible for:

- Providing a fixed, portrait device frame with a 299 by 617 pixel default footprint.
- Applying the shared device wallpaper class used by drawn device surfaces.
- Displaying a status bar with a clock, island, and status glyphs.
- Displaying a large lock-screen date and time.
- Reserving space for notifications without allowing them to cover the lower controls.
- Rendering decorative flashlight and camera shortcuts.
- Rendering the bottom home indicator.
- Keeping live date and time locale-aware when callers do not provide fixed labels.

The module is not responsible for styling notification content, fetching data, handling shortcut clicks, or adapting the frame to arbitrary dimensions.

## Architecture Overview

Phone Frame Ui is a small presentation component assembled from the upstream frontend core library. Its external surface is `PhoneFrame` and `PhoneFrameProps`; the remaining functions are implementation details within the same source file.

```mermaid
flowchart TD
    App["OpenFrame application"] --> Core["OpenFrame frontend core artifact"]
    Core --> PhoneFrame["PhoneFrame component"]
    PhoneFrame --> Clock["Locale-aware clock subscription"]
    PhoneFrame --> Wallpaper["Shared device wallpaper class"]
    PhoneFrame --> Glyphs["Status, camera, and flashlight glyphs"]
    PhoneFrame --> Content["Caller-provided notification content"]
```

The component has no application-owned data store and no backend dependency. Its only changing state is the browser's current date and time, read through React's external-store synchronization API.

## Public API

### PhoneFrame

`PhoneFrame` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `dateLabel` | `string` | Visitor-local current date | Fixed date shown on the lock screen. |
| `timeLabel` | `string` | Visitor-local current time | Fixed time shown in both the status bar and large lock-screen clock. |
| `children` | `ReactNode` | None | Content rendered below the clock, normally notifications ordered newest first. |
| `className` | `string` | None | Additional class names merged onto the outer device frame. |

The component does not expose callbacks for the flashlight or camera shortcuts. Both controls are drawings only and are marked as hidden from assistive technology through the surrounding decorative region.

### PhoneFrameProps

`PhoneFrameProps` is the TypeScript interface for the component's public inputs. All properties are optional, allowing the frame to render as an empty decorative device, a fixed screenshot-like composition, or a live lock screen with caller-provided notification content.

## Rendered Structure

The frame is arranged from the outside inward:

1. An outer black device body with a border, rounded corners, padding, and fixed dimensions.
2. An inner wallpaper surface with its own rounded corners and clipped overflow.
3. A top status row containing the small time, a centered black island, and status bar glyphs.
4. A centered lock-screen heading containing the date and large time.
5. A flexible notification region that grows downward and clips excess content.
6. Two round decorative shortcuts for flashlight and camera.
7. A centered horizontal home indicator.

```mermaid
flowchart TD
    Outer["Outer device frame"] --> Inner["Wallpaper surface"]
    Inner --> Status["Status row"]
    Status --> SmallTime["Small time label"]
    Status --> Island["Black island"]
    Status --> StatusGlyphs["Status bar glyphs"]
    Inner --> LockScreen["Lock-screen heading"]
    LockScreen --> Date["Date label"]
    LockScreen --> LargeTime["Large time label"]
    Inner --> NotificationRegion["Clipped notification region"]
    NotificationRegion --> Children["Caller-provided children"]
    Inner --> Shortcuts["Decorative shortcuts"]
    Shortcuts --> Flashlight["Flashlight glyph"]
    Shortcuts --> Camera["Camera glyph"]
    Inner --> HomeIndicator["Home indicator"]
```

## Layout And Sizing

The outer element uses fixed utility classes equivalent to a 299 pixel width and 617 pixel height. It is marked as non-shrinking, so it retains its device proportions when placed in a flex layout. The outer shell has a 48 pixel corner radius and 10 pixel inner padding. The wallpaper surface uses a 38 pixel corner radius and clips its contents.

The internal layout is a vertical flex column:

- The status row and lock-screen heading are fixed-height sections.
- The notification region uses `flex-1` and `min-h-0`, allowing it to consume remaining space.
- The notification region has `overflow-hidden`, so a tall child stack is clipped before it reaches the shortcuts.
- The shortcut row and home indicator are fixed-height lower chrome.

Because the frame is not scaled by the component, its text and glyph sizes remain stable. Consumers should choose a surrounding layout that can accommodate the fixed footprint rather than expecting responsive resizing from `PhoneFrame` itself.

## Date And Time Behavior

When `dateLabel` and `timeLabel` are omitted, the component derives both values from the visitor's browser environment:

- The date uses `Intl.DateTimeFormat` with the browser's default locale and the `weekday`, `month`, and `day` fields.
- The time uses `Intl.DateTimeFormat` with the browser's default locale and `hour` plus a two-digit minute.
- The time is displayed without an explicit AM or PM suffix because the formatter is configured for the lock-screen style used by the component.
- A one-second subscription interval re-reads both values. In practice, the visible values normally change only at a minute boundary.

A caller-provided `timeLabel` replaces the live value everywhere: the small status-bar time and the large lock-screen time. A caller-provided `dateLabel` replaces only the date value.

```mermaid
sequenceDiagram
    participant Browser as Browser runtime
    participant Store as Clock subscription
    participant Frame as PhoneFrame
    participant User as Visitor
    Browser->>Frame: Initial render
    Frame->>Store: Request client snapshot
    Store-->>Frame: Current locale-aware date and time
    Frame-->>User: Render status bar and lock screen
    loop Every second
        Store->>Frame: Notify of clock tick
        Frame->>Browser: Read current date and time
        Browser-->>Frame: Formatted locale-aware values
        Frame-->>User: Update labels when values differ
    end
```

### Server Rendering And Hydration

The server cannot know the visitor's local date or time. To avoid a server/client mismatch, the component supplies an empty server snapshot to `useSyncExternalStore`. The date and time lines still occupy their intended layout space, so the live values can appear after hydration without moving the surrounding content.

This behavior is important for server-rendered applications. Consumers should not replace the component's live-label behavior with a server-generated timestamp unless they intentionally want a shared server timezone and a different hydration strategy.

## Notification Content Flow

`children` is rendered directly inside the flexible notification region. The component does not inspect, transform, sort, or paginate that content. The caller therefore owns notification ordering and presentation. The source comment establishes the expected convention: newest notifications should appear first.

```mermaid
flowchart LR
    Caller["Caller"] -->|"children"| Region["Notification region"]
    Region -->|"Vertical layout"| Stack["Notification stack"]
    Stack -->|"Overflow clipped"| Visible["Visible notifications"]
    Region --> Shortcuts["Lower shortcuts remain protected"]
```

A child that is taller than the available region is clipped by the frame. This protects the flashlight, camera, and home indicator areas, but it also means consumers should provide compact notification content or an appropriate internal scrolling strategy when a long stack is expected.

## Decorative Controls And Accessibility

The flashlight and camera elements are represented by `LockShortcut`, which is an internal visual wrapper around the corresponding glyph. They do not have event handlers and do not initiate device actions. The status row, shortcut row, and home indicator are placed in regions marked `aria-hidden` because they are decorative lock-screen chrome rather than application controls.

Notification children are not automatically hidden from assistive technology. If they contain meaningful information, their own semantics should remain available to users of assistive technology.

## Dependencies

The component uses the following upstream pieces from the OpenFrame frontend core artifact:

| Dependency | Role |
| --- | --- |
| React `useSyncExternalStore` | Synchronizes live date and time with client rendering and hydration. |
| React `ReactNode` | Types caller-provided notification content. |
| `cn` utility | Merges the default outer-frame classes with `className`. |
| `DEVICE_WALLPAPER_CLASS` | Supplies the shared wallpaper styling used by drawn device surfaces. |
| `LockCameraGlyph` | Draws the camera shortcut glyph. |
| `LockFlashlightGlyph` | Draws the flashlight shortcut glyph. |
| `StatusBarGlyphs` | Draws the right-side status bar glyphs. |

These dependencies are implementation dependencies of the upstream `@flamingo-stack/openframe-frontend-core` artifact. Phone Frame Ui does not consume NATS, OpenFrame common services, application APIs, or browser storage directly.

## Rendering And Update Process

The complete rendering path is:

1. React invokes `PhoneFrame` with optional fixed labels, children, and class names.
2. `useSyncExternalStore` obtains the client date and time, or an empty server snapshot during server rendering.
3. The component selects fixed labels when supplied and otherwise uses the live values.
4. The outer frame merges the fixed device classes with the optional caller class name through `cn`.
5. The inner surface renders the shared wallpaper class and lock-screen sections.
6. React mounts a one-second interval that calls the subscription listener.
7. On each tick, React re-reads the formatted date and time and updates the frame when the snapshot changes.
8. Cleanup clears the interval when the component unmounts.

```mermaid
flowchart TD
    Props["PhoneFrame props"] --> Labels["Choose fixed or live labels"]
    Labels --> Shell["Build fixed-size device shell"]
    Shell --> Chrome["Render lock-screen chrome"]
    Props --> Notifications["Render children"]
    Notifications --> Region["Place in clipped flex region"]
    Chrome --> Output["Phone frame output"]
    Region --> Output
    Clock["One-second clock subscription"] --> Labels
```

## Usage Guidance

Use Phone Frame Ui when the phone outline and lock-screen treatment are part of the presentation. It is especially suitable for demonstrations, onboarding surfaces, marketing compositions, and previews where the content should look as though it arrived on a phone.

Recommended practices:

- Pass `dateLabel` and `timeLabel` for deterministic screenshots, visual regression tests, and scripted demos.
- Omit the labels when the frame should reflect each visitor's current locale and time.
- Keep notification children compact because the notification region clips overflow.
- Treat the flashlight and camera areas as visual decoration; do not communicate actions through them.
- Use `className` for placement or surrounding layout adjustments while preserving the component's fixed inner proportions.
- Keep meaningful notification semantics in the child content rather than relying on the decorative frame.

## Limitations And Maintenance Notes

- The frame dimensions are fixed in the component and are not controlled through props.
- The component has no interaction API for the shortcut glyphs.
- Live labels depend on the browser's locale and clock, so their exact strings vary across visitors.
- The server deliberately renders empty date and time text before hydration.
- The one-second interval is established per mounted frame and is cleared on unmount.
- Notification overflow is clipped at the frame boundary instead of being handled by the frame itself.
- Styling is expressed through utility classes and shared upstream constants, so visual changes should be made in coordination with the OpenFrame frontend core design system.

## Source And Ownership

Phone Frame Ui is defined in the OpenFrame OSS Library rather than in the application repository. The application consumes it through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Consult the [upstream phone-frame implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/phone-frame.tsx) when changing behavior, props, layout constants, or the live clock strategy.
