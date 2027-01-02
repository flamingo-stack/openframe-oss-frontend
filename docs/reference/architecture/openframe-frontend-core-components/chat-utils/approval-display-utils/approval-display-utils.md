# Approval Display Utils

## Overview

The Approval Display Utils module centralizes two presentation concerns used by the OpenFrame chat experience:

- `approvalDisplaysInline` applies the single tier-gating rule that decides whether an approval card renders in its turn or is handled by the consumer's escalation treatment.
- `ComplianceLogo` and `ComplianceBadge` provide accessible compliance-framework marks for approval or related UI surfaces.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The components documented here are library components consumed by this repository's web application rather than locally implemented application code.

## Module Location and Ownership

| Concern | Library source | Core components |
|---|---|---|
| Approval placement rule | [approval-display.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/approval-display.ts) | `approvalDisplaysInline` |
| Compliance marks | [compliance-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/compliance-badge.tsx) | `ComplianceBadge`, `ComplianceLogo` |

The repository consumes the frontend core package at the pinned package reference recorded in the repository ecosystem metadata: `@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Responsibilities

### Approval Placement

`approvalDisplaysInline` answers whether an approval remains visible inline within its turn. It evaluates the approval tier against an optional allow-list of displayable approval types:

- When `displayApprovalTypes` is `undefined`, no tier gate is configured and every approval displays inline.
- When the list is present, the approval displays inline only when its `approvalType` is included.
- When the approval type is absent from the list, the function returns `false`, allowing the caller to apply its escalation treatment.

The function is deliberately independent of how the approval arrived. The source comment identifies both live and persisted-row paths as inputs to the same rule, preventing a card from changing placement merely because the thread was reloaded.

### Compliance Mark Rendering

`ComplianceLogo` resolves one or more candidate names to a known compliance standard using the library's `complianceStandardForName` utility. It then chooses the best available visual representation:

1. Render the official icon when the resolved standard has a registered logo.
2. Otherwise render `ComplianceBadge`, which draws the standard mark in a neutral ring.
3. Render the caller-provided `fallback` when none of the candidate names resolves to a known standard.

`ComplianceBadge` is the fallback visual for known standards without an official icon. It uses the standard's `body` and `mark` for accessible labeling and scales its text according to mark length so short and long marks remain legible within the 40 by 40 view box.

## Architecture Overview

```mermaid
flowchart LR
    ChatApproval["Chat approval data"] --> ApprovalRule["approvalDisplaysInline"]
    ApprovalRule --> InlinePath["Inline approval card"]
    ApprovalRule --> EscalationPath["Consumer escalation treatment"]

    ComplianceNames["Candidate compliance names"] --> Resolver["complianceStandardForName"]
    Resolver --> KnownStandard{{"Known standard?"}}
    KnownStandard -->|"No"| Fallback["Caller fallback"]
    KnownStandard -->|"Yes, official logo"| OfficialLogo["Registered official logo"]
    KnownStandard -->|"Yes, no official logo"| DrawnBadge["ComplianceBadge"]

    OfficialLogo --> ComplianceOutput["Accessible compliance mark"]
    DrawnBadge --> ComplianceOutput
```

## Approval Rendering Flow

The approval rule is a pure predicate. It does not mutate approval data, perform I/O, or render a component. A chat consumer supplies the approval tier and optional display policy, then selects the appropriate presentation path from the Boolean result.

```mermaid
flowchart TD
    Start["Approval received"] --> ReadTier["Read approval type"]
    ReadTier --> HasPolicy{{"Display policy configured?"}}
    HasPolicy -->|"No"| Inline["Render inline"]
    HasPolicy -->|"Yes"| IsAllowed{{"Approval type is included?"}}
    IsAllowed -->|"Yes"| Inline
    IsAllowed -->|"No"| Escalate["Use escalation treatment"]
```

### Contract

```typescript
function approvalDisplaysInline(
  approvalType: string,
  displayApprovalTypes?: readonly string[],
): boolean
```

The contract is intentionally narrow. Callers remain responsible for obtaining the approval descriptor, choosing the escalation UI, and rendering the resulting card. This keeps the same tier policy reusable across streaming and rehydrated conversation paths.

## Compliance Rendering Flow

The compliance components separate data resolution from visual selection. The resolver accepts several candidate names, such as a system identifier followed by a display name, while the rendering layer handles official and drawn marks consistently.

```mermaid
flowchart TD
    Names["Candidate standard names"] --> Resolve["Resolve compliance standard"]
    Resolve --> Found{{"Standard resolved?"}}
    Found -->|"No"| CallerFallback["Render provided fallback"]
    Found -->|"Yes"| HasOfficial{{"Official logo registered?"}}
    HasOfficial -->|"Yes"| Icon["Render official icon"]
    HasOfficial -->|"No"| Badge["Render ComplianceBadge"]
    Icon --> Accessible["Expose accessible name"]
    Badge --> Accessible
