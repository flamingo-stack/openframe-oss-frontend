# Ui Header Height Hooks

The Ui Header Height Hooks module provides one browser-side React hook, `useHeaderHeight`, for measuring the vertical space occupied by the application header and optional announcement bar. It belongs to the OpenFrame frontend core UI hooks collection and is consumed by applications that need to position overlays, panels, or sticky content without covering site chrome.

The implementation is supplied by the OpenFrame OSS Library and runs in this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Module Scope

The module contains one core component:

- `useHeaderHeight`: returns a live height in pixels, with configurable first-paint fallback, observation, and scrolled-header behavior.

The implementation source is available in the [OpenFrame OSS Library `use-header-height.ts` file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-header-height.ts).

## Purpose and Responsibilities

`useHeaderHeight` solves two related layout problems:

1. **Combined top offset**: determine the height of the page header plus an announcement bar, when both are present.
2. **Stuck-header offset**: determine the current bottom edge of the site header after scrolling, excluding an announcement bar that has scrolled away.

The hook measures actual DOM elements rather than relying only on design-token values. It reacts to element resizing and relevant DOM changes, so the returned value can follow responsive header dimensions, announcement-bar insertion, and header visibility changes.

It also supports an `enabled` switch. Consumers that remain mounted across routes can disable observation until an overlay or other layout-sensitive surface needs the measurement, avoiding unnecessary document-wide observation and layout reads.

## Architecture Overview

The module is a thin adapter between React state and browser layout observers. It does not render UI, own header state, or control scrolling. The header and announcement bar remain responsible for their own presentation; this hook only reports measurements.

```mermaid
flowchart LR
    ReactConsumer["React consumer"] -->|"useHeaderHeight()"| Hook["useHeaderHeight hook"]
    Hook -->|"querySelector and offsetHeight"| Dom["Browser DOM"]
    Hook -->|"ResizeObserver"| SizeEvents["Element size changes"]
    Hook -->|"MutationObserver"| DomEvents["DOM and style changes"]
    SizeEvents --> Hook
    DomEvents --> Hook
    Hook -->|"number in pixels"| ReactConsumer
```

### Runtime Dependencies

The hook depends on browser and React primitives:

- React `useState` stores the current reported height.
- React `useEffect` defers DOM access and observer registration until the component is mounted.
- `ResizeObserver` detects changes to the header or announcement bar dimensions.
- `MutationObserver` detects relevant DOM, attribute, and inline-style changes.
- `document.querySelector` locates the page elements.
- `HTMLElement.offsetHeight` supplies the layout height in pixels.

Because the implementation is marked as a client module, it is intended for browser execution. DOM APIs are accessed inside the effect rather than during render.

## Public API

```typescript
useHeaderHeight(
  defaultHeight?: number,
  options?: {
    enabled?: boolean;
    stuckOnly?: boolean;
  },
): number
```

### Arguments

| Argument | Default | Description |
|---|---:|---|
| `defaultHeight` | `72` | First-paint fallback in pixels. It is also used when combined-mode measurement finds no header or announcement-bar height. |
| `options.enabled` | `true` | Controls whether observers and measurements are active. When `false`, the hook returns the current initialized fallback and attaches no observers. |
| `options.stuckOnly` | `false` | Selects the scrolled-header measurement mode. When `true`, only the site header is measured and the result becomes `0` while that header is translated out of view. |

The returned value is always a number representing pixels. The hook does not return an error state or an element reference.

### Measurement Modes

| Mode | Elements considered | Hidden-header result | Typical use |
|---|---|---:|---|
| Combined mode | The first `header` element plus `[data-announcement-bar]`, when present | Falls back to `defaultHeight` if the total is zero | Offset a fixed panel below all top-of-page chrome |
| Stuck-only mode | The element matching `[data-site-header]` | `0` when its inline transform contains `-100%` | Position content directly below a header that remains stuck after scrolling |

The two modes intentionally answer different layout questions. In combined mode, the announcement bar contributes to the offset. In stuck-only mode, it does not, because the announcement bar is expected to scroll away while the site header remains sticky.

## Element Contracts

The hook relies on these DOM conventions:

| Selector | Role | Used In |
|---|---|---|
| `header` | The first page header found in the document | Combined mode |
| `[data-announcement-bar]` | Optional announcement-bar element | Combined mode |
| `[data-site-header]` | Site header element and hook point | Stuck-only mode |

