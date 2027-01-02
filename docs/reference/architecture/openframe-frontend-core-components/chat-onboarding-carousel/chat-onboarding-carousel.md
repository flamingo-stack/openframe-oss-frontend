# Chat Onboarding Carousel

The Chat Onboarding Carousel is a reusable React presentation component for introducing users to a chat experience one step at a time. It renders one centered card, previews neighboring cards beneath edge fades, exposes progress dots, and provides Previous and Next controls. On the final step, the primary action becomes a completion action such as starting chat.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. The component is presentational and stateful only within the browser: it does not fetch data, persist progress, create a chat session, or communicate with NATS. The host supplies the steps and decides what completion means.

Source: [OpenFrame OSS Library onboarding carousel](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/onboarding-carousel.tsx)

## Purpose And Scope

The Chat Onboarding Carousel provides the UI mechanics needed for a guided introduction:

- Displays a sequence of titled, optionally described steps with icons.
- Keeps the active card centered and translates the complete card track when navigation changes.
- Allows navigation with Previous, Next, progress-dot buttons, and the left and right arrow keys.
- Announces the current step through an accessible live region.
- Marks inactive slides as hidden and inert so their controls and content do not participate in interaction.
- Replaces Next with a caller-defined completion action on the final step.
- Fills the available height supplied by its parent while keeping controls and indicators at their natural size.

It deliberately does not define onboarding content, completion persistence, routing, chat creation, analytics, or server-side state. Those responsibilities belong to the integrating screen.

## Package And Runtime Context

The module is defined in the OpenFrame OSS Library at `openframe-frontend-core/src/components/chat/onboarding-carousel.tsx`. OpenFrame OSS Frontend consumes the published frontend core artifact at the pinned package reference recorded for this repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Runtime owner of the component: OpenFrame OSS Library
- Application responsibility: provide step data and handle `onComplete`

The component imports two local library utilities: the `cn` class-name helper and the shared `Button` component. It therefore participates in the library's existing styling, spacing-token, button-variant, and motion conventions rather than implementing those primitives itself.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"Consumes pinned package"| Core["OpenFrame Frontend Core"]
    Core --> Carousel["OnboardingCarousel"]
    Carousel --> Button["Shared Button"]
    Carousel --> ClassNames["cn class-name helper"]
    App -->|"Steps and completion callback"| Carousel
```

## Component Model

The module exports three public TypeScript identities:

### Onboarding Carousel Step

`OnboardingCarouselStep` is the data contract for one slide.

| Property | Type | Required | Description |
|---|---|---:|---|
| `id` | `string` | Yes | Stable React key for the slide. It should be unique within `steps`. |
| `icon` | `ReactNode` | Yes | Glyph rendered in the 64-pixel icon tile. The component documentation expects the glyph itself to be sized to 28 pixels. |
| `title` | `ReactNode` | Yes | Heading content rendered as an `h2`. |
| `description` | `ReactNode` | No | Optional paragraph content. Newlines are preserved by the rendered `whitespace-pre-line` class. |

Because `title`, `description`, and `icon` are React nodes, callers can provide localized or formatted content. The component does not sanitize, transform, or otherwise interpret these values.

### Onboarding Carousel Props

`OnboardingCarouselProps` configures the carousel and its host integration.

| Property | Type | Default | Description |
|---|---|---|---|
| `steps` | `OnboardingCarouselStep[]` | None | Ordered slide definitions. The intended usage is a non-empty list. |
| `onComplete` | `() => void` | None | Callback invoked when the primary button is pressed on the final step. |
| `completeLabel` | `string` | `Start Chat` | Final-step primary button label. |
| `previousLabel` | `string` | `Previous Step` | Previous-button label. |
| `nextLabel` | `string` | `Next Step` | Non-final primary button label. |
| `label` | `string` | `Introduction` | Accessible name for the carousel region. |
| `className` | `string` | None | Additional classes merged onto the root section. |

Labels are plain strings, which makes them suitable for localization supplied by the host. The component does not expose an initial index, a controlled index, or an external change callback; the current index is internal state.

### Onboarding Carousel

`OnboardingCarousel` is a client-side React component. It initializes its index to zero and derives the following navigation state:

- `lastIndex`: `steps.length - 1`.
- `isFirst`: whether the current index is zero.
- `isLast`: whether the current index equals `lastIndex`.
- `goTo(next)`: clamps a requested index to the range from zero through `lastIndex`.

The component's primary action is context-sensitive. Before the final slide it advances one step; on the final slide it invokes `onComplete` without changing the local index.

## Visual Structure

The rendered tree has four functional layers:

1. **Carousel region** — a `section` with `aria-roledescription="carousel"`, an accessible label, keyboard handling, and a flexible vertical layout.
2. **Slide viewport** — an overflow-hidden region containing the translated track and two non-interactive gradient overlays.
3. **Progress and announcement area** — a polite live region followed by one dot button per step.
4. **Action area** — Previous and context-sensitive primary buttons, each constrained to 200 pixels wide and allowed to wrap.

```mermaid
flowchart TD
    Region["Carousel region"] --> Viewport["Overflow-hidden slide viewport"]
    Viewport --> Track["Translated slide track"]
    Track --> Current["Current card"]
    Track --> Inactive["Inactive cards"]
    Viewport --> Fades["Left and right edge fades"]
    Region --> Live["Polite current-step announcement"]
    Region --> Dots["Step indicator buttons"]
    Region --> Actions["Previous and primary action buttons"]
