# Onboarding

The Onboarding module provides the guided setup experience for OpenFrame users and workspaces. It combines tenant-level setup, user-level product orientation, progress tracking, expandable step content, deep-linkable navigation, and an optional onboarding-call booking flow.

The module is implemented in the web application under `apps/web/src/app/(app)/onboarding`. Its UI is built on shared components from `@flamingo-stack/openframe-frontend-core`, while completion state is supplied by the application GraphQL and onboarding stores.

## Purpose and Scope

Onboarding serves two related surfaces:

- **Tenant Initial Setup**: guides a workspace through MSP setup, customer creation, device management, and meeting Mingo.
- **User Get Started**: introduces an individual user to Mingo, tickets, scripting, monitoring, logging, and knowledge management.

Both surfaces use the same progress rules and accordion presentation, but they intentionally have different step sets. Tenant setup contains four canonical steps. The user tour contains a six-step subset of the available `UserOnboardingStep` values because it is only reachable after the tenant has completed foundational setup.

The module also offers a “Book a Call” experience. It resolves the content-managed onboarding meeting link, displays a promotional card with an optional walkthrough video, and swaps that card for the shared HubSpot scheduler when the user starts booking.

## Architecture Overview

```mermaid
flowchart TD
    ProgressStore["Onboarding progress state"] --> StepRules["Canonical step rules"]
    StepRules --> TenantSurface["Tenant Initial Setup"]
    StepRules --> UserSurface["User Get Started"]
    Metadata["Static user step metadata"] --> UserSurface
    AccordionHook["Single-open accordion hook"] --> Accordion["Accordion rows"]
    Accordion --> TenantSurface
    Accordion --> UserSurface
    MeetingQuery["Scheduling links query"] --> MeetingSelection["Onboarding link selection"]
    MeetingSelection --> Promo["Book a call promo"]
    Promo --> Scheduler["HubSpot meeting scheduler"]
    SharedCore["OpenFrame frontend core"] --> Accordion
    SharedCore --> Promo
    SharedCore --> Scheduler
```

## Core Components

### Progress and Step Definitions

`onboarding-steps.ts` is the module’s canonical model for ordering and counting steps.

- `TENANT_ONBOARDING_STEPS` defines the four tenant steps in display order: `MSP_SETUP`, `CUSTOMERS_SETUP`, `DEVICE_MANAGEMENT`, and `MEET_MINGO`.
- `USER_ONBOARDING_STEPS` defines the six user-tour steps: `MEET_MINGO`, `TICKETS`, `SCRIPTING`, `MONITORING`, `LOGGING`, and `KNOWLEDGE_MANAGEMENT`.
- `countCompleted` counts only steps in the surface’s own canonical list. Extra values returned by the backend do not inflate progress.
- `isStepDone` checks completion membership for an individual step.
- `onboardingProgress` derives the total, completed count, next incomplete step, and all-complete state.
- `progressLine` produces the standard summary: either “All steps complete” or a completed fraction such as “6 steps to complete · 2/6 done”.
- `onboardingStepAnchorId` and `onboardingStepFromAnchorId` provide the forward and reverse mapping between enum values and URL-safe `step-*` anchors.

This design keeps progress calculations independent of rendering and prevents surfaces from accidentally counting backend steps that they do not display.

### User Step Metadata

`user-onboarding-groups.tsx` supplies static presentation metadata for the Get Started surface. Each `UserStepMeta` contains a canonical step identifier, icon, title, and description. The metadata is grouped into:

- **Work smarter with AI**: Meet Mingo and Tickets.
- **Run your operations**: Scripting, Monitoring, Logging, and Knowledge Management.

Completion status is deliberately not stored in this metadata. It is read from onboarding progress at runtime, allowing loading states to render stable copy and icons before the progress request settles.

### Accordion Presentation

`OnboardingAccordionItem` renders an individual step row and optional body content. It supports three statuses:

