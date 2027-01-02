# Security Story Fix Link

The Security Story Fix Link module provides the optional “See how Mingo fixes it” action for a security story. It is a client-side React component from the OpenFrame frontend core library and is consumed by applications in this repository through the published frontend artifact.

The component is deliberately small: it determines whether the action is available, resolves the story-specific destination, and renders the shared Mingo link with loading behavior. It does not perform the fix itself.

## Module Location

The implementation is maintained in the OpenFrame OSS Library:

[Security Story Fix Link source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-link.tsx)

The frontend application receives it from `@flamingo-stack/openframe-frontend-core`, pinned in this repository to the package preview version recorded by the repository dependency graph.

## Responsibilities

The Security Story Fix Link component has four responsibilities:

1. Accept a security story and optional presentation controls.
2. Combine explicit loading state, surrounding loading scope state, and story availability into one loading decision.
3. Resolve a story-specific “How Mingo fixes it” URL through the content-card link and security-story URL utilities.
4. Render a shared `MingoLink`, or render nothing when a loaded story has no fix destination.

It does not own security-story data fetching, navigation routing, fix execution, or the fix-page content.

## Architecture Overview

The component sits at the boundary between security-story presentation and host-provided content navigation. The story supplies identity and canonical information, shared utilities resolve the content link and fix URL, and the shared link component presents the action.

```mermaid
flowchart LR
    StoryData["Security Story"] --> FixLink["Security Story Fix Link"]
    LoadingScope["Loading Scope"] --> FixLink
    FixLink --> CardLink["Content Card Link Utility"]
    FixLink --> FixHref["Security Story Fix URL Utility"]
    FixLink --> Copy["Security Story Copy"]
    FixLink --> MingoLink["Mingo Link"]
    MingoLink --> HostPage["Host Story Fix Page"]
```

### Dependency Roles

| Dependency | Role in this module |
| --- | --- |
| `SecurityStory` | Describes the story input, including its slug and optional URL. |
| `SECURITY_STORY_DOCUMENT_TYPE` | Identifies the content-card link as a security-story document. |
| `seeHowAgentFixesLabel` | Supplies the stable user-facing link text. |
| `securityStoryAgentFixHref` | Builds the story-specific agent-fix destination. |
| `useContentCardLink` | Resolves the base content-card link from document type, slug, and story URL. |
| `MingoLink` | Renders the shared loading-aware navigation control. |
| `useLoadingScope` | Propagates loading state from an enclosing UI scope. |

The implementation imports these dependencies from the OpenFrame frontend core library rather than duplicating URL, copy, or loading logic locally.

## Public Interface

`SecurityStoryFixLink` accepts the following props:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `story` | `SecurityStory` | No while loading | Story used to derive the destination. The component can render a loading placeholder without it. |
| `loading` | `boolean` | No | Explicitly marks the action as loading. |
| `fixPage` | `boolean` | No | Requests the host’s story-specific “How Mingo fixes it” page when passed to the URL utility. |
| `className` | `string` | No | Additional class name forwarded to `MingoLink`. |

The component’s effective loading state is:

```typescript
const loading = useLoadingScope() || !!loadingProp || !story;
```

This means a missing story is treated as loading rather than as an invalid loaded state. Consumers do not need to construct a partial story merely to display a loading action.

## URL Resolution

When a story is available, the component performs URL resolution in two stages:

1. `useContentCardLink` receives the security-story document type, the story slug, and the story URL.
2. `securityStoryAgentFixHref` receives the story, the resolved content-card `href`, and the optional `{ fixPage }` setting.

```mermaid
flowchart TD
    Start["Story Input"] --> LinkInput["Build Content Card Link Input"]
    LinkInput --> BaseHref["Resolve Base Story Href"]
    BaseHref --> AgentHref["Resolve Agent Fix Href"]
    FixPage["fixPage Option"] --> AgentHref
    AgentHref --> Destination["Fix Destination or No Destination"]
```

The component does not concatenate path segments itself. Keeping destination construction in `securityStoryAgentFixHref` allows the host application to determine the correct address for the story and keeps this presentation component independent of route formatting.

## Rendering Behavior

The rendering decision has two phases:

- If the component is not loading and the URL utility returns no destination, it returns `null`. A loaded story therefore does not show an unusable action.
- Otherwise, it renders `MingoLink`. During loading, the link receives no destination and can display the shared loading presentation. Once the destination is available, it receives the computed `href`.

