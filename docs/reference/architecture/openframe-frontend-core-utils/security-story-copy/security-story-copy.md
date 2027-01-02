# Security Story Copy

The Security Story Copy module is the server-safe editorial and presentation contract for security stories. It centralizes the labels, explanations, calls to action, section titles, status mappings, and formatting helpers that are shared by story pages, cards, PDFs, email summaries, fix dialogs, and other story surfaces.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this repository's `apps/web` application. Its source implementation is [`security-story-copy.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/security-story-copy.ts).

## Purpose And Scope

Security Story Copy provides a single vocabulary for presenting a security issue and its remediation. It does not fetch stories, perform security checks, or apply fixes. Instead, it turns typed story data into consistent, human-readable copy and display metadata.

Its responsibilities are to:

- Define urgency labels, meanings, badge schemes, and aggregate counts.
- Provide stable labels for story kinds, post roles, sections, impact tiles, affected audiences, fixes, and actions.
- Generate copy that includes the configured agent name without hard-coding an agent identity into user-facing sentences.
- Select and compact money figures so cost tiles remain readable.
- Resolve a story subject and breadcrumb from available software names and titles.
- Describe the safe, approval-gated fix workflow.
- Map demo conversation outcomes to labels and status colors.

The module is intentionally server-safe. It imports types and pure utilities only, so the same strings and formatting rules can be used during server rendering as well as in client components.

## Architectural Context

The module sits between typed security-story data and presentation components. The data model supplies story urgency, kind, role, titles, software names, impact figures, revenue bands, and fix examples. Security Story Copy translates those values into presentation-ready strings and small metadata records.

```mermaid
flowchart LR
    StoryTypes["Security Story Types"] --> CopyModule["Security Story Copy"]
    CopyModule --> StoryPages["Story Pages"]
    CopyModule --> StoryCards["Story Cards"]
    CopyModule --> StoryPdf["Story PDF"]
    CopyModule --> StoryEmail["Story Email"]
    CopyModule --> FixDialog["Fix Dialog"]
    StoryPages --> AgentIdentity["Agent Identity"]
    FixDialog --> AgentIdentity
    CopyModule --> FormatUtils["Compact Metric Formatting"]
    CopyModule --> PlatformIdentity["Platform Identity"]
```

The implementation is a utility module rather than a visual component. Consumers own layout, accessibility, navigation, and interaction. The module owns the words and display values that must remain synchronized across those surfaces.

## Data And Dependency Flow

The module depends on three categories of input:

1. **Security story types** — urgency values, story summaries, impact data, fix examples, story kinds, and post roles.
2. **Shared formatting** — `formatCompactMetric` formats monetary values using the platform's compact metric conventions.
3. **Platform identity** — `BRAND_NAME` is used when introducing OpenFrame and its assistant.

```mermaid
flowchart TD
    Summary["Security Story Summary"] --> Subject["Subject And Crumb Helpers"]
    Urgency["Urgency Counts And Values"] --> UrgencyCopy["Urgency Labels And Totals"]
    Impact["Impact And Revenue Bands"] --> Money["Money Figure Selection"]
    MoneyInput["Money Text"] --> MoneyCompact["Compact Money Formatting"]
    FixExample["Fix Example Data"] --> ExampleCopy["Example Copy And Results"]
    Agent["Agent Name"] --> AgentCopy["Agent Action Copy"]
    Copy["Security Story Copy"] --> Output["Consistent Presentation Values"]
    Subject --> Copy
    UrgencyCopy --> Copy
    MoneyCompact --> Copy
    ExampleCopy --> Copy
    AgentCopy --> Copy
```

## Public Constants

### Urgency Presentation

