# Security Story Host Facts

The Security Story Host Facts module defines the host-specific contract for rendering and operating a security story page. It separates reusable security-story presentation from facts that differ between an embedded host site and the OpenFrame application.

The module is part of the `@flamingo-stack/openframe-frontend-core` library consumed by this repository's web application. Its implementation is maintained in the [Security Story Host Facts source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-host-facts.ts).

## Purpose And Responsibilities

The module provides four related capabilities:

- Defines the host configuration required by security-story actions and navigation.
- Computes the destination and label for a story page's back control and not-found state.
- Supplies reader-facing copy that changes depending on whether the host has Mingo available directly.
- Exposes the `SecurityStoryHostFacts` contract for optional PDF, CVE, fix-page, fact-check, disclosure, and sharing behavior.

The module does not fetch stories, resolve CVE data, execute fixes, or render the story itself. Instead, it supplies typed facts and small pure helpers that other security-story components use while composing the page.

## Module Context

The surrounding security-story component family supplies the page, cards, facts, figures, fix steps, links, and navigation. This module is the host integration seam within that family. The security-story copy utilities provide default labels, while the security-story URL utilities provide the default story-list path.

The source file imports:

- `EMAIL_STEPS_LABEL`, `fixWithAgentLabel`, and `SECURITY_STORY_SECTION_TITLES` from the security-story copy utilities.
- `SECURITY_STORY_BASE_PATH` from the security-story URL utilities.
- `PageShare` from the social-platform utilities.

These imports establish defaults without coupling the host-facts contract to a particular site name or route layout.

## Architecture Overview

```mermaid
flowchart LR
    HostApp["Host Application"] --> HostFacts["Security Story Host Facts"]
    HostFacts --> StoryPage["Security Story Page"]
    HostFacts --> StoryActions["Story Actions"]
    HostFacts --> ReaderCopy["Reader Copy"]
    CopyUtils["Security Story Copy Utilities"] --> HostFacts
    UrlUtils["Security Story URL Utilities"] --> HostFacts
    SocialUtils["Social Platform Utilities"] --> HostFacts
    StoryPage --> Components["Security Story Components"]
    StoryActions --> Mingo["OpenFrame Mingo or Try-Free Flow"]
```

The host application chooses one of two fix execution modes and supplies any routes or presentation facts that only it knows. Reusable story components consume that contract to produce consistent behavior across hosts.

## Core Types And Functions

### Security Story Back Button

`SecurityStoryBackButton` describes a story page's route back to the story list:

- An object may override `label`, `href`, or both.
- `false` indicates that the back control should be hidden.
- An omitted value uses the default story-list destination and label.

The type is intentionally small because it represents navigation policy rather than a complete router configuration.

### Security Story Back Href

`securityStoryBackHref(backButton)` returns the configured `href` when a truthy back-button object provides one. Otherwise, it returns `SECURITY_STORY_BASE_PATH`.

This gives callers a stable destination for both the normal back control and the not-found state. The helper does not decide whether a control should be rendered; a caller must honor `false` when it means the control is hidden.

### Security Story Back Label

`securityStoryBackLabel(backButton)` returns the configured `label` when present. Otherwise, it returns `All stories`.

The fallback is intentionally host-neutral. A host can replace it with wording appropriate to its navigation hierarchy without changing the page component.

### Security Story Fix Host

`SecurityStoryFixHost` is a discriminated union with two mutually exclusive host modes.

#### External Try-Free Mode

The external mode contains:

- `downloadUrl`, the destination for trying OpenFrame free.
- `sourceTag`, applied to every Fix and try-free link so the originating host is retained.
- `priceLine`, an optional host-specific pricing line.
- `trialDays`, an optional number displayed beside the try-free action.
- `runInMingo` absent by type design.

In this mode, the Fix action opens or starts an external OpenFrame flow rather than invoking a local command directly.

#### In-App Mingo Mode

The in-app mode contains:

- `runInMingo`, a callback receiving the story command, documented as `/opensec <slug>`.
- The external download, source, price, and trial fields absent by type design.

This mode is intended for OpenFrame itself. The host can hand the story command to its own Mingo instance without opening a window, downloading an application, or showing a price.

