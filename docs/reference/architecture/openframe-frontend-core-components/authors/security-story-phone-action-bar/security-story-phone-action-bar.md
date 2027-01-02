# Security Story Phone Action Bar

The Security Story Phone Action Bar is the mobile-oriented action surface for a security story detail view. It places the story's email-based remediation-step action in a fixed bottom bar on narrow screens, while removing the bar from the layout and accessibility tree when it is not active.

The implementation is supplied by the OpenFrame frontend library and consumed at runtime by applications in this repository. Its single exported component is `SecurityStoryPhoneActionBar`.

## Purpose and Scope

The Security Story Phone Action Bar has three responsibilities:

- Accept a complete `SecurityStory` object and a visibility state.
- Render the `SecurityStoryEmailStepsButton` inside the shared `StickyActionBar`.
- Restrict the bar to phone-sized layouts and keep an inactive bar from appearing in full-page captures or receiving interaction.

The component is intentionally presentational. It does not fetch story data, calculate visibility, construct the email destination, or manage navigation. Those concerns belong to the host page, the email-step button, and the security-story URL utilities used by that button.

## Module Location and Ownership

The source file is maintained in the `openframe-oss-lib` repository and published as part of the `@flamingo-stack/openframe-frontend-core` artifact. The frontend application uses that library component rather than defining a local copy.

- Source: [Security Story Phone Action Bar](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-phone-action-bar.tsx)
- Exported component: `SecurityStoryPhoneActionBar`
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Application role: mobile action affordance for a security-story page

## Architecture Overview

The component is a thin composition layer. The host supplies the story and the state; the action bar supplies positioning and interaction gating; the email-step button supplies the user-facing action and its destination.

```mermaid
flowchart TD
    HostPage["Security Story Detail Page"] -->|"story and visible"| PhoneBar["Security Story Phone Action Bar"]
    PhoneBar -->|"visible and className"| StickyBar["Sticky Action Bar"]
    PhoneBar -->|"story"| EmailButton["Security Story Email Steps Button"]
    StickyBar -->|"fixed mobile container"| PhoneViewport["Phone Viewport"]
    EmailButton -->|"stepsMailto story"| MailClient["User Mail Client"]
```

## Component Contract

### `SecurityStoryPhoneActionBar`

The component accepts one object with two properties:

| Property | Type | Required | Meaning |
|---|---|---:|---|
| `story` | `SecurityStory` | Yes | The security story used by the email-step action to build its message destination. |
| `visible` | `boolean` | Yes | Whether the bottom action bar should be shown and made interactive. |

The component returns a `StickyActionBar` containing one `SecurityStoryEmailStepsButton`.

### Story Input

`SecurityStory` is a complete security-story domain object. The phone bar does not read its fields directly. It forwards the object to `SecurityStoryEmailStepsButton`, which uses the story when creating the steps email destination.

This keeps the phone bar independent from story serialization and allows the email action to own its message and URL rules. The story may contain narrative content, remediation steps, impact information, evidence, and provider-message data, but the phone bar itself only requires the object to satisfy the button's contract.

## Rendering and Responsive Behavior

The outer element receives two classes from the component:

- `content-md:hidden`: hides the bar at the content medium breakpoint and above, leaving this action surface for narrow screens.
- `invisible` when `visible` is false: prevents an inactive bar from being visibly painted even though the component remains mounted.

The `cn` utility combines these conditional classes without changing the component's behavior or state.

The responsive boundary is applied by the phone bar, while the fixed positioning is supplied by `StickyActionBar`. This separation lets the shared sticky primitive remain reusable for other actions and keeps the security-story-specific breakpoint decision local to this module.

```mermaid
flowchart LR
    Render["Component Render"] --> Breakpoint{"Narrow viewport?"}
    Breakpoint -->|"Yes"| Visibility{"visible is true?"}
    Breakpoint -->|"No"| Desktop["Bar hidden by content-md:hidden"]
    Visibility -->|"Yes"| Active["Fixed bottom bar and interactive button"]
    Visibility -->|"No"| Inactive["Invisible and interaction-disabled bar"]
```

## Interaction and Accessibility Model

`StickyActionBar` translates the visibility state into both presentation and interaction behavior:

- When `visible` is true, the container is translated into view and the child button can be used.
- When `visible` is false, the container is translated below the viewport and receives `pointer-events-none`.
- When `visible` is false, `aria-hidden` is set to true and the container is marked `inert`, preventing inactive content from participating in accessibility navigation or interaction.

The additional `invisible` class applied by the phone bar is deliberate. The source comment explains that a hidden bar should also be invisible because it may otherwise still be drawn in a full-page capture while parked beneath the fold. The two mechanisms serve different purposes: the shared primitive handles layout, pointer, and accessibility state, while the phone-specific class suppresses visual rendering.

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant Bar as Phone Action Bar
    participant Sticky as Sticky Action Bar
    participant Button as Email Steps Button
    participant Mail as Mail Client
    Host->>Bar: Provide story and visible state
    Bar->>Sticky: Render with visible and responsive classes
    Sticky->>Button: Mount the email-step action
    alt visible on a narrow viewport
        Sticky-->>Button: Keep action in the fixed bottom bar
        Button->>Mail: Open stepsMailto story destination
    else hidden, inactive, or wider viewport
        Sticky-->>Button: Hide, inert, or remove from the viewport
    end