- **Active**: the step can be expanded or collapsed and may display a “Next” tag.
- **Completed**: the leading icon becomes a success check and the row displays a “Complete” tag, while remaining expandable.
- **Disabled**: the step is locked, has no chevron, and displays a requirement hint such as “Added Customer required”.

The component supports both uncontrolled and controlled expansion. Controlled expansion is used by `useOnboardingAccordion`, which enforces one open step at a time. Loading is handled through the shared loading scope so the row preserves its layout while replacing status controls and requirement hints with skeletons.

`OnboardingAccordionGroup` wraps related rows in a bordered, rounded list and optionally renders a section label. `ONBOARDING_STEP_LIST_CLASS` is shared by the grouped step lists and the dashboard Initial Setup card.

### Accordion State and Navigation

`useOnboardingAccordion` coordinates expansion, scrolling, and optional URL synchronization.

1. It stores at most one open step.
2. It exposes `expandedOf`, `onExpandedChangeOf`, and `refOf` accessors for each row.
3. It anchors the selected row using the shared `scrollElementIntoView` helper and an 80-pixel header offset.
4. When a previously open row collapses above the selected row, it subtracts the collapsing body’s current height from the scroll target so the final position remains stable during animation.
5. When `urlStep` is provided, the URL hash is treated as an external source of truth for deep links, browser history, and edited URLs.
6. Surfaces without URL state can omit the URL options and still use single-open behavior.

The hook intentionally does not auto-open the next step after progress changes. Users retain control of the current view instead of being moved unexpectedly after completing a step.

### Completion Banner

`OnboardingCompleteBanner` is the shared terminal state for both onboarding surfaces. It renders an emoji, title, description, and accent action button. The caller supplies the action so each surface can choose the appropriate destination:

- The Initial Setup surface can direct the user to the product tour.
- The Get Started surface can direct the user to the dashboard.

The component accepts an optional action icon and a class name so the same structure can appear as either a raised card or a footer integrated with the dashboard card background.

## Book a Call Flow

The booking flow is split into a presentation side and a scheduler side so the card can swap between them without duplicating meeting UI.

```mermaid
sequenceDiagram
    participant User
    participant Promo as "Book a call promo"
    participant Query as "Scheduling links query"
    participant Content as "Content API"
    participant Scheduler as "HubSpot scheduler"

    User->>Promo: Open onboarding surface
    Promo->>Query: Read scheduling links
    Query->>Content: GET /content/api/meetings
    Content-->>Query: Meeting directory or 404/410
    Query-->>Promo: Preferred onboarding link or no link
    User->>Promo: Select Book a Call
    Promo->>Scheduler: Render selected meeting link
    Scheduler->>Content: Load booking content
    Content-->>Scheduler: Available times and booking form
    User->>Scheduler: Choose time and submit details
    Scheduler-->>Promo: Booking confirmation
    Promo-->>User: Success toast with title and formatted time
```

### Meeting Link Resolution

`useOnboardingMeetingLink` uses the shared authenticated content fetcher and React Query. It selects the first link in the content-managed `openframe-users` audience. If that audience is missing or renamed, it falls back to the first available link in any non-empty audience.

The query treats `404` and `410` as an unavailable scheduling directory and returns `null`. Other unsuccessful responses throw so React Query can retry instead of permanently hiding the call-to-action after a transient failure. The query is stale for five minutes and uses `no-store` for the network request so an unavailable directory is not pinned indefinitely by browser caching.

### Promotional Card

`BookCallPromo` is presentational. It owns the copy, call-to-action, responsive layout, and walkthrough video, while the containing section owns the swap into the scheduler.

The card keeps the scheduler’s height while the video query is loading or has a playable source. This prevents a late video response from shifting the onboarding steps. If the settled response has no playable video, the video block is omitted and the card fits its remaining content.

The CTA can be disabled when the meeting directory has not resolved to a usable link. The component’s `onBookCall` callback leaves navigation and view-state decisions to its parent.

### Scheduler Integration

`BookCallScheduler` adapts the shared `HubSpotMeetingScheduler` to the application’s onboarding context. It provides:

- The selected meeting ID and hosts.
- The content proxy base URL.
- The shared signed-in booking form.
- A fallback external meeting URL.
- An `onBack` callback that returns to the promotional card.
- A success toast containing the booking title and formatted start time.

The shared scheduler owns picker and booking UI; the Onboarding module supplies application-specific identity, routing, form, and confirmation behavior.

## Data and State Boundaries

```mermaid
flowchart LR
    Backend["Backend progress response"] --> Store["Onboarding store"]
    Store --> Progress["onboardingProgress"]
    Progress --> Status["Row status and progress text"]
    Metadata["User group metadata"] --> Rows["Rendered rows"]
    Status --> Rows
    Hash["URL step anchor"] --> AccordionState["Open step state"]
    AccordionState --> Rows
    Meetings["Content meeting directory"] --> SelectedLink["Selected SchedulingLink"]
    SelectedLink --> Booking["Book a call scheduler"]
```

The module separates stable and dynamic concerns:

- **Stable configuration**: step order, labels, descriptions, icons, and grouping.
- **Dynamic progress**: completed step membership from the onboarding state layer.
- **Dynamic navigation**: the currently open row and optional URL anchor.
- **Dynamic booking content**: meeting links and walkthrough video from the content service.

This separation lets the UI render meaningful skeletons without inventing labels or changing the canonical step count while requests are pending.

## State and Status Rules

For a surface with `total` canonical steps and a completed-step membership list:

- `done` is the number of canonical steps present in the completed set.
- `nextStep` is the first canonical step absent from the completed set.
- `allDone` is false while progress is loading, even if a provisional or empty response would otherwise appear complete.
- A completed step remains expandable so users can revisit its content.
- A disabled step does not mount its body, preventing inactive step forms and data hooks from running.
- A collapsed step body is not mounted while the row is loading; an expanded row remains mounted so its body can render its own loading state.

## Responsive and Accessibility Considerations

The components use OpenFrame design tokens and responsive content breakpoints rather than fixed page-level assumptions.

- The promotional card stacks its copy and video on small screens and places them side by side on large screens.
- The booking CTA remains content-width on small screens and expands only where the layout calls for it.
- Accordion controls are explicit buttons with `aria-expanded` and labels that identify whether the titled step will expand or collapse.
- Disabled rows omit the interactive chevron and communicate the prerequisite in text.
- Reduced-motion preferences are respected by the shared scrolling and transition utilities.
- The URL anchor format provides a stable target for direct navigation to a specific step.

## Extension Guidance

When adding an onboarding step:

1. Add it to the relevant canonical array in `onboarding-steps.ts`.
2. Add its static presentation metadata to the appropriate user group when it belongs to the Get Started surface.
3. Wire its body and status behavior at the surface composition layer.
4. Use `onboardingStepAnchorId` rather than creating a second URL naming convention.
5. Keep progress derived from the canonical array so backend values that are not rendered do not affect counts.
6. Preserve the loading contract: static labels should remain available while completion state is pending.

When changing booking behavior, keep link selection in `useOnboardingMeetingLink` and scheduler integration in `BookCallScheduler`. This keeps content-directory fallback behavior separate from presentation and makes the scheduler replaceable without changing the promo card.

## Dependencies

The Onboarding module relies on the following application capabilities:

- Generated `TenantOnboardingStep` and `UserOnboardingStep` enums for identifiers.
- The application onboarding store for tenant and user completion progress.
- The content API for scheduling links and walkthrough media.
- React Query for asynchronous scheduling-link state and caching.
- OpenFrame frontend core for buttons, tags, icons, loading scopes, scrolling, meeting scheduling, authenticated content requests, and design tokens.

## Operational Notes

No specific environment variables or build commands are defined by the supplied Onboarding components. Runtime behavior depends on the application’s authenticated content gateway and the availability of onboarding progress data. If the content service has no meeting links, the onboarding page should continue to function without the booking CTA’s destination rather than treating the absence as a fatal page error.