```mermaid
flowchart TD
    RenderStart["Render Component"] --> ScopeState["Read Loading Scope"]
    ScopeState --> EffectiveState["Combine Scope, Prop, and Story State"]
    EffectiveState --> HasStory{{"Story Available?"}}
    HasStory -->|"No"| LoadingLink["Render Loading Mingo Link"]
    HasStory -->|"Yes"| Resolve["Resolve Agent Fix Href"]
    Resolve --> HasHref{{"Destination Available?"}}
    HasHref -->|"No and Not Loading"| Empty["Render Nothing"]
    HasHref -->|"Yes or Loading"| Link["Render Mingo Link"]
```

### State Matrix

| Loading scope | `loading` prop | Story | Resolved destination | Result |
| --- | --- | --- | --- | --- |
| `false` | `false` | Missing | Not evaluated | Loading `MingoLink` |
| `true` | Any | Any | May not be usable yet | Loading `MingoLink` |
| `false` | `true` | Present | May be available | Loading `MingoLink` |
| `false` | `false` | Present | Available | Linked `MingoLink` |
| `false` | `false` | Present | Missing | No rendered output |

The `MingoLink` receives the supplied `className` in every rendered-link state. The visible label comes from `seeHowAgentFixesLabel`, so this component does not hard-code alternate copy for loading or resolved states.

## Interaction Flow

The component is a navigation affordance, not an action runner. Clicking the resolved link delegates navigation to the shared `MingoLink` and the host-provided destination.

```mermaid
sequenceDiagram
    participant Host as Host Story View
    participant FixComponent as Security Story Fix Link
    participant Card as Content Card Link Utility
    participant Url as Security Story URL Utility
    participant Mingo as Mingo Link
    participant Page as Story Fix Page
    Host->>FixComponent: Provide story and display options
    FixComponent->>Card: Resolve document link from type, slug, and URL
    Card-->>FixComponent: Return base href
    FixComponent->>Url: Build agent-fix href with fixPage option
    Url-->>FixComponent: Return destination or no destination
    FixComponent->>Mingo: Render label and href
    Host->>Mingo: User selects fix link
    Mingo->>Page: Navigate to host-served fix page
```

## Integration Guidance

### Provide a Complete Story When Loaded

Pass the complete `SecurityStory` object once story data is ready. The component uses at least the story slug and may use the story URL while resolving the base content-card link. If the story is not ready, omit it and allow the component to render its loading state.

### Use `fixPage` for the Dedicated Fix View

Set `fixPage` when the desired destination is the host-served story-specific “How Mingo fixes it” page. The option is forwarded to `securityStoryAgentFixHref`; route behavior should remain centralized in that utility.

### Preserve Shared Loading Behavior

The component observes `useLoadingScope` in addition to its own `loading` prop. Place it inside the relevant loading scope when a parent view controls asynchronous story loading. Avoid adding a second loading implementation around the link unless the surrounding layout requires one.

### Allow Missing Destinations

A loaded story can legitimately have no fix destination. Consumers should not assume that the component always renders a link or reserve a click handler for it. The component intentionally returns no output in that state.

## Data and Security Considerations

The link destination is derived from story data and shared URL utilities rather than assembled directly in JSX. This keeps route decisions and any URL-safety policy associated with the shared utility layer. The component itself does not fetch credentials, execute remediation commands, mutate story data, or expose fix results.

Because the component can receive a story URL as input to `useContentCardLink`, hosts should continue to use the canonical `SecurityStory` shape and the shared link-resolution utilities. Do not replace the utility call with ad hoc string interpolation in consumers.

## Failure and Edge Cases

- **Story is absent:** The component stays in loading mode and renders a loading-aware `MingoLink` without an `href`.
- **Parent scope is loading:** The component remains loading even if the local prop is false.
- **Explicit loading is true:** The component remains loading even when a story is present.
- **Fix destination is unavailable:** A non-loading component returns `null`, preventing a dead action.
- **Optional styling is omitted:** The shared link renders without an additional class name.
- **`fixPage` is omitted:** The URL utility receives an undefined option and chooses its default destination behavior.

## Maintenance Notes

When changing this module, keep the following boundaries intact:

- Keep user-facing copy in the security-story copy utility.
- Keep route construction in the security-story URL utility.
- Keep loading presentation in `MingoLink` and the loading-scope system.
- Keep content-card identity expressed through `SECURITY_STORY_DOCUMENT_TYPE`.
- Update the `SecurityStory` contract and the URL utility together if the story identity fields change.

These boundaries allow the same action to be placed in story cards, detail views, or fix-related layouts without duplicating navigation logic.

## Source Summary

The documented implementation is the `SecurityStoryFixLink` component in the OpenFrame OSS Library. The component is a client component, uses the shared frontend-core security-story types and utilities, and exports one public component from its module.