```

The first card receives a calculated leading margin so that the active card is centered at index zero. The track then moves by one card width plus one gap for each index. This keeps the geometry used for card sizing and translation in one pair of CSS custom properties:

- `--onboarding-card-w`: the smaller of 600 pixels and the available width after two extra-large spacing tokens.
- `--onboarding-gap`: the library's large spacing token.

The track uses a 300-millisecond ease-out transform and disables that transition when the user prefers reduced motion. The fade layers are pointer-events-none, so they cannot intercept navigation.

## Navigation And State Flow

Navigation is intentionally bounded. Clicking a dot selects its exact index; Previous and Next request adjacent indexes; and arrow-key navigation follows the same clamped path. On the first card, Previous has `aria-disabled` but remains a real button rather than receiving the native `disabled` attribute. This preserves keyboard focus when a user attempts to step backward from the beginning.

```mermaid
flowchart TD
    Start["Initial render"] --> First["Index 0"]
    First -->|"Next or ArrowRight"| Advance["Increment index"]
    Advance --> Clamp["Clamp to valid range"]
    Clamp --> Card["Render selected card"]
    Card -->|"Dot click"| Select["Select requested index"]
    Select --> Clamp
    Card -->|"Previous or ArrowLeft"| Back["Decrement index"]
    Back --> Clamp
    Card -->|"Primary action on final step"| Complete["Invoke onComplete"]
    Card -->|"Primary action before final step"| Advance
```

The keyboard handler listens for `ArrowRight` and `ArrowLeft` on the carousel region. It prevents the browser's default behavior for those keys and does not intercept other keys. In practice, keyboard events bubble from the focused dot or action button to the section.

## Accessibility Behavior

The component includes several accessibility mechanisms beyond visual movement:

- The root is labeled through `aria-label` and identifies itself with `aria-roledescription="carousel"`.
- Each slide is a `role="group"` with `aria-roledescription="slide"` and an ordinal label such as `1 of 3`.
- Only the active slide is exposed: inactive slides receive `aria-hidden` and `inert`.
- The current step is announced in a visually hidden, `aria-live="polite"` paragraph after index changes.
- Each progress dot is a button with an explicit `Go to step N` label and `aria-current="step"` on the active indicator.
- Previous communicates its boundary state through `aria-disabled` without removing focusability.
- The completion control remains a button and uses the caller's completion label on the last step.
- The motion transition is removed for users who prefer reduced motion.

The component does not set focus automatically when the slide changes. Hosts that require focus management should wrap or coordinate the carousel at the application level without making inactive slides interactive.

## Process Flow For A Typical Host

The host normally constructs ordered content, renders the component, and performs its application-specific completion behavior. A minimal integration shape is shown below.

```tsx
import { OnboardingCarousel } from '@flamingo-stack/openframe-frontend-core';

const steps = [
  {
    id: 'welcome',
    icon: <WelcomeIcon />,
    title: 'Meet your assistant',
    description: 'Ask questions and get help with everyday work.',
  },
  {
    id: 'context',
    icon: <ContextIcon />,
    title: 'Add context when needed',
    description: 'Attach relevant records or files to make answers more useful.',
  },
];

<OnboardingCarousel
  steps={steps}
  onComplete={() => openChat()}
  completeLabel="Start Chat"