```

## Action Composition

### Sticky Action Bar

`StickyActionBar` provides the shared container behavior:

- Fixed positioning at the bottom of the viewport.
- Full horizontal inset coverage.
- Layering above page content through its z-index.
- Top border and background styling.
- Horizontal padding and bottom safe-area padding for devices with a home indicator.
- A transform transition, disabled for users who request reduced motion.
- Visibility-dependent pointer and translation classes.

The phone bar adds only the responsive and capture-safe classes; it does not duplicate these layout rules.

### Security Story Email Steps Button

`SecurityStoryEmailStepsButton` is the sole child action. It accepts the same `SecurityStory` object and:

- Uses a full-width phone action style.
- Shows a loading skeleton when the shared loading scope is active.
- Otherwise renders an outline button.
- Uses `stepsMailto(story)` as its `href`.
- Uses its default email-step label unless a host overrides that label directly.

The phone action bar does not override the button label or class. This preserves the button's standard loading, labeling, and destination behavior.

## Data Flow

No remote request or local state transition occurs in this component. The data path is a one-way render flow from the host page to the action.

```mermaid
flowchart TD
    StoryData["Security Story Data"] --> HostState["Host Visibility State"]
    HostState --> PhoneBar["Security Story Phone Action Bar"]
    StoryData --> PhoneBar
    PhoneBar --> EmailButton["Security Story Email Steps Button"]
    EmailButton --> Mailto["stepsMailto story"]
    Mailto --> EmailClient["Email Client or Mail Handler"]
```

The bar's visibility is therefore controlled externally. A page can mount the component consistently and toggle `visible` as the story view enters or leaves the appropriate action state. The component itself does not infer visibility from scroll position, viewport APIs, story completeness, or loading state.

## Lifecycle and State Matrix

| Viewport | `visible` | Container behavior | Child behavior |
|---|---:|---|---|
| Narrow | `true` | Fixed at the bottom, visible, and interactive | Email-step button is available, or its loading skeleton is shown if the loading scope is active. |
| Narrow | `false` | Translated below the viewport, pointer-disabled, `aria-hidden`, inert, and additionally invisible | The child remains mounted but is not an actionable surface. |
| Medium or wide | Either | Hidden by the `content-md:hidden` responsive class | The phone bar is not presented as a desktop action surface. |

The loading state belongs to `SecurityStoryEmailStepsButton`, not to `SecurityStoryPhoneActionBar`. Consequently, the phone bar does not need a separate loading prop.

## Process Flow

```mermaid
flowchart TD
    Start["Host renders story view"] --> Inputs["Pass story and visible"]
    Inputs --> Compose["Compose sticky container and email action"]
    Compose --> Responsive{"Below content medium breakpoint?"}
    Responsive -->|"No"| DesktopHidden["Hide phone action bar"]
    Responsive -->|"Yes"| ActiveCheck{"Bar visible?"}
    ActiveCheck -->|"No"| CaptureSafe["Apply invisible, inert, and pointer-disabled state"]
    ActiveCheck -->|"Yes"| ShowBar["Show fixed bottom action bar"]
    ShowBar --> LoadingCheck{"Loading scope active?"}
    LoadingCheck -->|"Yes"| Skeleton["Show button skeleton"]
    LoadingCheck -->|"No"| Ready["Render outline email-step button"]
    Ready --> Click["Reader selects email steps"]
    Click --> Mailto["Resolve stepsMailto story destination"]
```

## Integration Guidance

Use the component where a security-story page needs a phone-only, persistent action for emailing remediation steps. The integration should:

1. Pass the page's current `SecurityStory` object unchanged.
2. Derive `visible` from the page's action-bar or viewport presentation state.
3. Keep the component mounted if a stable layout integration is useful; use `visible` to control interactivity and presentation.
4. Avoid reproducing the mailto construction in the host page.
5. Avoid adding desktop behavior to this component; desktop actions belong to the surrounding security-story layout.

Because the action opens a mail destination rather than submitting data through this component, the host does not need to add a request handler for the phone bar itself.

## Design Constraints

- **Single action:** The bar currently exposes only the email-step action.
- **Phone-specific presentation:** The `content-md:hidden` class prevents this mobile affordance from competing with wider-layout actions.
- **External visibility control:** The component has no internal state or visibility calculation.
- **Shared layout primitive:** Fixed positioning, safe-area handling, transitions, and inert behavior come from `StickyActionBar`.
- **Shared action implementation:** Labeling, loading treatment, and mail destination come from `SecurityStoryEmailStepsButton`.
- **Capture safety:** Inactive bars receive an explicit `invisible` class in addition to being moved off-screen.

## Testing Considerations

Tests or manual verification for this module should cover the following observable behavior:

- A narrow viewport with `visible={true}` shows a fixed bottom bar with the email-step button.
- A narrow viewport with `visible={false}` does not show a painted bar and does not allow pointer or accessibility interaction with it.
- A medium or wide viewport hides the phone action bar.
- The button receives the exact `SecurityStory` object supplied by the host.
- The non-loading button uses the story-derived `stepsMailto` destination.
- The loading scope displays the button's skeleton without requiring a loading prop on the phone bar.
- Safe-area bottom padding and reduced-motion behavior remain provided by the shared sticky primitive.

## Operational Boundaries

The Security Story Phone Action Bar does not own:

- Security-story retrieval or persistence.
- Story visibility calculations.
- Email client availability or mail delivery.
- Story-step validation.
- Desktop action layout.
- Loading-scope state.
- Analytics, notifications, or error reporting.

Changes to those behaviors should be made in the responsible host page, shared button, URL utility, or platform primitive rather than expanding this wrapper.
