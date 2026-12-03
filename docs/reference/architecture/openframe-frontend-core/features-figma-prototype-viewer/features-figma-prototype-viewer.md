# Features Figma Prototype Viewer

The Features Figma Prototype Viewer module provides a client-side React viewer for interactive Figma prototypes. It embeds a Figma prototype in an iframe, selects a desktop or mobile presentation mode, exposes section-based navigation, synchronizes the selected section with Figma's presented node events, and adapts touch interaction for mobile devices.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application. The implementation source is [figma-prototype-viewer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/figma-prototype-viewer.tsx).

## Purpose and Scope

The viewer is intended for documentation, product demonstrations, and other surfaces that need a controlled Figma prototype experience. It owns the browser-specific concerns around the embed while leaving prototype content and section definitions to the caller.

Its responsibilities are to:

- Resolve the correct Figma file and starting node for the current device mode.
- Construct a Figma Embed URL with prototype-specific parameters.
- Render section controls and an iframe-backed prototype surface.
- Display a skeleton until Figma reports that the prototype is usable.
- Navigate to frames through Figma Embed Kit `postMessage` commands.
- Reflect Figma's presented node changes back into the active section.
- Reload the iframe after a desktop/mobile mode change or browser visibility recovery.
- Provide a touch overlay that makes scrolling and prototype interaction workable on touch devices.

The module does not fetch prototype data from the OpenFrame API, persist navigation state, or implement Figma's prototype screens. Those concerns remain with Figma and the caller's configuration.

## Component Inventory

The module exposes three core public components and types from the shared library:

| Component or type | Role |
| --- | --- |
| `FigmaPrototypeViewer` | Main stateful React component that coordinates device detection, iframe lifecycle, navigation, and rendering. |
| `FigmaPrototypeSection` | Configuration shape for one navigable prototype section. |
| `FigmaPrototypeViewerConfig` | Configuration shape for the viewer, including file keys, sections, dimensions, styling, and callbacks. |
| `FigmaPrototypeSection` | Describes a section identifier, display metadata, and desktop/mobile starting node IDs. |

`FigmaPrototypeSection` has the following conceptual fields:

- `id`: Stable section identifier used by controls and callbacks.
- `number`: Display number passed to `SectionSelector`.
- `title`: Section label.
- `description`: Optional supporting text.
- `startingNodeId`: Desktop and fallback node ID.
- `mobileStartingNodeId`: Optional node ID for mobile and touch modes.

`FigmaPrototypeViewerConfig` requires a `title` and a `sections` array. It can additionally provide separate desktop and mobile file keys, starting points, content dimensions, CSS class names, a default section, a desktop height, section-change callbacks, and `hideControls`.

## Architecture Overview

The viewer is a presentation adapter between application configuration, browser state, and the Figma Embed Kit iframe.

```mermaid
flowchart LR
    Caller["Application caller"] --> Config["FigmaPrototypeViewerConfig"]
    Config --> Viewer["FigmaPrototypeViewer"]
    Viewer --> Mode["View mode resolver"]
    Viewer --> Url["Embed URL resolver"]
    Viewer --> UI["UnifiedUI presentation"]
    UI --> Selector["SectionSelector"]
    UI --> Skeleton["UnifiedSkeleton"]
    UI --> Iframe["Figma prototype iframe"]
    Iframe --> Events["Figma postMessage events"]
    Events --> Viewer
    Viewer --> Callback["Section callbacks"]
```

The source file belongs to the `openframe-oss-lib` repository rather than this application repository. The frontend consumes the published `@flamingo-stack/openframe-frontend-core` artifact, pinned here to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## View Modes and Device Detection

The viewer uses a fixed desktop breakpoint of `768` pixels and detects touch capability once when the component mounts:

| Condition | View mode | File and content selection |
| --- | --- | --- |
| Screen width is at least `768` and the device is not touch-capable | `DESKTOP` | Desktop file key, starting point, dimensions, and Figma scaling mode. |
| Screen width is below `768` and the device is not touch-capable | `MOBILE` | Mobile file key, starting point, dimensions, and mobile Figma scaling mode. |
| The device is touch-capable, regardless of width | `MOBILE_TOUCH` | Mobile file key, mobile starting point, mobile dimensions, and touch interaction overlay. |