| Constant | Type | Purpose |
| --- | --- | --- |
| `SECURITY_STORY_URGENCY_LABELS` | `Record<SecurityStoryUrgency, string>` | Maps `act_today`, `this_week`, and `watch` to reader-facing labels. |
| `SECURITY_STORY_URGENCY_MEANINGS` | `Record<SecurityStoryUrgency, string>` | Explains the editorial meaning of each urgency level. |
| `SECURITY_STORY_URGENCY_BADGE` | `Record<SecurityStoryUrgency, 'error' \| 'orangeSoft' \| 'default'>` | Selects the status badge scheme for each urgency. |
| `SECURITY_STORY_URGENCY` | Imported urgency list | Supplies the canonical order used by `urgencyTotal`. |

The urgency vocabulary is deliberately action-oriented:

- **Act today** means a named source reports attacks and a fix can be applied.
- **This week** means a fix exists, but attacks have not been reported by a named source.
- **Keep an eye on** means the story is informative and no action is currently required.

The badge mapping reserves the strongest error styling for `act_today`, uses a soft orange for `this_week`, and uses the default style for `watch`. Consumers should use the mapping rather than duplicating these choices.

### Shared Story Labels

| Constant | Value Or Shape | Used For |
| --- | --- | --- |
| `SECURITY_STORY_KIND_LABELS` | Kind-to-label record | Describing weaknesses, ransomware use, supplier breaches, malicious updates, and business scams. |
| `SECURITY_STORY_POST_ROLE_LABELS` | Role-to-label record | Naming announcements, independent checks, how-to-check posts, and news. |
| `SECURITY_STORY_SECTION_TITLES` | Read-only title record | Keeping page and PDF section headings identical. |
| `SECURITY_STORY_IMPACT_LABELS` | Money, time, and customers/law labels | Naming the cost figure tiles. |
| `SECURITY_STORY_AFFECTS_LABELS` | `affected` and `notAffected` labels | Showing who is or is not affected. |
| `SECURITY_STORY_AT_RISK_LABEL` | `What this puts at risk` | Heading for the impact section. |
| `SECURITY_STORY_FIX_LABEL` | `The fix` | Heading for the remediation area. |
| `SECURITY_STORY_FOR_YOU_LABEL` | `For you if` | Prefix for audience qualification copy. |
| `SECURITY_STORY_DISRUPTION_TITLE` | `What fixing it may disrupt` | Heading for remediation disruption details. |

The section title record covers the shared story structure: affected audience, event summary, estimated cost, remediation steps, affected software, IT details, story history, and sources.

### Action And Navigation Labels

The module also exports stable labels for actions that appear in multiple surfaces:

- `HOW_WE_CHECK` — the link label for the editorial fact-checking explanation.
- `EMAIL_STEPS_LABEL` — the action for emailing remediation steps to an IT person.
- `TRY_OPENFRAME_FREE_LABEL` — the free-trial call to action.
- `LAUNCH_OPENFRAME_LABEL` — the action that opens OpenFrame with the story command prepared.
- `BACK_TO_STORY_LABEL` — navigation from the agent-fix explanation back to the story.
- `SECURITY_STORY_STEPS_SECTION_ID` — `story-steps`, the remediation section anchor.
- `SECURITY_STORY_DISRUPTION_SECTION_ID` — `story-disruption`, the disruption section anchor.
- `SECURITY_STORY_AGENT` — the internal agent slug, currently `mingo`.
- `INLINE_LINK_CLASS` and `QUIET_LINK_CLASS` — shared class strings for prominent and subdued inline links.

`SECURITY_STORY_AGENT` identifies the agent used by the story fix flow. User-facing labels should use the `agentName` argument supplied to the functions below rather than rendering this slug directly.

## Agent Fix Copy

The fix narrative presents automation as fast investigation with explicit human approval before changes. The copy makes three guarantees visible:

1. The assistant can search affected computers independently.
2. It reports what it found and what it would change before changing anything.
3. A person must approve the resulting update, block, or restart.

