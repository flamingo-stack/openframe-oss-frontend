# Campaign Url

The Campaign Url module provides a small, deterministic utility for adding campaign attribution parameters to links. It is supplied by the OpenFrame OSS Library and consumed by applications in this repository through the OpenFrame frontend core package.

Campaign Url focuses on URL construction rather than attribution storage, analytics dispatch, or campaign validation. Its primary operation preserves the original URL path and fragment while appending `utm_source`, `utm_medium`, and `utm_campaign`, plus optional `utm_content` and `utm_term` values.

## Purpose and Scope

Campaign Url standardizes the shape of campaign-tagged links across frontend surfaces. It is useful when an application creates links for marketing campaigns, onboarding journeys, partner referrals, or other navigations where analytics tools expect UTM parameter names.

The module has two public components:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `CampaignTags` | TypeScript interface | Describes the required and optional campaign values. |
| `withCampaignTags` | Function | Appends encoded campaign parameters to an absolute or relative URL. |

The implementation does not:

- Validate whether campaign values are present, meaningful, or approved.
- Remove or replace existing query parameters.
- Persist attribution in cookies, local storage, or application state.
- Send analytics events.
- Resolve relative URLs against an origin.

## Package And Source

Campaign Url is implemented by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source file supplied for this module is [`campaign-url.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/campaign-url.ts).

The module delegates query-string encoding to the local `queryString` utility. That utility removes entries whose value is `undefined`, percent-encodes parameter names and values, and joins the remaining pairs with `&`.

## Architecture Overview

Campaign Url is intentionally a leaf-level URL utility. Callers provide a URL and a campaign object. The module converts the campaign object into UTM-shaped query parameters, separates the URL fragment, appends the query string to the URL portion, and then restores the fragment.

```mermaid
flowchart LR
    Caller["Frontend Caller"] --> Input["URL And CampaignTags"]
    Input --> Builder["withCampaignTags"]
    Builder --> Mapping["Map Fields To UTM Names"]
    Mapping --> Encoder["queryString Encoder"]
    Encoder --> Append["Append To URL Before Fragment"]
    Append --> Output["Campaign-Tagged URL"]
```

### Component Relationships

```mermaid
classDiagram
    class CampaignTags {
        +string source
        +string medium
        +string campaign
        +string content optional
        +string term optional
    }
    class withCampaignTags {
        <<function>>
        +string withCampaignTags(string url, CampaignTags tags)
    }
    class queryString {
        <<dependency>>
        +string queryString(Record params)
    }
    withCampaignTags ..> CampaignTags : accepts
    withCampaignTags ..> queryString : encodes parameters
```

## Data Model

### CampaignTags

`CampaignTags` is the input contract for campaign metadata:

| Property | Required | Type | Output parameter | Notes |
| --- | --- | --- | --- | --- |
| `source` | Yes | `string` | `utm_source` | Identifies the traffic source, such as a newsletter or partner. |
| `medium` | Yes | `string` | `utm_medium` | Identifies the channel or medium, such as email or social. |
| `campaign` | Yes | `string` | `utm_campaign` | Identifies the campaign. |
| `content` | No | `string` | `utm_content` | Distinguishes creative or link variants within a campaign. |
| `term` | No | `string` | `utm_term` | Represents a keyword or related targeting term. |

The required fields are structurally required by TypeScript, but the runtime function does not reject empty strings. Optional fields are included only when they are truthy because the implementation converts a falsy optional value to `undefined` before encoding.

## API Reference

### `withCampaignTags`

```typescript
withCampaignTags(url: string, tags: CampaignTags): string
```

Adds campaign parameters to `url` and returns the resulting string.

#### Inputs

- `url`: An absolute URL, root-relative path, or other URL-like string. The function treats it as text and does not parse or normalize its origin.
- `tags`: A `CampaignTags` object containing the required source, medium, and campaign values and, optionally, content and term.

#### Output

The returned value contains:

1. The original URL before its fragment.
2. A `?` or `&` separator, selected by whether the pre-fragment URL already contains `?`.
3. The encoded UTM query string.
4. The original fragment, including a leading `#`, when one was present.

#### Example

```typescript
import { withCampaignTags } from '@flamingo-stack/openframe-frontend-core'

const href = withCampaignTags('/signup?plan=starter#pricing', {
  source: 'newsletter',
  medium: 'email',
  campaign: 'spring_launch',
  content: 'hero_cta',
})

// /signup?plan=starter&utm_source=newsletter&utm_medium=email&utm_campaign=spring_launch&utm_content=hero_cta#pricing
```

## Processing Flow

```mermaid
flowchart TD
    Start["Receive URL And Tags"] --> Map["Create UTM Parameter Record"]
    Map --> Optional["Convert Falsy Optional Values To Undefined"]
    Optional --> Encode["Percent Encode Defined Parameters"]
    Encode --> Split["Split URL At First Fragment Marker"]
    Split --> Separator{{"Pre-Fragment URL Contains Question Mark?"}}
    Separator -->|"No"| Question["Use Question Mark Separator"]
    Separator -->|"Yes"| Ampersand["Use Ampersand Separator"]
    Question --> Restore["Restore Fragment When Present"]
    Ampersand --> Restore
    Restore --> Finish["Return Tagged URL"]
```

The order of operations is important. The fragment is separated before the query is appended, so campaign parameters remain part of the query and do not accidentally become fragment text.

## URL Construction Behavior

### URLs Without A Query

A URL without `?` receives a `?` before the campaign parameters.

```typescript
withCampaignTags('https://example.test/pricing', {
  source: 'partner',
  medium: 'referral',
  campaign: 'q1',
})

// https://example.test/pricing?utm_source=partner&utm_medium=referral&utm_campaign=q1
```

### URLs With An Existing Query

When the URL before its fragment contains `?`, the function uses `&`. Existing parameters remain unchanged, and new parameters are appended.

```typescript
withCampaignTags('/docs?section=install', {
  source: 'search',
  medium: 'organic',
  campaign: 'documentation',
})

// /docs?section=install&utm_source=search&utm_medium=organic&utm_campaign=documentation
```

Existing UTM parameters are not deduplicated or overwritten. Calling the function on an already-tagged URL can therefore produce repeated UTM keys.

### URLs With A Fragment

Fragments are preserved and returned at the end of the URL. Campaign parameters are inserted before the fragment.

```typescript
withCampaignTags('/welcome#start', {
  source: 'community',
  medium: 'social',
  campaign: 'welcome',
})

// /welcome?utm_source=community&utm_medium=social&utm_campaign=welcome#start
```

### Relative URLs

The function does not require an absolute URL. Relative paths stay relative because the implementation only concatenates strings and does not resolve an origin.

```typescript
withCampaignTags('../contact', {
  source: 'guide',
  medium: 'link',
  campaign: 'support',
})

// ../contact?utm_source=guide&utm_medium=link&utm_campaign=support
```

## Encoding And Optional Fields

Parameter names and values are passed through `encodeURIComponent` by the `queryString` dependency. Spaces, ampersands, question marks, Unicode characters, and other reserved characters in campaign values are therefore encoded as query-string data rather than copied literally into the URL.

```typescript
withCampaignTags('/landing', {
  source: 'product team',
  medium: 'email/newsletter',
  campaign: 'spring & summer',
  content: 'button?top',
})

// /landing?utm_source=product%20team&utm_medium=email%2Fnewsletter&utm_campaign=spring%20%26%20summer&utm_content=button%3Ftop
```

`content` and `term` are mapped to `undefined` when falsy. As a result, omitted values and values such as the empty string do not produce an optional parameter. The required fields are passed directly to the encoder, so an empty required value becomes an encoded empty value rather than being omitted.

## Dependency And Runtime Flow

```mermaid
sequenceDiagram
    participant Caller as Frontend Caller
    participant Campaign as Campaign Url
    participant Query as queryString Utility
    Caller->>Campaign: Provide URL and CampaignTags
    Campaign->>Campaign: Map fields to UTM names
    Campaign->>Query: Encode defined parameters
    Query-->>Campaign: Return joined query string
    Campaign->>Campaign: Separate fragment and choose separator
    Campaign-->>Caller: Return tagged URL
```

The operation is synchronous and has no network, storage, timer, or browser-global dependency. It can be called during rendering, event handling, link generation, or server-side URL preparation as long as the caller supplies strings.

## Edge Cases And Operational Notes

- **Empty or malformed URL text:** The function does not validate the URL. It appends parameters to whatever string it receives.
- **Trailing question mark:** A URL such as `/page?` already contains `?`, so the result uses `&` and begins the added query with `?&` in the original text sequence. Callers that care about canonical formatting should normalize the URL before calling the function.
- **Existing ampersand:** A URL ending in `/page?x=1&` receives another `&`, because separator selection only checks for `?`.
- **Multiple fragment markers:** The implementation splits at the first `#` and treats the remainder as the fragment text. It does not parse or normalize fragment contents.
- **Existing campaign keys:** Existing `utm_*` keys are preserved. The function is additive, not a merge or replacement operation.
- **Special values:** Encoding is delegated to `queryString`; callers should provide campaign values as strings rather than pre-encoded values to avoid double encoding.
- **Hash-only input:** A value such as `#pricing` has an empty pre-fragment portion. The function still appends the campaign query before restoring the fragment.

## Usage Guidance

Use Campaign Url when a caller needs a URL with explicit UTM parameters and wants the original path, query, and fragment retained. Keep campaign naming and validation policies outside this utility so the function remains a predictable formatting primitive.

Before calling the function, callers should decide:

1. Which analytics vocabulary to use for `source`, `medium`, and `campaign`.
2. Whether `content` or `term` adds meaningful attribution detail.
3. Whether the input URL may already contain UTM parameters.
4. Whether URL normalization is required for the caller's surface.

Do not use this function as a substitute for first-touch attribution capture, campaign persistence, or analytics event tracking. Those concerns require separate application behavior.

## Testing Considerations

A focused test suite for Campaign Url should cover:

- A URL without a query or fragment.
- A URL with existing query parameters.
- A URL with a fragment and no query.
- A URL with both query parameters and a fragment.
- Relative URLs.
- Optional `content` and `term` values when omitted, empty, or populated.
- Values requiring percent encoding.
- Existing UTM parameters and repeated invocation.
- Empty required values and unusual URL text.

Tests should assert the exact returned string because parameter order is deterministic: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and then `utm_term` when present.

## Summary

Campaign Url is a compact, synchronous URL-builder module. `CampaignTags` defines the campaign input contract, while `withCampaignTags` maps those values to encoded UTM parameters and appends them before any existing fragment. It preserves relative URLs and existing query data, does not validate or persist attribution, and relies on the shared `queryString` utility for encoding and omission of undefined optional values.