A device is considered touch-capable when `ontouchstart` exists on `window`. This value is intentionally not recomputed during the session. Window resize updates the screen width and can change between desktop and mobile non-touch modes, but a device does not switch into or out of touch mode while the viewer is mounted.

```mermaid
flowchart TD
    Start["Read screen width and touch capability"] --> Touch{{"Touch-capable?"}}
    Touch -->|"Yes"| TouchMode["MOBILE_TOUCH"]
    Touch -->|"No"| Width{{"Width at least 768px?"}}
    Width -->|"Yes"| Desktop["DESKTOP"]
    Width -->|"No"| Mobile["MOBILE"]
    Desktop --> DesktopConfig["Use desktop file and dimensions"]
    Mobile --> MobileConfig["Use mobile file and dimensions"]
    TouchMode --> MobileConfig
```

## Configuration Resolution

Configuration supports environment overrides so the same component can be deployed with different prototype files or frame dimensions without changing application code. Resolution follows these rules:

### File Key Resolution

For `DESKTOP`, the viewer checks `NEXT_PUBLIC_FIGMA_DESKTOP_FILE_KEY`, then `desktopFileKey`, then the legacy `fileKey`. For `MOBILE` and `MOBILE_TOUCH`, it checks `NEXT_PUBLIC_FIGMA_MOBILE_FILE_KEY`, then `mobileFileKey`, then `fileKey`.

If no key is available, URL generation throws internally, logs an error, and produces an empty embed URL. The component remains renderable, but the iframe cannot load a prototype until configuration is corrected.

### Starting Point Resolution

When a section is being opened, its `startingNodeId` is used. For mobile modes, `mobileStartingNodeId` takes precedence when present. When no section is supplied, the viewer checks the mode-specific environment variable, then the corresponding config property, and finally the first section's starting node.

The relevant environment variables are:

- `NEXT_PUBLIC_FIGMA_DESKTOP_STARTING_POINT`
- `NEXT_PUBLIC_FIGMA_MOBILE_STARTING_POINT`

A configuration with no usable starting point throws internally during URL generation and results in an empty embed URL.

### Content Dimension Resolution

The default content dimensions are:

| Mode | Width | Height |
| --- | ---: | ---: |
| Mobile | `343` | `600` |
| Desktop | `944` | `600` |

Each environment value has priority over the matching config value, which has priority over the default:

- `NEXT_PUBLIC_FIGMA_MOBILE_WIDTH`
- `NEXT_PUBLIC_FIGMA_MOBILE_HEIGHT`
- `NEXT_PUBLIC_FIGMA_DESKTOP_WIDTH`
- `NEXT_PUBLIC_FIGMA_DESKTOP_HEIGHT`

Values are parsed with `parseInt`. They should therefore be supplied as integer pixel values.

## Embed URL Construction

The viewer generates URLs in the following form:

```text
https://embed.figma.com/proto/{fileKey}?{queryParameters}
```

The query parameters include:

| Parameter | Value or purpose |
| --- | --- |
| `node-id` | Starting node ID with the first colon replaced by a hyphen. |
| `client-id` | `NEXT_PUBLIC_FIGMA_CLIENT_ID`, or the built-in fallback client ID when unset. |
| `embed-host` | The current browser hostname, or `localhost` during server-side evaluation. |
| `hide-ui` | `1`, hiding Figma's standard embed UI. |
| `hotspot-hints` | `0`, disabling hotspot hints. |
| `scaling` | `scale-down-width` for desktop and `scale-down` for mobile modes. |
| `starting-point-node-id` | The normalized starting node ID. |
| `mode` | `prototype`. |
| `chrome` | `DOCUMENTATION`. |

The file key itself is inserted into the Figma embed path, while the remaining values are encoded through `URLSearchParams`. Starting node IDs such as `12:34` are normalized to `12-34` for the embed URL.

