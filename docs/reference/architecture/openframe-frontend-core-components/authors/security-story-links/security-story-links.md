# Security Story Links

The Security Story Links module centralizes the URLs and ready-to-send email content used by Security Story pages. It keeps link construction consistent across the story page, the Fix dialog, and tests by providing small, pure functions for story URLs, story step text, and `mailto` links.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository:

- [Security Story Links source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-links.ts)

## Purpose and Scope

Security Story Links translates story data into three kinds of reader actions:

1. **Story navigation** — replace a message placeholder with the story's canonical URL.
2. **Try OpenFrame attribution** — append campaign parameters to a host-provided download URL.
3. **Email actions** — create encoded `mailto` URLs for sending remediation steps to an IT person, contacting an IT provider, or opening a self-check on a work computer.

The module does not fetch data, mutate stories, send email, or perform remediation. It prepares strings that the surrounding UI can place on links or buttons.

## Module Architecture

The module is a functional adapter between Security Story data, campaign URL utilities, mailto URL utilities, and Security Story copy helpers.

```mermaid
flowchart LR
    StoryData["Security Story Data"] --> LinkFunctions["Security Story Links"]
    HostConfig["Host Download URL and Source Tag"] --> LinkFunctions
    AgentIdentity["Agent Name"] --> LinkFunctions
    LinkFunctions --> StoryLinks["Story and Download Links"]
    LinkFunctions --> EmailLinks["Encoded Mailto Links"]
    CampaignUtility["Campaign URL Utility"] --> LinkFunctions
    MailtoUtility["Mailto URL Utility"] --> LinkFunctions
    CopyUtility["Security Story Copy Utility"] --> LinkFunctions
```

### Dependency Responsibilities

| Dependency | Role in this module |
| --- | --- |
| `SecurityStory` | Supplies the story title, URL, steps, provider message, and related story data shape. |
| `withCampaignTags` | Adds `utm_source`, `utm_medium`, and `utm_campaign` to a download URL while preserving existing query and hash components. |
| `mailtoHref` | Converts a recipient, subject, and body into a URL-encoded `mailto` URL. |
| `fixWithAgentLabel` | Produces the assistant label used by the self-check email, such as `Fix with OpenFrame Mingo`. |

The module imports the `SecurityStory` type, but most functions intentionally accept `Pick<SecurityStory, ...>` projections. This limits each caller's data requirement and makes the functions usable with summaries or partially loaded story records.

## Public Functions

### `fillStoryLink`

`fillStoryLink(body, storyUrl)` replaces every `{link}` placeholder in a message with the supplied story URL.

```typescript
function fillStoryLink(body: string, storyUrl: string): string
```

Behavior:

- Replaces all occurrences, not only the first one.
- Performs literal string substitution.
- Leaves the body unchanged when it contains no `{link}` placeholder.
- Does not URL-encode the replacement. Encoding is the responsibility of the later `mailtoHref` call when the completed message is placed in a mailto URL.

This function supports provider-authored messages whose content uses `{link}` as a stable placeholder for the current story address.

### `storyTryFreeUrl`

`storyTryFreeUrl` builds the attributed destination for a story's free OpenFrame download action.

```typescript
function storyTryFreeUrl(
  downloadUrl: string,
  slug: string,
  sourceTag: string,
): string
```

It delegates to `withCampaignTags` with the following values:

| Campaign field | Value |
| --- | --- |
| `utm_source` | The host-provided `sourceTag` |
| `utm_medium` | The fixed value `story` |
| `utm_campaign` | The story `slug` |

The URL utility chooses `?` or `&` based on whether the download URL already contains a query string. It also preserves a URL fragment after appending the campaign query.

For example, a download URL equivalent to `https://download.example.test/app` becomes a URL containing `utm_source`, `utm_medium=story`, and `utm_campaign` parameters. The exact encoding follows the shared query-string utility.

### `storyStepsText`

`storyStepsText` formats structured remediation steps as plain text for email bodies.

```typescript
function storyStepsText(
  story: Pick<SecurityStory, 'steps'>,
): string
```

Each step becomes two lines:

1. A one-based number followed by the step's `action`.
2. An indented line containing the step's `who` value.

Steps are joined with newline characters. An empty steps array produces an empty string, allowing callers to keep a consistent email template without special-case formatting.

The output format is conceptually:

```text
1. Check the affected device
   IT provider
2. Apply the recommended update
   Device owner
```

### `stepsMailto`

`stepsMailto` prepares the email action for a reader who wants to send the story's steps to an IT person.

```typescript
function stepsMailto(
  story: Pick<SecurityStory, 'title' | 'url' | 'steps'>,
): string
```

It creates:

- **Subject:** `Security: {story.title}`
- **Body:** a request to check the issue today, followed by the story title, story URL, and a `What to do:` section containing the formatted steps
- **Recipient:** empty, so the reader can select or enter the recipient in their mail client

The trailing newline in the body is deliberate template formatting and is passed through `mailtoHref` for URL encoding.

### `providerMailto`

`providerMailto` prepares the email action for a reader whose IT provider manages their computers.

```typescript
function providerMailto(
  story: Pick<
    SecurityStory,
    'title' | 'url' | 'providerMessage' | 'steps'
  >,
): string
```

When `providerMessage` is present, the function fills every `{link}` placeholder with `story.url`. When it is absent, the function uses a fallback message that:

- Identifies that a security problem was reported.
- Includes the story URL.
- Asks the provider to check whether the organization is affected.
- Requests a response by the end of the day describing what was done.

The formatted steps are appended after `What to do:` in both cases. The subject is `Security: {story.title}`, and the recipient remains empty.

### `selfCheckMailto`

`selfCheckMailto` prepares an email a reader can send to themselves so the story check can be opened on a work computer.

```typescript
function selfCheckMailto(
  story: Pick<SecurityStory, 'title' | 'url'>,
  agentName: string,
): string
```

It creates:

- **Subject:** `Check on my work computer: {story.title}`
- **Body:** an instruction to open the story URL on the work computer and use the label returned by `fixWithAgentLabel(agentName)`
- **Recipient:** empty

For an agent name of `Mingo`, the body contains the phrase `Fix with OpenFrame Mingo`. The assistant label is generated centrally rather than duplicated in this module.

## Data Flow

The following flow shows how each action is assembled from the smallest required inputs.

```mermaid
flowchart TD
    Story["Security Story"] --> StoryUrl["Story URL"]
    Story --> StoryTitle["Story Title"]
    Story --> StorySteps["Story Steps"]
    Story --> ProviderMessage["Provider Message"]
    StoryUrl --> FillLink["Fill Story Link"]
    ProviderMessage --> FillLink
    StorySteps --> FormatSteps["Format Story Steps"]
    StoryTitle --> StepsEmail["Build Steps Email"]
    StoryUrl --> StepsEmail
    FormatSteps --> StepsEmail
    StoryTitle --> ProviderEmail["Build Provider Email"]
    StoryUrl --> ProviderEmail
    FillLink --> ProviderEmail
    FormatSteps --> ProviderEmail
    StoryTitle --> SelfEmail["Build Self Check Email"]
    StoryUrl --> SelfEmail
    AgentName["Agent Name"] --> AgentLabel["Build Agent Label"]
    AgentLabel --> SelfEmail
    StepsEmail --> EncodeSteps["Encode Mailto URL"]
    ProviderEmail --> EncodeProvider["Encode Mailto URL"]
    SelfEmail --> EncodeSelf["Encode Mailto URL"]
```

## Email Construction Details

All three email functions delegate final serialization to `mailtoHref`. This separates content composition from URL encoding and ensures spaces, line breaks, and punctuation are represented safely in the resulting URL.

```mermaid
sequenceDiagram
    participant Page as "Security Story Page"
    participant LinkBuilder as "Security Story Links"
    participant MailUtil as "Mailto Utility"
    participant MailClient as "Mail Client"
    Page->>LinkBuilder: Request action URL with story data
    LinkBuilder->>LinkBuilder: Compose subject and plain text body
    LinkBuilder->>MailUtil: Encode empty recipient, subject, and body
    MailUtil-->>LinkBuilder: Return mailto URL
    LinkBuilder-->>Page: Provide href for action
    Page->>MailClient: Open mailto URL
```

The module does not choose a user's email application. The browser and operating system handle the `mailto` URL after the UI assigns it to an action.

## Process Flows

### Sending Steps to an IT Person

```mermaid
flowchart TD
    StartSteps["Reader Chooses Send Steps"] --> ReadSteps["Read Story Title, URL, and Steps"]
    ReadSteps --> FormatSteps["Number Actions and Add Owners"]
    FormatSteps --> ComposeSteps["Compose Security Subject and Request"]
    ComposeSteps --> EncodeSteps["Create Encoded Mailto URL"]
    EncodeSteps --> OpenClient["Open Mail Client"]
```

### Contacting an IT Provider

```mermaid
flowchart TD
    StartProvider["Reader Chooses Contact Provider"] --> HasMessage{{"Provider Message Exists?"}}
    HasMessage -->|"Yes"| FillProvider["Replace Every Link Placeholder"]
    HasMessage -->|"No"| DefaultProvider["Use Fallback Provider Request"]
    FillProvider --> AddProviderSteps["Append Formatted Steps"]
    DefaultProvider --> AddProviderSteps
    AddProviderSteps --> EncodeProvider["Create Encoded Mailto URL"]
    EncodeProvider --> OpenProvider["Open Mail Client"]
```

