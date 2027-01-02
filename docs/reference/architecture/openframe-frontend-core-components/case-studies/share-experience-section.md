# Share Experience Section

The Share Experience Section module is a client-rendered case-study call-to-action supplied by the `@flamingo-stack/openframe-frontend-core` artifact. It invites MSP users to share an experience, explains the review workflow, presents supported review destinations, and submits the request through the reusable Contact Form component.

The component is defined in the OpenFrame OSS Library source file [`share-experience-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/case-studies/share-experience-section.tsx).

## Purpose and Scope

Share Experience Section provides a self-contained section that can be placed in case-study pages or embedded into another host application. Its responsibilities are to:

- Render the case-study invitation heading and supporting copy.
- Explain how a visitor starts the review process.
- Show G2, Capterra, Trustpilot, and GetApp as review destinations.
- Collect the visitor's details through Contact Form.
- Apply case-study-specific form defaults while allowing host applications to override them.
- Preserve the host application's ambient contact endpoint and success handling rather than requiring endpoint wiring at each call site.

The component does not implement the contact submission protocol itself. That behavior is delegated to Contact Form, which receives the merged form properties.

## Position in the System

The module belongs to the `case-studies` component family in OpenFrame Frontend Core. The consuming application can render it inside unified case-study page chrome, between a search bar and the case-study card grid, or mount it elsewhere as a standalone section.

```mermaid
flowchart LR
    HostApp["Host application"] --> ShareSection["Share Experience Section"]
    ShareSection --> ContactForm["Contact Form"]
    ShareSection --> BenefitGrid["Benefit Card Grid"]
    ShareSection --> HeadingHelpers["Heading and accent helpers"]
    ContactForm --> AmbientRuntime["Ambient endpoints runtime"]
    AmbientRuntime --> ContactEndpoint["Contact submission endpoint"]
```

## Component Architecture

`ShareExperienceSection` is a functional React component marked with `'use client'`. It accepts an optional props object and renders one semantic `section` containing two major regions:

1. An introductory region with the title and subtitle.
2. A bordered workflow panel containing the instructions, review-platform cards, and Contact Form.

The section combines layout primitives and presentation helpers from the frontend core library:

- `HeadingLines` formats the default two-line heading.
- `accentSentenceMarks` applies the existing accent treatment to punctuation in the heading.
- `BenefitCardGrid` arranges four review-platform cards in four columns.
- `BenefitCard` presents each review destination.
- Brand-logo icon components identify each destination.
- `ContactForm` handles visitor input and submission.

```mermaid
flowchart TD
    Section["Share Experience Section"] --> Intro["Introduction region"]
    Section --> Panel["Workflow panel"]
    Intro --> Title["Title with accent treatment"]
    Intro --> Subtitle["Review invitation"]
    Panel --> Instructions["How it works instructions"]
    Panel --> Platforms["Review platform cards"]
    Panel --> Form["Contact Form"]
    Platforms --> G2["G2"]
    Platforms --> Capterra["Capterra"]
    Platforms --> Trustpilot["Trustpilot"]
    Platforms --> GetApp["GetApp"]
```

## Public API

### Share Experience Section Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `React.ReactNode` | Two-line “Share Your Experience with Fellow MSPs” heading | Replaces the section heading. JSX allows a host to control line breaks and accentable content. |
| `subtitle` | `React.ReactNode` | Review-incentive copy using the configured brand name | Replaces the introductory paragraph. A host can provide brand-neutral copy. |
| `howItWorksTitle` | `React.ReactNode` | “How it works?” | Replaces the workflow subheading. |
| `howItWorksBody` | `React.ReactNode` | Instructions to share a name and email | Replaces the workflow explanation. |
| `contactFormProps` | `Partial<ContactFormProps>` | Case-study form defaults | Overrides or extends the properties forwarded to Contact Form. |
| `className` | `string` | No additional class | Adds classes to the outer section. |

All copy props use `ReactNode`, so callers can provide plain text, fragments, or other supported React content. The component's defaults preserve the existing case-study hub behavior, while embedders can replace brand-specific language.

## Default Content and Form Configuration

The default title is built with `HeadingLines` and contains two visual lines:

- “Share Your Experience”
- “with Fellow MSPs:”

The colon is rendered with the `text-ods-accent` class through the heading accent helper. The default subtitle uses `BRAND_NAME`, so the rendered brand is supplied by the shared platform identity configuration instead of being hard-coded in this component.

The default Contact Form configuration is defined in `DEFAULT_CONTACT_FORM_PROPS`:

| Setting | Default behavior |
| --- | --- |
| `prefilledReason` | `I want to do a case study` |
| `prefilledMessage` | `I want to do a case study` |
| `hideFields` | Hides `companySize`, `referralSource`, `helpCategory`, and `message` |
| `title` | Empty |
| `footerText` | Empty |
| `noBorder` | `true` |
| `noPadding` | `true` |
| `buttonVariant` | `outline` |
| `buttonClassName` | `w-full` |
| `successText` | `We'll reach out to schedule your case study.` |
| `rescue` | `RESCUE_FORMS.caseStudyPitch` |

These defaults make Contact Form appear as an integrated part of the workflow panel rather than as a separate bordered form. They also preconfigure the form for a case-study request.

## Prop Merge and Override Semantics

The component applies defaults first and caller-supplied properties second:

```typescript
<ContactForm {...DEFAULT_CONTACT_FORM_PROPS} {...contactFormProps} />
```

Therefore, values in `contactFormProps` win over the built-in defaults. This allows a host to change the success redirect, prefilled content, hidden fields, callback behavior, or other Contact Form options without copying the section implementation.

```mermaid
flowchart TD
    Defaults["Case-study Contact Form defaults"] --> Merge["Property merge"]
    HostProps["Optional contactFormProps"] --> Merge
    Merge --> ContactForm["Configured Contact Form"]
    ContactForm --> Submit["Submit case-study request"]
```

## Rendering and Layout

The outer section uses a vertical flex layout with a gap of `10`. If `className` is provided, it is appended to the base class list with a separating space.

The workflow panel uses:

- Rounded corners through `rounded-md`.
- The shared border token `border-ods-border`.
- The shared background token `bg-ods-bg`.
- Consistent spacing through `p-10` and nested flex gaps.

The review-platform area uses `BenefitCardGrid` with `columns={4}`. Each `BenefitCard` receives an icon container, a platform title, a domain description, and the `auth-figma` variant. The four cards are:

| Platform | Description | Icon |
| --- | --- | --- |
| G2 | `g2.com` | `G2Icon` with the `--social-g2` color |
| Capterra | `capterra.com` | `CapterraIcon` |
| TrustPilot | `trustpilot.com` | `TrustpilotIcon` |
| GetApp | `getapp.com` | `GetappIcon` |

The icon containers share a fixed size, border, background, and padding so that the four brand marks align consistently.

## Request and Submission Flow

The component itself does not call an endpoint directly. Contact Form receives the merged configuration and uses the ambient `EndpointsRuntime.contactUrl` seam described in the component contract. This supports hosts that expose the frontend through a `/content` reverse proxy without requiring per-call-site endpoint configuration.

The case-study hub can also supply context-derived values through `contactFormProps`, including `userId`, `helpCategoryOptions`, `rdtCid`, and `onSubmitSuccess`. Embedders that do not have that application context can omit those values or provide their own overrides.

```mermaid
sequenceDiagram
    participant Visitor
    participant Section as Share Experience Section
    participant Form as Contact Form
    participant Runtime as Endpoints Runtime
    participant Endpoint as Contact endpoint

    Visitor->>Section: Opens case-study experience section
    Section->>Form: Renders merged case-study properties
    Visitor->>Form: Enters contact details
    Form->>Runtime: Resolves contactUrl
    Runtime-->>Form: Provides ambient submission URL
    Form->>Endpoint: Sends contact request
    Endpoint-->>Form: Returns submission result
    Form-->>Visitor: Shows success or validation feedback
```

## Integration Guidance

### Embedding in the Case-Study Hub

The case-study hub can render the section in its unified page layout. The hub may resolve application-specific values and pass them through `contactFormProps`, while leaving the section's copy and visual defaults unchanged.

### Embedding in Another Host

An embedder can render the component without the hub's application context. In that scenario:

1. Provide replacement copy if the default brand-specific text is not appropriate.
2. Pass any required Contact Form overrides through `contactFormProps`.
3. Configure the host's ambient endpoint runtime so Contact Form can resolve the contact URL.
4. Supply success handling or redirects when the host needs behavior different from the default success message.

A host should prefer props over forking the component. This preserves shared layout, accessibility improvements, and future Contact Form integration changes.

## Data and Dependency Boundaries

The module has three notable dependency boundaries:

### Platform Identity

`BRAND_NAME` supplies the product name in the default subtitle. This keeps default copy aligned with the active platform identity.

### Form Rescue

`RESCUE_FORMS.caseStudyPitch` supplies the case-study-specific rescue configuration. The component passes it to Contact Form as part of the default form properties.

### Shared UI and Brand Assets

The heading helpers, Contact Form, benefit-card primitives, and review-platform icons are imported from neighboring areas of the OpenFrame Frontend Core artifact. They provide the visual system and interaction behavior; Share Experience Section composes them rather than reimplementing them.

## State, Errors, and Extensibility

Share Experience Section does not maintain local state. Form state, validation, loading, submission errors, and success handling belong to Contact Form. This keeps the section focused on composition and makes it safe to reuse in different host contexts.

The primary extension points are:

- Replace any visible copy with the four copy props.
- Add or override Contact Form behavior with `contactFormProps`.
- Add host-specific layout classes with `className`.
- Use the ambient endpoint runtime to adapt submission routing at the host boundary.

The review-platform list and its four cards are currently fixed in the component implementation. Changing the set of destinations requires a source change rather than a prop-level configuration.

## Maintenance Notes

When modifying this module:

- Keep the default copy compatible with existing case-study hub behavior unless the hub intentionally changes.
- Preserve caller precedence by spreading `contactFormProps` after `DEFAULT_CONTACT_FORM_PROPS`.
- Keep brand-specific text overridable for embedded deployments.
- Preserve the shared design tokens and `BenefitCard` variant unless the surrounding case-study layout changes.
- Route submission behavior through Contact Form and the ambient endpoint seam instead of adding direct network calls.
- Update the source component documentation when changing the public props or the default form contract.

## Summary

Share Experience Section is a compositional case-study CTA. It combines configurable copy, a short review-process explanation, four review-platform cards, and a reusable Contact Form. Its default configuration matches the case-study hub, while partial Contact Form properties and copy overrides let other hosts reuse the section without duplicating its layout or submission integration.