```mermaid
sequenceDiagram
    participant Caller as Application caller
    participant Viewer as FigmaPrototypeViewer
    participant Resolver as Configuration resolver
    participant Figma as Figma embed
    Caller->>Viewer: Render with config
    Viewer->>Resolver: Resolve mode, file key, and starting node
    Resolver-->>Viewer: Resolved embed parameters
    Viewer->>Figma: Load generated prototype URL
    Figma-->>Viewer: INITIAL_LOAD or NEW_STATE
    Viewer-->>Caller: Render ready viewer and enable controls
```

## Rendering Model

`FigmaPrototypeViewer` builds a unified state object and passes it to `UnifiedUI`. This keeps rendering decisions together rather than spreading them across multiple mode-specific branches.

The rendered surface contains:

1. An optional vertical `SectionSelector`, hidden when `hideControls` is true.
2. A bordered, clipped prototype container.
3. A touch overlay and instructional badge for `MOBILE_TOUCH` mode.
4. The Figma iframe, visible only after a ready event.
5. A `UnifiedSkeleton` rectangular placeholder while the iframe is not ready.
6. An optional debug panel when `NEXT_PUBLIC_FIGMA_DEBUG` is `true`.

The iframe is configured with:

- `allow="clipboard-write; clipboard-read; fullscreen"`.
- `referrerPolicy="no-referrer"`.
- A sandbox allowing scripts, same-origin behavior, popups, and presentation.
- Eager loading and high fetch priority.
- The configured viewer title as its accessible iframe title.

The computed scaling object contains a scale and centering margins based on the container and configured content dimensions. The iframe itself is not transformed with those values; Figma performs the embed scaling internally. The values are retained in unified state and are exposed in the debug panel.

## Iframe Lifecycle

The iframe state is one of the following:

| State | Meaning | User-visible behavior |
| --- | --- | --- |
| `INITIAL` | The iframe has not reported readiness. | Skeleton shown and controls disabled. |
| `LOADING` | Reserved loading-in-progress state. | Skeleton shown and controls disabled. |
| `READY` | Figma has reported an initial or new state. | Iframe shown and section controls enabled. |
| `RELOADING` | A view mode change caused the iframe key to increment. | Skeleton shown while the replacement iframe loads. |
| `SLEEP_RECOVERY` | The page became visible again after being hidden. | Iframe key increments and the prototype reloads. |

`INITIAL_LOAD` and `NEW_STATE` events set the viewer to `READY` and mark the Figma integration initialized. `PRESENTED_NODE_CHANGED` updates the current node ID and can synchronize the active section.

```mermaid
stateDiagram-v2
    [*] --> INITIAL
    INITIAL --> READY: INITIAL_LOAD
    INITIAL --> READY: NEW_STATE
    READY --> RELOADING: View mode changes
    READY --> SLEEP_RECOVERY: Page becomes visible
    RELOADING --> READY: INITIAL_LOAD or NEW_STATE
    SLEEP_RECOVERY --> READY: INITIAL_LOAD or NEW_STATE
    READY --> READY: Presented node changes
```

## Section Navigation

Sections provide a stable application-level navigation model over Figma frames.

### User-Initiated Navigation

When a section control is clicked, navigation is ignored if:

- The clicked section is already active.
- The iframe is not `READY`.
- Another navigation is still within its 500 millisecond guard window.

Otherwise, the viewer resolves the section's mode-specific node ID, updates internal state when the active section is uncontrolled externally, invokes `config.onSectionChange`, and sends this command to Figma:

```typescript
{
  type: 'NAVIGATE_TO_FRAME_AND_CLOSE_OVERLAYS',
  data: { nodeId: string }
}
```

The command is posted to the iframe using the target origin `https://www.figma.com`. Navigation is temporarily marked in progress for 500 milliseconds to prevent rapid duplicate transitions.

### Controlled and Uncontrolled Usage

The `activeSection` prop makes the viewer controlled. When it is omitted, the component uses `defaultSectionId`, then the first section ID, as its initial internal selection.

