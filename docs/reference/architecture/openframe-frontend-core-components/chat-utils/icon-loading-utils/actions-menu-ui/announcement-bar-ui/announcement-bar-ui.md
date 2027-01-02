# Announcement Bar Ui

The Announcement Bar Ui module provides a compact, single-line announcement and notification surface for OpenFrame frontend applications. It is a presentational React component supplied by the OpenFrame Frontend Core library and consumed by application code through content slots and callbacks.

The component renders a 44px strip with optional leading content, a single-line title, a compact primary action, and an optional trailing control such as dismissal. It does not fetch data, persist state, navigate, or decide whether an announcement is visible. Those responsibilities remain with the consuming application.

## Module Scope

Announcement Bar Ui contains one public component contract:

- `AnnouncementBarViewProps`, the prop interface used to configure the announcement bar.
- `AnnouncementBarView`, the implementation that lays out the bar and applies responsive interaction behavior.
- `ANNOUNCEMENT_BAR_HEIGHT_CLASS`, the shared `min-h-11` height class used by the bar and by visual representations of its loading or preview state.

The implementation is located in the OpenFrame OSS Library rather than in this application repository. The pinned frontend-core artifact consumed by this application is `@flamingo-stack/openframe-frontend-core` at `0.0.1124`.

Source: [announcement-bar-view.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/announcement-bar-view.tsx)

## Architecture Overview

Announcement Bar Ui is intentionally thin. The consumer supplies the surface styling, message content, action element, dismissal element, and any state transitions. The component supplies consistent geometry, responsive layout, and the mobile-to-desktop interaction boundary.

```mermaid
flowchart LR
    Consumer["Application Consumer"] --> Props["AnnouncementBarViewProps"]
    Props --> Bar["AnnouncementBarView"]
    Bar --> Layout["44px Responsive Layout"]
    Bar --> Content["Content Row"]
    Bar --> Action["Primary Action Slot"]
    Bar --> Dismiss["Trailing Slot"]
    Bar --> Media["Breakpoint Check"]
    Content --> Callback["onContentClick Below md"]
```

### Responsibility Boundaries

| Concern | Announcement Bar Ui | Consumer |
| --- | --- | --- |
| Bar geometry and spacing | Owns the 44px strip, flex layout, truncation, and responsive spacing | Uses the resulting surface in its page layout |
| Announcement content | Renders supplied title and adornments | Provides copy, icons, and markup |
| Primary action | Places and responsively reveals the supplied action element | Implements the action, destination, and label |
| Dismissal | Provides a trailing slot outside the content tap target | Implements dismissal state and control behavior |
| Visibility and persistence | Does not manage either | Decides when to show, hide, or remember dismissal |
| Navigation and data fetching | Does not perform either | Owns requests and navigation in supplied handlers |
| Surface theme | Accepts `className` and `style` | Supplies background, text color, and theme scope |

## Component Anatomy

The rendered structure consists of an outer strip, a flexible content row, and an optional trailing wrapper.

```mermaid
flowchart TD
    Outer["Outer Bar: full width, max width, 44px minimum"] --> Row["Content Row: flexible and horizontally aligned"]
    Row --> Start["Leading Slot"]
    Row --> Title["Title: string or custom React element"]
    Row --> Primary["Action Block: compact CTA"]
    Outer --> End["Trailing Slot: outside content tap target"]
```

### Outer Bar

The outer element uses a full-width flex container with `max-w-full`, centered items, and `min-h-11`. The `className` and `style` props are applied here, making the consumer responsible for surface-level background, text, and theme styling.

`ANNOUNCEMENT_BAR_HEIGHT_CLASS` is `min-h-11`, representing the approved 44px one-line design. The implementation comments identify this height, compact typography, icon sizing, and CTA treatment as deliberate design constraints rather than values to be adjusted opportunistically.

### Content Row

The content row is flexible and allows its title to shrink without forcing the bar wider than its container. It applies responsive spacing tokens:

- Left edge padding uses the large spacing token.
- Horizontal content gaps use the small spacing token.
- Vertical padding uses the extra-small spacing token.
- If no trailing slot is supplied, right edge padding mirrors the left edge padding.
- `contentClassName` is applied to this row, which is useful for consumer affordances such as a cursor style.

The optional `startAdornment` is placed in a non-shrinking wrapper. A string `title` is rendered as a truncating paragraph with `text-h6`; a supplied React element is rendered in a flexible wrapper so the consumer can control its internal markup.

### Primary Action

`actionBlock` accepts a complete React element rather than a data description. This lets the consumer choose the button or link implementation, label, destination, and action semantics.

At the `md` breakpoint and above, the action is displayed inline after the title. Below `md`, it is visually hidden while remaining reachable when focused. This allows the content row to act as the touch target for small-screen users without removing the actual control from keyboard and assistive-technology navigation.

### Trailing Slot

`endAdornment` is rendered outside the content row and therefore outside its tap target at every breakpoint. The wrapper provides responsive spacing and a non-shrinking layout slot. A dismiss button is a typical use, but the component does not require or implement dismissal semantics itself.

## Responsive Interaction Model

The component uses the shared `breakpoints.md` media query. The breakpoint check is performed only when the content-row click handler runs:

- Below `md`, `onContentClick` is invoked if supplied.
- At `md` and above, the content-row handler does nothing.
- At `md` and above, `actionBlock` is visible as the inline CTA.
- Below `md`, the row-wide tap target stands in for the hidden CTA.

```mermaid
flowchart TD
    Tap["User Activates Content Row"] --> HasHandler{{"onContentClick supplied?"}}
    HasHandler -->|"No"| Noop["No Callback"]
    HasHandler -->|"Yes"| Breakpoint["Evaluate md Media Query"]
    Breakpoint -->|"Below md"| MobileAction["Invoke onContentClick"]
    Breakpoint -->|"md or larger"| DesktopNoop["Do Nothing"]
    Focus["User Focuses Action"] --> Reveal["Reveal Focused Action Below md"]
    Reveal --> Stop["Stop Propagation"]
    Stop --> ActionInvoke["Invoke Action Element"]
```

The action wrapper stops click propagation. On small screens the action lives inside the content row, so allowing its activation to bubble would invoke both the action and `onContentClick`. Stopping propagation makes the explicit action the sole handler when the focused control is activated, while empty row space remains a broad touch target.

## Public API

### `AnnouncementBarViewProps`

| Prop | Type | Purpose |
| --- | --- | --- |
| `startAdornment` | `ReactNode`, optional | Leading visual or textual slot before the title. The consumer controls its size. |
| `title` | `string \| ReactElement`, optional | One-line announcement message. Strings receive the component's truncating text treatment; elements provide custom markup. |
| `actionBlock` | `ReactElement`, optional | Primary CTA rendered after the title on larger screens and revealed on focus below `md`. |
| `endAdornment` | `ReactElement`, optional | Trailing control outside the content tap target, commonly a dismiss control. |
| `onContentClick` | `() => void`, optional | Small-screen content-row callback. It is ignored at `md` and above. |
| `contentClassName` | `string`, optional | Additional classes for the padded, flexible content row. |
| `className` | `string`, optional | Additional classes for the outer bar surface. |
| `style` | `CSSProperties`, optional | Inline styles for the outer bar. |

### Slot Guidance

Slots are deliberately element-based for the action and trailing content. Consumers should provide controls with their own accessible names and behavior. The component does not infer labels from the title, add destinations, or synthesize dismissal state.

For a plain announcement, use a string title so the built-in `text-h6` and truncation behavior apply. Use a React element when the announcement needs a controlled combination such as a bold lead-in and an inline description.

## Data Flow and Event Ownership

Announcement Bar Ui has no internal data flow beyond the event boundary needed for responsive interaction. State enters through props, is rendered into slots, and exits through consumer callbacks or events emitted by supplied elements.