```mermaid
sequenceDiagram
    participant Reader
    participant Agent as Agent
    participant Computers
    participant Person
    Reader->>Agent: Ask whether the story affects the environment
    Agent->>Computers: Check every computer
    Computers-->>Agent: Findings and proposed changes
    Agent-->>Reader: Show findings before changing anything
    Reader->>Person: Request approval
    Person-->>Agent: Approve or decline
    Agent->>Computers: Apply approved remediation only
```

### Agent-Name Functions

| Function | Signature | Result |
| --- | --- | --- |
| `fixWithAgentLabel` | `(agentName: string) => string` | `Fix with OpenFrame {agentName}`. |
| `seeHowAgentFixesLabel` | `(agentName: string) => string` | `See how {agentName} fixes it`. |
| `howAgentFixesLabel` | `(agentName: string, subject = 'it') => string` | A title such as `How Mingo fixes this problem`. |
| `tryAgentLabel` | `(agentName: string) => string` | `Try {agentName} in OpenFrame`. |
| `fixWithAgentIntro` | `(agentName: string) => string` | Introduces OpenFrame as the IT app and the agent as its assistant. |
| `agentActsLine` | `(subject: string) => string` | Describes autonomous discovery followed by approval-gated fixing. |
| `howAgentFixesLine` | `(agentName: string, examples: number) => string` | Summarizes the number of examples and the approval constraint. |

`howAgentFixesSteps` returns three structured steps. The first asks whether the reader is affected, the second has the agent inspect every computer, and the third states that a person approves the change. When the subject is the fallback `this problem`, the question uses that phrase directly; otherwise it uses the form `the {subject} problem`.

`FIX_EXAMPLES_DISCLAIMER` states that examples are illustrative rather than customer records. This disclaimer should remain visible wherever example conversations are presented.

## Subject And Breadcrumb Resolution

`securityStorySubject` selects the first software name from a summary. If no software name exists, it returns `this problem`.

`securityStoryCrumb` uses the following fallback order:

1. The first software name.
2. The story's short title.
3. The story's full title.

This provides concise copy for subjects and reliable breadcrumb text even when a story does not name a product.

```mermaid
flowchart TD
    Start["Story Summary"] --> HasSoftware{{"Has A Software Name?"}}
    HasSoftware -->|"Yes"| Software["Use First Software Name"]
    HasSoftware -->|"No"| HasShort{{"Has A Short Title?"}}
    HasShort -->|"Yes"| Short["Use Short Title"]
    HasShort -->|"No"| Title["Use Full Title"]
    Software --> Result["Breadcrumb Or Subject"]
    Short --> Result
    Title --> Result
```

## Fix Example Results

`FIX_EXAMPLE_RESULTS` maps `DemoConversationResult` values to display metadata:

| Result | Label | Color Scheme |
| --- | --- | --- |
| `fixed` | `Fixed` | `success` |
| `not_affected` | `Not affected` | `default` |
| `scheduled` | `Scheduled` | `warning` |

`fixExampleCompanyLine` combines an example's company and size with a comma, omitting empty values. This supports compact descriptions such as `Winery, 10 to 20 computers` while avoiding dangling punctuation when one field is absent.

## Urgency Aggregation

`urgencyTotal` accepts a partial record of urgency counts and sums the counts in the canonical `SECURITY_STORY_URGENCIES` order. Missing values are treated as zero.

This makes the helper suitable for an “All” story count or a threshold filter without requiring every urgency key to be present. It does not mutate the input record and does not infer counts from story data.

## Monetary Display And Selection

### `compactMoneyValue`

`compactMoneyValue` normalizes simple monetary strings for constrained figure tiles. It recognizes a currency sign followed by a number, with optional commas, decimals, and scale words or suffixes:

- Currency signs: `$`, `€`, `£`, and `¥`.
- Scale words: `thousand`, `million`, and `billion`.
- Scale suffixes: `k`, `m`, `bn`, and `b`.