The `onSectionClick` prop changes the handling of section clicks: when provided, it receives the section ID and takes precedence over the viewer's internal `navigateToSection` function. This allows a parent to coordinate navigation or state externally.

The `onSectionChange` callback in the config is separate from `onSectionClick`. The former is called when the viewer initiates or detects a section transition; the latter intercepts section-control clicks.

### Automatic Synchronization

For messages from Figma with a `presentedNodeId`, the viewer compares the ID against both desktop and mobile section node IDs. Colons and hyphens are treated as equivalent for matching. If a matching section is found and navigation is not currently in progress, the viewer updates its internal active section when uncontrolled and invokes `onSectionChange`.

## Figma Message Handling

The message listener accepts events only when `event.origin` is exactly `https://www.figma.com`. It then narrows unknown message data before reading it:

- The payload must be a non-null object.
- `type` must be `INITIAL_LOAD`, `NEW_STATE`, or `PRESENTED_NODE_CHANGED`.
- `data` is optional and is treated as a record only when it is an object.
- `presentedNodeId` is retained only when it is a string.

This validation is important because an origin check confirms where a message came from, not that its payload has the expected structure. Messages from other origins and unrelated Embed Kit event types are ignored.

## Touch Interaction

In `MOBILE_TOUCH` mode, the viewer places a transparent overlay above the iframe. The overlay initially captures touch input so the page can scroll normally. On touch start, it temporarily sets its own pointer events to `none`, allowing the iframe to receive interaction. After 500 milliseconds, it restores pointer events so scrolling remains available.

A secondary badge communicates this interaction model with the text `Tap twice to click`. The overlay uses vertical pan and pinch-zoom touch actions. The timer is cleared on a subsequent touch and during component unmount.

This is intentionally a browser interaction workaround rather than a Figma navigation feature. It applies only to touch-capable devices and only after the iframe is ready.

## Responsive Layout

Desktop and mobile surfaces use different container rules:

- Desktop uses `config.height` or an `800px` default height and retains the border.
- Mobile calculates a height from the mobile content height plus `100px`, enforces a minimum of `400px`, and caps the result at `85%` of the viewport height or `650px` when viewport information is unavailable.
- Mobile also sets a minimum height based on the mobile content height and a maximum height equal to that height plus `200px`.
- The outer layout uses a single column by default and switches to a `296px` controls column plus a prototype column at the content-large breakpoint unless controls are hidden.

Window resize handling updates both `screenWidth` and the measured container dimensions. A view mode transition reloads the iframe by incrementing its React `key`, which prevents a stale desktop or mobile embed from remaining visible.

## Environment Variables

| Variable | Purpose | Default or fallback |
| --- | --- | --- |
| `NEXT_PUBLIC_FIGMA_CLIENT_ID` | Figma Embed Kit client ID. | Built-in client ID. |
| `NEXT_PUBLIC_FIGMA_DESKTOP_FILE_KEY` | Desktop Figma file key. | `desktopFileKey`, then `fileKey`. |
| `NEXT_PUBLIC_FIGMA_MOBILE_FILE_KEY` | Mobile and touch Figma file key. | `mobileFileKey`, then `fileKey`. |
| `NEXT_PUBLIC_FIGMA_DESKTOP_STARTING_POINT` | Default desktop node ID. | `desktopStartingPoint`, then first section. |
| `NEXT_PUBLIC_FIGMA_MOBILE_STARTING_POINT` | Default mobile or touch node ID. | `mobileStartingPoint`, then first section. |
| `NEXT_PUBLIC_FIGMA_DESKTOP_WIDTH` | Desktop prototype width in pixels. | Config value, then `944`. |
| `NEXT_PUBLIC_FIGMA_DESKTOP_HEIGHT` | Desktop prototype height in pixels. | Config value, then `600`. |
| `NEXT_PUBLIC_FIGMA_MOBILE_WIDTH` | Mobile prototype width in pixels. | Config value, then `343`. |
| `NEXT_PUBLIC_FIGMA_MOBILE_HEIGHT` | Mobile prototype height in pixels. | Config value, then `600`. |
| `NEXT_PUBLIC_FIGMA_DEBUG` | Enables the diagnostic panel when equal to `true`. | Disabled. |