```

## Component Reference

### `approvalDisplaysInline`

A pure Boolean helper for approval placement.

| Input | Meaning |
|---|---|
| `approvalType` | The approval tier from the approval descriptor. |
| `displayApprovalTypes` | Optional read-only allow-list of tiers that may render inline. |

| Condition | Result |
|---|---|
| `displayApprovalTypes` is absent | `true` |
| The list contains `approvalType` | `true` |
| The list exists but excludes `approvalType` | `false` |

The helper performs an exact `includes` comparison. It does not normalize case, infer related tiers, or provide a default list.

### `ComplianceBadge`

`ComplianceBadge` renders a known `ComplianceStandard` when no official icon is available. Its visual contract includes:

- A 40 by 40 SVG view box.
- A circular frame using theme variables for card background, secondary text, and primary text.
- A dynamically sized standard mark based on its character length.
- An image role with an accessible label composed of the issuing body and standard mark.
- The shared `COMPLIANCE_LOGO_SIZE_CLASS` sizing class, allowing callers and skeletons to use the same layout dimension.

The component accepts a resolved `standard` and an optional `className`. It is not the unknown-standard fallback; unknown standards are handled by `ComplianceLogo`.

### `ComplianceLogo`

`ComplianceLogo` is the higher-level resolver and renderer. Its inputs are:

| Input | Meaning |
|---|---|
| `names` | Candidate standard names, ordered from best match to less-specific alternatives. Nullish entries are accepted. |
| `fallback` | Optional React node rendered when no standard can be resolved. Defaults to `null`. |
| `className` | Additional classes applied to the rendered mark container or drawn badge. |

Known standards with a registered logo are rendered through the icon registry used by the component. Standards without a registered logo use `ComplianceBadge`. The official-icon path supplies an accessible label on its wrapper and marks the icon itself as decorative to avoid duplicate announcements.

## Integration Boundaries

```mermaid
flowchart LR
    FrontendApp["OpenFrame web application"] --> FrontendCore["openframe-frontend-core package"]
    FrontendCore --> ApprovalUtils["Approval Display Utils"]
    ApprovalUtils --> ChatConsumer["Chat approval consumer"]
    ApprovalUtils --> ComplianceConsumer["Compliance mark consumer"]
    ApprovalUtils --> Standards["Compliance standard resolver"]
    ApprovalUtils --> IconSet["Generated compliance icon set"]
```

The module has no direct network, storage, or state-management responsibility. Its boundaries are:

- **Inputs from chat:** approval tier and optional display policy.
- **Inputs from compliance UI:** candidate framework names and optional fallback content.
- **Dependencies inside frontend core:** compliance-standard resolution, shared class-name composition, sizing tokens, and generated official compliance icons.
- **Outputs to consumers:** a Boolean placement decision or a React-renderable compliance mark.

## Behavioral Considerations

### Consistent Placement Across Data Sources

Approval placement must be decided from the approval descriptor's tier regardless of whether the item is live-streamed or reconstructed from a stored conversation row. Consumers should call the same predicate in both paths rather than duplicating the rule in a live-only renderer.

### Missing Versus Empty Policy

The implementation distinguishes an absent policy from a configured policy that contains no tiers:

- `undefined` means unrestricted inline display.
- An empty array is a configured allow-list with no allowed tiers, so the result is `false` for every approval type.

This distinction is important when a consumer derives `displayApprovalTypes` from an agent privilege model.

### Unknown Compliance Standards

`ComplianceLogo` does not invent a mark for an unknown name. It renders the supplied fallback, or nothing when no fallback is supplied. This avoids presenting an unverified logo as an official compliance seal.

### Accessibility

Both compliance rendering paths expose an accessible name based on the resolved standard. The drawn badge uses an SVG image role and label. The official icon is wrapped with an image role while the underlying icon is hidden from assistive technologies to avoid duplicate announcements.

## Testing and Maintenance Guidance

When changing this module, preserve the following behavioral cases:

1. An absent display policy allows any approval type.
2. A configured policy allows only exact members of the list.
3. An empty configured policy rejects every approval type.
4. A known standard with an official logo uses the official icon.
5. A known standard without an official logo uses the drawn badge.
6. An unknown standard renders the caller fallback, including the default empty fallback.
7. Compliance labels remain available to assistive technology on both official and drawn marks.

For deployment or application-specific wiring, refer to the consuming application documentation rather than inferring routes or additional module files from this utility's API.