The union prevents a host configuration from accidentally presenting both execution models at once.

### Security Story Host Facts

`SecurityStoryHostFacts` extends `SecurityStoryFixHost` with host-only facts:

| Property | Type | Role |
| --- | --- | --- |
| `disclosure` | `string \| undefined` | Explains, beside the Fix action, that the documented fix steps work without Mingo. |
| `pdfUrl` | `string \| undefined` | Host route for downloading the story as a PDF. |
| `cveBasePath` | `string \| undefined` | Base path for CVE pages when the route convention is `base path` followed by the CVE identifier. |
| `cveHref` | `(cveId: string) => string \| undefined` | Custom CVE URL resolver for hosts that do not use the base-path convention. |
| `fixPage` | `boolean \| undefined` | Indicates that the host has a separate story fix page. |
| `factCheckPolicyHref` | `string \| undefined` | Host page describing fact-checking or editorial guidelines. |
| `share` | `PageShare \| undefined` | Sharing configuration for the story page. |

Optional properties let a host omit features it does not support. For example, a host without CVE pages can omit both CVE properties, and a host whose stories are private can omit `share`.

## Reader Copy Selection

`SecurityStoryReaderCopy` contains the three pieces of copy that vary with the reader's context:

- `emailSteps`, the label for emailing the remediation steps.
- `itDetailsTitle`, the heading for technical or IT-facing details.
- `fixWith(agentName)`, the label for the Fix action, parameterized by the assistant name.

The module defines two copy profiles:

- Site copy uses the shared security-story defaults, including the standard email-steps label, the standard IT-details title, and the shared assistant-label formatter.
- OpenFrame copy uses `Email these steps`, `Technical details`, and `Fix with ${agentName}`.

`securityStoryReaderCopy(host)` selects OpenFrame copy when `host.runInMingo` is truthy. Otherwise, it selects site copy. The function accepts only the discriminating part of the host contract, so callers do not need to pass or inspect unrelated routes and pricing facts.

## Data Flow

```mermaid
flowchart TD
    HostConfig["Host Configuration"] --> FixMode{"runInMingo present?"}
    FixMode -->|"Yes"| InAppMode["Use In-App Mingo Mode"]
    FixMode -->|"No"| ExternalMode["Use External Try-Free Mode"]
    HostConfig --> Navigation["Back Button Configuration"]
    Navigation --> BackHref["securityStoryBackHref"]
    Navigation --> BackLabel["securityStoryBackLabel"]
    HostConfig --> ReaderMode["securityStoryReaderCopy"]
    InAppMode --> OpenFrameCopy["OpenFrame Reader Copy"]
    ExternalMode --> SiteCopy["Site Reader Copy"]
    HostConfig --> OptionalFacts["PDF, CVE, Fix, Policy, Share Facts"]
    BackHref --> Page["Rendered Story Page"]
    BackLabel --> Page
    OpenFrameCopy --> Page
    SiteCopy --> Page
    OptionalFacts --> Page
```

The only branching decision made by this module is the reader context derived from `runInMingo`. Other optional facts remain data for consuming components to interpret.

## Component Interaction

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Facts as Security Story Host Facts
    participant Page as Story Page
    participant Action as Fix Action
    participant Agent as Mingo or OpenFrame Flow
    Host->>Facts: Provide host facts
    Page->>Facts: Resolve back href and label
    Page->>Facts: Select reader copy
    Page->>Action: Render configured Fix behavior
    alt In-app Mingo mode
        Action->>Facts: Read runInMingo
        Action->>Agent: Send story command
    else External try-free mode
        Action->>Facts: Read downloadUrl and sourceTag
        Action->>Agent: Open try-free destination
    end