Because these are `NEXT_PUBLIC_` variables, their values are client-visible and must not contain secrets.

## Example Configuration

The following example shows the shape expected by the viewer. File keys and node IDs are illustrative values and should be replaced with real Figma configuration.

```typescript
const prototypeConfig: FigmaPrototypeViewerConfig = {
  title: 'OpenFrame Product Prototype',
  desktopFileKey: 'desktop-file-key',
  mobileFileKey: 'mobile-file-key',
  defaultSectionId: 'overview',
  sections: [
    {
      id: 'overview',
      number: '01',
      title: 'Overview',
      description: 'Review the main workspace.',
      startingNodeId: '100:200',
      mobileStartingNodeId: '300:400',
    },
    {
      id: 'details',
      number: '02',
      title: 'Details',
      description: 'Inspect the detail experience.',
      startingNodeId: '101:201',
      mobileStartingNodeId: '301:401',
    },
  ],
  onSectionChange: sectionId => {
    console.log('Prototype section changed:', sectionId);
  },
};
```

## Operational Considerations

### Missing Configuration

A missing file key or starting point is logged as an embed URL generation error. The resulting empty URL leaves the iframe hidden behind the skeleton. Deployment configuration should validate the relevant public variables before exposing the viewer.

### Reload Behavior

Reloads are expected when the viewport crosses the desktop breakpoint, when the document returns from a hidden state, and whenever the selected file or starting point changes through a new config identity. A reload is represented by a new iframe key and returns the viewer to a non-ready presentation until Figma emits a readiness event.

### Callback Identity

The message listener depends on the current sections, active section, navigation state, external active section, section-change callback, and view mode. Callers should avoid unnecessarily rebuilding the config object and callback functions on every render, because changing those identities can re-register the listener and recompute the embed URL.

### Security Boundaries

The implementation restricts inbound messages to Figma's origin and restricts outbound navigation commands to the same origin. The iframe sandbox and explicit permissions limit its browser capabilities to those needed for prototype interaction, clipboard access, and presentation. The iframe uses `no-referrer` to avoid sending the host page's referrer to Figma.

## Debugging

Set `NEXT_PUBLIC_FIGMA_DEBUG` to `true` to render a diagnostic panel below the viewer. The panel reports:

- Current view mode.
- Iframe lifecycle state.
- Screen width and touch detection.
- Computed scale and margins.
- Active section and presented node ID.
- Resolved file key.
- Resolved starting point.
- Current content dimensions.

The panel is intended for development and deployment verification. It should generally remain disabled in production-facing surfaces unless the diagnostic information is intentionally part of the experience.

## Testing and Maintenance Guidance

Changes to this module should preserve the following invariants:

1. Only messages from `https://www.figma.com` can affect viewer state.
2. Unknown message payloads cannot cause a property-access exception.
3. Section controls remain disabled until Figma reports readiness.
4. Desktop and mobile modes resolve the correct file key, starting point, dimensions, and scaling query.
5. A mode change or visibility recovery cannot leave the old iframe marked ready.
6. Timers are cleared when navigation, touch interaction, or component unmount makes them obsolete.
7. Controlled active-section state is not overwritten by internal state updates.
8. Public environment variables are treated as configuration, not secrets.

The most valuable tests cover URL and configuration precedence, view-mode selection, node ID normalization, message payload narrowing, event-origin filtering, section synchronization, controlled versus uncontrolled navigation, and iframe reload transitions.

## Related Library Boundaries

The viewer assembles a small set of neighboring shared-library primitives:

- `SectionSelector` renders the section navigation controls.
- `UnifiedSkeleton` supplies the loading surface.
- `Badge` renders the mobile touch hint and uses the shared design tokens.
- `cn` combines conditional class names.
- `fetchPriorityProp` applies the shared fetch-priority convention.

These primitives are imported by the Figma prototype viewer source in the shared `openframe-frontend-core` artifact. The Figma-specific iframe protocol, URL format, and Embed Kit event meanings remain the responsibility of the viewer module itself.
