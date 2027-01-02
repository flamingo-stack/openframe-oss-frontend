# Security Story Email Steps Button

The Security Story Email Steps Button is a reusable client-side control from the OpenFrame frontend component library. It gives a reader a secondary action for handing a security story's remediation steps to another person by opening a generated email draft.

The component is implemented in the OpenFrame OSS Library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is intentionally small: it combines the shared button, loading-scope, skeleton, styling, security-story copy, and security-story link utilities without introducing its own data-fetching or mutation layer.

**Source:** [Security Story Email Steps Button implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-email-steps-button.tsx)

## Purpose and Responsibilities

The Security Story Email Steps Button has four responsibilities:

1. Accept a complete `SecurityStory` value as the context for the email action.
2. Use the shared security-story copy as the default button label.
3. Render an interactive loading skeleton while the surrounding loading scope is active.
4. Render an outline button whose destination is the `mailto` URL produced by `stepsMailto(story)`.

It does not send email itself, persist story changes, fetch story data, or calculate the email URL locally. Those concerns remain with the surrounding application and the shared security-story link utility.

## Position in the Security Story UI

The component belongs to the shared security-story component family. The source comment describes it as a secondary action equal to the neighboring Fix button, intended for readers who want to pass the remediation steps to someone else.

Other security-story components can supply the surrounding story presentation, fix action, detail page, or action rail. This button focuses only on the email handoff and can therefore be placed wherever the host layout needs that action.

```mermaid
flowchart LR
    StoryContext["Security Story Context"] --> EmailButton["Security Story Email Steps Button"]
    EmailButton --> LinkBuilder["stepsMailto Utility"]
    LinkBuilder --> MailClient["User Mail Client"]
    EmailButton --> SharedButton["Shared Outline Button"]
    LoadingScope["Loading Scope"] --> EmailButton
    EmailButton --> Skeleton["Interactive Button Skeleton"]
```

## Component API

The component accepts one required property and two optional properties.

| Property | Type | Default | Description |
|---|---|---|---|
| `story` | `SecurityStory` | None | Security story used to construct the email destination. |
| `label` | `string` | `EMAIL_STEPS_LABEL` | Button text supplied by the host. The source comment identifies this as the host's words from `securityStoryReaderCopy`. |
| `className` | `string` | None | Additional class names merged with the component's full-width phone layout class. |

The component has no explicit event callback. Clicking the rendered button follows its `href`, which is the `mailto` value returned by the shared `stepsMailto` utility.

## Rendering Behavior

The component derives a single class-name value before choosing its render path:

```tsx
const box = cn(PHONE_FULL_WIDTH_CLASS, className);
```

This means the standard phone full-width layout is always included, while a caller can add or override presentation through the shared class-name merger.

### Loading State

When `useLoadingScope()` returns a truthy value, the component returns `InteractiveSkeleton.Button` immediately. The skeleton receives the same merged class name as the eventual button, so the loading placeholder preserves the control's layout footprint.

The loading branch does not construct the mailto destination or render an active link. This prevents an action control from appearing interactive while the relevant loading scope is still active.

### Ready State

When the loading scope is inactive, the component renders the shared `Button` with:

- `variant="outline"`, expressing its secondary visual treatment.
- `href={stepsMailto(story)}`, delegating destination construction to the shared link utility.
- `className={box}`, preserving the phone-width layout and caller-supplied classes.
- The resolved `label` as its visible content.

```mermaid
flowchart TD
    Start["Render Component"] --> MergeClasses["Merge Phone Width Class and Caller Classes"]
    MergeClasses --> CheckLoading{"Loading Scope Active?"}
    CheckLoading -->|"Yes"| RenderSkeleton["Render Interactive Button Skeleton"]
    CheckLoading -->|"No"| BuildMailto["Call stepsMailto with Story"]
    BuildMailto --> RenderButton["Render Outline Button"]
    RenderButton --> DisplayLabel["Display Resolved Label"]
    RenderButton --> FollowLink["Follow Mailto Href on Activation"]
```

## Interaction Flow

The interaction is a browser-level email handoff rather than an application-managed submission:

```mermaid
sequenceDiagram
    participant Reader
    participant Button as Security Story Email Steps Button
    participant Utility as stepsMailto Utility
    participant Browser
    participant MailClient as User Mail Client
    Reader->>Button: Activate email steps action
    Button->>Utility: Build mailto URL from SecurityStory
    Utility-->>Button: Return mailto URL
    Button->>Browser: Navigate to href
    Browser->>MailClient: Open generated email draft
```

The source does not show whether a mail client is installed, how the draft is edited, or whether sending succeeds. Those outcomes are controlled by the browser and the user's mail environment.

## Dependencies and Collaborators

The implementation imports the following collaborators from the OpenFrame frontend core library:

| Collaborator | Role in this module |
|---|---|
| `PHONE_FULL_WIDTH_CLASS` | Supplies the standard full-width presentation used for phone-sized layouts. |
| `SecurityStory` | Defines the required story input type. |
| `cn` | Merges the standard layout class with the optional caller class name. |
| `EMAIL_STEPS_LABEL` | Supplies the default visible label. |
| `InteractiveSkeleton` | Provides the loading-state button placeholder. |
| `Button` | Provides the shared interactive button rendered in the ready state. |
| `useLoadingScope` | Determines whether the component should render its loading placeholder. |
| `stepsMailto` | Converts the story into the email destination used by the button. |

The component is part of the security-story feature family alongside presentation and action components such as the security-story detail page, action rail, fix controls, steps display, and security-story links. The module tree identifies those neighboring modules, but this component's source only directly imports the link utility and shared UI, styling, type, and copy modules listed above.

## Data and State Boundaries

The component has a narrow state boundary:

- **Input data:** one `SecurityStory` object.
- **Derived data:** one merged class-name string and, in the ready path, one mailto destination.
- **External state:** the loading status returned by `useLoadingScope()`.
- **Local state:** none.
- **Side effects:** none initiated directly by the component. Browser navigation occurs when the user activates the rendered link-like button.

```mermaid
flowchart TD
    Story["SecurityStory Input"] --> Mailto["stepsMailto Derivation"]
    Loading["Loading Scope Status"] --> Branch["Render Branch"]
    Classes["Caller className"] --> ClassMerge["cn with Phone Width Class"]
    ClassMerge --> Branch
    Mailto --> Ready["Ready Outline Button"]
    Branch -->|"Loading"| LoadingView["Interactive Skeleton"]
    Branch -->|"Ready"| Ready
```

Because the component does not own story retrieval or email delivery, callers should ensure that `story` is available and that the surrounding loading scope accurately represents when this action should be unavailable.

## Usage Pattern

A host can use the component with the default label:

```tsx
<SecurityStoryEmailStepsButton story={story} />
```

A host can provide product or audience-specific wording and additional styling:

```tsx
<SecurityStoryEmailStepsButton
  story={story}
  label="Email these steps"
  className="custom-action-class"
/>
```

The examples show the component contract only. The source does not define a particular route, email address, subject format, or recipient-selection workflow; those details belong to `stepsMailto` and the supplied `SecurityStory` data.

## Layout and Presentation Contract

The component's presentation contract is deliberately consistent with other shared controls:

- It uses the shared `Button` rather than a bespoke button element.
- It uses the outline variant to distinguish the action from a primary remediation action.
- It applies `PHONE_FULL_WIDTH_CLASS` for phone-oriented full-width behavior.
- It forwards `className` through `cn`, allowing the host layout to add styling without replacing the standard class.
- It uses the same class value for the skeleton and ready states, reducing layout shift during loading.

The component does not define colors, typography, focus styling, disabled styling, or responsive breakpoints itself. Those behaviors are inherited from the shared button, skeleton, and style systems.

## Accessibility and User Experience Considerations

The implementation supports a predictable interaction model by using the shared button component and visible text as its content. The host-provided `label` should remain descriptive because it is the primary visible indication of the action.

The loading branch replaces the action with a skeleton rather than exposing a partially initialized mailto link. Consumers should place the component inside the appropriate loading scope and avoid replacing the meaningful label with an empty string unless the shared `Button` contract provides an equivalent accessible name.

The source does not add an explicit `aria-label`, tooltip, keyboard handler, or new-tab policy. Those behaviors, if present, come from the shared `Button` implementation and the browser's handling of the `mailto` href.

## Failure and Edge Cases

The component itself does not contain validation or error handling. Relevant edge cases are consequently handled at its boundaries:

- **Incomplete story data:** the `stepsMailto` utility receives the story and is responsible for interpreting it. The component does not check individual story fields.
- **No configured mail client:** browser or operating-system behavior determines what happens after activation.
- **Loading scope remains active:** the skeleton continues to render and no action link is exposed.
- **Custom label omitted:** `EMAIL_STEPS_LABEL` supplies the default text.
- **Custom classes omitted:** the phone full-width class still applies.

These boundaries keep the control predictable but mean that changes to mail formatting, copy, or loading semantics should be made in their owning utilities or shared components rather than by adding logic here.

## Maintenance Guidance

When modifying the Security Story Email Steps Button:

1. Preserve the `SecurityStory` input so the email destination remains story-specific.
2. Keep mailto construction in `stepsMailto` rather than duplicating email-formatting logic in the component.
3. Keep the loading and ready branches aligned on class names to avoid layout changes during loading.
4. Use the shared `Button` and `InteractiveSkeleton.Button` primitives so visual and interaction conventions remain centralized.
5. Treat `EMAIL_STEPS_LABEL` as the default copy source and use the `label` property only for intentional host-specific wording.
6. Verify behavior in a browser with a configured mail client because activation leaves the application through the browser's `mailto` handling.

## Summary

The Security Story Email Steps Button is a focused secondary action for security-story readers. It accepts a story, waits for the surrounding loading scope, and then renders an outlined shared button linked to a story-specific mailto destination. Its small API and delegated responsibilities make it easy to reuse while keeping story formatting, copy, loading presentation, and button behavior in their respective shared modules.