```

The page and action components remain host-agnostic. They consume the appropriate branch of the configuration instead of embedding site-specific routes or assumptions.

## Navigation Behavior

The navigation helpers follow these rules:

1. A configured object value takes precedence over its corresponding default.
2. An omitted back-button value uses the story-list base path and `All stories`.
3. A `false` value represents hidden navigation to the rendering layer; the helper fallback behavior itself is based on the absence of a truthy configuration object.
4. The same resolved destination and label can be reused by the story page and its not-found state.

This design supports hosts whose story list lives somewhere other than the default security-story base path while preserving a predictable fallback.

## Fix Action Behavior

The two `SecurityStoryFixHost` branches describe different user journeys.

### External Try-Free Journey

A site reader may not have OpenFrame. The host supplies a destination, attribution tag, and optional commercial messaging. The Fix action can use those values to send the reader to an OpenFrame try-free flow. The host may also provide `disclosure` so the page makes clear that the written steps remain usable without the assistant.

### In-App Journey

An OpenFrame reader is already working beside Mingo. The host supplies `runInMingo`, and the action passes the story command to that callback. The documented contract identifies the command shape as `/opensec <slug>`; command construction and execution remain outside this module.

## CVE And Remediation Routes

CVE navigation supports two host routing strategies:

- With `cveBasePath`, consuming code can construct a CVE route from the base path and the CVE identifier.
- With `cveHref`, consuming code can ask the host for the complete route when its URL structure is custom.

When both are supplied, the custom `cveHref` is documented as taking precedence. A host with no CVE detail pages leaves both properties unset.

The optional `fixPage` flag similarly distinguishes hosts that place remediation steps on a dedicated story fix page from hosts that keep those steps on the story page itself.

## Sharing And Editorial Metadata

`factCheckPolicyHref` lets a host link the story byline and the “How this story was made” area to its editorial policy. This keeps fact-checking language and policy ownership with the host rather than hard-coding it into the shared library.

`share` supplies the page-sharing configuration. The host should omit it for withdrawn stories or hosts where sharing is not appropriate. The source documentation also identifies OpenFrame pages behind login and desk previews as cases where sharing is omitted.

## Invariants And Edge Cases

- The external and in-app fix modes are mutually exclusive at the type level.
- `runInMingo` is the discriminator used by `securityStoryReaderCopy`.
- `downloadUrl` and `sourceTag` belong to the external mode and are unavailable in the in-app mode.
- `priceLine` and `trialDays` are optional and may explicitly be `null`.
- `cveHref` is the escape hatch for nonstandard CVE routing and takes priority over `cveBasePath`.
- `share` should not be supplied for a withdrawn story.
- Back-button visibility is represented by `false`, but callers must apply that visibility decision when rendering.
- The helper defaults are safe for a host that provides no optional navigation configuration.

## Usage Shape

The following example illustrates the two supported configuration shapes. It is a type-level example rather than a complete page implementation.

```typescript
const publicSiteFacts: SecurityStoryHostFacts = {
  downloadUrl: '/try-openframe',
  sourceTag: 'security-stories',
  trialDays: 30,
  priceLine: 'Free for 30 days',
  disclosure: 'You can follow these steps without OpenFrame.',
  cveBasePath: '/cves',
  fixPage: true,
  factCheckPolicyHref: '/how-stories-are-fact-checked',
};

const openFrameFacts: SecurityStoryHostFacts = {
  runInMingo: command => {
    console.log(command);
  },
};
```

A consumer can select labels without knowing which other facts are configured:

```typescript
const copy = securityStoryReaderCopy(openFrameFacts);
const backHref = securityStoryBackHref(undefined);
const backLabel = securityStoryBackLabel(undefined);
```

## Maintenance Guidance

When extending this module:

- Add host-only behavior as an optional fact unless every host must implement it.
- Preserve the discriminated union when changing Fix behavior; do not make external and in-app fields simultaneously required.
- Keep default copy in the security-story copy utilities when it is shared across hosts.
- Keep route construction in the host contract or URL utilities rather than embedding application routes in presentation components.
- Update consumers that render optional actions whenever a new host fact is introduced.
- Preserve the distinction between a missing value and `false` for back-button visibility.

## Summary

Security Story Host Facts is the boundary between reusable security-story UI and host-specific product behavior. Its typed configuration covers navigation, remediation execution, reader language, CVE routes, downloads, fact-checking policy, and sharing. Its pure helpers provide stable defaults, while the `runInMingo` discriminator selects the correct reader experience and Fix action model.