Recognized values of at least one thousand are passed to `formatCompactMetric` and rendered with a compact scale, such as `$142K` or `$4.9M`. Values under one thousand, ranges, prose, malformed values, and other non-plain sums are returned unchanged. The original currency sign is preserved as the formatter prefix.

The function also handles comma-separated numbers and converts scale words into numeric multipliers before formatting. If the parsed amount is not finite, it safely returns the original input.

### `securityStoryMoneyFigure`

`securityStoryMoneyFigure` chooses the figure displayed in a story's money impact tile:

1. Use `impact.money` when the story provides an explicit figure.
2. Otherwise, find the revenue band matching `bandKey`.
3. If no matching band exists, use the first revenue band.
4. Return that band's figure, or `null` when no usable figure exists.

The same selection rule is intended for the story page and its PDF so that the two surfaces do not show different cost estimates.

```mermaid
flowchart TD
    ImpactData["Impact Data"] --> Explicit{{"Explicit Money Figure?"}}
    Explicit -->|"Yes"| ExplicitFigure["Use Impact Money"]
    Explicit -->|"No"| BandKey{{"Matching Revenue Band?"}}
    BandKey -->|"Yes"| MatchingBand["Use Matching Band Figure"]
    BandKey -->|"No"| FirstBand{{"Any Revenue Band?"}}
    FirstBand -->|"Yes"| FirstBandFigure["Use First Band Figure"]
    FirstBand -->|"No"| NoFigure["Return Null"]
    ExplicitFigure --> Selected["Selected Money Figure"]
    MatchingBand --> Selected
    FirstBandFigure --> Selected
```

## Integration Guidance

Consumers should use this module as the source of truth rather than recreating strings in individual components.

- Use urgency records for labels, meanings, and badge styles together.
- Pass the resolved agent display name into agent-copy helpers.
- Use `securityStorySubject` and `securityStoryCrumb` for fallback behavior instead of checking software arrays independently.
- Use `securityStoryMoneyFigure` before rendering a cost figure, then use `compactMoneyValue` for a compact textual representation where space is limited.
- Keep `FIX_EXAMPLES_DISCLAIMER` with all illustrative fix examples.
- Use the exported anchor IDs when linking between story sections.
- Treat the exported class constants as presentation contracts for shared link styles.

## Runtime And Delivery Notes

The module is part of the OpenFrame OSS Library dependency consumed by OpenFrame OSS Frontend. The dependency is pinned in this repository through the `@flamingo-stack/openframe-frontend-core` package version represented by the current package preview reference. At runtime, the frontend assembles this utility with the security-story types, formatting utilities, platform identity, and the story components that render pages, cards, dialogs, PDFs, and email-oriented summaries.

Because the module contains pure constants and functions, it has no network boundary, storage requirement, event subscription, or side effect of its own. Any data loading, agent invocation, navigation, or fix execution belongs to the consuming application layers.

## Maintenance Considerations

When changing this module:

1. Preserve the semantic distinction between urgency labels and urgency meanings.
2. Keep page, PDF, email, and card vocabulary aligned by changing the shared constants rather than individual consumers.
3. Maintain the approval-gated wording in agent copy; the assistant investigates independently, but remediation waits for a person's approval.
4. Extend money parsing conservatively. Inputs that are not unambiguous plain sums should remain unchanged.
5. Keep fallback behavior deterministic for stories with no software name, short title, money figure, or complete urgency counts.
6. Update consumers and tests when changing an exported label, anchor, badge scheme, or result mapping.

## Summary

Security Story Copy is the presentation vocabulary and formatting layer for OpenFrame security stories. It creates consistent editorial language across every story surface, communicates urgency without over-alarming readers, explains a human-approved agent workflow, and applies deterministic fallbacks for subjects, counts, example results, and financial impact figures. Its pure, server-safe design makes it suitable for shared use across the frontend's rendered and interactive experiences.