/>;
```

```mermaid
sequenceDiagram
    participant Host as Host screen
    participant Carousel as Onboarding Carousel
    participant User as User
    Host->>Carousel: Render ordered steps and onComplete
    Carousel-->>User: Show first card, dots, and actions
    User->>Carousel: Click Next, Previous, dot, or arrow key
    Carousel-->>User: Clamp index and animate selected card
    User->>Carousel: Activate primary action on final card
    Carousel->>Host: Invoke onComplete()
    Host-->>User: Start chat or continue application flow
```

The example illustrates the boundary: the carousel owns presentation state and the host owns the side effect. `openChat()` is illustrative application behavior, not an API supplied by this module.

## Layout And Styling Contract

The component assumes it is rendered inside a parent that provides the height it should occupy. The root uses `min-h-0`, `flex-1`, and a column layout so the card region stretches while indicators and actions retain their intrinsic height. This is especially important when embedding it in a chat welcome panel or another vertically constrained surface.

Key styling decisions include:

- Cards are capped at 600 pixels and shrink to fit the viewport with extra-large horizontal spacing preserved.
- The active card is centered; adjacent cards can peek through the viewport edges.
- Cards stretch to the available card-region height and use centered content.
- The icon sits in a 64-by-64-pixel tile with shared border, background, and accent tokens.
- Titles use the shared `text-h2` typography class; descriptions use `text-h6`.
- Long words are allowed to break so card content does not force horizontal overflow.
- Buttons use shared outline and accent variants and remain 200 pixels wide before wrapping.
- The `className` prop extends the root section, allowing a host to adjust placement without replacing the internal layout contract.

The component relies on design tokens such as `--spacing-system-xl`, `--spacing-system-lf`, `--spacing-system-xs`, `--spacing-system-m`, `--spacing-system-xlf`, `--ods-border`, `--ods-card`, `--ods-bg`, `--ods-accent`, and `--ods-text-primary`. A host should render it within the library's normal theme and token environment.

## Integration Guidance

### Provide A Non-Empty, Stable Step List

Use a non-empty list in normal application usage. The implementation calculates `lastIndex` from the array and indexes the active title for the live announcement. An empty list has no cards and is not a supported onboarding experience.

Keep each `id` unique and stable across renders. Stable identifiers prevent unnecessary remounting and make the slide structure easier to reason about during updates.

### Keep Completion Side Effects In The Host

Use `onComplete` to start chat, close the onboarding surface, persist a completion flag, or navigate to the next application state. Do not expect the carousel to perform any of those actions automatically.

### Localize All User-Facing Labels

Pass translated values for `completeLabel`, `previousLabel`, `nextLabel`, and `label`. Step titles and descriptions are already supplied as React nodes, so they can be localized alongside the rest of the host screen.

### Size Icons For The Tile

The icon tile is fixed at 64 pixels, while the component contract asks callers to size the supplied glyph to approximately 28 pixels. This keeps visual weight consistent across steps.

### Preserve The Parent Height Contract

Place the carousel in a flex or otherwise height-constrained parent when the card region should expand. If the parent has no usable height, the component cannot create a meaningful vertically stretched card area by itself.

## Boundaries And Non-Responsibilities

The module should not be treated as a chat transport or onboarding workflow engine. It has no dependency on the chat protocol, chat thread store, NATS connection, authentication state, or persisted onboarding storage. It only emits one host callback, `onComplete`, and otherwise communicates navigation through its own local state.

It also does not expose lifecycle hooks for slide changes. If analytics or external state must observe dot, arrow, or button navigation, the host currently needs an adapter around the component or a library change that adds an index-change callback.

## Failure And Edge Considerations

- **Empty `steps`:** unsupported for practical use; there is no slide to display, and the index clamping range becomes invalid.
- **Duplicate `id` values:** can produce unstable React list identity and should be avoided.
- **Very long content:** the card uses word breaking and a flexible layout, but host copy should still be tested at narrow viewport sizes.
- **Missing design tokens:** sizing and colors depend on the shared OpenFrame styling environment and may degrade if rendered outside it.
- **Keyboard target:** arrow navigation works when keyboard events originate from a focused descendant and bubble to the carousel region.
- **Completion errors:** exceptions or asynchronous failures from `onComplete` are owned by the host; the carousel does not provide loading or error state.

## Summary

The Chat Onboarding Carousel is a focused, reusable introduction surface from the OpenFrame OSS Library. It combines internal index state, bounded navigation, responsive card-track movement, progress indicators, accessible slide announcements, and a final host callback. OpenFrame OSS Frontend supplies the content and application behavior, while the library component supplies the interaction and visual structure.