### Sending a Self Check

```mermaid
flowchart TD
    StartSelf["Reader Chooses Self Check"] --> ReadSelf["Read Story Title and URL"]
    ReadSelf --> LabelAgent["Build OpenFrame Agent Label"]
    LabelAgent --> ComposeSelf["Compose Work Computer Instruction"]
    ComposeSelf --> EncodeSelf["Create Encoded Mailto URL"]
    EncodeSelf --> OpenSelf["Open Mail Client"]
```

## Function Interaction Model

The functions are independent at the API level, but two small helpers are shared internally:

- `fillStoryLink` is used by `providerMailto` when an authored provider message exists.
- `storyStepsText` is used by both `stepsMailto` and `providerMailto`.
- `storyTryFreeUrl` uses the campaign URL utility rather than constructing query strings directly.
- `selfCheckMailto` uses the Security Story copy utility for the agent-specific label.
- Every email action uses `mailtoHref` for final URL serialization.

```mermaid
classDiagram
    class SecurityStoryLinks {
        +fillStoryLink(body, storyUrl) string
        +storyTryFreeUrl(downloadUrl, slug, sourceTag) string
        +storyStepsText(story) string
        +stepsMailto(story) string
        +providerMailto(story) string
        +selfCheckMailto(story, agentName) string
    }
    class CampaignUrlUtility {
        +withCampaignTags(url, tags) string
    }
    class MailtoUtility {
        +mailtoHref(options) string
    }
    class SecurityStoryCopyUtility {
        +fixWithAgentLabel(agentName) string
    }
    SecurityStoryLinks ..> CampaignUrlUtility : uses
    SecurityStoryLinks ..> MailtoUtility : uses
    SecurityStoryLinks ..> SecurityStoryCopyUtility : uses
```

## Invariants and Edge Cases

### Story Links

- `fillStoryLink` performs a global replacement using the literal `{link}` token.
- A message without `{link}` is returned unchanged.
- `storyTryFreeUrl` always uses the fixed medium value `story`.
- Existing query parameters and URL fragments are preserved by `withCampaignTags`.

### Story Steps

- Numbering starts at one for every generated list.
- The `who` value is placed on an indented line beneath its action.
- An empty step list yields an empty formatted section rather than an invented instruction.
- The module does not validate whether an action or owner is non-empty; it formats the values supplied by the story.

### Provider Messages

- A non-null provider message is authoritative for the opening request, with `{link}` placeholders filled from the story URL.
- A null provider message activates the built-in fallback request.
- Formatted steps are appended regardless of which opening message is selected.

### Mailto Serialization

- Recipients are intentionally empty in all three functions.
- Subjects and bodies are passed to the shared mailto utility for encoding.
- The functions return URL strings and do not open a mail client themselves.

## Security and Privacy Considerations

- Story URLs are inserted into email bodies exactly as supplied by the story model. Callers should provide canonical, trusted story URLs.
- Provider-authored message text is treated as content, not executable markup. The module only performs string replacement.
- URL encoding is delegated to `mailtoHref`, avoiding manual concatenation of unescaped subject and body content.
- Campaign tags can include the story slug and source tag, so callers should avoid placing sensitive information in either value.
- The module does not include a default recipient, which prevents accidental delivery to a hard-coded address.

## Testing Guidance

Tests should focus on deterministic string output and the boundaries between this module and its shared utilities:

1. Replace one and multiple `{link}` placeholders with `fillStoryLink`.
2. Confirm a body without a placeholder remains unchanged.
3. Verify `storyTryFreeUrl` adds the expected source, story medium, and slug campaign values.
4. Verify campaign parameters coexist with existing query strings and URL fragments through the delegated utility.
5. Confirm `storyStepsText` produces one numbered action and one owner line per step.
6. Verify `stepsMailto` contains the expected subject, story URL, request text, and formatted steps after decoding the mailto query.
7. Verify `providerMailto` uses the authored message when present and the fallback when absent.
8. Confirm every provider `{link}` placeholder is replaced.
9. Verify `selfCheckMailto` includes the story title, story URL, and agent-specific OpenFrame label.
10. Confirm empty recipients are preserved for all generated mailto URLs.

## Operational Summary

Security Story Links is a small, pure presentation-data module. Its principal design decision is centralization: story pages and related actions should obtain their URLs and email content from the same functions instead of reproducing campaign parameters, message wording, placeholder replacement, or step formatting independently. This provides consistent reader actions while leaving navigation, email-client behavior, story retrieval, and remediation execution to the surrounding application layers.