```mermaid
sequenceDiagram
    participant Consumer as Application Consumer
    participant Bar as AnnouncementBarView
    participant Media as md Media Query
    participant User as User
    Consumer->>Bar: Pass content, action, adornments, and callbacks
    Bar->>Media: Read breakpoint when content row is activated
    User->>Bar: Tap content row
    Media-->>Bar: Report viewport size
    alt viewport is below md
        Bar->>Consumer: Invoke onContentClick
    else viewport is md or larger
        Bar-->>User: Keep inline action as primary CTA
    end
    User->>Bar: Activate supplied action
    Bar-->>User: Run the action's own behavior
```

## Layout and Design Invariants

The source file documents the following invariants:

1. The strip remains a single line with a 44px minimum height.
2. The title uses compact `text-h6` treatment when supplied as a string.
3. The leading icon slot is sized by its consumer, with an expected 20px size below `md` and 24px from `md` upward when an icon is used.
4. The CTA remains compact and inline at `md` and above.
5. The mobile layout does not become a stacked, multi-row, full-width CTA layout.
6. The trailing slot remains outside the content tap target.
7. The content row's vertical padding does not determine the strip height.

These constraints are part of the component's approved visual contract. Changes to height, typography, icon sizing, or mobile structure should be treated as design changes rather than routine cleanup.

## Accessibility Considerations

Announcement Bar Ui supports accessible composition but does not manufacture semantics for arbitrary slot content.

- Provide an accessible name for the supplied action element.
- Provide an accessible name for a dismiss control placed in `endAdornment`.
- Keep the title concise because a string title truncates to one line.
- Prefer the supplied action control for keyboard activation on small screens; the component keeps it reachable when focused even though it is visually hidden at that width.
- Do not rely only on the row-wide mobile callback for keyboard access when a distinct CTA is available.
- Keep the trailing control separate from the content action so dismissal and announcement activation cannot be conflated.

The implementation's propagation guard is especially important for keyboard and assistive-technology activation of the focus-revealed action. It prevents the row callback and the action callback from both running.

## Integration Pattern

A consumer typically owns announcement state and passes the current state into the component. The following example illustrates the contract without prescribing a particular application state library or navigation mechanism.

```tsx
<AnnouncementBarView
  startAdornment={<AnnouncementIcon aria-hidden="true" />}
  title="A new feature is available"
  actionBlock={<button type="button">Learn more</button>}
  endAdornment={
    <button type="button" aria-label="Dismiss announcement" onClick={dismissAnnouncement}>
      <CloseIcon aria-hidden="true" />
    </button>
  }
  onContentClick={openAnnouncement}
  className="announcement-surface"
/>
```

The example uses consumer-defined controls and callbacks. `openAnnouncement` is the small-screen row behavior, while the supplied action owns its explicit control behavior. `dismissAnnouncement` owns visibility state; Announcement Bar Ui does not persist the dismissal.

## Dependency and Runtime Notes

The implementation imports two shared library concerns:

- The shared UI breakpoint definition, from `use-media-query`, supplies `breakpoints.md` for the responsive boundary.
- The shared `cn` utility combines conditional and consumer-provided class names.

The component uses browser `window.matchMedia` only when a content-row click occurs and only when `onContentClick` is provided. Rendering itself does not fetch remote data or read storage. Applications that render it in environments where click handlers can execute must provide the normal browser media-query environment.

## Testing and Maintenance Checklist

When changing or integrating Announcement Bar Ui, verify:

- The outer strip remains 44px high in the supported layouts.
- Long string titles truncate instead of expanding the bar horizontally.
- A missing `endAdornment` produces a right content inset.
- A present `endAdornment` remains outside the content row and its click target.
- The action is inline at `md` and above.
- The action is focus-reachable below `md`.
- Activating the focused action does not also invoke `onContentClick`.
- Tapping empty content-row space below `md` invokes `onContentClick` once.
- Tapping the content row at `md` and above does not invoke `onContentClick`.
- Consumer-provided action and dismiss controls retain accessible names.
- Surface colors and theme classes supplied through `className` remain intact.

## Source and Ownership

Announcement Bar Ui is assembled at runtime from the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend. The authoritative implementation and its design rationale are maintained in the linked source file:

[Announcement Bar View source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/announcement-bar-view.tsx)