The site header should expose `data-site-header` if consumers use `stuckOnly`. The header's hide behavior is expected to translate the element upward by its own height, producing an inline style containing `-100%`.

## Combined Measurement Flow

Combined mode performs an initial synchronous measurement from the effect, then observes the relevant elements and document changes.

```mermaid
flowchart TD
    Start["Effect starts"] --> Measure["Measure first header and announcement bar"]
    Measure --> Total{{"Total height greater than zero?"}}
    Total -->|"Yes"| StoreMeasured["Store combined offsetHeight"]
    Total -->|"No"| StoreFallback["Store defaultHeight"]
    StoreMeasured --> Attach["Observe available elements"]
    StoreFallback --> Attach
    Attach --> Resize["ResizeObserver callback"]
    Attach --> Mutation["MutationObserver callback"]
    Resize --> Measure
    Mutation --> Recheck["Recheck announcement bar and measure"]
    Recheck --> Measure
    Measure --> Return["Return current height"]
```

### Resize Handling

A `ResizeObserver` watches the first `header` element and the current announcement bar, if either exists. Any observed size change runs the measurement function, which reads both elements again. This covers responsive layout changes and content-driven height changes.

When a mutation reveals a new announcement bar, the hook begins observing that element as well. The implementation does not require the announcement bar to exist when the consumer first mounts.

### Mutation Handling

Combined mode observes the document body for:

- Child-list changes anywhere in the subtree.
- Attribute changes whose name is `data-announcement-bar`.

For relevant mutations, it remeasures and searches for a newly available announcement bar. This supports bars that mount after the hook and bars whose identifying attribute changes during runtime.

## Stuck-Only Measurement Flow

Stuck-only mode uses the site-header selector rather than the generic first `header` selector. It has a separate lifecycle because the visibility transform is part of the measurement.

```mermaid
flowchart TD
    Start["Effect starts"] --> Enabled{{"Enabled?"}}
    Enabled -->|"No"| Fallback["Keep default height and attach nothing"]
    Enabled -->|"Yes"| FindHeader["Find data-site-header element"]
    FindHeader --> Present{{"Header present?"}}
    Present -->|"Yes"| Watch["Watch header"]
    Present -->|"No"| Wait["Observe body for header arrival"]
    Wait --> Arrives{{"Header arrives?"}}
    Arrives -->|"No"| Wait
    Arrives -->|"Yes"| StopArrival["Disconnect arrival observer"]
    StopArrival --> Watch
    Watch --> Transform["Inspect inline transform"]
    Transform --> Hidden{{"Transform contains -100%?"}}
    Hidden -->|"Yes"| Zero["Store zero"]
    Hidden -->|"No"| HeaderHeight["Store header offsetHeight"]
    Zero --> Observe["Observe size and style mutations"]
    HeaderHeight --> Observe
    Observe --> Transform
```

When the header is already present, the hook immediately measures it and attaches:

- A `ResizeObserver` for changes to the header's dimensions.
- A `MutationObserver` limited to `style` attribute changes, which detects the hide and reveal transform.

When the header is not yet present, a body-level child-list observer waits for it to mount. Once found, the arrival observer disconnects and the header-specific observers take over.

## React Effect Lifecycle

The effect depends on `defaultHeight`, `enabled`, and `stuckOnly`. Changing any of these values tears down the previous observer set and establishes the appropriate configuration again.

```mermaid
sequenceDiagram
    participant Consumer as React consumer
    participant Hook as Header height hook
    participant Document as Browser document
    participant Observer as Browser observers

    Consumer->>Hook: Mount with options
    Hook->>Document: Locate header elements
    Hook->>Hook: Initialize or update height state
    Hook->>Observer: Register resize and mutation observers
    Observer-->>Hook: Element or DOM change
    Hook->>Document: Read offsetHeight and transform
    Hook-->>Consumer: Re-render with pixel height
    Consumer->>Hook: Unmount or change dependencies
    Hook->>Observer: Disconnect all observers
```

Cleanup is mode-specific but always disconnects observers created by the effect. In stuck-only mode, cleanup disconnects both the header-arrival observer and any header observers. In combined mode, cleanup disconnects the resize and body mutation observers.

## Typical Usage

Use the default combined mode when a surface must begin below the complete top chrome:

```tsx
const headerOffset = useHeaderHeight();

const panelStyle = {
  top: `${headerOffset}px`,
};
```

Use `stuckOnly` when the surface follows the header after scrolling and must not preserve space for an announcement bar that has already moved away:

```tsx
const stickyHeaderBottom = useHeaderHeight(72, { stuckOnly: true });

const stickyPanelStyle = {
  top: `${stickyHeaderBottom}px`,
};
```

For a consumer that is mounted globally but only needs measurements while an overlay is open, use `enabled` to limit observer work:

```tsx
const overlayOffset = useHeaderHeight(72, {
  enabled: isOverlayOpen,
});
```

These examples show the hook's contract. The consuming surface remains responsible for applying the returned value to CSS or layout properties.

## Performance Characteristics

The hook intentionally avoids observers when `enabled` is `false`. When enabled, it performs layout reads through `offsetHeight` in response to the initial effect, resize notifications, and relevant mutation notifications.

The observation scope differs by mode:

- Combined mode observes the body subtree for child-list and announcement-bar attribute changes because the bar may be mounted dynamically.
- Stuck-only mode observes the body subtree only until the site header appears, then narrows observation to the header's size and style changes.

Consumers should disable the hook when a persistent component does not currently need layout measurements. They should also avoid rapidly changing `defaultHeight`, `enabled`, or `stuckOnly`, because each dependency change recreates the observer lifecycle.

## Edge Cases and Behavioral Details

- If combined mode finds no measurable top chrome, it returns `defaultHeight` instead of zero.
- If a header exists but no announcement bar exists, combined mode returns the header height.
- If the announcement bar is inserted after mount, a mutation callback discovers and observes it.
- If the site header mounts after a stuck-only consumer, the hook waits for it before measuring.
- In stuck-only mode, an inline transform containing `-100%` is treated as hidden and returns zero.
- In stuck-only mode, a visible header returns its `offsetHeight`, without adding announcement-bar height.
- Observer callbacks update React state, so consumers re-render when the measured value changes.
- The implementation does not validate that the selected `header` is the intended application header. Pages with multiple headers should ensure the DOM order and selectors satisfy this contract.

## Integration Notes

The hook is not a standalone package in this repository. It is provided by the pinned OpenFrame OSS Library frontend-core artifact consumed by OpenFrame OSS Frontend. Changes to selector conventions, header hide transforms, or observer behavior should therefore be coordinated with the library implementation and all consuming applications.

The hook has no endpoint, network request, persistence layer, or application data model. Its integration boundary is the DOM contract between site-header components and layout consumers.

## Troubleshooting Guide

### The Returned Value Stays at the Fallback

Check that the hook is enabled and that the expected elements exist after the effect runs. In combined mode, verify that the page contains a `header` element. In stuck-only mode, verify that the site header includes `data-site-header`.

### A Panel Has an Unexpected Gap While Scrolling

Use `stuckOnly: true` for a panel that follows the sticky site header. Combined mode intentionally includes the announcement bar, even though that bar may scroll away.

### A Hidden Header Still Occupies Space

Stuck-only mode recognizes the hidden state when the site header's inline `style` transform contains `-100%`. Confirm that the header hide implementation uses that transform convention and that the style mutation is applied to the element carrying `data-site-header`.

### Dynamic Announcement Changes Are Not Reflected

Ensure the announcement bar uses `data-announcement-bar` and that the attribute is applied to an element in the document body subtree. The hook observes the identifying attribute and the element's size, not arbitrary application state.

## Maintenance Checklist

When modifying this module, verify the following behaviors:

1. The default fallback remains appropriate for the first render of supported layouts.
2. Combined mode includes both header and announcement-bar heights when both are present.
3. Stuck-only mode excludes the announcement bar and returns zero for the hidden transform.
4. Late-mounted headers and announcement bars are discovered.
5. Resizing either observed element updates the result.
6. Cleanup disconnects every observer created by the effect.
7. Disabled consumers do not attach observers.
8. The implementation remains client-only and does not access `document` during render.

## Summary

Ui Header Height Hooks centralizes top-of-page layout measurement for OpenFrame applications. Its single `useHeaderHeight` hook provides a safe fallback, live resize and mutation tracking, late-element discovery, and a distinct sticky-header mode. By keeping measurement logic in the shared frontend core library, overlays and sticky surfaces can use consistent offsets without duplicating DOM observation code.
